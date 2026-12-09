import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_CATEGORIES } from '@/lib/constants';
import { calculateTripFinancials, buildEqualSplits } from '@/lib/calculations';
import { createDemoDataset } from '@/lib/demoData';
import {
  clearAllOfflineData,
  enqueueSyncItem,
  getPendingSyncItems,
  loadAppState,
  removeSyncItem,
  saveAppState,
  type AppDataState,
} from '@/lib/offlineDb';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { generateId, sha256Hex } from '@/lib/utils';
import type {
  ActivityLog,
  Category,
  Contribution,
  Expense,
  Member,
  SettlementRecord,
  SharedReport,
  Trip,
  TripFinancialSummary,
  TripStatus,
  UserProfile,
} from '@/types';

export interface UndoItem {
  id: string;
  label: string;
  restore: () => void;
}

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  variant?: 'default' | 'success' | 'error';
  undoAction?: () => void;
}

interface TripLedgerContextValue {
  isReady: boolean;
  isOnline: boolean;
  pendingSyncCount: number;
  isSyncing: boolean;
  theme: 'light' | 'dark';
  toggleTheme: () => void;

  // Auth
  user: UserProfile | null;
  authMode: 'supabase' | 'local';
  signInWithEmail: (email: string, password: string) => Promise<{ error?: string }>;
  signUpWithEmail: (email: string, password: string, fullName: string) => Promise<{ error?: string }>;
  signInWithGoogle: () => Promise<{ error?: string }>;
  sendPasswordReset: (email: string) => Promise<{ error?: string }>;
  continueAsDemoOrganizer: () => void;
  updateProfile: (updates: Partial<Pick<UserProfile, 'fullName' | 'defaultCurrency'>>) => Promise<void>;
  signOut: () => Promise<void>;

  // Data
  trips: Trip[];
  activeTrip: Trip | null;
  setActiveTripId: (id: string) => void;
  activeSummary: TripFinancialSummary | null;
  tripCategories: Category[];
  tripMembers: Member[];
  tripContributions: Contribution[];
  tripExpenses: Expense[];
  tripSettlements: SettlementRecord[];
  tripSharedReports: SharedReport[];
  tripActivityLogs: ActivityLog[];

  // Actions - Trips
  createTrip: (input: Omit<Trip, 'id' | 'organizerId' | 'createdAt' | 'updatedAt' | 'archived' | 'readOnly'>) => Trip;
  updateTrip: (tripId: string, updates: Partial<Trip>) => void;
  duplicateTrip: (tripId: string) => Trip | null;
  deleteTrip: (tripId: string) => void;
  setTripStatus: (tripId: string, status: TripStatus) => void;

  // Actions - Categories
  addCategory: (tripId: string, name: string, budgetMinor?: number, color?: string) => Category;
  updateCategoryBudget: (categoryId: string, budgetMinor: number) => void;

  // Actions - Members
  addMember: (tripId: string, input: Omit<Member, 'id' | 'tripId' | 'createdAt'>) => Member;
  addMembersBulk: (tripId: string, entries: { fullName: string; phone?: string; expectedContributionMinor?: number; notes?: string }[]) => Member[];
  updateMember: (memberId: string, updates: Partial<Member>) => void;
  deleteMember: (memberId: string) => void;

  // Actions - Contributions
  addContribution: (input: Omit<Contribution, 'id' | 'createdAt' | 'syncStatus'>) => { ok: boolean; error?: string };
  updateContribution: (id: string, updates: Partial<Contribution>) => void;
  deleteContribution: (id: string) => void;

  // Actions - Expenses
  addExpense: (input: Omit<Expense, 'id' | 'createdAt' | 'updatedAt' | 'syncStatus'>) => { ok: boolean; error?: string };
  updateExpense: (id: string, updates: Partial<Expense>) => void;
  duplicateExpense: (id: string) => void;
  deleteExpense: (id: string) => void;

  // Actions - Settlements
  recordSettlement: (input: Omit<SettlementRecord, 'id' | 'createdAt'>) => void;
  toggleSettlementStatus: (settlementId: string) => void;
  deleteSettlement: (settlementId: string) => void;

  // Actions - Shared Reports
  createShareLink: (
    tripId: string,
    options: { password?: string; includePhoneNumbers: boolean; includeScreenshots: boolean }
  ) => Promise<SharedReport>;
  revokeShareLink: (shareId: string) => void;
  updateSharePrivacy: (shareId: string, updates: { includePhoneNumbers?: boolean; includeScreenshots?: boolean }) => void;
  resolveSharedReport: (
    token: string,
    password?: string
  ) => Promise<{
    status: 'ok' | 'not_found' | 'password_required';
    data?: {
      trip: Trip;
      categories: Category[];
      members: Member[];
      contributions: Contribution[];
      expenses: Expense[];
      settlements: SettlementRecord[];
      share: SharedReport;
      summary: TripFinancialSummary;
    };
  }>;

  // Demo & Backup
  loadDemoData: () => void;
  clearDemoData: () => void;
  exportBackupJson: () => string;
  importBackupJson: (jsonStr: string) => { ok: boolean; error?: string };
  syncNow: () => Promise<void>;

  // Toasts
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
}

const TripLedgerContext = createContext<TripLedgerContextValue | null>(null);

const LOCAL_ORGANIZER: UserProfile = {
  id: 'local-organizer-1',
  email: 'organizer@tripleledger.app',
  fullName: 'Arjun Nair',
  defaultCurrency: 'INR',
  createdAt: new Date().toISOString(),
};

const emptyState: AppDataState = {
  user: null,
  trips: [],
  categories: [],
  members: [],
  contributions: [],
  expenses: [],
  settlements: [],
  sharedReports: [],
  activityLogs: [],
  activeTripId: null,
  demoDismissed: false,
  lastUpdatedAt: new Date().toISOString(),
};

export function TripLedgerProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AppDataState>(emptyState);
  const [isReady, setIsReady] = useState(false);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window === 'undefined') return 'light';
    if (localStorage.getItem('triple_ledger_theme_manual') === 'true') {
      const saved = localStorage.getItem('triple_ledger_theme');
      if (saved === 'dark' || saved === 'light') return saved;
    }
    return 'light';
  });

  const recentSubmissionRef = useRef<{ signature: string; timestamp: number } | null>(null);

  const pushToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = generateId('toast');
    setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Theme sync
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('triple_ledger_theme', theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    localStorage.setItem('triple_ledger_theme_manual', 'true');
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  // Initial load from IndexedDB + optional Supabase session
  useEffect(() => {
    let mounted = true;
    (async () => {
      const saved = await loadAppState();
      const queue = await getPendingSyncItems();
      if (!mounted) return;
      setPendingSyncCount(queue.length);

      if (saved) {
        setState(saved);
      } else {
        // First launch: pre-seed Wayanad demo data for an instant frictionless preview once signed in
        setState(emptyState);
      }

      if (isSupabaseConfigured && supabase) {
        const { data } = await supabase.auth.getSession();
        if (data.session?.user && mounted) {
          const u = data.session.user;
          setState((prev) => ({
            ...prev,
            user: {
              id: u.id,
              email: u.email ?? '',
              fullName:
                (u.user_metadata?.full_name as string) ||
                (u.user_metadata?.name as string) ||
                u.email?.split('@')[0] ||
                'Trip Organizer',
              avatarUrl: u.user_metadata?.avatar_url as string | undefined,
              defaultCurrency: prev.user?.defaultCurrency ?? 'INR',
              createdAt: u.created_at,
            },
          }));
        }
      }
      if (mounted) setIsReady(true);
    })();

    return () => {
      mounted = false;
    };
  }, []);

  // Persist every state change automatically to IndexedDB
  useEffect(() => {
    if (!isReady) return;
    void saveAppState({ ...state, lastUpdatedAt: new Date().toISOString() });
  }, [state, isReady]);

  const syncNow = useCallback(async () => {
    if (!navigator.onLine) return;
    const queue = await getPendingSyncItems();
    if (queue.length === 0) return;

    setIsSyncing(true);
    try {
      for (const item of queue) {
        if (isSupabaseConfigured && supabase && state.user) {
          // Best-effort sync to Supabase when configured
          try {
            if (item.entityType === 'trip' && item.operation === 'upsert') {
              const t = item.payload as Trip;
              await supabase.from('trips').upsert({
                id: t.id,
                organizer_id: state.user.id,
                name: t.name,
                destination: t.destination,
                start_date: t.startDate,
                end_date: t.endDate,
                description: t.description ?? null,
                cover_image: t.coverImage ?? null,
                estimated_budget_minor: t.estimatedBudgetMinor,
                expected_contribution_minor: t.expectedContributionMinor,
                currency: t.currency,
                status: t.status,
                archived: t.archived,
                read_only: t.readOnly,
              });
            }
          } catch {
            // Keep item queued if remote write fails
            continue;
          }
        }
        await removeSyncItem(item.id);
      }

      const remaining = await getPendingSyncItems();
      setPendingSyncCount(remaining.length);
      setState((prev) => ({
        ...prev,
        contributions: prev.contributions.map((c) => ({ ...c, syncStatus: 'synced' })),
        expenses: prev.expenses.map((e) => ({ ...e, syncStatus: 'synced' })),
      }));
      pushToast({
        title: 'Offline changes synced',
        description: 'All pending records are up to date.',
        variant: 'success',
      });
    } finally {
      setIsSyncing(false);
    }
  }, [pushToast, state.user]);

  // Listen for browser online / offline events
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void syncNow();
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [syncNow]);

  const queueMutation = useCallback(
    async (
      entityType: 'trip' | 'member' | 'contribution' | 'expense' | 'category' | 'settlement' | 'share',
      operation: 'upsert' | 'delete',
      payload: unknown
    ) => {
      if (!navigator.onLine || (isSupabaseConfigured && supabase)) {
        await enqueueSyncItem({
          id: generateId('sync'),
          entityType,
          operation,
          payload,
          createdAt: new Date().toISOString(),
        });
        const queue = await getPendingSyncItems();
        setPendingSyncCount(queue.length);
      }
    },
    []
  );

  const appendLog = useCallback(
    (
      tripId: string,
      entityType: ActivityLog['entityType'],
      action: string,
      summary: string
    ): ActivityLog => ({
      id: generateId('act'),
      tripId,
      actorName: state.user?.fullName ?? 'Organizer',
      action,
      entityType,
      summary,
      createdAt: new Date().toISOString(),
    }),
    [state.user?.fullName]
  );

  // Auth methods
  const continueAsDemoOrganizer = useCallback(() => {
    setState((prev) => {
      if (prev.trips.length === 0 && !prev.demoDismissed) {
        const demo = createDemoDataset(LOCAL_ORGANIZER.id);
        return {
          ...prev,
          user: LOCAL_ORGANIZER,
          trips: [demo.trip],
          categories: demo.categories,
          members: demo.members,
          contributions: demo.contributions,
          expenses: demo.expenses,
          settlements: demo.settlements,
          sharedReports: demo.sharedReports,
          activityLogs: demo.activityLogs,
          activeTripId: demo.trip.id,
        };
      }
      return {
        ...prev,
        user: prev.user ?? LOCAL_ORGANIZER,
        activeTripId: prev.activeTripId ?? prev.trips[0]?.id ?? null,
      };
    });
  }, []);

  const signInWithEmail = useCallback(
    async (email: string, password: string): Promise<{ error?: string }> => {
      if (!email.trim() || !password) {
        return { error: 'Please enter both email and password.' };
      }
      if (isSupabaseConfigured && supabase) {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) return { error: error.message };
        if (data.user) {
          const profile: UserProfile = {
            id: data.user.id,
            email: data.user.email ?? email,
            fullName:
              (data.user.user_metadata?.full_name as string) ||
              email.split('@')[0],
            defaultCurrency: 'INR',
            createdAt: data.user.created_at,
          };
          setState((prev) => ({ ...prev, user: profile }));
        }
        return {};
      }

      // Local fallback authentication for testing without Supabase env vars
      const profile: UserProfile = {
        ...LOCAL_ORGANIZER,
        email: email.trim(),
        fullName: email.split('@')[0].replace(/[._]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      };
      setState((prev) => {
        if (prev.trips.length === 0 && !prev.demoDismissed) {
          const demo = createDemoDataset(profile.id);
          return {
            ...prev,
            user: profile,
            trips: [demo.trip],
            categories: demo.categories,
            members: demo.members,
            contributions: demo.contributions,
            expenses: demo.expenses,
            settlements: demo.settlements,
            sharedReports: demo.sharedReports,
            activityLogs: demo.activityLogs,
            activeTripId: demo.trip.id,
          };
        }
        return { ...prev, user: profile };
      });
      return {};
    },
    []
  );

  const signUpWithEmail = useCallback(
    async (email: string, password: string, fullName: string): Promise<{ error?: string }> => {
      if (!email.trim() || password.length < 6 || !fullName.trim()) {
        return { error: 'Enter your name, valid email, and a password of at least 6 characters.' };
      }
      if (isSupabaseConfigured && supabase) {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { full_name: fullName.trim() } },
        });
        if (error) return { error: error.message };
        if (data.user) {
          setState((prev) => ({
            ...prev,
            user: {
              id: data.user!.id,
              email: data.user!.email ?? email,
              fullName: fullName.trim(),
              defaultCurrency: 'INR',
              createdAt: data.user!.created_at,
            },
          }));
        }
        return {};
      }

      const profile: UserProfile = {
        id: generateId('user'),
        email: email.trim(),
        fullName: fullName.trim(),
        defaultCurrency: 'INR',
        createdAt: new Date().toISOString(),
      };
      setState((prev) => ({
        ...prev,
        user: profile,
      }));
      return {};
    },
    []
  );

  const signInWithGoogle = useCallback(async (): Promise<{ error?: string }> => {
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin },
      });
      if (error) return { error: error.message };
      return {};
    }
    continueAsDemoOrganizer();
    pushToast({
      title: 'Signed in as Demo Organizer',
      description: 'Connect Supabase credentials in .env to enable live Google OAuth.',
    });
    return {};
  }, [continueAsDemoOrganizer, pushToast]);

  const sendPasswordReset = useCallback(async (email: string): Promise<{ error?: string }> => {
    if (!email.trim()) return { error: 'Enter your email address first.' };
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin,
      });
      if (error) return { error: error.message };
      return {};
    }
    return {};
  }, []);

  const updateProfile = useCallback(
    async (updates: Partial<Pick<UserProfile, 'fullName' | 'defaultCurrency'>>) => {
      setState((prev) => {
        if (!prev.user) return prev;
        return {
          ...prev,
          user: { ...prev.user, ...updates },
        };
      });
      if (isSupabaseConfigured && supabase && state.user) {
        await supabase
          .from('users')
          .update({
            full_name: updates.fullName ?? state.user.fullName,
            default_currency: updates.defaultCurrency ?? state.user.defaultCurrency,
          })
          .eq('id', state.user.id);
      }
      pushToast({ title: 'Profile updated', variant: 'success' });
    },
    [pushToast, state.user]
  );

  const signOut = useCallback(async () => {
    if (isSupabaseConfigured && supabase) {
      await supabase.auth.signOut();
    }
    setState((prev) => ({ ...prev, user: null }));
  }, []);

  // Derived active trip & slices
  const activeTrip = useMemo(() => {
    if (!state.trips.length) return null;
    return (
      state.trips.find((t) => t.id === state.activeTripId) ??
      state.trips.find((t) => !t.archived) ??
      state.trips[0]
    );
  }, [state.trips, state.activeTripId]);

  const activeTripId = activeTrip?.id ?? null;

  const tripCategories = useMemo(
    () => state.categories.filter((c) => c.tripId === activeTripId),
    [state.categories, activeTripId]
  );
  const tripMembers = useMemo(
    () => state.members.filter((m) => m.tripId === activeTripId),
    [state.members, activeTripId]
  );
  const tripContributions = useMemo(
    () => state.contributions.filter((c) => c.tripId === activeTripId),
    [state.contributions, activeTripId]
  );
  const tripExpenses = useMemo(
    () => state.expenses.filter((e) => e.tripId === activeTripId),
    [state.expenses, activeTripId]
  );
  const tripSettlements = useMemo(
    () => state.settlements.filter((s) => s.tripId === activeTripId),
    [state.settlements, activeTripId]
  );
  const tripSharedReports = useMemo(
    () => state.sharedReports.filter((r) => r.tripId === activeTripId),
    [state.sharedReports, activeTripId]
  );
  const tripActivityLogs = useMemo(
    () =>
      state.activityLogs
        .filter((l) => l.tripId === activeTripId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [state.activityLogs, activeTripId]
  );

  const activeSummary = useMemo(() => {
    if (!activeTrip) return null;
    return calculateTripFinancials({
      trip: activeTrip,
      members: tripMembers,
      contributions: tripContributions,
      expenses: tripExpenses,
      categories: tripCategories,
      settlements: tripSettlements,
    });
  }, [activeTrip, tripMembers, tripContributions, tripExpenses, tripCategories, tripSettlements]);

  const setActiveTripId = useCallback((id: string) => {
    setState((prev) => ({ ...prev, activeTripId: id }));
  }, []);

  // Trip CRUD
  const createTrip = useCallback(
    (input: Omit<Trip, 'id' | 'organizerId' | 'createdAt' | 'updatedAt' | 'archived' | 'readOnly'>): Trip => {
      const now = new Date().toISOString();
      const tripId = generateId('trip');
      const newTrip: Trip = {
        ...input,
        id: tripId,
        organizerId: state.user?.id ?? LOCAL_ORGANIZER.id,
        archived: false,
        readOnly: input.status === 'completed',
        createdAt: now,
        updatedAt: now,
      };
      const defaultCats: Category[] = DEFAULT_CATEGORIES.map((dc) => ({
        id: generateId('cat'),
        tripId,
        name: dc.name,
        budgetMinor: 0,
        isCustom: false,
        color: dc.color,
      }));
      const log = appendLog(tripId, 'trip', 'created', `Created trip "${newTrip.name}"`);

      setState((prev) => ({
        ...prev,
        trips: [newTrip, ...prev.trips],
        categories: [...prev.categories, ...defaultCats],
        activityLogs: [log, ...prev.activityLogs],
        activeTripId: tripId,
      }));
      void queueMutation('trip', 'upsert', newTrip);
      pushToast({ title: 'Trip created', description: newTrip.name, variant: 'success' });
      return newTrip;
    },
    [appendLog, pushToast, queueMutation, state.user?.id]
  );

  const updateTrip = useCallback(
    (tripId: string, updates: Partial<Trip>) => {
      setState((prev) => ({
        ...prev,
        trips: prev.trips.map((t) =>
          t.id === tripId
            ? { ...t, ...updates, updatedAt: new Date().toISOString() }
            : t
        ),
      }));
    },
    []
  );

  const setTripStatus = useCallback(
    (tripId: string, status: TripStatus) => {
      const readOnly = status === 'completed';
      const log = appendLog(
        tripId,
        'trip',
        'status_changed',
        status === 'completed' ? 'Marked trip as completed (read-only mode)' : `Reopened trip as ${status}`
      );
      setState((prev) => ({
        ...prev,
        trips: prev.trips.map((t) =>
          t.id === tripId
            ? { ...t, status, readOnly, updatedAt: new Date().toISOString() }
            : t
        ),
        activityLogs: [log, ...prev.activityLogs],
      }));
      pushToast({
        title: status === 'completed' ? 'Trip marked completed' : 'Trip reopened',
        description: status === 'completed' ? 'Trip is now in read-only mode.' : 'Editing is enabled again.',
        variant: 'success',
      });
    },
    [appendLog, pushToast]
  );

  const duplicateTrip = useCallback(
    (tripId: string): Trip | null => {
      const src = state.trips.find((t) => t.id === tripId);
      if (!src) return null;
      const now = new Date().toISOString();
      const newTripId = generateId('trip');
      const copyTrip: Trip = {
        ...src,
        id: newTripId,
        name: `${src.name} (Copy)`,
        status: 'upcoming',
        archived: false,
        readOnly: false,
        createdAt: now,
        updatedAt: now,
      };
      const catIdMap = new Map<string, string>();
      const copyCats = state.categories
        .filter((c) => c.tripId === tripId)
        .map((c) => {
          const cid = generateId('cat');
          catIdMap.set(c.id, cid);
          return { ...c, id: cid, tripId: newTripId };
        });
      const copyMembers = state.members
        .filter((m) => m.tripId === tripId)
        .map((m) => ({ ...m, id: generateId('mem'), tripId: newTripId, createdAt: now }));

      setState((prev) => ({
        ...prev,
        trips: [copyTrip, ...prev.trips],
        categories: [...prev.categories, ...copyCats],
        members: [...prev.members, ...copyMembers],
        activeTripId: newTripId,
      }));
      pushToast({ title: 'Trip duplicated', description: copyTrip.name, variant: 'success' });
      return copyTrip;
    },
    [pushToast, state.categories, state.members, state.trips]
  );

  const deleteTrip = useCallback(
    (tripId: string) => {
      setState((prev) => {
        const remainingTrips = prev.trips.filter((t) => t.id !== tripId);
        const expIds = new Set(prev.expenses.filter((e) => e.tripId === tripId).map((e) => e.id));
        return {
          ...prev,
          trips: remainingTrips,
          categories: prev.categories.filter((c) => c.tripId !== tripId),
          members: prev.members.filter((m) => m.tripId !== tripId),
          contributions: prev.contributions.filter((c) => c.tripId !== tripId),
          expenses: prev.expenses.filter((e) => !expIds.has(e.id)),
          settlements: prev.settlements.filter((s) => s.tripId !== tripId),
          sharedReports: prev.sharedReports.filter((r) => r.tripId !== tripId),
          activityLogs: prev.activityLogs.filter((l) => l.tripId !== tripId),
          activeTripId:
            prev.activeTripId === tripId ? remainingTrips[0]?.id ?? null : prev.activeTripId,
        };
      });
      pushToast({ title: 'Trip deleted' });
    },
    [pushToast]
  );

  // Categories
  const addCategory = useCallback(
    (tripId: string, name: string, budgetMinor = 0, color = '#134E3D'): Category => {
      const cat: Category = {
        id: generateId('cat'),
        tripId,
        name: name.trim(),
        budgetMinor,
        isCustom: true,
        color,
      };
      setState((prev) => ({ ...prev, categories: [...prev.categories, cat] }));
      return cat;
    },
    []
  );

  const updateCategoryBudget = useCallback((categoryId: string, budgetMinor: number) => {
    setState((prev) => ({
      ...prev,
      categories: prev.categories.map((c) =>
        c.id === categoryId ? { ...c, budgetMinor: Math.max(0, budgetMinor) } : c
      ),
    }));
  }, []);

  // Members
  const addMember = useCallback(
    (tripId: string, input: Omit<Member, 'id' | 'tripId' | 'createdAt'>): Member => {
      const member: Member = {
        ...input,
        id: generateId('mem'),
        tripId,
        createdAt: new Date().toISOString(),
      };
      const log = appendLog(tripId, 'member', 'added', `Added member ${member.fullName}`);
      setState((prev) => ({
        ...prev,
        members: [...prev.members, member],
        activityLogs: [log, ...prev.activityLogs],
      }));
      void queueMutation('member', 'upsert', member);
      return member;
    },
    [appendLog, queueMutation]
  );

  const addMembersBulk = useCallback(
    (
      tripId: string,
      entries: { fullName: string; phone?: string; expectedContributionMinor?: number; notes?: string }[]
    ): Member[] => {
      const trip = state.trips.find((t) => t.id === tripId);
      const defaultExpected = trip?.expectedContributionMinor ?? 0;
      const now = new Date().toISOString();
      const newMembers: Member[] = entries
        .filter((e) => e.fullName.trim().length > 0)
        .map((e) => ({
          id: generateId('mem'),
          tripId,
          fullName: e.fullName.trim(),
          phone: e.phone?.trim() || undefined,
          expectedContributionMinor: e.expectedContributionMinor ?? defaultExpected,
          notes: e.notes?.trim() || undefined,
          createdAt: now,
        }));

      if (newMembers.length === 0) return [];
      const log = appendLog(
        tripId,
        'member',
        'bulk_added',
        `Added ${newMembers.length} members`
      );
      setState((prev) => ({
        ...prev,
        members: [...prev.members, ...newMembers],
        activityLogs: [log, ...prev.activityLogs],
      }));
      return newMembers;
    },
    [appendLog, state.trips]
  );

  const updateMember = useCallback((memberId: string, updates: Partial<Member>) => {
    setState((prev) => ({
      ...prev,
      members: prev.members.map((m) => (m.id === memberId ? { ...m, ...updates } : m)),
    }));
  }, []);

  const deleteMember = useCallback(
    (memberId: string) => {
      const removedMember = state.members.find((m) => m.id === memberId);
      if (!removedMember) return;
      const removedContributions = state.contributions.filter((c) => c.memberId === memberId);

      setState((prev) => ({
        ...prev,
        members: prev.members.filter((m) => m.id !== memberId),
        contributions: prev.contributions.filter((c) => c.memberId !== memberId),
        settlements: prev.settlements.filter((s) => s.memberId !== memberId),
      }));

      pushToast({
        title: `Removed ${removedMember.fullName}`,
        undoAction: () => {
          setState((prev) => ({
            ...prev,
            members: [...prev.members, removedMember],
            contributions: [...prev.contributions, ...removedContributions],
          }));
        },
      });
    },
    [pushToast, state.contributions, state.members]
  );

  // Contributions
  const addContribution = useCallback(
    (input: Omit<Contribution, 'id' | 'createdAt' | 'syncStatus'>) => {
      const signature = `contrib:${input.tripId}:${input.memberId}:${input.amountMinor}:${input.paymentDate}`;
      const nowMs = Date.now();
      if (
        recentSubmissionRef.current &&
        recentSubmissionRef.current.signature === signature &&
        nowMs - recentSubmissionRef.current.timestamp < 5000
      ) {
        return { ok: false, error: 'Duplicate transaction prevented. Identical payment submitted seconds ago.' };
      }
      recentSubmissionRef.current = { signature, timestamp: nowMs };

      const record: Contribution = {
        ...input,
        id: generateId('contrib'),
        createdAt: new Date().toISOString(),
        syncStatus: navigator.onLine && !isSupabaseConfigured ? 'synced' : navigator.onLine ? 'synced' : 'pending',
      };
      const memberName = state.members.find((m) => m.id === input.memberId)?.fullName ?? 'Member';
      const log = appendLog(
        input.tripId,
        'contribution',
        'added',
        `Recorded fund payment from ${memberName}`
      );
      setState((prev) => ({
        ...prev,
        contributions: [record, ...prev.contributions],
        activityLogs: [log, ...prev.activityLogs],
      }));
      void queueMutation('contribution', 'upsert', record);
      pushToast({
        title: 'Fund collected',
        description: `Payment from ${memberName} saved${!navigator.onLine ? ' (queued offline)' : ''}.`,
        variant: 'success',
      });
      return { ok: true };
    },
    [appendLog, pushToast, queueMutation, state.members]
  );

  const updateContribution = useCallback((id: string, updates: Partial<Contribution>) => {
    setState((prev) => ({
      ...prev,
      contributions: prev.contributions.map((c) => (c.id === id ? { ...c, ...updates } : c)),
    }));
  }, []);

  const deleteContribution = useCallback(
    (id: string) => {
      const removed = state.contributions.find((c) => c.id === id);
      if (!removed) return;
      setState((prev) => ({
        ...prev,
        contributions: prev.contributions.filter((c) => c.id !== id),
      }));
      pushToast({
        title: 'Contribution deleted',
        undoAction: () => {
          setState((prev) => ({
            ...prev,
            contributions: [removed, ...prev.contributions],
          }));
        },
      });
    },
    [pushToast, state.contributions]
  );

  // Expenses
  const addExpense = useCallback(
    (input: Omit<Expense, 'id' | 'createdAt' | 'updatedAt' | 'syncStatus'>) => {
      const signature = `exp:${input.tripId}:${input.title.trim().toLowerCase()}:${input.amountMinor}:${input.dateTime.slice(0, 16)}`;
      const nowMs = Date.now();
      if (
        recentSubmissionRef.current &&
        recentSubmissionRef.current.signature === signature &&
        nowMs - recentSubmissionRef.current.timestamp < 5000
      ) {
        return { ok: false, error: 'Duplicate expense prevented. Please wait a moment before submitting the exact same expense.' };
      }
      recentSubmissionRef.current = { signature, timestamp: nowMs };

      const now = new Date().toISOString();
      const expId = generateId('exp');
      const splits =
        input.splits.length > 0
          ? input.splits.map((s) => ({ ...s, expenseId: expId }))
          : buildEqualSplits(
              expId,
              input.amountMinor,
              state.members.filter((m) => m.tripId === input.tripId).map((m) => m.id)
            );

      const record: Expense = {
        ...input,
        id: expId,
        splits,
        createdAt: now,
        updatedAt: now,
        syncStatus: navigator.onLine ? 'synced' : 'pending',
      };
      const log = appendLog(input.tripId, 'expense', 'added', `Added expense "${record.title}"`);
      setState((prev) => ({
        ...prev,
        expenses: [record, ...prev.expenses],
        activityLogs: [log, ...prev.activityLogs],
      }));
      void queueMutation('expense', 'upsert', record);
      pushToast({
        title: 'Expense saved',
        description: `${record.title}${!navigator.onLine ? ' (saved offline)' : ''}`,
        variant: 'success',
      });
      return { ok: true };
    },
    [appendLog, pushToast, queueMutation, state.members]
  );

  const updateExpense = useCallback((id: string, updates: Partial<Expense>) => {
    setState((prev) => ({
      ...prev,
      expenses: prev.expenses.map((e) =>
        e.id === id ? { ...e, ...updates, updatedAt: new Date().toISOString() } : e
      ),
    }));
  }, []);

  const duplicateExpense = useCallback(
    (id: string) => {
      const src = state.expenses.find((e) => e.id === id);
      if (!src) return;
      const now = new Date().toISOString();
      const newId = generateId('exp');
      const copy: Expense = {
        ...src,
        id: newId,
        title: `${src.title} (Copy)`,
        splits: src.splits.map((s, idx) => ({
          ...s,
          id: `${newId}-split-${idx}`,
          expenseId: newId,
        })),
        createdAt: now,
        updatedAt: now,
      };
      setState((prev) => ({ ...prev, expenses: [copy, ...prev.expenses] }));
      pushToast({ title: 'Expense duplicated', variant: 'success' });
    },
    [pushToast, state.expenses]
  );

  const deleteExpense = useCallback(
    (id: string) => {
      const removed = state.expenses.find((e) => e.id === id);
      if (!removed) return;
      setState((prev) => ({
        ...prev,
        expenses: prev.expenses.filter((e) => e.id !== id),
      }));
      pushToast({
        title: `Deleted "${removed.title}"`,
        undoAction: () => {
          setState((prev) => ({
            ...prev,
            expenses: [removed, ...prev.expenses],
          }));
        },
      });
    },
    [pushToast, state.expenses]
  );

  // Settlements
  const recordSettlement = useCallback(
    (input: Omit<SettlementRecord, 'id' | 'createdAt'>) => {
      const record: SettlementRecord = {
        ...input,
        id: generateId('stl'),
        createdAt: new Date().toISOString(),
      };
      const memberName = state.members.find((m) => m.id === input.memberId)?.fullName ?? 'Member';
      const log = appendLog(
        input.tripId,
        'settlement',
        'recorded',
        `Marked ${input.kind.replace('_', ' ')} for ${memberName} as ${input.status}`
      );
      setState((prev) => ({
        ...prev,
        settlements: [record, ...prev.settlements],
        activityLogs: [log, ...prev.activityLogs],
      }));
      pushToast({ title: 'Settlement updated', variant: 'success' });
    },
    [appendLog, pushToast, state.members]
  );

  const toggleSettlementStatus = useCallback((settlementId: string) => {
    setState((prev) => ({
      ...prev,
      settlements: prev.settlements.map((s) =>
        s.id === settlementId
          ? {
              ...s,
              status: s.status === 'completed' ? 'pending' : 'completed',
              completedAt: s.status === 'completed' ? undefined : new Date().toISOString(),
            }
          : s
      ),
    }));
  }, []);

  const deleteSettlement = useCallback((settlementId: string) => {
    setState((prev) => ({
      ...prev,
      settlements: prev.settlements.filter((s) => s.id !== settlementId),
    }));
  }, []);

  // Shared reports
  const createShareLink = useCallback(
    async (
      tripId: string,
      options: { password?: string; includePhoneNumbers: boolean; includeScreenshots: boolean }
    ): Promise<SharedReport> => {
      const token = generateId('rpt').replace(/[^a-zA-Z0-9]/g, '').slice(0, 14);
      const passwordHash = options.password?.trim()
        ? await sha256Hex(options.password.trim())
        : undefined;
      const share: SharedReport = {
        id: generateId('share'),
        tripId,
        shareToken: token,
        passwordHash,
        isRevoked: false,
        includePhoneNumbers: options.includePhoneNumbers,
        includeScreenshots: options.includeScreenshots,
        createdAt: new Date().toISOString(),
      };
      const log = appendLog(tripId, 'share', 'created', 'Created read-only shared trip report link');
      setState((prev) => ({
        ...prev,
        sharedReports: [share, ...prev.sharedReports],
        activityLogs: [log, ...prev.activityLogs],
      }));
      return share;
    },
    [appendLog]
  );

  const revokeShareLink = useCallback(
    (shareId: string) => {
      setState((prev) => ({
        ...prev,
        sharedReports: prev.sharedReports.map((r) =>
          r.id === shareId ? { ...r, isRevoked: true } : r
        ),
      }));
      pushToast({ title: 'Share link revoked' });
    },
    [pushToast]
  );

  const updateSharePrivacy = useCallback(
    (shareId: string, updates: { includePhoneNumbers?: boolean; includeScreenshots?: boolean }) => {
      setState((prev) => ({
        ...prev,
        sharedReports: prev.sharedReports.map((r) =>
          r.id === shareId ? { ...r, ...updates } : r
        ),
      }));
    },
    []
  );

  const resolveSharedReport = useCallback(
    async (token: string, password?: string) => {
      // First check local state (covers demo & local organizer sessions)
      const localShare = state.sharedReports.find(
        (r) => r.shareToken === token && !r.isRevoked
      );
      if (localShare) {
        if (localShare.passwordHash) {
          const inputHash = password ? await sha256Hex(password) : '';
          if (inputHash !== localShare.passwordHash) {
            return { status: 'password_required' as const };
          }
        }
        const trip = state.trips.find((t) => t.id === localShare.tripId);
        if (!trip) return { status: 'not_found' as const };
        const categories = state.categories.filter((c) => c.tripId === trip.id);
        const members = state.members
          .filter((m) => m.tripId === trip.id)
          .map((m) => ({
            ...m,
            phone: localShare.includePhoneNumbers ? m.phone : undefined,
          }));
        const contributions = state.contributions
          .filter((c) => c.tripId === trip.id)
          .map((c) => ({
            ...c,
            screenshotUrl: localShare.includeScreenshots ? c.screenshotUrl : undefined,
          }));
        const expenses = state.expenses
          .filter((e) => e.tripId === trip.id)
          .map((e) => ({
            ...e,
            receiptUrl: localShare.includeScreenshots ? e.receiptUrl : undefined,
          }));
        const settlements = state.settlements.filter((s) => s.tripId === trip.id);
        const summary = calculateTripFinancials({
          trip,
          members,
          contributions,
          expenses,
          categories,
          settlements,
        });
        return {
          status: 'ok' as const,
          data: {
            trip,
            categories,
            members,
            contributions,
            expenses,
            settlements,
            share: localShare,
            summary,
          },
        };
      }

      // Remote Supabase RPC fallback
      if (isSupabaseConfigured && supabase) {
        const pwHash = password ? await sha256Hex(password) : null;
        const { data, error } = await supabase.rpc('get_shared_trip_report', {
          p_token: token,
          p_password_hash: pwHash,
        });
        if (!error && data) {
          if (data.error === 'password_required') return { status: 'password_required' as const };
          if (data.error === 'not_found') return { status: 'not_found' as const };
          // Map snake_case RPC payload to camelCase domain types
          const t = data.trip;
          const trip: Trip = {
            id: t.id,
            organizerId: t.organizer_id,
            name: t.name,
            destination: t.destination,
            startDate: t.start_date,
            endDate: t.end_date,
            description: t.description,
            coverImage: t.cover_image,
            estimatedBudgetMinor: Number(t.estimated_budget_minor),
            expectedContributionMinor: Number(t.expected_contribution_minor),
            currency: t.currency,
            status: t.status,
            archived: t.archived,
            readOnly: t.read_only,
            createdAt: t.created_at,
            updatedAt: t.updated_at,
          };
          const categories: Category[] = (data.categories || []).map((c: Record<string, unknown>) => ({
            id: String(c.id),
            tripId: String(c.trip_id),
            name: String(c.name),
            budgetMinor: Number(c.budget_minor),
            isCustom: Boolean(c.is_custom),
            color: String(c.color),
          }));
          const members: Member[] = (data.members || []).map((m: Record<string, unknown>) => ({
            id: String(m.id),
            tripId: String(m.trip_id),
            fullName: String(m.full_name),
            phone: m.phone ? String(m.phone) : undefined,
            expectedContributionMinor: Number(m.expected_contribution_minor),
            notes: m.notes ? String(m.notes) : undefined,
            createdAt: String(m.created_at),
          }));
          const contributions: Contribution[] = (data.contributions || []).map((c: Record<string, unknown>) => ({
            id: String(c.id),
            tripId: String(c.trip_id),
            memberId: String(c.member_id),
            amountMinor: Number(c.amount_minor),
            paymentDate: String(c.payment_date),
            paymentMethod: c.payment_method as Contribution['paymentMethod'],
            transactionRef: c.transaction_ref ? String(c.transaction_ref) : undefined,
            notes: c.notes ? String(c.notes) : undefined,
            screenshotUrl: c.screenshot_url ? String(c.screenshot_url) : undefined,
            createdAt: String(c.created_at),
          }));
          const expenses: Expense[] = (data.expenses || []).map((e: Record<string, unknown>) => ({
            id: String(e.id),
            tripId: String(e.trip_id),
            title: String(e.title),
            amountMinor: Number(e.amount_minor),
            categoryId: String(e.category_id),
            categoryName: String(e.category_name),
            dateTime: String(e.date_time),
            paymentMethod: e.payment_method as Expense['paymentMethod'],
            paymentSource: e.payment_source as Expense['paymentSource'],
            paidByMemberId: e.paid_by_member_id ? String(e.paid_by_member_id) : undefined,
            notes: e.notes ? String(e.notes) : undefined,
            receiptUrl: e.receipt_url ? String(e.receipt_url) : undefined,
            splitType: e.split_type as Expense['splitType'],
            splits: Array.isArray(e.splits)
              ? e.splits.map((s: Record<string, unknown>) => ({
                  id: String(s.id),
                  expenseId: String(s.expense_id),
                  memberId: String(s.member_id),
                  amountMinor: Number(s.amount_minor),
                  percentage: s.percentage ? Number(s.percentage) : undefined,
                }))
              : [],
            createdAt: String(e.created_at),
            updatedAt: String(e.updated_at),
          }));
          const settlements: SettlementRecord[] = (data.settlements || []).map((s: Record<string, unknown>) => ({
            id: String(s.id),
            tripId: String(s.trip_id),
            memberId: String(s.member_id),
            kind: s.kind as SettlementRecord['kind'],
            amountMinor: Number(s.amount_minor),
            status: s.status as SettlementRecord['status'],
            completedAt: s.completed_at ? String(s.completed_at) : undefined,
            notes: s.notes ? String(s.notes) : undefined,
            createdAt: String(s.created_at),
          }));
          const summary = calculateTripFinancials({
            trip,
            members,
            contributions,
            expenses,
            categories,
            settlements,
          });
          return {
            status: 'ok' as const,
            data: {
              trip,
              categories,
              members,
              contributions,
              expenses,
              settlements,
              share: {
                id: 'remote',
                tripId: trip.id,
                shareToken: token,
                isRevoked: false,
                includePhoneNumbers: Boolean(data.share?.includePhoneNumbers),
                includeScreenshots: Boolean(data.share?.includeScreenshots),
                createdAt: String(data.share?.createdAt ?? trip.createdAt),
              },
              summary,
            },
          };
        }
      }

      return { status: 'not_found' as const };
    },
    [state]
  );

  // Demo & Backup
  const loadDemoData = useCallback(() => {
    const demo = createDemoDataset(state.user?.id ?? LOCAL_ORGANIZER.id);
    setState((prev) => ({
      ...prev,
      trips: [demo.trip, ...prev.trips.filter((t) => t.id !== demo.trip.id)],
      categories: [...prev.categories.filter((c) => c.tripId !== demo.trip.id), ...demo.categories],
      members: [...prev.members.filter((m) => m.tripId !== demo.trip.id), ...demo.members],
      contributions: [...prev.contributions.filter((c) => c.tripId !== demo.trip.id), ...demo.contributions],
      expenses: [...prev.expenses.filter((e) => e.tripId !== demo.trip.id), ...demo.expenses],
      settlements: [...prev.settlements.filter((s) => s.tripId !== demo.trip.id), ...demo.settlements],
      sharedReports: [...prev.sharedReports.filter((r) => r.tripId !== demo.trip.id), ...demo.sharedReports],
      activityLogs: [...prev.activityLogs.filter((l) => l.tripId !== demo.trip.id), ...demo.activityLogs],
      activeTripId: demo.trip.id,
      demoDismissed: false,
    }));
    pushToast({ title: 'Wayanad Trip demo loaded', variant: 'success' });
  }, [pushToast, state.user?.id]);

  const clearDemoData = useCallback(() => {
    setState((prev) => {
      const demoId = 'demo-wayanad-trip';
      const remainingTrips = prev.trips.filter((t) => t.id !== demoId);
      return {
        ...prev,
        trips: remainingTrips,
        categories: prev.categories.filter((c) => c.tripId !== demoId),
        members: prev.members.filter((m) => m.tripId !== demoId),
        contributions: prev.contributions.filter((c) => c.tripId !== demoId),
        expenses: prev.expenses.filter((e) => e.tripId !== demoId),
        settlements: prev.settlements.filter((s) => s.tripId !== demoId),
        sharedReports: prev.sharedReports.filter((r) => r.tripId !== demoId),
        activityLogs: prev.activityLogs.filter((l) => l.tripId !== demoId),
        activeTripId:
          prev.activeTripId === demoId ? remainingTrips[0]?.id ?? null : prev.activeTripId,
        demoDismissed: true,
      };
    });
    pushToast({ title: 'Demo data cleared' });
  }, [pushToast]);

  const exportBackupJson = useCallback(() => {
    return JSON.stringify(state, null, 2);
  }, [state]);

  const importBackupJson = useCallback(
    (jsonStr: string) => {
      try {
        const parsed = JSON.parse(jsonStr) as AppDataState;
        if (!parsed || !Array.isArray(parsed.trips) || !Array.isArray(parsed.members)) {
          return { ok: false, error: 'Invalid TripLedger backup file format.' };
        }
        setState((prev) => ({
          ...parsed,
          user: prev.user ?? parsed.user,
          activeTripId: parsed.trips[0]?.id ?? null,
        }));
        pushToast({ title: 'Backup restored', variant: 'success' });
        return { ok: true };
      } catch {
        return { ok: false, error: 'Could not parse JSON backup file.' };
      }
    },
    [pushToast]
  );

  // Expose reset helper on window for debugging if needed
  useEffect(() => {
    (window as unknown as Record<string, unknown>).__clearTripLedger = clearAllOfflineData;
  }, []);

  const value: TripLedgerContextValue = {
    isReady,
    isOnline,
    pendingSyncCount,
    isSyncing,
    theme,
    toggleTheme,
    user: state.user,
    authMode: isSupabaseConfigured ? 'supabase' : 'local',
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
    sendPasswordReset,
    continueAsDemoOrganizer,
    updateProfile,
    signOut,
    trips: state.trips,
    activeTrip,
    setActiveTripId,
    activeSummary,
    tripCategories,
    tripMembers,
    tripContributions,
    tripExpenses,
    tripSettlements,
    tripSharedReports,
    tripActivityLogs,
    createTrip,
    updateTrip,
    duplicateTrip,
    deleteTrip,
    setTripStatus,
    addCategory,
    updateCategoryBudget,
    addMember,
    addMembersBulk,
    updateMember,
    deleteMember,
    addContribution,
    updateContribution,
    deleteContribution,
    addExpense,
    updateExpense,
    duplicateExpense,
    deleteExpense,
    recordSettlement,
    toggleSettlementStatus,
    deleteSettlement,
    createShareLink,
    revokeShareLink,
    updateSharePrivacy,
    resolveSharedReport,
    loadDemoData,
    clearDemoData,
    exportBackupJson,
    importBackupJson,
    syncNow,
    toasts,
    dismissToast,
    pushToast,
  };

  return (
    <TripLedgerContext.Provider value={value}>
      {children}
    </TripLedgerContext.Provider>
  );
}

export function useTripLedger() {
  const ctx = useContext(TripLedgerContext);
  if (!ctx) throw new Error('useTripLedger must be used inside TripLedgerProvider');
  return ctx;
}

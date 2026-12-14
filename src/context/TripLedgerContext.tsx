import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_CATEGORIES } from '@/lib/constants';
import { calculateTripFinancials, buildEqualSplits, getMemberExpenseUsageCount } from '@/lib/calculations';
import {
  clearAllOfflineData,
  createEmptyUserData,
  enqueueSyncItem,
  getPendingSyncItems,
  loadLocalSessionUser,
  loadUserScopedData,
  purgeLegacyGlobalState,
  removeSyncItem,
  sanitizeUserScopedData,
  saveLocalSessionUser,
  saveUserScopedData,
  type OfflineSyncItem,
  type UserScopedData,
} from '@/lib/offlineDb';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { fetchUserDataFromSupabase } from '@/lib/supabaseSync';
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

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  variant?: 'default' | 'success' | 'error';
  durationMs?: number;
  undoAction?: () => void;
}

export type SessionKind = 'signed_out' | 'authenticated';

interface TripLedgerContextValue {
  isReady: boolean;
  isOnline: boolean;
  pendingSyncCount: number;
  isSyncing: boolean;
  theme: 'light' | 'dark';
  toggleTheme: () => void;

  // Auth
  user: UserProfile | null;
  sessionKind: SessionKind;
  authMode: 'supabase' | 'local';
  signInWithEmail: (email: string, password: string) => Promise<{ error?: string }>;
  signUpWithEmail: (email: string, password: string, fullName: string) => Promise<{ error?: string }>;
  signInWithGoogle: () => Promise<{ error?: string }>;
  sendPasswordReset: (email: string) => Promise<{ error?: string }>;
  updateProfile: (updates: Partial<Pick<UserProfile, 'fullName' | 'defaultCurrency'>>) => Promise<void>;
  signOut: () => Promise<void>;

  // Data (strictly scoped to current user)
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

  // Actions - Members & Member Fund
  addMember: (tripId: string, input: Omit<Member, 'id' | 'tripId' | 'createdAt'>) => Member;
  updateMember: (memberId: string, updates: Partial<Member>) => void;
  updateMemberFund: (memberId: string, fundMinor: number) => void;
  deleteMember: (memberId: string) => { ok: boolean; error?: string };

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

  // Backup
  exportBackupJson: () => string;
  importBackupJson: (jsonStr: string) => { ok: boolean; error?: string };
  syncNow: () => Promise<void>;

  // Toasts
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
}

const TripLedgerContext = createContext<TripLedgerContextValue | null>(null);

function mapSupabaseUser(u: {
  id: string;
  email?: string;
  user_metadata?: Record<string, unknown>;
  created_at: string;
}): UserProfile {
  return {
    id: u.id,
    email: u.email ?? '',
    fullName:
      (u.user_metadata?.full_name as string) ||
      (u.user_metadata?.name as string) ||
      u.email?.split('@')[0] ||
      'Organizer',
    avatarUrl: u.user_metadata?.avatar_url as string | undefined,
    defaultCurrency: 'INR',
    createdAt: u.created_at,
  };
}

function safeGetLocalStorage(key: string): string | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function safeSetLocalStorage(key: string, value: string): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // Ignore storage access errors in strict iOS WebViews / Private Browsing
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch(() => {
        clearTimeout(timer);
        resolve(fallback);
      });
  });
}

export function TripLedgerProvider({ children }: { children: React.ReactNode }) {
  const [sessionKind, setSessionKind] = useState<SessionKind>('signed_out');
  const [user, setUser] = useState<UserProfile | null>(null);
  const [data, setData] = useState<UserScopedData>(createEmptyUserData);
  const [isReady, setIsReady] = useState(false);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window === 'undefined') return 'light';
    if (safeGetLocalStorage('triple_ledger_theme_manual') === 'true') {
      const saved = safeGetLocalStorage('triple_ledger_theme');
      if (saved === 'dark' || saved === 'light') return saved;
    }
    return 'light';
  });

  const recentSubmissionRef = useRef<{ signature: string; timestamp: number } | null>(null);

  const pushToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = generateId('toast');
    const duration = toast.durationMs ?? 5500;
    setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, duration);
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
    safeSetLocalStorage('triple_ledger_theme', theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    safeSetLocalStorage('triple_ledger_theme_manual', 'true');
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  /**
   * Hydrates strictly the given real user's data after clearing any stale/previous state.
   */
  const hydrateAuthenticatedUser = useCallback(async (profile: UserProfile) => {
    if (!profile.id) return;

    // 1. Immediately clear any previous user's in-memory data
    setSessionKind('authenticated');
    setUser(profile);
    setData(createEmptyUserData());

    // 2. Load this user's own namespaced offline state
    const localData = await withTimeout(
      loadUserScopedData(profile.id),
      2000,
      createEmptyUserData()
    );
    setData(localData);

    const queue = await withTimeout(getPendingSyncItems(profile.id), 1500, []);
    setPendingSyncCount(queue.length);

    // 3. If Supabase is configured, fetch authoritative trips owned by this user
    if (isSupabaseConfigured && supabase) {
      try {
        const remoteData = await withTimeout(fetchUserDataFromSupabase(profile.id), 5000, null);
        if (remoteData) {
          const mergedActive =
            localData.activeTripId && remoteData.trips.some((t) => t.id === localData.activeTripId)
              ? localData.activeTripId
              : remoteData.activeTripId;
          setData({
            ...remoteData,
            activeTripId: mergedActive,
          });
        }
      } catch {
        // Keep local offline state when network or remote fetch fails
      }
    }
  }, []);

  const clearSignedOutState = useCallback(() => {
    setSessionKind('signed_out');
    setUser(null);
    setData(createEmptyUserData());
    setPendingSyncCount(0);
    saveLocalSessionUser(null);
  }, []);

  // Initial load: purge legacy unscoped storage, then restore active user session
  useEffect(() => {
    let mounted = true;
    const failSafeTimer = setTimeout(() => {
      if (mounted) setIsReady(true);
    }, 3500);

    (async () => {
      try {
        await withTimeout(purgeLegacyGlobalState(), 1500, undefined);
        if (!mounted) return;

        if (isSupabaseConfigured && supabase) {
          const sessionRes = await withTimeout(
            supabase.auth.getSession(),
            2500,
            { data: { session: null }, error: null }
          );
          if (sessionRes.data.session?.user && mounted) {
            await hydrateAuthenticatedUser(mapSupabaseUser(sessionRes.data.session.user));
          } else if (mounted) {
            clearSignedOutState();
          }
        } else {
          const localUser = loadLocalSessionUser();
          if (localUser && mounted) {
            await hydrateAuthenticatedUser(localUser);
          } else if (mounted) {
            clearSignedOutState();
          }
        }
      } catch {
        if (mounted) clearSignedOutState();
      } finally {
        clearTimeout(failSafeTimer);
        if (mounted) setIsReady(true);
      }
    })();

    let unsubscribe: (() => void) | undefined;
    if (isSupabaseConfigured && supabase) {
      try {
        const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
          if (!mounted) return;
          if (event === 'SIGNED_OUT' || !session?.user) {
            clearSignedOutState();
            return;
          }
          if (event === 'SIGNED_IN' || event === 'USER_UPDATED' || event === 'INITIAL_SESSION') {
            void hydrateAuthenticatedUser(mapSupabaseUser(session.user));
          }
        });
        unsubscribe = () => listener.subscription.unsubscribe();
      } catch {
        // Ignore listener failure in locked-down iOS WebViews
      }
    }

    return () => {
      mounted = false;
      clearTimeout(failSafeTimer);
      unsubscribe?.();
    };
  }, [clearSignedOutState, hydrateAuthenticatedUser]);

  // Persist authenticated users' data into their own user-namespaced storage
  useEffect(() => {
    if (!isReady) return;
    if (sessionKind !== 'authenticated' || !user) return;
    void saveUserScopedData(user.id, {
      ...data,
      lastUpdatedAt: new Date().toISOString(),
    });
  }, [data, isReady, sessionKind, user]);

  const syncNow = useCallback(async () => {
    if (!navigator.onLine || sessionKind !== 'authenticated' || !user) {
      return;
    }
    const queue = await getPendingSyncItems(user.id);
    if (queue.length === 0) return;

    setIsSyncing(true);
    try {
      for (const item of queue) {
        if (isSupabaseConfigured && supabase) {
          try {
            if (item.entityType === 'trip' && item.operation === 'upsert') {
              const t = item.payload as Trip;
              await supabase.from('trips').upsert({
                id: t.id,
                organizer_id: user.id,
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
            } else if (item.entityType === 'member' && item.operation === 'upsert') {
              const m = item.payload as Member;
              const baseRow = {
                id: m.id,
                trip_id: m.tripId,
                full_name: m.fullName,
                phone: m.phone ?? null,
                expected_contribution_minor: m.expectedContributionMinor,
                fund_minor: m.fundMinor ?? 0,
                pay_mode: m.payMode ?? 'cash',
                notes: m.notes ?? null,
              };
              const { error: upsertErr } = await supabase.from('members').upsert(baseRow);
              if (upsertErr) {
                // Fallback if remote schema has not yet run 003_member_pay_mode.sql
                const { pay_mode: _ignored, ...withoutPayMode } = baseRow;
                await supabase.from('members').upsert(withoutPayMode);
              }
            } else if (item.entityType === 'member' && item.operation === 'delete') {
              const payload = item.payload as { id?: string };
              if (payload?.id) {
                await supabase.from('members').delete().eq('id', payload.id);
              }
            } else if (item.entityType === 'contribution' && item.operation === 'upsert') {
              const c = item.payload as Contribution;
              await supabase.from('contributions').upsert({
                id: c.id,
                trip_id: c.tripId,
                member_id: c.memberId,
                amount_minor: c.amountMinor,
                payment_date: c.paymentDate,
                payment_method: c.paymentMethod,
                transaction_ref: c.transactionRef ?? null,
                notes: c.notes ?? null,
                screenshot_url: c.screenshotUrl ?? null,
              });
            } else if (item.entityType === 'expense' && item.operation === 'upsert') {
              const e = item.payload as Expense;
              await supabase.from('expenses').upsert({
                id: e.id,
                trip_id: e.tripId,
                title: e.title,
                amount_minor: e.amountMinor,
                category_id: e.categoryId,
                category_name: e.categoryName,
                date_time: e.dateTime,
                payment_method: e.paymentMethod,
                payment_source: e.paymentSource,
                paid_by_member_id: e.paidByMemberId ?? null,
                notes: e.notes ?? null,
                receipt_url: e.receiptUrl ?? null,
                split_type: e.splitType,
              });
            }
          } catch {
            continue;
          }
        }
        await removeSyncItem(item.id);
      }

      const remaining = await getPendingSyncItems(user.id);
      setPendingSyncCount(remaining.length);
      setData((prev) => ({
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
  }, [pushToast, sessionKind, user]);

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
      entityType: OfflineSyncItem['entityType'],
      operation: 'upsert' | 'delete',
      payload: unknown
    ) => {
      if (sessionKind !== 'authenticated' || !user) return;
      if (!navigator.onLine || (isSupabaseConfigured && supabase)) {
        await enqueueSyncItem({
          id: generateId('sync'),
          userId: user.id,
          entityType,
          operation,
          payload,
          createdAt: new Date().toISOString(),
        });
        const queue = await getPendingSyncItems(user.id);
        setPendingSyncCount(queue.length);
      }
    },
    [sessionKind, user]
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
      actorName: user?.fullName ?? 'Organizer',
      action,
      entityType,
      summary,
      createdAt: new Date().toISOString(),
    }),
    [user?.fullName]
  );

  const signInWithEmail = useCallback(
    async (email: string, password: string): Promise<{ error?: string }> => {
      const normalizedEmail = email.trim().toLowerCase();
      if (!normalizedEmail || !password) {
        return { error: 'Please enter both email and password.' };
      }

      if (isSupabaseConfigured && supabase) {
        const { data: authRes, error } = await supabase.auth.signInWithPassword({
          email: normalizedEmail,
          password,
        });
        if (error) return { error: error.message };
        if (authRes.user) {
          await hydrateAuthenticatedUser(mapSupabaseUser(authRes.user));
        }
        return {};
      }

      // Local isolated account (per-email userId, starts empty)
      const hash = await sha256Hex(normalizedEmail);
      const profile: UserProfile = {
        id: `local-${hash.slice(0, 16)}`,
        email: normalizedEmail,
        fullName: normalizedEmail
          .split('@')[0]
          .replace(/[._]/g, ' ')
          .replace(/\b\w/g, (c) => c.toUpperCase()),
        defaultCurrency: 'INR',
        createdAt: new Date().toISOString(),
      };
      saveLocalSessionUser(profile);
      await hydrateAuthenticatedUser(profile);
      return {};
    },
    [hydrateAuthenticatedUser]
  );

  const signUpWithEmail = useCallback(
    async (email: string, password: string, fullName: string): Promise<{ error?: string }> => {
      const normalizedEmail = email.trim().toLowerCase();
      if (!normalizedEmail || password.length < 6 || !fullName.trim()) {
        return { error: 'Enter your name, valid email, and a password of at least 6 characters.' };
      }
      if (isSupabaseConfigured && supabase) {
        const { data: authRes, error } = await supabase.auth.signUp({
          email: normalizedEmail,
          password,
          options: { data: { full_name: fullName.trim() } },
        });
        if (error) return { error: error.message };
        if (authRes.user) {
          await hydrateAuthenticatedUser({
            ...mapSupabaseUser(authRes.user),
            fullName: fullName.trim(),
          });
        }
        return {};
      }

      const hash = await sha256Hex(normalizedEmail);
      const profile: UserProfile = {
        id: `local-${hash.slice(0, 16)}`,
        email: normalizedEmail,
        fullName: fullName.trim(),
        defaultCurrency: 'INR',
        createdAt: new Date().toISOString(),
      };
      saveLocalSessionUser(profile);
      await hydrateAuthenticatedUser(profile);
      return {};
    },
    [hydrateAuthenticatedUser]
  );

  const signInWithGoogle = useCallback(async (): Promise<{ error?: string }> => {
    if (isSupabaseConfigured && supabase) {
      clearSignedOutState();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin },
      });
      if (error) return { error: error.message };
      return {};
    }

    return {
      error:
        'Google sign-in is not configured on this deployment (missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY). Use Email sign-in instead.',
    };
  }, [clearSignedOutState]);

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
      if (!user) return;
      const updated = { ...user, ...updates };
      setUser(updated);
      if (!isSupabaseConfigured && sessionKind === 'authenticated') {
        saveLocalSessionUser(updated);
      }
      if (isSupabaseConfigured && supabase && sessionKind === 'authenticated') {
        await supabase
          .from('users')
          .update({
            full_name: updated.fullName,
            default_currency: updated.defaultCurrency,
          })
          .eq('id', user.id);
      }
      pushToast({ title: 'Profile updated', variant: 'success' });
    },
    [pushToast, sessionKind, user]
  );

  const signOut = useCallback(async () => {
    if (sessionKind === 'authenticated' && isSupabaseConfigured && supabase) {
      await supabase.auth.signOut();
    }
    clearSignedOutState();
  }, [clearSignedOutState, sessionKind]);

  // Strict per-user filtering on derived trips & activeTrip
  const userTrips = useMemo(() => {
    if (!user) return [];
    return data.trips.filter((t) => t.organizerId === user.id);
  }, [data.trips, user]);

  const activeTrip = useMemo(() => {
    if (!userTrips.length) return null;
    return (
      userTrips.find((t) => t.id === data.activeTripId) ??
      userTrips.find((t) => !t.archived) ??
      userTrips[0]
    );
  }, [userTrips, data.activeTripId]);

  const activeTripId = activeTrip?.id ?? null;

  const tripCategories = useMemo(
    () => data.categories.filter((c) => c.tripId === activeTripId),
    [data.categories, activeTripId]
  );
  const tripMembers = useMemo(
    () => data.members.filter((m) => m.tripId === activeTripId),
    [data.members, activeTripId]
  );
  const tripContributions = useMemo(
    () => data.contributions.filter((c) => c.tripId === activeTripId),
    [data.contributions, activeTripId]
  );
  const tripExpenses = useMemo(
    () => data.expenses.filter((e) => e.tripId === activeTripId),
    [data.expenses, activeTripId]
  );
  const tripSettlements = useMemo(
    () => data.settlements.filter((s) => s.tripId === activeTripId),
    [data.settlements, activeTripId]
  );
  const tripSharedReports = useMemo(
    () => data.sharedReports.filter((r) => r.tripId === activeTripId),
    [data.sharedReports, activeTripId]
  );
  const tripActivityLogs = useMemo(
    () =>
      data.activityLogs
        .filter((l) => l.tripId === activeTripId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [data.activityLogs, activeTripId]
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

  const setActiveTripId = useCallback(
    (id: string) => {
      if (!userTrips.some((t) => t.id === id)) return;
      setData((prev) => ({ ...prev, activeTripId: id }));
    },
    [userTrips]
  );

  // Trip CRUD
  const createTrip = useCallback(
    (input: Omit<Trip, 'id' | 'organizerId' | 'createdAt' | 'updatedAt' | 'archived' | 'readOnly'>): Trip => {
      const now = new Date().toISOString();
      const tripId = generateId('trip');
      if (!user) throw new Error('Must be signed in to create a trip.');
      const newTrip: Trip = {
        ...input,
        id: tripId,
        organizerId: user.id,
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

      setData((prev) => ({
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
    [appendLog, pushToast, queueMutation, user?.id]
  );

  const updateTrip = useCallback((tripId: string, updates: Partial<Trip>) => {
    setData((prev) => ({
      ...prev,
      trips: prev.trips.map((t) =>
        t.id === tripId ? { ...t, ...updates, updatedAt: new Date().toISOString() } : t
      ),
    }));
  }, []);

  const setTripStatus = useCallback(
    (tripId: string, status: TripStatus) => {
      const readOnly = status === 'completed';
      const log = appendLog(
        tripId,
        'trip',
        'status_changed',
        status === 'completed' ? 'Marked trip as completed (read-only mode)' : `Reopened trip as ${status}`
      );
      setData((prev) => ({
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
      const src = userTrips.find((t) => t.id === tripId);
      if (!src) return null;
      const now = new Date().toISOString();
      const newTripId = generateId('trip');
      const copyTrip: Trip = {
        ...src,
        id: newTripId,
        organizerId: user?.id ?? src.organizerId,
        name: `${src.name} (Copy)`,
        status: 'upcoming',
        archived: false,
        readOnly: false,
        createdAt: now,
        updatedAt: now,
      };
      const copyCats = data.categories
        .filter((c) => c.tripId === tripId)
        .map((c) => ({ ...c, id: generateId('cat'), tripId: newTripId }));
      const copyMembers = data.members
        .filter((m) => m.tripId === tripId)
        .map((m) => ({ ...m, id: generateId('mem'), tripId: newTripId, createdAt: now }));

      setData((prev) => ({
        ...prev,
        trips: [copyTrip, ...prev.trips],
        categories: [...prev.categories, ...copyCats],
        members: [...prev.members, ...copyMembers],
        activeTripId: newTripId,
      }));
      pushToast({ title: 'Trip duplicated', description: copyTrip.name, variant: 'success' });
      return copyTrip;
    },
    [data.categories, data.members, pushToast, user?.id, userTrips]
  );

  const deleteTrip = useCallback(
    (tripId: string) => {
      setData((prev) => {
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
      setData((prev) => ({ ...prev, categories: [...prev.categories, cat] }));
      return cat;
    },
    []
  );

  const updateCategoryBudget = useCallback((categoryId: string, budgetMinor: number) => {
    setData((prev) => ({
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
        fundMinor: Math.max(0, Math.round(input.fundMinor ?? 0)),
        payMode: input.payMode ?? 'cash',
        id: generateId('mem'),
        tripId,
        createdAt: new Date().toISOString(),
      };
      const log = appendLog(tripId, 'member', 'added', `Added member ${member.fullName}`);
      setData((prev) => ({
        ...prev,
        members: [...prev.members, member],
        activityLogs: [log, ...prev.activityLogs],
      }));
      void queueMutation('member', 'upsert', member);
      return member;
    },
    [appendLog, queueMutation]
  );

  const updateMember = useCallback(
    (memberId: string, updates: Partial<Member>) => {
      const existing = data.members.find((m) => m.id === memberId);
      if (!existing) return;
      const updatedMember: Member = { ...existing, ...updates };
      setData((prev) => ({
        ...prev,
        members: prev.members.map((m) => (m.id === memberId ? { ...m, ...updates } : m)),
      }));
      void queueMutation('member', 'upsert', updatedMember);
    },
    [data.members, queueMutation]
  );

  const updateMemberFund = useCallback(
    (memberId: string, fundMinor: number) => {
      const sanitized = Math.max(0, Math.round(fundMinor));
      const existing = data.members.find((m) => m.id === memberId);
      if (!existing) return;
      const updatedMember: Member = { ...existing, fundMinor: sanitized };
      setData((prev) => ({
        ...prev,
        members: prev.members.map((m) =>
          m.id === memberId ? { ...m, fundMinor: sanitized } : m
        ),
      }));
      void queueMutation('member', 'upsert', updatedMember);
    },
    [data.members, queueMutation]
  );

  const deleteMember = useCallback(
    (memberId: string): { ok: boolean; error?: string } => {
      const removedIndex = data.members.findIndex((m) => m.id === memberId);
      if (removedIndex === -1) return { ok: false, error: 'Member not found.' };
      const removedMember = data.members[removedIndex];

      const tripExpensesList = data.expenses.filter((e) => e.tripId === removedMember.tripId);
      const expenseUsageCount = getMemberExpenseUsageCount(memberId, tripExpensesList);

      if (expenseUsageCount > 0) {
        return {
          ok: false,
          error: `${removedMember.fullName} is used in ${expenseUsageCount} ${
            expenseUsageCount === 1 ? 'expense' : 'expenses'
          }`,
        };
      }

      const settlementUsageCount = data.settlements.filter(
        (s) => s.tripId === removedMember.tripId && s.memberId === memberId
      ).length;
      if (settlementUsageCount > 0) {
        return {
          ok: false,
          error: `${removedMember.fullName} is used in ${settlementUsageCount} ${
            settlementUsageCount === 1 ? 'settlement' : 'settlements'
          }`,
        };
      }

      const removedContributions = data.contributions.filter((c) => c.memberId === memberId);
      const log = appendLog(
        removedMember.tripId,
        'member',
        'deleted',
        `Deleted member ${removedMember.fullName}`
      );

      setData((prev) => ({
        ...prev,
        members: prev.members.filter((m) => m.id !== memberId),
        contributions: prev.contributions.filter((c) => c.memberId !== memberId),
        activityLogs: [log, ...prev.activityLogs],
      }));
      void queueMutation('member', 'delete', {
        id: removedMember.id,
        tripId: removedMember.tripId,
      });

      pushToast({
        title: 'Member deleted',
        description: `${removedMember.fullName} removed from trip.`,
        durationMs: 6000,
        undoAction: () => {
          setData((prev) => {
            if (prev.members.some((m) => m.id === removedMember.id)) return prev;
            const restoredMembers = [...prev.members];
            const insertAt = Math.min(removedIndex, restoredMembers.length);
            restoredMembers.splice(insertAt, 0, removedMember);
            return {
              ...prev,
              members: restoredMembers,
              contributions: [...prev.contributions, ...removedContributions],
            };
          });
          void queueMutation('member', 'upsert', removedMember);
        },
      });

      return { ok: true };
    },
    [appendLog, data.contributions, data.expenses, data.members, data.settlements, pushToast, queueMutation]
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
        syncStatus: navigator.onLine ? 'synced' : 'pending',
      };
      const memberName = data.members.find((m) => m.id === input.memberId)?.fullName ?? 'Member';
      const log = appendLog(
        input.tripId,
        'contribution',
        'added',
        `Recorded contribution from ${memberName}`
      );
      setData((prev) => ({
        ...prev,
        contributions: [record, ...prev.contributions],
        activityLogs: [log, ...prev.activityLogs],
      }));
      void queueMutation('contribution', 'upsert', record);
      pushToast({
        title: 'Contribution recorded',
        description: `Payment from ${memberName} saved${!navigator.onLine ? ' (queued offline)' : ''}.`,
        variant: 'success',
      });
      return { ok: true };
    },
    [appendLog, data.members, pushToast, queueMutation]
  );

  const updateContribution = useCallback((id: string, updates: Partial<Contribution>) => {
    setData((prev) => ({
      ...prev,
      contributions: prev.contributions.map((c) => (c.id === id ? { ...c, ...updates } : c)),
    }));
  }, []);

  const deleteContribution = useCallback(
    (id: string) => {
      const removed = data.contributions.find((c) => c.id === id);
      if (!removed) return;
      setData((prev) => ({
        ...prev,
        contributions: prev.contributions.filter((c) => c.id !== id),
      }));
      pushToast({
        title: 'Contribution deleted',
        undoAction: () => {
          setData((prev) => ({
            ...prev,
            contributions: [removed, ...prev.contributions],
          }));
        },
      });
    },
    [data.contributions, pushToast]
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
              data.members.filter((m) => m.tripId === input.tripId).map((m) => m.id)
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
      setData((prev) => ({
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
    [appendLog, data.members, pushToast, queueMutation]
  );

  const updateExpense = useCallback((id: string, updates: Partial<Expense>) => {
    setData((prev) => ({
      ...prev,
      expenses: prev.expenses.map((e) =>
        e.id === id ? { ...e, ...updates, updatedAt: new Date().toISOString() } : e
      ),
    }));
  }, []);

  const duplicateExpense = useCallback(
    (id: string) => {
      const src = data.expenses.find((e) => e.id === id);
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
      setData((prev) => ({ ...prev, expenses: [copy, ...prev.expenses] }));
      pushToast({ title: 'Expense duplicated', variant: 'success' });
    },
    [data.expenses, pushToast]
  );

  const deleteExpense = useCallback(
    (id: string) => {
      const removed = data.expenses.find((e) => e.id === id);
      if (!removed) return;
      setData((prev) => ({
        ...prev,
        expenses: prev.expenses.filter((e) => e.id !== id),
      }));
      pushToast({
        title: `Deleted "${removed.title}"`,
        undoAction: () => {
          setData((prev) => ({
            ...prev,
            expenses: [removed, ...prev.expenses],
          }));
        },
      });
    },
    [data.expenses, pushToast]
  );

  // Settlements
  const recordSettlement = useCallback(
    (input: Omit<SettlementRecord, 'id' | 'createdAt'>) => {
      const record: SettlementRecord = {
        ...input,
        id: generateId('stl'),
        createdAt: new Date().toISOString(),
      };
      const memberName = data.members.find((m) => m.id === input.memberId)?.fullName ?? 'Member';
      const log = appendLog(
        input.tripId,
        'settlement',
        'recorded',
        `Marked ${input.kind.replace('_', ' ')} for ${memberName} as ${input.status}`
      );
      setData((prev) => ({
        ...prev,
        settlements: [record, ...prev.settlements],
        activityLogs: [log, ...prev.activityLogs],
      }));
      pushToast({ title: 'Settlement updated', variant: 'success' });
    },
    [appendLog, data.members, pushToast]
  );

  const toggleSettlementStatus = useCallback((settlementId: string) => {
    setData((prev) => ({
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
    setData((prev) => ({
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
      setData((prev) => ({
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
      setData((prev) => ({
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
      setData((prev) => ({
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
      const localShare = data.sharedReports.find(
        (r) => r.shareToken === token && !r.isRevoked
      );
      if (localShare) {
        if (localShare.passwordHash) {
          const inputHash = password ? await sha256Hex(password) : '';
          if (inputHash !== localShare.passwordHash) {
            return { status: 'password_required' as const };
          }
        }
        const trip = data.trips.find((t) => t.id === localShare.tripId);
        if (!trip) return { status: 'not_found' as const };
        const categories = data.categories.filter((c) => c.tripId === trip.id);
        const members = data.members
          .filter((m) => m.tripId === trip.id)
          .map((m) => ({
            ...m,
            phone: localShare.includePhoneNumbers ? m.phone : undefined,
          }));
        const contributions = data.contributions
          .filter((c) => c.tripId === trip.id)
          .map((c) => ({
            ...c,
            screenshotUrl: localShare.includeScreenshots ? c.screenshotUrl : undefined,
          }));
        const expenses = data.expenses
          .filter((e) => e.tripId === trip.id)
          .map((e) => ({
            ...e,
            receiptUrl: localShare.includeScreenshots ? e.receiptUrl : undefined,
          }));
        const settlements = data.settlements.filter((s) => s.tripId === trip.id);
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

      if (isSupabaseConfigured && supabase) {
        const pwHash = password ? await sha256Hex(password) : null;
        const { data: rpcData, error } = await supabase.rpc('get_shared_trip_report', {
          p_token: token,
          p_password_hash: pwHash,
        });
        if (!error && rpcData) {
          if (rpcData.error === 'password_required') return { status: 'password_required' as const };
          if (rpcData.error === 'not_found') return { status: 'not_found' as const };
          const t = rpcData.trip;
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
          const categories: Category[] = (rpcData.categories || []).map((c: Record<string, unknown>) => ({
            id: String(c.id),
            tripId: String(c.trip_id),
            name: String(c.name),
            budgetMinor: Number(c.budget_minor),
            isCustom: Boolean(c.is_custom),
            color: String(c.color),
          }));
          const members: Member[] = (rpcData.members || []).map((m: Record<string, unknown>) => {
            const rawPayMode = typeof m.pay_mode === 'string' ? m.pay_mode.toLowerCase() : '';
            const payMode: Member['payMode'] =
              rawPayMode === 'gpay' || rawPayMode === 'upi' ? 'gpay' : 'cash';
            return {
              id: String(m.id),
              tripId: String(m.trip_id),
              fullName: String(m.full_name),
              phone: m.phone ? String(m.phone) : undefined,
              expectedContributionMinor: Number(m.expected_contribution_minor),
              fundMinor: m.fund_minor != null ? Number(m.fund_minor) : undefined,
              payMode,
              notes: m.notes ? String(m.notes) : undefined,
              createdAt: String(m.created_at),
            };
          });
          const contributions: Contribution[] = (rpcData.contributions || []).map((c: Record<string, unknown>) => ({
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
          const expenses: Expense[] = (rpcData.expenses || []).map((e: Record<string, unknown>) => ({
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
          const settlements: SettlementRecord[] = (rpcData.settlements || []).map((s: Record<string, unknown>) => ({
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
                includePhoneNumbers: Boolean(rpcData.share?.includePhoneNumbers),
                includeScreenshots: Boolean(rpcData.share?.includeScreenshots),
                createdAt: String(rpcData.share?.createdAt ?? trip.createdAt),
              },
              summary,
            },
          };
        }
      }

      return { status: 'not_found' as const };
    },
    [data]
  );

  // Backup (user-scoped!)
  const exportBackupJson = useCallback(() => {
    return JSON.stringify({ user, ...data }, null, 2);
  }, [data, user]);

  const importBackupJson = useCallback(
    (jsonStr: string) => {
      if (!user || sessionKind !== 'authenticated') {
        return { ok: false, error: 'Sign in to an account before restoring a backup.' };
      }
      try {
        const parsed = JSON.parse(jsonStr) as Partial<UserScopedData>;
        if (!parsed || !Array.isArray(parsed.trips) || !Array.isArray(parsed.members)) {
          return { ok: false, error: 'Invalid TripLedger backup file format.' };
        }
        // Re-assign organizerId of imported trips to the currently signed-in user
        const normalized = sanitizeUserScopedData(
          {
            ...parsed,
            trips: parsed.trips.map((t) => ({ ...t, organizerId: user.id })),
          },
          user.id
        );
        setData(normalized);
        pushToast({ title: 'Backup restored', variant: 'success' });
        return { ok: true };
      } catch {
        return { ok: false, error: 'Could not parse JSON backup file.' };
      }
    },
    [pushToast, sessionKind, user]
  );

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
    user,
    sessionKind,
    authMode: isSupabaseConfigured ? 'supabase' : 'local',
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
    sendPasswordReset,
    updateProfile,
    signOut,
    trips: userTrips,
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
    updateMember,
    updateMemberFund,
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

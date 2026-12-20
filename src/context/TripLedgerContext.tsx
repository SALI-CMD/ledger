import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_CATEGORIES } from '@/lib/constants';
import {
  buildEqualSplits,
  calculateTripFinancials,
  getMemberExplicitExpenseUsageCount,
  isSharedEqualExpense,
  resolveTripRole,
} from '@/lib/calculations';
import {
  buildMigrationQueueForUnsyncedLocalData,
  clearAllOfflineData,
  createEmptyUserData,
  enqueueSyncItem,
  forgetSyncedTripId,
  getPendingSyncItems,
  getSyncEntityId,
  loadLocalSessionUser,
  loadUserScopedData,
  markTripsSynced,
  mergeRemoteAndLocalData,
  purgeLegacyGlobalState,
  removeSyncItem,
  sanitizeUserScopedData,
  saveLocalSessionUser,
  savePreSyncBackup,
  saveUserScopedData,
  updateSyncItemError,
  type OfflineSyncItem,
  type UserScopedData,
} from '@/lib/offlineDb';
import {
  getRememberMePreference,
  hasStoredSupabaseSession,
  isSupabaseConfigured,
  setRememberMePreference,
  supabase,
} from '@/lib/supabase';
import { fetchUserDataWithStatus } from '@/lib/supabaseSync';
import {
  deriveTripStatusFromDates,
  extractInviteTokenOrCode,
  generateId,
  generateTripInviteToken,
  getPublicAppOrigin,
  sha256Hex,
} from '@/lib/utils';
import type {
  ActivityLog,
  Category,
  Contribution,
  Expense,
  InvitationPreview,
  Member,
  PendingTripInvite,
  RegisteredUserMatch,
  SettlementRecord,
  SharedReport,
  Trip,
  TripFinancialSummary,
  TripInvitation,
  TripRole,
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
  isCloudSynced: boolean;
  isOnline: boolean;
  pendingSyncCount: number;
  failedSyncCount: number;
  lastSyncError: string | null;
  lastSyncedAt: string | null;
  isSyncing: boolean;
  theme: 'light' | 'dark';
  toggleTheme: () => void;

  // Auth
  user: UserProfile | null;
  sessionKind: SessionKind;
  authError: string | null;
  isPasswordRecovery: boolean;
  clearAuthError: () => void;
  signInWithEmail: (
    email: string,
    password: string,
    rememberMe?: boolean
  ) => Promise<{ error?: string; unverifiedEmail?: boolean }>;
  signInWithUserId: (
    userId: string,
    password: string,
    rememberMe?: boolean
  ) => Promise<{ error?: string }>;
  signUpWithEmail: (
    email: string,
    password: string,
    fullName?: string
  ) => Promise<{ error?: string; requiresEmailVerification?: boolean }>;
  signUpWithUserId: (
    userId: string,
    password: string
  ) => Promise<{ error?: string }>;
  completeSupabaseSession: (
    accessToken: string,
    refreshToken: string
  ) => Promise<{ error?: string }>;
  getSupabaseAccessToken: () => Promise<string | null>;
  markPhoneVerified: (
    phoneE164: string,
    method: 'whatsapp_inbound' | 'independent_sms'
  ) => Promise<void>;
  checkUsernameAvailable: (username: string) => Promise<{ available: boolean; error?: string }>;
  completeProfileSetup: (input: {
    fullName: string;
    username: string;
    avatarUrl: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  resendVerificationEmail: (email: string) => Promise<{ error?: string }>;
  sendPasswordReset: (email: string) => Promise<{ error?: string }>;
  completePasswordReset: (newPassword: string) => Promise<{ error?: string }>;
  cancelPasswordReset: () => Promise<void>;
  changePassword: (newPassword: string) => Promise<{ error?: string }>;
  updateProfile: (updates: Partial<Pick<UserProfile, 'fullName' | 'defaultCurrency'>>) => Promise<void>;
  signOut: () => Promise<void>;

  // Data (strictly scoped to current user)
  trips: Trip[];
  activeTrip: Trip | null;
  activeTripRole: TripRole;
  isActiveTripAdmin: boolean;
  getRoleForTrip: (tripId: string) => TripRole;
  canEditExpense: (expense: Expense) => boolean;
  setActiveTripId: (id: string) => void;
  activeSummary: TripFinancialSummary | null;
  tripCategories: Category[];
  tripMembers: Member[];
  tripContributions: Contribution[];
  tripExpenses: Expense[];
  tripSettlements: SettlementRecord[];
  tripSharedReports: SharedReport[];
  tripInvitations: TripInvitation[];
  tripActivityLogs: ActivityLog[];

  // Invitations & Multi-user joining
  pendingInviteToken: string | null;
  pendingInvitePreview: InvitationPreview | null;
  pendingTripInvites: PendingTripInvite[];
  refreshPendingTripInvites: () => Promise<void>;
  searchRegisteredUsers: (query: string, tripId?: string) => Promise<RegisteredUserMatch[]>;
  addRegisteredUserToTrip: (
    tripId: string,
    targetUserId: string
  ) => Promise<{ ok: boolean; status?: string; error?: string }>;
  inviteUserToTrip: (tripId: string, targetUserId: string) => Promise<{ ok: boolean; error?: string }>;
  respondToTripInvite: (
    requestId: string,
    accept: boolean
  ) => Promise<{ ok: boolean; status?: string; tripId?: string; error?: string }>;
  transferTripOwnership: (
    tripId: string,
    newLeadMemberId: string
  ) => Promise<{ ok: boolean; error?: string }>;
  dismissPendingInvite: () => void;
  previewTripInvitation: (tokenOrCode: string) => Promise<InvitationPreview>;
  acceptTripInvitation: (
    tokenOrCode: string,
    linkMemberId?: string,
    memberName?: string
  ) => Promise<{ ok: boolean; tripId?: string; status?: string; error?: string }>;
  createOrGetTripInvitation: (tripId: string) => TripInvitation | null;
  regenerateTripInvitation: (tripId: string) => TripInvitation | null;
  revokeTripInvitation: (invitationId: string) => void;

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
  phone?: string;
  phone_confirmed_at?: string;
  app_metadata?: Record<string, unknown>;
  user_metadata?: Record<string, unknown>;
  created_at: string;
}): UserProfile {
  const rawAvatar =
    (u.user_metadata?.avatar_url as string | undefined) ||
    (u.user_metadata?.picture as string | undefined);
  const profileCompleted = u.user_metadata?.profile_completed === false ? false : true;
  const username = (u.user_metadata?.username as string | undefined)?.trim() || undefined;
  const metaName =
    (u.user_metadata?.full_name as string | undefined)?.trim() ||
    (u.user_metadata?.name as string | undefined)?.trim() ||
    '';
  const fallbackEmailName = u.email ? u.email.split('@')[0] : 'Organizer';
  // Never trust user-editable user_metadata for phone verification
  const phoneVerified =
    u.app_metadata?.phone_verified === true || Boolean(u.phone_confirmed_at);
  const phoneVerificationMethod =
    (u.app_metadata?.phone_verification_method as string | undefined) || null;
  return {
    id: u.id,
    email: u.email ?? '',
    phone: u.phone || undefined,
    phoneVerified,
    phoneVerificationMethod,
    fullName: profileCompleted ? metaName || fallbackEmailName : metaName,
    username,
    avatarUrl: rawAvatar,
    defaultCurrency: 'INR',
    profileCompleted,
    createdAt: u.created_at,
  };
}

function consumeAuthUrlParams(): { error: string | null; isRecovery: boolean; isEmailVerified: boolean } {
  if (typeof window === 'undefined') {
    return { error: null, isRecovery: false, isEmailVerified: false };
  }
  try {
    const url = new URL(window.location.href);
    const searchErr = url.searchParams.get('error');
    const searchDesc = url.searchParams.get('error_description');
    const searchType = url.searchParams.get('type');

    const rawHash = url.hash.startsWith('#') ? url.hash.slice(1) : url.hash;
    const hashParams = new URLSearchParams(rawHash);
    const hashErr = hashParams.get('error');
    const hashDesc = hashParams.get('error_description');
    const hashType = hashParams.get('type');

    const authType = searchType || hashType;
    const isRecovery = authType === 'recovery';
    const isEmailVerified = authType === 'signup' || authType === 'email';

    const urlErr = searchErr || hashErr;
    const urlDesc = searchDesc || hashDesc;

    let changed = false;
    for (const key of ['error', 'error_code', 'error_description']) {
      if (url.searchParams.has(key)) {
        url.searchParams.delete(key);
        changed = true;
      }
      if (hashParams.has(key)) {
        hashParams.delete(key);
        changed = true;
      }
    }

    if (changed) {
      const nextHash = hashParams.toString();
      const nextSearch = url.searchParams.toString();
      const cleanUrl = `${url.pathname}${nextSearch ? `?${nextSearch}` : ''}${nextHash ? `#${nextHash}` : ''}`;
      window.history.replaceState({}, '', cleanUrl);
    }

    if (!urlErr) return { error: null, isRecovery, isEmailVerified };
    const message =
      urlDesc ||
      'Your verification or password reset link has expired or is invalid. Please request a new one.';
    return { error: message, isRecovery: false, isEmailVerified: false };
  } catch {
    return { error: null, isRecovery: false, isEmailVerified: false };
  }
}

function stripAuthCallbackCodeFromUrl(): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    const hasAuthParams =
      url.searchParams.has('code') ||
      url.searchParams.has('type') ||
      url.hash.includes('access_token=') ||
      url.hash.includes('refresh_token=');
    if (!hasAuthParams) return;
    url.searchParams.delete('code');
    url.searchParams.delete('state');
    url.searchParams.delete('type');
    const nextSearch = url.searchParams.toString();
    window.history.replaceState(
      {},
      '',
      `${url.pathname}${nextSearch ? `?${nextSearch}` : ''}`
    );
  } catch {
    // ignore URL cleanup error
  }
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

const PENDING_INVITE_KEY = 'triple_ledger_pending_invite';

function extractInviteCodeOrToken(rawInput: string): string {
  return extractInviteTokenOrCode(rawInput);
}

function readInviteTokenFromCurrentUrl(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const url = new URL(window.location.href);
    const pathMatch = url.pathname.match(/^\/join\/([^/?#]+)/i);
    if (pathMatch?.[1]) {
      return decodeURIComponent(pathMatch[1]).trim() || null;
    }
    const queryParam = (url.searchParams.get('invite') || url.searchParams.get('join') || '').trim();
    return queryParam || null;
  } catch {
    return null;
  }
}

function clearInviteUrlFromAddressBar(): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    let changed = false;
    let nextPathname = url.pathname;
    if (/^\/join(\/.*)?$/i.test(nextPathname)) {
      nextPathname = '/';
      changed = true;
    }
    if (url.searchParams.has('invite')) {
      url.searchParams.delete('invite');
      changed = true;
    }
    if (url.searchParams.has('join')) {
      url.searchParams.delete('join');
      changed = true;
    }
    if (changed) {
      const nextSearch = url.searchParams.toString();
      window.history.replaceState(
        {},
        '',
        `${nextPathname}${nextSearch ? `?${nextSearch}` : ''}${url.hash}`
      );
    }
  } catch {
    // ignore URL cleanup failure
  }
}

function readInitialInviteParam(): string | null {
  if (typeof window === 'undefined') return null;
  const fromUrl = readInviteTokenFromCurrentUrl();
  if (fromUrl) {
    // Preserve the /join/... URL in the address bar until authentication & join complete
    safeSetLocalStorage(PENDING_INVITE_KEY, fromUrl);
    return fromUrl;
  }
  return safeGetLocalStorage(PENDING_INVITE_KEY);
}

function generateJoinCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'TL-';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function TripLedgerProvider({ children }: { children: React.ReactNode }) {
  const [sessionKind, setSessionKind] = useState<SessionKind>('signed_out');
  const [user, setUser] = useState<UserProfile | null>(null);
  const [data, setData] = useState<UserScopedData>(createEmptyUserData);
  const [isReady, setIsReady] = useState(false);
  const [isCloudSynced, setIsCloudSynced] = useState(false);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const initialAuthUrl = useMemo(() => consumeAuthUrlParams(), []);
  const [pendingInviteToken, setPendingInviteToken] = useState<string | null>(() =>
    readInitialInviteParam()
  );
  const [pendingInvitePreview, setPendingInvitePreview] = useState<InvitationPreview | null>(null);
  const [pendingTripInvites, setPendingTripInvites] = useState<PendingTripInvite[]>([]);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [failedSyncCount, setFailedSyncCount] = useState(0);
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [authError, setAuthError] = useState<string | null>(initialAuthUrl.error);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState<boolean>(initialAuthUrl.isRecovery);
  const emailVerifiedNoticeShownRef = useRef(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window === 'undefined') return 'light';
    if (safeGetLocalStorage('triple_ledger_theme_manual') === 'true') {
      const saved = safeGetLocalStorage('triple_ledger_theme');
      if (saved === 'dark' || saved === 'light') return saved;
    }
    return 'light';
  });

  const dataRef = useRef(data);
  const userRef = useRef(user);
  const recentSubmissionRef = useRef<{ signature: string; timestamp: number } | null>(null);
  const syncInFlightRef = useRef(false);
  const autoSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hydratedUserIdRef = useRef<string | null>(null);
  const lastRemoteRefreshRef = useRef(0);
  const cloudHydrateInFlightRef = useRef<string | null>(null);
  const retryAttemptRef = useRef(0);
  const realtimeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refreshInvitesRef = useRef<(() => Promise<void>) | null>(null);

  useEffect(() => {
    dataRef.current = data;
  }, [data]);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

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

  const ENTITY_ORDER: Record<OfflineSyncItem['entityType'], number> = {
    trip: 1,
    category: 2,
    member: 3,
    contribution: 4,
    expense: 5,
    settlement: 6,
    share: 7,
    invitation: 8,
    activity: 9,
  };

  const flushSyncQueueForUser = useCallback(
    async (
      targetUserId: string,
      options?: { notify?: boolean; profile?: UserProfile; localSnapshot?: UserScopedData }
    ): Promise<{ syncedCount: number; failedCount: number; lastError: string | null }> => {
      if (
        !isSupabaseConfigured ||
        !supabase ||
        !targetUserId ||
        (typeof navigator !== 'undefined' && !navigator.onLine)
      ) {
        return { syncedCount: 0, failedCount: 0, lastError: null };
      }
      if (syncInFlightRef.current) {
        return { syncedCount: 0, failedCount: 0, lastError: null };
      }

      const rawQueue = await getPendingSyncItems(targetUserId);
      if (rawQueue.length === 0) {
        setPendingSyncCount(0);
        setFailedSyncCount(0);
        return { syncedCount: 0, failedCount: 0, lastError: null };
      }

      // Back up unsynchronized local data before attempting cloud migration/sync
      await savePreSyncBackup(
        targetUserId,
        options?.localSnapshot ?? dataRef.current,
        rawQueue
      );

      // Coalesce duplicate legacy queue entries per (entityType, entityId), keeping newest payload
      const latestByKey = new Map<string, OfflineSyncItem>();
      const supersededIdsByKey = new Map<string, string[]>();
      const unkeyedItems: OfflineSyncItem[] = [];

      const chronological = [...rawQueue].sort((a, b) =>
        a.createdAt.localeCompare(b.createdAt)
      );
      for (const item of chronological) {
        const entityId = getSyncEntityId(item.payload);
        if (!entityId) {
          unkeyedItems.push(item);
          continue;
        }
        const key = `${item.entityType}:${entityId}`;
        const prev = latestByKey.get(key);
        if (prev) {
          const list = supersededIdsByKey.get(key) ?? [];
          list.push(prev.id);
          supersededIdsByKey.set(key, list);
        }
        latestByKey.set(key, item);
      }

      const queue = [...latestByKey.values(), ...unkeyedItems].sort((a, b) => {
        if (a.operation !== b.operation) {
          return a.operation === 'upsert' ? -1 : 1;
        }
        const orderDiff = ENTITY_ORDER[a.entityType] - ENTITY_ORDER[b.entityType];
        if (orderDiff !== 0) return orderDiff;
        return a.createdAt.localeCompare(b.createdAt);
      });

      syncInFlightRef.current = true;
      setIsSyncing(true);
      let syncedCount = 0;
      let failedCount = 0;
      let firstError: string | null = null;
      const syncedTripIds: string[] = [];

      try {
        // Ensure organizer profile row exists in public.users before upserting trips
        const activeProfile = options?.profile ?? userRef.current;
        if (activeProfile && activeProfile.id === targetUserId) {
          const { error: userErr } = await supabase.from('users').upsert(
            {
              id: activeProfile.id,
              email: activeProfile.email,
              full_name: activeProfile.fullName,
              avatar_url: activeProfile.avatarUrl ?? null,
            },
            { onConflict: 'id' }
          );
          if (userErr) {
            firstError = userErr.message;
          }
        }

        for (const item of queue) {
          let syncErr: { message?: string; code?: string } | null = null;
          try {
            if (item.entityType === 'trip') {
              if (item.operation === 'upsert') {
                const t = item.payload as Trip;
                const { error } = await supabase.from('trips').upsert({
                  id: t.id,
                  organizer_id: targetUserId,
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
                  created_at: t.createdAt,
                  updated_at: t.updatedAt,
                });
                syncErr = error;
                if (!error) syncedTripIds.push(t.id);
              } else {
                const payload = item.payload as { id?: string };
                if (payload?.id) {
                  const { error } = await supabase
                    .from('trips')
                    .delete()
                    .eq('id', payload.id)
                    .eq('organizer_id', targetUserId);
                  syncErr = error;
                  if (!error) forgetSyncedTripId(targetUserId, payload.id);
                }
              }
            } else if (item.entityType === 'category' && item.operation === 'upsert') {
              const cat = item.payload as Category;
              const { error } = await supabase.from('categories').upsert({
                id: cat.id,
                trip_id: cat.tripId,
                name: cat.name,
                budget_minor: cat.budgetMinor,
                is_custom: cat.isCustom,
                color: cat.color,
              });
              if (error?.code === '23505') {
                const { error: updateErr } = await supabase
                  .from('categories')
                  .update({
                    budget_minor: cat.budgetMinor,
                    is_custom: cat.isCustom,
                    color: cat.color,
                  })
                  .eq('trip_id', cat.tripId)
                  .eq('name', cat.name);
                syncErr = updateErr;
              } else {
                syncErr = error;
              }
            } else if (item.entityType === 'member') {
              if (item.operation === 'upsert') {
                const m = item.payload as Member;
                const baseRow = {
                  id: m.id,
                  trip_id: m.tripId,
                  user_id: m.userId ?? null,
                  role: m.role ?? 'member',
                  email: m.email ?? null,
                  full_name: m.fullName,
                  username: m.username ?? null,
                  avatar_url: m.avatarUrl ?? null,
                  phone: m.phone ?? null,
                  expected_contribution_minor: m.expectedContributionMinor,
                  fund_minor: m.fundMinor ?? 0,
                  pay_mode: m.payMode ?? 'cash',
                  notes: m.notes ?? null,
                };
                const { error: upsertErr } = await supabase.from('members').upsert(baseRow);
                if (upsertErr) {
                  if (/pay_mode|user_id|role|email|username|avatar_url/i.test(upsertErr.message ?? '')) {
                    const { pay_mode: _ignored, user_id: _u, role: _r, email: _e, username: _un, avatar_url: _av, ...legacyRow } = baseRow;
                    const { error: fallbackErr } = await supabase
                      .from('members')
                      .upsert(legacyRow);
                    syncErr = fallbackErr;
                  } else {
                    syncErr = upsertErr;
                  }
                }
              } else {
                const payload = item.payload as { id?: string };
                if (payload?.id) {
                  const { error } = await supabase
                    .from('members')
                    .delete()
                    .eq('id', payload.id);
                  syncErr = error;
                }
              }
            } else if (item.entityType === 'contribution') {
              if (item.operation === 'upsert') {
                const c = item.payload as Contribution;
                const { error } = await supabase.from('contributions').upsert({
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
                syncErr = error;
              } else {
                const payload = item.payload as { id?: string };
                if (payload?.id) {
                  const { error } = await supabase
                    .from('contributions')
                    .delete()
                    .eq('id', payload.id);
                  syncErr = error;
                }
              }
            } else if (item.entityType === 'expense') {
              if (item.operation === 'upsert') {
                const e = item.payload as Expense;
                const { error } = await supabase.from('expenses').upsert({
                  id: e.id,
                  trip_id: e.tripId,
                  title: e.title,
                  amount_minor: e.amountMinor,
                  category_id: e.categoryId || null,
                  category_name: e.categoryName,
                  date_time: e.dateTime,
                  payment_method: e.paymentMethod,
                  payment_source: e.paymentSource,
                  paid_by_member_id: e.paidByMemberId ?? null,
                  notes: e.notes ?? null,
                  receipt_url: e.receiptUrl ?? null,
                  split_type: e.splitType,
                  created_by_user_id: e.createdByUserId ?? targetUserId,
                  created_by_name: e.createdByName ?? null,
                  created_at: e.createdAt,
                  updated_at: e.updatedAt,
                });
                syncErr = error;
                if (!syncErr) {
                  const { error: delSplitsErr } = await supabase
                    .from('expense_splits')
                    .delete()
                    .eq('expense_id', e.id);
                  if (delSplitsErr) {
                    syncErr = delSplitsErr;
                  } else if (Array.isArray(e.splits) && e.splits.length > 0) {
                    const splitRows = e.splits.map((s) => ({
                      id: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
                        s.id
                      )
                        ? s.id
                        : generateId('split'),
                      expense_id: e.id,
                      member_id: s.memberId,
                      amount_minor: s.amountMinor,
                      percentage: s.percentage ?? null,
                    }));
                    const { error: splitsErr } = await supabase
                      .from('expense_splits')
                      .upsert(splitRows);
                    syncErr = splitsErr;
                  }
                }
              } else {
                const payload = item.payload as { id?: string };
                if (payload?.id) {
                  const { error } = await supabase
                    .from('expenses')
                    .delete()
                    .eq('id', payload.id);
                  syncErr = error;
                }
              }
            } else if (item.entityType === 'settlement') {
              if (item.operation === 'upsert') {
                const s = item.payload as SettlementRecord;
                const { error } = await supabase.from('settlements').upsert({
                  id: s.id,
                  trip_id: s.tripId,
                  member_id: s.memberId,
                  kind: s.kind,
                  amount_minor: s.amountMinor,
                  status: s.status,
                  completed_at: s.completedAt ?? null,
                  notes: s.notes ?? null,
                });
                syncErr = error;
              } else {
                const payload = item.payload as { id?: string };
                if (payload?.id) {
                  const { error } = await supabase
                    .from('settlements')
                    .delete()
                    .eq('id', payload.id);
                  syncErr = error;
                }
              }
            } else if (item.entityType === 'share' && item.operation === 'upsert') {
              const r = item.payload as SharedReport;
              const { error } = await supabase.from('shared_reports').upsert({
                id: r.id,
                trip_id: r.tripId,
                share_token: r.shareToken,
                password_hash: r.passwordHash ?? null,
                is_revoked: r.isRevoked,
                include_phone_numbers: r.includePhoneNumbers,
                include_screenshots: r.includeScreenshots,
                expires_at: r.expiresAt ?? null,
              });
              syncErr = error;
            } else if (item.entityType === 'invitation') {
              if (item.operation === 'upsert') {
                const inv = item.payload as TripInvitation;
                const { error } = await supabase.from('trip_invitations').upsert({
                  id: inv.id,
                  trip_id: inv.tripId,
                  invite_token: inv.inviteToken,
                  join_code: inv.joinCode,
                  created_by: inv.createdBy,
                  is_active: inv.isActive,
                  expires_at: inv.expiresAt ?? null,
                  created_at: inv.createdAt,
                });
                syncErr = error;
              } else {
                const payload = item.payload as { id?: string };
                if (payload?.id) {
                  const { error } = await supabase
                    .from('trip_invitations')
                    .delete()
                    .eq('id', payload.id);
                  syncErr = error;
                }
              }
            } else if (item.entityType === 'activity' && item.operation === 'upsert') {
              const log = item.payload as ActivityLog;
              const { error } = await supabase.from('activity_logs').upsert({
                id: log.id,
                trip_id: log.tripId,
                actor_user_id: log.actorUserId ?? targetUserId,
                actor_name: log.actorName,
                action: log.action,
                entity_type: log.entityType,
                summary: log.summary,
                created_at: log.createdAt,
              });
              syncErr = error;
            }
          } catch (err) {
            syncErr = {
              message: err instanceof Error ? err.message : 'Unexpected sync error',
            };
          }

          if (!syncErr) {
            await removeSyncItem(item.id);
            const entityId = getSyncEntityId(item.payload);
            if (entityId) {
              const dupIds = supersededIdsByKey.get(`${item.entityType}:${entityId}`) ?? [];
              for (const dupId of dupIds) {
                await removeSyncItem(dupId);
              }
            }
            syncedCount += 1;
          } else {
            const errMsg = syncErr.message || 'Sync request failed';
            if (!firstError) firstError = errMsg;
            failedCount += 1;
            await updateSyncItemError(item.id, errMsg);
          }
        }

        if (syncedTripIds.length > 0) {
          markTripsSynced(targetUserId, syncedTripIds);
        }

        const remaining = await getPendingSyncItems(targetUserId);
        const remainingFailed = remaining.filter((i) => Boolean(i.lastError));
        const pendingStatusById = new Map<string, 'pending' | 'failed'>();
        for (const rem of remaining) {
          const id = getSyncEntityId(rem.payload);
          if (id && rem.operation === 'upsert') {
            pendingStatusById.set(id, rem.lastError ? 'failed' : 'pending');
          }
        }

        setPendingSyncCount(remaining.length);
        setFailedSyncCount(remainingFailed.length);
        if (remaining.length === 0) {
          setLastSyncError(null);
          setLastSyncedAt(new Date().toISOString());
        } else if (firstError) {
          setLastSyncError(firstError);
        }

        setData((prev) => ({
          ...prev,
          contributions: prev.contributions.map((c) => ({
            ...c,
            syncStatus: pendingStatusById.get(c.id) ?? 'synced',
          })),
          expenses: prev.expenses.map((e) => ({
            ...e,
            syncStatus: pendingStatusById.get(e.id) ?? 'synced',
          })),
        }));

        if (options?.notify) {
          if (failedCount > 0) {
            pushToast({
              title: `Sync failed (${failedCount} pending)`,
              description: firstError ?? 'Could not reach Supabase database.',
              variant: 'error',
            });
          } else if (syncedCount > 0) {
            pushToast({
              title: 'Offline changes synced',
              description: 'All pending records are up to date.',
              variant: 'success',
            });
          }
        }

        return { syncedCount, failedCount, lastError: firstError };
      } finally {
        syncInFlightRef.current = false;
        setIsSyncing(false);
      }
    },
    [pushToast]
  );

  const pullAndMergeCloudData = useCallback(
    async (
      targetUserId: string,
      options?: { localSnapshot?: UserScopedData; profile?: UserProfile }
    ): Promise<{ ok: boolean; error: string | null }> => {
      if (
        !isSupabaseConfigured ||
        !supabase ||
        !targetUserId ||
        (typeof navigator !== 'undefined' && !navigator.onLine)
      ) {
        return { ok: false, error: null };
      }

      const fetchRes = await withTimeout(fetchUserDataWithStatus(targetUserId), 5500, {
        data: null,
        error: 'Timed out fetching cloud data.',
      });

      if (!fetchRes.data) {
        if (fetchRes.error) {
          setLastSyncError(fetchRes.error);
        }
        return { ok: false, error: fetchRes.error };
      }

      const remoteData = fetchRes.data;
      if (remoteData.trips.length > 0) {
        markTripsSynced(
          targetUserId,
          remoteData.trips.map((t) => t.id)
        );
      }

      const currentLocal = options?.localSnapshot ?? dataRef.current;
      const currentQueue = await withTimeout(getPendingSyncItems(targetUserId), 1500, []);

      // Safely migrate any local trips/records owned by this account that aren't on Supabase yet
      const migrationItems = buildMigrationQueueForUnsyncedLocalData(
        remoteData,
        currentLocal,
        currentQueue,
        targetUserId
      );
      if (migrationItems.length > 0) {
        await savePreSyncBackup(targetUserId, currentLocal, currentQueue);
        for (const item of migrationItems) {
          await enqueueSyncItem(item);
        }
        await flushSyncQueueForUser(targetUserId, {
          notify: false,
          profile: options?.profile,
          localSnapshot: currentLocal,
        });
        const refreshedAfterMigration = await withTimeout(
          fetchUserDataWithStatus(targetUserId),
          5500,
          { data: null, error: null }
        );
        if (refreshedAfterMigration.data) {
          markTripsSynced(
            targetUserId,
            refreshedAfterMigration.data.trips.map((t) => t.id)
          );
          const remainingAfterMigration = await withTimeout(
            getPendingSyncItems(targetUserId),
            1500,
            []
          );
          setPendingSyncCount(remainingAfterMigration.length);
          setFailedSyncCount(
            remainingAfterMigration.filter((i) => Boolean(i.lastError)).length
          );
          const merged = mergeRemoteAndLocalData(
            refreshedAfterMigration.data,
            currentLocal,
            remainingAfterMigration,
            targetUserId
          );
          setData(merged);
          if (remainingAfterMigration.length === 0) {
            setLastSyncError(null);
            setLastSyncedAt(new Date().toISOString());
          }
          return { ok: true, error: null };
        }
      }

      const remaining = await withTimeout(getPendingSyncItems(targetUserId), 1500, []);
      setPendingSyncCount(remaining.length);
      setFailedSyncCount(remaining.filter((i) => Boolean(i.lastError)).length);
      const merged = mergeRemoteAndLocalData(
        remoteData,
        currentLocal,
        remaining,
        targetUserId
      );
      setData(merged);
      if (remaining.length === 0) {
        setLastSyncError(null);
        setLastSyncedAt(new Date().toISOString());
      }
      return { ok: true, error: null };
    },
    [flushSyncQueueForUser]
  );

  /**
   * Hydrates strictly the given real user's data after clearing any stale state.
   */
  const hydrateAuthenticatedUser = useCallback(
    async (profile: UserProfile) => {
      if (!profile.id) return;

      const isSameUser = hydratedUserIdRef.current === profile.id;
      hydratedUserIdRef.current = profile.id;

      const resolvedProfile = { ...profile };

      // 1. Update active session identity immediately and persist local session snapshot
      setAuthError(null);
      setSessionKind('authenticated');
      setUser(resolvedProfile);
      if (getRememberMePreference()) {
        saveLocalSessionUser(resolvedProfile);
      }
      if (!isSameUser) {
        setData(createEmptyUserData());
        setIsCloudSynced(false);
      }
      stripAuthCallbackCodeFromUrl();

      // 2. Load this user's own namespaced offline state without blocking app readiness
      let localData = await withTimeout(
        loadUserScopedData(resolvedProfile.id),
        2000,
        createEmptyUserData()
      );

      // Preserve any legacy pre-Supabase local trips created under the same email
      if (isSupabaseConfigured && supabase && resolvedProfile.email) {
        try {
          const emailHash = await sha256Hex(resolvedProfile.email.trim().toLowerCase());
          const legacyLocalId = `local-${emailHash.slice(0, 16)}`;
          if (legacyLocalId !== resolvedProfile.id) {
            const legacyData = await withTimeout(
              loadUserScopedData(legacyLocalId),
              1500,
              createEmptyUserData()
            );
            if (legacyData.trips.length > 0) {
              const existingTripIds = new Set(localData.trips.map((t) => t.id));
              const migratedTrips = legacyData.trips
                .filter((t) => !existingTripIds.has(t.id))
                .map((t) => ({ ...t, organizerId: resolvedProfile.id }));
              if (migratedTrips.length > 0) {
                const migratedTripIds = new Set(migratedTrips.map((t) => t.id));
                const migratedCats = legacyData.categories.filter((c) => migratedTripIds.has(c.tripId));
                const migratedMembers = legacyData.members.filter((m) => migratedTripIds.has(m.tripId));
                const migratedContribs = legacyData.contributions.filter((c) => migratedTripIds.has(c.tripId));
                const migratedExpenses = legacyData.expenses.filter((e) => migratedTripIds.has(e.tripId));
                const migratedSettlements = legacyData.settlements.filter((s) => migratedTripIds.has(s.tripId));
                const migratedShares = legacyData.sharedReports.filter((r) => migratedTripIds.has(r.tripId));

                localData = {
                  ...localData,
                  trips: [...localData.trips, ...migratedTrips],
                  categories: [...localData.categories, ...migratedCats],
                  members: [...localData.members, ...migratedMembers],
                  contributions: [...localData.contributions, ...migratedContribs],
                  expenses: [...localData.expenses, ...migratedExpenses],
                  settlements: [...localData.settlements, ...migratedSettlements],
                  sharedReports: [...localData.sharedReports, ...migratedShares],
                  activeTripId: localData.activeTripId ?? legacyData.activeTripId ?? migratedTrips[0]?.id ?? null,
                };

                const nowIso = new Date().toISOString();
                for (const t of migratedTrips) {
                  await enqueueSyncItem({ id: generateId('sync'), userId: resolvedProfile.id, entityType: 'trip', operation: 'upsert', payload: t, createdAt: nowIso });
                }
                for (const c of migratedCats) {
                  await enqueueSyncItem({ id: generateId('sync'), userId: resolvedProfile.id, entityType: 'category', operation: 'upsert', payload: c, createdAt: nowIso });
                }
                for (const m of migratedMembers) {
                  await enqueueSyncItem({ id: generateId('sync'), userId: resolvedProfile.id, entityType: 'member', operation: 'upsert', payload: m, createdAt: nowIso });
                }
                for (const ct of migratedContribs) {
                  await enqueueSyncItem({ id: generateId('sync'), userId: resolvedProfile.id, entityType: 'contribution', operation: 'upsert', payload: ct, createdAt: nowIso });
                }
                for (const ex of migratedExpenses) {
                  await enqueueSyncItem({ id: generateId('sync'), userId: resolvedProfile.id, entityType: 'expense', operation: 'upsert', payload: ex, createdAt: nowIso });
                }
                for (const st of migratedSettlements) {
                  await enqueueSyncItem({ id: generateId('sync'), userId: resolvedProfile.id, entityType: 'settlement', operation: 'upsert', payload: st, createdAt: nowIso });
                }
                for (const sh of migratedShares) {
                  await enqueueSyncItem({ id: generateId('sync'), userId: resolvedProfile.id, entityType: 'share', operation: 'upsert', payload: sh, createdAt: nowIso });
                }

                await saveUserScopedData(resolvedProfile.id, localData);
                await saveUserScopedData(legacyLocalId, createEmptyUserData());
              }
            }
          }
        } catch {
          // Ignore legacy migration errors
        }
      }

      setData(localData);

      const queue = await withTimeout(getPendingSyncItems(resolvedProfile.id), 1500, []);
      setPendingSyncCount(queue.length);
      setFailedSyncCount(queue.filter((i) => Boolean(i.lastError)).length);
      setIsReady(true);

      // 3. Background cloud sync: never block auth readiness on REST calls
      if (!isSupabaseConfigured || !supabase || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        setIsCloudSynced(true);
        return;
      }

      if (cloudHydrateInFlightRef.current === resolvedProfile.id) {
        return;
      }
      cloudHydrateInFlightRef.current = resolvedProfile.id;

      try {
        let updatedProfile = resolvedProfile;
        try {
          const remoteUser = await withTimeout<{
            full_name?: string | null;
            username?: string | null;
            avatar_url?: string | null;
            default_currency?: string | null;
            profile_completed?: boolean | null;
            phone?: string | null;
            phone_verified?: boolean | null;
            phone_verification_method?: string | null;
          } | null>(
            Promise.resolve(
              supabase
                .from('users')
                .select(
                  'full_name, username, avatar_url, default_currency, profile_completed, phone, phone_verified, phone_verification_method'
                )
                .eq('id', resolvedProfile.id)
                .maybeSingle()
            ).then((res) => (res.data as {
              full_name?: string | null;
              username?: string | null;
              avatar_url?: string | null;
              default_currency?: string | null;
              profile_completed?: boolean | null;
              phone?: string | null;
              phone_verified?: boolean | null;
              phone_verification_method?: string | null;
            } | null) ?? null),
            2500,
            null
          );
          if (remoteUser) {
            const remoteCompleted =
              typeof remoteUser.profile_completed === 'boolean'
                ? remoteUser.profile_completed
                : updatedProfile.profileCompleted !== false;
            const remotePhoneVerified =
              typeof remoteUser.phone_verified === 'boolean'
                ? remoteUser.phone_verified
                : Boolean(updatedProfile.phoneVerified);
            updatedProfile = {
              ...updatedProfile,
              profileCompleted: remoteCompleted,
              phoneVerified: remotePhoneVerified,
              ...(remoteUser.phone?.trim() ? { phone: remoteUser.phone.trim() } : {}),
              ...(remoteUser.phone_verification_method
                ? { phoneVerificationMethod: remoteUser.phone_verification_method }
                : {}),
              ...(remoteUser.full_name?.trim() ? { fullName: remoteUser.full_name.trim() } : {}),
              ...(remoteUser.username?.trim() ? { username: remoteUser.username.trim() } : {}),
              ...(remoteUser.avatar_url ? { avatarUrl: remoteUser.avatar_url } : {}),
              ...(remoteUser.default_currency ? { defaultCurrency: remoteUser.default_currency } : {}),
            };
            if (hydratedUserIdRef.current === updatedProfile.id) {
              setUser(updatedProfile);
              if (getRememberMePreference()) {
                saveLocalSessionUser(updatedProfile);
              }
            }
          }
        } catch {
          // ignore remote profile lookup errors
        }

        await withTimeout(
          Promise.resolve(
            supabase.from('users').upsert(
              {
                id: updatedProfile.id,
                email: updatedProfile.email,
                full_name: updatedProfile.fullName,
                avatar_url: updatedProfile.avatarUrl ?? null,
                profile_completed: updatedProfile.profileCompleted !== false,
              },
              { onConflict: 'id' }
            )
          ),
          2500,
          null
        );

        if (queue.length > 0) {
          await flushSyncQueueForUser(updatedProfile.id, {
            notify: false,
            profile: updatedProfile,
            localSnapshot: localData,
          });
        }

        await pullAndMergeCloudData(updatedProfile.id, {
          localSnapshot: localData,
          profile: updatedProfile,
        });
        lastRemoteRefreshRef.current = Date.now();
      } catch {
        // Keep local offline state when network or remote fetch fails
      } finally {
        if (cloudHydrateInFlightRef.current === resolvedProfile.id) {
          cloudHydrateInFlightRef.current = null;
        }
        setIsCloudSynced(true);
      }
    },
    [flushSyncQueueForUser, pullAndMergeCloudData]
  );

  const clearSignedOutState = useCallback(() => {
    hydratedUserIdRef.current = null;
    cloudHydrateInFlightRef.current = null;
    setSessionKind('signed_out');
    setIsCloudSynced(false);
    setUser(null);
    setData(createEmptyUserData());
    setPendingTripInvites([]);
    setPendingSyncCount(0);
    setFailedSyncCount(0);
    setLastSyncError(null);
    setLastSyncedAt(null);
    saveLocalSessionUser(null);
  }, []);

  // Initial load: purge legacy unscoped storage, then restore active persistent Supabase session
  useEffect(() => {
    let mounted = true;
    let initSettled = false;

    const failSafeTimer = setTimeout(() => {
      if (!mounted || initSettled) return;
      initSettled = true;
      if (hasStoredSupabaseSession()) {
        const cachedUser = loadLocalSessionUser();
        if (cachedUser) {
          void hydrateAuthenticatedUser(cachedUser);
          return;
        }
      }
      clearSignedOutState();
      setIsReady(true);
    }, 10000);

    (async () => {
      try {
        await withTimeout(purgeLegacyGlobalState(), 1500, undefined);
        if (!mounted) return;

        if (isSupabaseConfigured && supabase) {
          const sessionRes = await supabase.auth.getSession();
          if (!mounted) return;

          if (sessionRes.data.session?.user) {
            await hydrateAuthenticatedUser(mapSupabaseUser(sessionRes.data.session.user));
          } else if (hasStoredSupabaseSession()) {
            // Token refresh failed transiently (e.g., offline startup); keep cached user signed in
            const cachedUser = loadLocalSessionUser();
            if (cachedUser) {
              await hydrateAuthenticatedUser(cachedUser);
            } else {
              clearSignedOutState();
            }
          } else {
            clearSignedOutState();
          }
        } else {
          clearSignedOutState();
        }
      } catch {
        if (!mounted) return;
        if (hasStoredSupabaseSession()) {
          const cachedUser = loadLocalSessionUser();
          if (cachedUser) {
            await hydrateAuthenticatedUser(cachedUser);
          } else {
            clearSignedOutState();
          }
        } else {
          clearSignedOutState();
        }
      } finally {
        initSettled = true;
        clearTimeout(failSafeTimer);
        if (mounted) setIsReady(true);
      }
    })();

    let unsubscribe: (() => void) | undefined;
    if (isSupabaseConfigured && supabase) {
      try {
        const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
          if (!mounted) return;
          if (event === 'PASSWORD_RECOVERY') {
            setIsPasswordRecovery(true);
            if (session?.user) {
              void hydrateAuthenticatedUser(mapSupabaseUser(session.user));
            }
            setIsReady(true);
            return;
          }
          if (event === 'SIGNED_OUT') {
            setIsPasswordRecovery(false);
            clearSignedOutState();
            setIsReady(true);
            return;
          }
          if (
            event === 'SIGNED_IN' ||
            event === 'TOKEN_REFRESHED' ||
            event === 'USER_UPDATED' ||
            event === 'INITIAL_SESSION'
          ) {
            if (session?.user) {
              if (
                initialAuthUrl.isEmailVerified &&
                event === 'SIGNED_IN' &&
                !emailVerifiedNoticeShownRef.current
              ) {
                emailVerifiedNoticeShownRef.current = true;
                pushToast({
                  title: 'Email verified',
                  description: 'Your account is active. Welcome to TripLedger!',
                  variant: 'success',
                });
              }
              void hydrateAuthenticatedUser(mapSupabaseUser(session.user));
            } else if (event === 'INITIAL_SESSION' && initSettled && !hasStoredSupabaseSession()) {
              clearSignedOutState();
              setIsReady(true);
            }
          }
        });
        unsubscribe = () => listener.subscription.unsubscribe();
      } catch {
        // Ignore listener failure in locked-down iOS WebViews
      }
    }

    const handlePopInvite = () => {
      const urlInvite = readInviteTokenFromCurrentUrl();
      if (urlInvite) {
        safeSetLocalStorage(PENDING_INVITE_KEY, urlInvite);
        setPendingInviteToken(urlInvite);
      }
    };
    window.addEventListener('popstate', handlePopInvite);

    return () => {
      mounted = false;
      clearTimeout(failSafeTimer);
      window.removeEventListener('popstate', handlePopInvite);
      unsubscribe?.();
    };
  }, [clearSignedOutState, hydrateAuthenticatedUser, initialAuthUrl.isEmailVerified, pushToast]);

  // Cross-device background refresh, Supabase Realtime sync, and periodic fallback
  useEffect(() => {
    if (sessionKind !== 'authenticated' || !user || !isSupabaseConfigured || !supabase) {
      return;
    }

    const syncFromCloud = async (force = false) => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      const now = Date.now();
      if (!force && now - lastRemoteRefreshRef.current < 10_000) return;
      lastRemoteRefreshRef.current = now;
      await flushSyncQueueForUser(user.id, { notify: false, profile: user });
      await pullAndMergeCloudData(user.id, { profile: user });
      void refreshInvitesRef.current?.();
    };

    const refreshOnResume = () => {
      void syncFromCloud(false);
    };

    window.addEventListener('focus', refreshOnResume);
    document.addEventListener('visibilitychange', refreshOnResume);

    const scheduleRealtimePull = () => {
      if (syncInFlightRef.current) return;
      if (realtimeTimerRef.current) clearTimeout(realtimeTimerRef.current);
      realtimeTimerRef.current = setTimeout(() => {
        void syncFromCloud(true);
      }, 500);
    };

    const syncTables = [
      'trips',
      'categories',
      'members',
      'contributions',
      'expenses',
      'expense_splits',
      'settlements',
      'shared_reports',
      'trip_invitations',
      'trip_member_requests',
      'activity_logs',
    ] as const;

    let channel: ReturnType<typeof supabase.channel> | null = null;
    try {
      channel = supabase.channel(`triple-ledger-sync:${user.id}`);
      for (const table of syncTables) {
        channel.on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table,
          },
          scheduleRealtimePull
        );
      }
      channel.subscribe();
    } catch {
      // Fall back to focus/interval refresh if Realtime WebSocket is unavailable
    }

    const intervalId = setInterval(() => {
      void syncFromCloud(false);
    }, 45_000);

    return () => {
      window.removeEventListener('focus', refreshOnResume);
      document.removeEventListener('visibilitychange', refreshOnResume);
      clearInterval(intervalId);
      if (realtimeTimerRef.current) clearTimeout(realtimeTimerRef.current);
      if (channel && supabase) {
        void supabase.removeChannel(channel);
      }
    };
  }, [flushSyncQueueForUser, pullAndMergeCloudData, sessionKind, user]);

  // Automatic exponential backoff retry for failed/pending offline queue items
  useEffect(() => {
    if (
      sessionKind !== 'authenticated' ||
      !user ||
      !isSupabaseConfigured ||
      !supabase ||
      !isOnline ||
      isSyncing ||
      pendingSyncCount === 0
    ) {
      if (pendingSyncCount === 0) {
        retryAttemptRef.current = 0;
      }
      return;
    }

    const isMissingSchema = /PGRST205|schema cache/i.test(lastSyncError ?? '');
    const delayMs = isMissingSchema
      ? 30_000
      : Math.min(60_000, 5_000 * 2 ** Math.min(retryAttemptRef.current, 4));

    const timer = setTimeout(() => {
      retryAttemptRef.current += 1;
      void flushSyncQueueForUser(user.id, { notify: false, profile: user }).then((res) => {
        if (res.failedCount === 0 && res.syncedCount > 0) {
          retryAttemptRef.current = 0;
          void pullAndMergeCloudData(user.id, { profile: user });
        }
      });
    }, delayMs);

    return () => clearTimeout(timer);
  }, [
    flushSyncQueueForUser,
    isOnline,
    isSyncing,
    lastSyncError,
    pendingSyncCount,
    pullAndMergeCloudData,
    sessionKind,
    user,
  ]);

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
    if (sessionKind !== 'authenticated' || !user) return;
    retryAttemptRef.current = 0;
    const flushRes = await flushSyncQueueForUser(user.id, { notify: true, profile: user });
    const pullRes = await pullAndMergeCloudData(user.id, { profile: user });
    if (flushRes.failedCount === 0 && !pullRes.ok && pullRes.error) {
      pushToast({
        title: 'Cloud refresh failed',
        description: pullRes.error,
        variant: 'error',
      });
    } else if (flushRes.syncedCount === 0 && flushRes.failedCount === 0 && pullRes.ok) {
      pushToast({
        title: 'Synced with cloud',
        description: 'Latest trips and expenses are up to date.',
        variant: 'success',
      });
    }
  }, [flushSyncQueueForUser, pullAndMergeCloudData, pushToast, sessionKind, user]);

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
      if (autoSyncTimerRef.current) clearTimeout(autoSyncTimerRef.current);
    };
  }, [syncNow]);

  const queueMutation = useCallback(
    async (
      entityType: OfflineSyncItem['entityType'],
      operation: 'upsert' | 'delete',
      payload: unknown
    ) => {
      if (sessionKind !== 'authenticated' || !user) return;
      if (!isSupabaseConfigured || !supabase) return;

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
      setFailedSyncCount(queue.filter((i) => Boolean(i.lastError)).length);

      if (typeof navigator === 'undefined' || navigator.onLine) {
        if (autoSyncTimerRef.current) clearTimeout(autoSyncTimerRef.current);
        autoSyncTimerRef.current = setTimeout(() => {
          void flushSyncQueueForUser(user.id, { notify: false, profile: user });
        }, 300);
      }
    },
    [flushSyncQueueForUser, sessionKind, user]
  );

  const resolveActorName = useCallback(
    (tripId: string): string => {
      if (!user) return 'Member';
      const linked = dataRef.current.members.find(
        (m) => m.tripId === tripId && m.userId === user.id
      );
      return linked?.fullName || user.fullName || 'Organizer';
    },
    [user]
  );

  const appendLog = useCallback(
    (
      tripId: string,
      entityType: ActivityLog['entityType'],
      action: string,
      summary: string
    ): ActivityLog => {
      const entry: ActivityLog = {
        id: generateId('act'),
        tripId,
        actorUserId: user?.id,
        actorName: resolveActorName(tripId),
        action,
        entityType,
        summary,
        createdAt: new Date().toISOString(),
      };
      void queueMutation('activity', 'upsert', entry);
      return entry;
    },
    [queueMutation, resolveActorName, user?.id]
  );

  const signInWithEmail = useCallback(
    async (
      email: string,
      password: string,
      rememberMe = true
    ): Promise<{ error?: string; unverifiedEmail?: boolean }> => {
      const normalizedEmail = email.trim().toLowerCase();
      if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
        return { error: 'Please enter a valid email address.' };
      }
      if (!password) {
        return { error: 'Please enter your password.' };
      }

      if (!isSupabaseConfigured || !supabase) {
        return {
          error:
            'Sign-in service is temporarily unavailable. Please try again shortly.',
        };
      }

      setRememberMePreference(rememberMe);

      const { data: authRes, error } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });

      if (error) {
        if (/email not confirmed/i.test(error.message)) {
          return {
            error:
              'Please verify your email address before signing in. Check your inbox or click Resend below.',
            unverifiedEmail: true,
          };
        }
        if (/invalid login credentials/i.test(error.message)) {
          return { error: 'Incorrect email or password. Please check and try again.' };
        }
        return { error: error.message };
      }

      if (authRes.user) {
        setIsPasswordRecovery(false);
        await hydrateAuthenticatedUser(mapSupabaseUser(authRes.user));
      }
      return {};
    },
    [hydrateAuthenticatedUser]
  );

  const signInWithUserId = useCallback(
    async (
      rawUserId: string,
      password: string,
      rememberMe = true
    ): Promise<{ error?: string }> => {
      const cleanId = rawUserId.trim().replace(/^@+/, '').toLowerCase();
      if (!/^[a-z0-9_]{3,24}$/.test(cleanId)) {
        return { error: 'Enter a valid Unique User ID (3–24 letters, numbers, or _).' };
      }
      if (!password) {
        return { error: 'Please enter your password.' };
      }
      if (!isSupabaseConfigured || !supabase) {
        return {
          error: 'Sign-in service is temporarily unavailable. Please try again shortly.',
        };
      }

      setRememberMePreference(rememberMe);

      let loginEmail = `${cleanId}@users.tripledger.app`;
      try {
        const { data: resolvedEmail } = await supabase.rpc('resolve_login_email_by_username', {
          p_username: cleanId,
        });
        if (typeof resolvedEmail === 'string' && resolvedEmail.includes('@')) {
          loginEmail = resolvedEmail;
        }
      } catch {
        // Fall back to deterministic internal auth email
      }

      const { data: authRes, error } = await supabase.auth.signInWithPassword({
        email: loginEmail,
        password,
      });

      if (error) {
        if (/invalid login credentials|email not confirmed/i.test(error.message)) {
          return { error: 'Incorrect User ID or password. Please check and try again.' };
        }
        return { error: error.message };
      }

      if (authRes.user) {
        setIsPasswordRecovery(false);
        await hydrateAuthenticatedUser(mapSupabaseUser(authRes.user));
      }
      return {};
    },
    [hydrateAuthenticatedUser]
  );

  const signUpWithUserId = useCallback(
    async (rawUserId: string, password: string): Promise<{ error?: string }> => {
      const cleanId = rawUserId.trim().replace(/^@+/, '').toLowerCase();
      if (!/^[a-z0-9_]{3,24}$/.test(cleanId)) {
        return { error: 'Unique User ID must be 3–24 lowercase letters, numbers, or underscores.' };
      }
      if (password.length < 6) {
        return { error: 'Password must be at least 6 characters.' };
      }
      if (!isSupabaseConfigured || !supabase) {
        return {
          error: 'Account creation is temporarily unavailable. Please try again shortly.',
        };
      }

      const { data: isAvailable, error: checkErr } = await supabase.rpc(
        'check_username_available',
        { p_username: cleanId }
      );
      if (checkErr) {
        return { error: checkErr.message };
      }
      if (!isAvailable) {
        return { error: 'This User ID is already taken. Please choose another.' };
      }

      const internalEmail = `${cleanId}@users.tripledger.app`;
      const { data: authRes, error } = await supabase.auth.signUp({
        email: internalEmail,
        password,
        options: {
          data: {
            username: cleanId,
            profile_completed: false,
          },
        },
      });
      if (error) {
        if (/already registered/i.test(error.message)) {
          return { error: 'This User ID is already taken. Please choose another.' };
        }
        return { error: error.message };
      }
      if (
        authRes.user &&
        Array.isArray(authRes.user.identities) &&
        authRes.user.identities.length === 0
      ) {
        return { error: 'This User ID is already taken. Please choose another.' };
      }
      if (authRes.user && authRes.session) {
        await hydrateAuthenticatedUser(mapSupabaseUser(authRes.user));
      }
      return {};
    },
    [hydrateAuthenticatedUser]
  );

  const completeSupabaseSession = useCallback(
    async (accessToken: string, refreshToken: string): Promise<{ error?: string }> => {
      if (!isSupabaseConfigured || !supabase) {
        return { error: 'Authentication service is unavailable.' };
      }
      const { data: sessionRes, error } = await supabase.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });
      if (error || !sessionRes.user) {
        return { error: error?.message || 'Could not establish verified session.' };
      }
      setIsPasswordRecovery(false);
      await hydrateAuthenticatedUser(mapSupabaseUser(sessionRes.user));
      return {};
    },
    [hydrateAuthenticatedUser]
  );

  const getSupabaseAccessToken = useCallback(async (): Promise<string | null> => {
    if (!isSupabaseConfigured || !supabase) return null;
    const { data: sessionRes } = await supabase.auth.getSession();
    return sessionRes.session?.access_token ?? null;
  }, []);

  const markPhoneVerified = useCallback(
    async (
      phoneE164: string,
      method: 'whatsapp_inbound' | 'independent_sms'
    ): Promise<void> => {
      setUser((prev) => {
        if (!prev) return prev;
        const next: UserProfile = {
          ...prev,
          phone: phoneE164,
          phoneVerified: true,
          phoneVerificationMethod: method,
        };
        if (getRememberMePreference()) {
          saveLocalSessionUser(next);
        }
        return next;
      });
      if (isSupabaseConfigured && supabase) {
        await supabase.auth.refreshSession().catch(() => {});
      }
    },
    []
  );

  const signUpWithEmail = useCallback(
    async (
      email: string,
      password: string,
      fullName?: string
    ): Promise<{ error?: string; requiresEmailVerification?: boolean }> => {
      const normalizedEmail = email.trim().toLowerCase();
      const trimmedName = (fullName ?? '').trim();
      if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
        return { error: 'Please enter a valid email address.' };
      }
      if (password.length < 6) {
        return { error: 'Password must be at least 6 characters.' };
      }

      if (!isSupabaseConfigured || !supabase) {
        return {
          error:
            'Account creation is temporarily unavailable. Please try again shortly.',
        };
      }

      const inviteSuffix = pendingInviteToken
        ? `/join/${encodeURIComponent(pendingInviteToken)}?type=signup`
        : '/?type=signup';
      const redirectTo =
        typeof window !== 'undefined' ? `${getPublicAppOrigin()}${inviteSuffix}` : undefined;
      const hasFullName = trimmedName.length >= 2;
      const { data: authRes, error } = await supabase.auth.signUp({
        email: normalizedEmail,
        password,
        options: {
          data: hasFullName
            ? { full_name: trimmedName, profile_completed: true }
            : { profile_completed: false },
          emailRedirectTo: redirectTo,
        },
      });
      if (error) {
        if (/already registered/i.test(error.message)) {
          return {
            error:
              'An account with this email already exists. Please sign in or reset your password.',
          };
        }
        return { error: error.message };
      }

      if (
        authRes.user &&
        Array.isArray(authRes.user.identities) &&
        authRes.user.identities.length === 0
      ) {
        return {
          error:
            'An account with this email already exists. Please sign in or reset your password.',
        };
      }

      if (!authRes.session) {
        return { requiresEmailVerification: true };
      }

      if (authRes.user) {
        await hydrateAuthenticatedUser(mapSupabaseUser(authRes.user));
      }
      return {};
    },
    [hydrateAuthenticatedUser, pendingInviteToken]
  );

  const resendVerificationEmail = useCallback(async (email: string): Promise<{ error?: string }> => {
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) return { error: 'Enter your email address first.' };
    if (!isSupabaseConfigured || !supabase) {
      return { error: 'Unable to send verification email right now.' };
    }
    const inviteSuffix = pendingInviteToken
      ? `/join/${encodeURIComponent(pendingInviteToken)}?type=signup`
      : '/?type=signup';
    const redirectTo =
      typeof window !== 'undefined' ? `${getPublicAppOrigin()}${inviteSuffix}` : undefined;
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: normalizedEmail,
      options: { emailRedirectTo: redirectTo },
    });
    if (error) return { error: error.message };
    return {};
  }, [pendingInviteToken]);

  const sendPasswordReset = useCallback(async (email: string): Promise<{ error?: string }> => {
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return { error: 'Enter a valid registered email address.' };
    }
    if (!isSupabaseConfigured || !supabase) {
      return { error: 'Password reset service is temporarily unavailable.' };
    }
    const redirectTo =
      typeof window !== 'undefined' ? `${window.location.origin}/?type=recovery` : undefined;
    const { error } = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
      redirectTo,
    });
    if (error) return { error: error.message };
    return {};
  }, []);

  const completePasswordReset = useCallback(
    async (newPassword: string): Promise<{ error?: string }> => {
      if (newPassword.length < 6) {
        return { error: 'Password must be at least 6 characters.' };
      }
      if (!isSupabaseConfigured || !supabase) {
        return { error: 'Password reset service is temporarily unavailable.' };
      }
      const { data: updateRes, error } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (error) {
        if (/session/i.test(error.message)) {
          return {
            error: 'Your reset link has expired. Please request a new password reset email.',
          };
        }
        return { error: error.message };
      }
      setIsPasswordRecovery(false);
      stripAuthCallbackCodeFromUrl();
      if (updateRes.user) {
        await hydrateAuthenticatedUser(mapSupabaseUser(updateRes.user));
      }
      pushToast({
        title: 'Password updated',
        description: 'You can now sign in with your new password.',
        variant: 'success',
      });
      return {};
    },
    [hydrateAuthenticatedUser, pushToast]
  );

  const cancelPasswordReset = useCallback(async () => {
    setIsPasswordRecovery(false);
    stripAuthCallbackCodeFromUrl();
    if (isSupabaseConfigured && supabase) {
      await supabase.auth.signOut();
    }
    clearSignedOutState();
  }, [clearSignedOutState]);

  const changePassword = useCallback(
    async (newPassword: string): Promise<{ error?: string }> => {
      if (newPassword.length < 6) {
        return { error: 'New password must be at least 6 characters.' };
      }
      if (sessionKind !== 'authenticated' || !isSupabaseConfigured || !supabase) {
        return { error: 'Sign in with a verified account to change your password.' };
      }
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) return { error: error.message };
      pushToast({
        title: 'Password changed',
        description: 'Your account password has been updated.',
        variant: 'success',
      });
      return {};
    },
    [pushToast, sessionKind]
  );

  const checkUsernameAvailable = useCallback(
    async (username: string): Promise<{ available: boolean; error?: string }> => {
      const clean = username.trim().toLowerCase();
      if (!/^[a-z0-9_]{3,24}$/.test(clean)) {
        return {
          available: false,
          error: 'Use 3–24 lowercase letters, numbers, or underscores.',
        };
      }
      if (!isSupabaseConfigured || !supabase) {
        return { available: false, error: 'Internet connection is required to check username.' };
      }
      const { data: isAvailable, error } = await supabase.rpc('check_username_available', {
        p_username: clean,
      });
      if (error) {
        return { available: false, error: error.message };
      }
      return { available: Boolean(isAvailable) };
    },
    []
  );

  const completeProfileSetup = useCallback(
    async (input: {
      fullName: string;
      username: string;
      avatarUrl: string;
    }): Promise<{ ok: boolean; error?: string }> => {
      if (!user) return { ok: false, error: 'Please sign in first.' };
      const trimmedName = input.fullName.trim();
      const cleanUsername = input.username.trim().toLowerCase();
      const avatarUrl = input.avatarUrl.trim();

      if (trimmedName.length < 2) {
        return { ok: false, error: 'Please enter your full name.' };
      }
      if (!/^[a-z0-9_]{3,24}$/.test(cleanUsername)) {
        return {
          ok: false,
          error: 'Username must be 3–24 lowercase letters, numbers, or underscores.',
        };
      }
      if (!avatarUrl) {
        return { ok: false, error: 'Please choose an avatar.' };
      }
      if (!isSupabaseConfigured || !supabase || sessionKind !== 'authenticated') {
        return { ok: false, error: 'Internet connection is required to complete setup.' };
      }

      const { data: rpcRes, error: rpcErr } = await supabase.rpc('complete_user_profile', {
        p_full_name: trimmedName,
        p_username: cleanUsername,
        p_avatar_url: avatarUrl,
      });

      if (rpcErr) {
        return { ok: false, error: rpcErr.message };
      }

      const result = rpcRes as { ok?: boolean; error?: string } | null;
      if (!result?.ok) {
        const msgMap: Record<string, string> = {
          username_taken: 'That username is already taken. Please choose another.',
          invalid_username: 'Username must be 3–24 lowercase letters, numbers, or underscores.',
          invalid_full_name: 'Please enter your full name.',
          authentication_required: 'Please sign in again to continue.',
        };
        return {
          ok: false,
          error: (result?.error && msgMap[result.error]) || 'Could not save profile.',
        };
      }

      await supabase.auth.updateUser({
        data: {
          full_name: trimmedName,
          username: cleanUsername,
          avatar_url: avatarUrl,
          profile_completed: true,
        },
      });

      const updated: UserProfile = {
        ...user,
        fullName: trimmedName,
        username: cleanUsername,
        avatarUrl,
        profileCompleted: true,
      };
      setUser(updated);
      if (getRememberMePreference()) {
        saveLocalSessionUser(updated);
      }
      return { ok: true };
    },
    [sessionKind, user]
  );

  const updateProfile = useCallback(
    async (updates: Partial<Pick<UserProfile, 'fullName' | 'defaultCurrency'>>) => {
      if (!user) return;
      const updated = { ...user, ...updates };
      setUser(updated);
      if (isSupabaseConfigured && supabase && sessionKind === 'authenticated') {
        await supabase.auth.updateUser({
          data: { full_name: updated.fullName },
        });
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
    setIsPasswordRecovery(false);
    clearSignedOutState();
  }, [clearSignedOutState, sessionKind]);

  // Strict per-user trips (both owned "My Trips" and joined "Joined Trips")
  const userTrips = useMemo(() => {
    if (!user) return [];
    const joinedTripIds = new Set(
      data.members.filter((m) => m.userId === user.id).map((m) => m.tripId)
    );
    return data.trips.filter(
      (t) => t.organizerId === user.id || joinedTripIds.has(t.id)
    );
  }, [data.members, data.trips, user]);

  const getRoleForTrip = useCallback(
    (tripId: string): TripRole => {
      const trip = dataRef.current.trips.find((t) => t.id === tripId);
      return resolveTripRole(trip, dataRef.current.members, user?.id);
    },
    [user?.id]
  );

  const activeTrip = useMemo(() => {
    if (!userTrips.length) return null;
    return (
      userTrips.find((t) => t.id === data.activeTripId) ??
      userTrips.find((t) => !t.archived) ??
      userTrips[0]
    );
  }, [userTrips, data.activeTripId]);

  const activeTripId = activeTrip?.id ?? null;
  const activeTripRole: TripRole = useMemo(
    () => resolveTripRole(activeTrip, data.members, user?.id),
    [activeTrip, data.members, user?.id]
  );
  const isActiveTripAdmin = activeTripRole === 'admin';

  const canEditExpense = useCallback(
    (expense: Expense): boolean => {
      if (!user) return false;
      const trip = data.trips.find((t) => t.id === expense.tripId);
      if (!trip) return false;
      const role = resolveTripRole(trip, data.members, user.id);
      if (role === 'admin') return !trip.readOnly;
      if (trip.readOnly) return false;
      return !expense.createdByUserId || expense.createdByUserId === user.id;
    },
    [data.members, data.trips, user]
  );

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
  const tripInvitations = useMemo(
    () => (data.tripInvitations ?? []).filter((inv) => inv.tripId === activeTripId),
    [data.tripInvitations, activeTripId]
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
      const trimmedName = input.name.trim();
      if (!trimmedName) {
        throw new Error('Trip name is required.');
      }
      if (!input.startDate || !input.endDate || input.endDate < input.startDate) {
        throw new Error('End date cannot be earlier than start date.');
      }
      const derivedStatus = deriveTripStatusFromDates(input.startDate, input.endDate);
      const newTrip: Trip = {
        ...input,
        name: trimmedName,
        destination: (input.destination || trimmedName).trim(),
        currency: input.currency || 'INR',
        estimatedBudgetMinor: input.estimatedBudgetMinor ?? 0,
        expectedContributionMinor: input.expectedContributionMinor ?? 0,
        status: derivedStatus,
        id: tripId,
        organizerId: user.id,
        archived: false,
        readOnly: false,
        createdAt: now,
        updatedAt: now,
      };
      const leadMember: Member = {
        id: generateId('mem'),
        tripId,
        userId: user.id,
        role: 'admin',
        email: user.email || undefined,
        fullName: user.fullName || 'Trip Lead',
        username: user.username,
        avatarUrl: user.avatarUrl,
        expectedContributionMinor: 0,
        fundMinor: 0,
        payMode: 'cash',
        createdAt: now,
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
        members: [...prev.members, leadMember],
        activityLogs: [log, ...prev.activityLogs],
        activeTripId: tripId,
      }));
      void queueMutation('trip', 'upsert', newTrip);
      defaultCats.forEach((cat) => {
        void queueMutation('category', 'upsert', cat);
      });
      void queueMutation('member', 'upsert', leadMember);
      pushToast({ title: 'Trip created', description: newTrip.name, variant: 'success' });
      return newTrip;
    },
    [appendLog, pushToast, queueMutation, user]
  );

  const updateTrip = useCallback(
    (tripId: string, updates: Partial<Trip>) => {
      if (getRoleForTrip(tripId) !== 'admin') return;
      const existing = data.trips.find((t) => t.id === tripId);
      if (!existing) return;

      const nextStart = updates.startDate ?? existing.startDate;
      const nextEnd = updates.endDate ?? existing.endDate;
      if (nextStart && nextEnd && nextEnd < nextStart) return;

      const nextName =
        updates.name !== undefined ? updates.name.trim() : existing.name;
      if (!nextName) return;

      const isManuallyClosed = existing.readOnly && existing.status === 'completed';
      const nextStatus: TripStatus =
        updates.status !== undefined
          ? updates.status
          : isManuallyClosed
            ? 'completed'
            : updates.startDate !== undefined || updates.endDate !== undefined
              ? deriveTripStatusFromDates(nextStart, nextEnd)
              : existing.status;
      const nextReadOnly =
        updates.readOnly !== undefined
          ? updates.readOnly
          : isManuallyClosed
            ? true
            : existing.readOnly;

      const mergedUpdates: Partial<Trip> = {
        ...updates,
        name: nextName,
        status: nextStatus,
        readOnly: nextReadOnly,
        updatedAt: new Date().toISOString(),
      };
      const updated = { ...existing, ...mergedUpdates };
      setData((prev) => ({
        ...prev,
        trips: prev.trips.map((t) => (t.id === tripId ? { ...t, ...mergedUpdates } : t)),
      }));
      void queueMutation('trip', 'upsert', updated);
    },
    [data.trips, getRoleForTrip, queueMutation]
  );

  const setTripStatus = useCallback(
    (tripId: string, status: TripStatus) => {
      if (getRoleForTrip(tripId) !== 'admin') return;
      const existing = data.trips.find((t) => t.id === tripId);
      const readOnly = status === 'completed';
      const nextStatus =
        readOnly
          ? 'completed'
          : existing
            ? deriveTripStatusFromDates(existing.startDate, existing.endDate)
            : status;
      const updated = existing
        ? { ...existing, status: nextStatus, readOnly, updatedAt: new Date().toISOString() }
        : null;
      const log = appendLog(
        tripId,
        'trip',
        'status_changed',
        readOnly ? 'Closed trip (read-only mode)' : `Reopened trip as ${nextStatus}`
      );
      setData((prev) => ({
        ...prev,
        trips: prev.trips.map((t) =>
          t.id === tripId
            ? { ...t, status: nextStatus, readOnly, updatedAt: new Date().toISOString() }
            : t
        ),
        activityLogs: [log, ...prev.activityLogs],
      }));
      if (updated) void queueMutation('trip', 'upsert', updated);
      pushToast({
        title: readOnly ? 'Trip closed' : 'Trip reopened',
        description: readOnly ? 'Trip is now in read-only mode.' : 'Editing is enabled again.',
        variant: 'success',
      });
    },
    [appendLog, data.trips, getRoleForTrip, pushToast, queueMutation]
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
      void queueMutation('trip', 'upsert', copyTrip);
      copyCats.forEach((cat) => void queueMutation('category', 'upsert', cat));
      copyMembers.forEach((m) => void queueMutation('member', 'upsert', m));
      pushToast({ title: 'Trip duplicated', description: copyTrip.name, variant: 'success' });
      return copyTrip;
    },
    [data.categories, data.members, pushToast, queueMutation, user?.id, userTrips]
  );

  const deleteTrip = useCallback(
    (tripId: string) => {
      if (getRoleForTrip(tripId) !== 'admin') return;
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
          tripInvitations: (prev.tripInvitations ?? []).filter((inv) => inv.tripId !== tripId),
          activityLogs: prev.activityLogs.filter((l) => l.tripId !== tripId),
          activeTripId:
            prev.activeTripId === tripId ? remainingTrips[0]?.id ?? null : prev.activeTripId,
        };
      });
      void queueMutation('trip', 'delete', { id: tripId });
      pushToast({ title: 'Trip deleted' });
    },
    [getRoleForTrip, pushToast, queueMutation]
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
      if (getRoleForTrip(tripId) !== 'admin') return cat;
      const log = appendLog(tripId, 'budget', 'added', `Added category "${cat.name}"`);
      setData((prev) => ({
        ...prev,
        categories: [...prev.categories, cat],
        activityLogs: [log, ...prev.activityLogs],
      }));
      void queueMutation('category', 'upsert', cat);
      return cat;
    },
    [appendLog, getRoleForTrip, queueMutation]
  );

  const updateCategoryBudget = useCallback(
    (categoryId: string, budgetMinor: number) => {
      const sanitized = Math.max(0, budgetMinor);
      const existing = data.categories.find((c) => c.id === categoryId);
      if (!existing || getRoleForTrip(existing.tripId) !== 'admin') return;
      const log = appendLog(existing.tripId, 'budget', 'updated', `Updated budget for "${existing.name}"`);
      setData((prev) => ({
        ...prev,
        categories: prev.categories.map((c) =>
          c.id === categoryId ? { ...c, budgetMinor: sanitized } : c
        ),
        activityLogs: [log, ...prev.activityLogs],
      }));
      void queueMutation('category', 'upsert', { ...existing, budgetMinor: sanitized });
    },
    [appendLog, data.categories, getRoleForTrip, queueMutation]
  );

  // Members
  const addMember = useCallback(
    (tripId: string, input: Omit<Member, 'id' | 'tripId' | 'createdAt'>): Member => {
      const member: Member = {
        ...input,
        role: input.role ?? 'member',
        fundMinor: Math.max(0, Math.round(input.fundMinor ?? 0)),
        payMode: input.payMode ?? 'cash',
        id: generateId('mem'),
        tripId,
        createdAt: new Date().toISOString(),
      };
      if (getRoleForTrip(tripId) !== 'admin') return member;
      const log = appendLog(tripId, 'member', 'added', `Added member ${member.fullName}`);

      const currentMemberIds = dataRef.current.members
        .filter((m) => m.tripId === tripId)
        .map((m) => m.id);
      const nextMemberIds = [...currentMemberIds, member.id];
      const now = new Date().toISOString();
      const updatedSharedExpenses: Expense[] = [];

      setData((prev) => {
        const nextMembers = [...prev.members, member];
        const allTripMemberIds = nextMembers.filter((m) => m.tripId === tripId).map((m) => m.id);
        const nextExpenses = prev.expenses.map((exp) => {
          if (exp.tripId !== tripId || !isSharedEqualExpense(exp)) return exp;
          const updated: Expense = {
            ...exp,
            splitType: 'equal_all',
            splits: buildEqualSplits(exp.id, exp.amountMinor, allTripMemberIds),
            updatedAt: now,
          };
          return updated;
        });
        return {
          ...prev,
          members: nextMembers,
          expenses: nextExpenses,
          activityLogs: [log, ...prev.activityLogs],
        };
      });

      for (const exp of dataRef.current.expenses) {
        if (exp.tripId === tripId && isSharedEqualExpense(exp)) {
          updatedSharedExpenses.push({
            ...exp,
            splitType: 'equal_all',
            splits: buildEqualSplits(exp.id, exp.amountMinor, nextMemberIds),
            updatedAt: now,
          });
        }
      }

      void queueMutation('member', 'upsert', member);
      updatedSharedExpenses.forEach((exp) => {
        void queueMutation('expense', 'upsert', exp);
      });
      return member;
    },
    [appendLog, getRoleForTrip, queueMutation]
  );

  const updateMember = useCallback(
    (memberId: string, updates: Partial<Member>) => {
      const existing = data.members.find((m) => m.id === memberId);
      if (!existing || getRoleForTrip(existing.tripId) !== 'admin') return;
      const updatedMember: Member = { ...existing, ...updates };
      const log = appendLog(
        existing.tripId,
        'member',
        'updated',
        `Updated member ${updatedMember.fullName}`
      );
      setData((prev) => ({
        ...prev,
        members: prev.members.map((m) => (m.id === memberId ? { ...m, ...updates } : m)),
        activityLogs: [log, ...prev.activityLogs],
      }));
      void queueMutation('member', 'upsert', updatedMember);
    },
    [appendLog, data.members, getRoleForTrip, queueMutation]
  );

  const updateMemberFund = useCallback(
    (memberId: string, fundMinor: number) => {
      const sanitized = Math.max(0, Math.round(fundMinor));
      const existing = data.members.find((m) => m.id === memberId);
      if (!existing || getRoleForTrip(existing.tripId) !== 'admin') return;
      const updatedMember: Member = { ...existing, fundMinor: sanitized };
      const log = appendLog(
        existing.tripId,
        'contribution',
        'updated',
        `Updated contribution for ${existing.fullName}`
      );
      setData((prev) => ({
        ...prev,
        members: prev.members.map((m) =>
          m.id === memberId ? { ...m, fundMinor: sanitized } : m
        ),
        activityLogs: [log, ...prev.activityLogs],
      }));
      void queueMutation('member', 'upsert', updatedMember);
    },
    [appendLog, data.members, getRoleForTrip, queueMutation]
  );

  const deleteMember = useCallback(
    (memberId: string): { ok: boolean; error?: string } => {
      const removedIndex = data.members.findIndex((m) => m.id === memberId);
      if (removedIndex === -1) return { ok: false, error: 'Member not found.' };
      const removedMember = data.members[removedIndex];
      const ownerTrip = data.trips.find((t) => t.id === removedMember.tripId);
      if (getRoleForTrip(removedMember.tripId) !== 'admin') {
        return { ok: false, error: 'Only the Trip Lead can remove members.' };
      }
      if (
        removedMember.role === 'admin' ||
        (ownerTrip && removedMember.userId && ownerTrip.organizerId === removedMember.userId)
      ) {
        return {
          ok: false,
          error: 'Cannot remove the Trip Lead. Transfer ownership first.',
        };
      }

      const tripExpensesList = data.expenses.filter((e) => e.tripId === removedMember.tripId);
      const expenseUsageCount = getMemberExplicitExpenseUsageCount(memberId, tripExpensesList);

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

      const remainingTripMemberIds = data.members
        .filter((m) => m.tripId === removedMember.tripId && m.id !== memberId)
        .map((m) => m.id);
      const now = new Date().toISOString();
      const updatedSharedExpenses: Expense[] = [];

      setData((prev) => {
        const nextMembers = prev.members.filter((m) => m.id !== memberId);
        const remIds = nextMembers
          .filter((m) => m.tripId === removedMember.tripId)
          .map((m) => m.id);
        return {
          ...prev,
          members: nextMembers,
          contributions: prev.contributions.filter((c) => c.memberId !== memberId),
          expenses: prev.expenses.map((exp) => {
            if (exp.tripId !== removedMember.tripId || !isSharedEqualExpense(exp)) return exp;
            return {
              ...exp,
              splitType: 'equal_all',
              splits: buildEqualSplits(exp.id, exp.amountMinor, remIds),
              updatedAt: now,
            };
          }),
          activityLogs: [log, ...prev.activityLogs],
        };
      });

      for (const exp of tripExpensesList) {
        if (isSharedEqualExpense(exp)) {
          updatedSharedExpenses.push({
            ...exp,
            splitType: 'equal_all',
            splits: buildEqualSplits(exp.id, exp.amountMinor, remainingTripMemberIds),
            updatedAt: now,
          });
        }
      }

      void queueMutation('member', 'delete', {
        id: removedMember.id,
        tripId: removedMember.tripId,
      });
      updatedSharedExpenses.forEach((exp) => {
        void queueMutation('expense', 'upsert', exp);
      });

      pushToast({
        title: 'Member deleted',
        description: `${removedMember.fullName} removed from trip.`,
        durationMs: 6000,
        undoAction: () => {
          const restoreNow = new Date().toISOString();
          const restoredIds = [...remainingTripMemberIds, removedMember.id];
          setData((prev) => {
            if (prev.members.some((m) => m.id === removedMember.id)) return prev;
            const restoredMembers = [...prev.members];
            const insertAt = Math.min(removedIndex, restoredMembers.length);
            restoredMembers.splice(insertAt, 0, removedMember);
            const nextTripIds = restoredMembers
              .filter((m) => m.tripId === removedMember.tripId)
              .map((m) => m.id);
            return {
              ...prev,
              members: restoredMembers,
              contributions: [...prev.contributions, ...removedContributions],
              expenses: prev.expenses.map((exp) => {
                if (exp.tripId !== removedMember.tripId || !isSharedEqualExpense(exp)) return exp;
                return {
                  ...exp,
                  splitType: 'equal_all',
                  splits: buildEqualSplits(exp.id, exp.amountMinor, nextTripIds),
                  updatedAt: restoreNow,
                };
              }),
            };
          });
          void queueMutation('member', 'upsert', removedMember);
          for (const exp of dataRef.current.expenses) {
            if (exp.tripId === removedMember.tripId && isSharedEqualExpense(exp)) {
              void queueMutation('expense', 'upsert', {
                ...exp,
                splitType: 'equal_all',
                splits: buildEqualSplits(exp.id, exp.amountMinor, restoredIds),
                updatedAt: restoreNow,
              });
            }
          }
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
        syncStatus: 'pending',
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

  const updateContribution = useCallback(
    (id: string, updates: Partial<Contribution>) => {
      const existing = data.contributions.find((c) => c.id === id);
      setData((prev) => ({
        ...prev,
        contributions: prev.contributions.map((c) => (c.id === id ? { ...c, ...updates } : c)),
      }));
      if (existing) void queueMutation('contribution', 'upsert', { ...existing, ...updates });
    },
    [data.contributions, queueMutation]
  );

  const deleteContribution = useCallback(
    (id: string) => {
      const removed = data.contributions.find((c) => c.id === id);
      if (!removed) return;
      setData((prev) => ({
        ...prev,
        contributions: prev.contributions.filter((c) => c.id !== id),
      }));
      void queueMutation('contribution', 'delete', { id });
      pushToast({
        title: 'Contribution deleted',
        undoAction: () => {
          setData((prev) => ({
            ...prev,
            contributions: [removed, ...prev.contributions],
          }));
          void queueMutation('contribution', 'upsert', removed);
        },
      });
    },
    [data.contributions, pushToast, queueMutation]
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
        createdByUserId: input.createdByUserId ?? user?.id,
        createdByName: input.createdByName ?? resolveActorName(input.tripId),
        createdAt: now,
        updatedAt: now,
        syncStatus: 'pending',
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
    [appendLog, data.members, pushToast, queueMutation, resolveActorName, user?.id]
  );

  const updateExpense = useCallback(
    (id: string, updates: Partial<Expense>) => {
      const existing = data.expenses.find((e) => e.id === id);
      if (!existing) return;
      if (!canEditExpense(existing)) {
        pushToast({
          title: 'Permission denied',
          description: 'You can only edit your own expenses while the trip is active.',
          variant: 'error',
        });
        return;
      }
      const updated = { ...existing, ...updates, updatedAt: new Date().toISOString() };
      const log = appendLog(existing.tripId, 'expense', 'edited', `Edited expense "${updated.title}"`);
      setData((prev) => ({
        ...prev,
        expenses: prev.expenses.map((e) => (e.id === id ? updated : e)),
        activityLogs: [log, ...prev.activityLogs],
      }));
      void queueMutation('expense', 'upsert', updated);
    },
    [appendLog, canEditExpense, data.expenses, pushToast, queueMutation]
  );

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
        splits: src.splits.map((s) => ({
          ...s,
          id: generateId('split'),
          expenseId: newId,
        })),
        createdByUserId: user?.id,
        createdByName: resolveActorName(src.tripId),
        createdAt: now,
        updatedAt: now,
      };
      const log = appendLog(src.tripId, 'expense', 'added', `Duplicated expense "${copy.title}"`);
      setData((prev) => ({
        ...prev,
        expenses: [copy, ...prev.expenses],
        activityLogs: [log, ...prev.activityLogs],
      }));
      void queueMutation('expense', 'upsert', copy);
      pushToast({ title: 'Expense duplicated', variant: 'success' });
    },
    [appendLog, data.expenses, pushToast, queueMutation, resolveActorName, user?.id]
  );

  const deleteExpense = useCallback(
    (id: string) => {
      const removed = data.expenses.find((e) => e.id === id);
      if (!removed) return;
      if (!canEditExpense(removed)) {
        pushToast({
          title: 'Permission denied',
          description: 'You can only delete your own expenses while the trip is active.',
          variant: 'error',
        });
        return;
      }
      const log = appendLog(removed.tripId, 'expense', 'deleted', `Deleted expense "${removed.title}"`);
      setData((prev) => ({
        ...prev,
        expenses: prev.expenses.filter((e) => e.id !== id),
        activityLogs: [log, ...prev.activityLogs],
      }));
      void queueMutation('expense', 'delete', { id });
      pushToast({
        title: `Deleted "${removed.title}"`,
        undoAction: () => {
          setData((prev) => ({
            ...prev,
            expenses: [removed, ...prev.expenses],
          }));
          void queueMutation('expense', 'upsert', removed);
        },
      });
    },
    [appendLog, canEditExpense, data.expenses, pushToast, queueMutation]
  );

  // Settlements
  const recordSettlement = useCallback(
    (input: Omit<SettlementRecord, 'id' | 'createdAt'>) => {
      if (getRoleForTrip(input.tripId) !== 'admin') return;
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
      void queueMutation('settlement', 'upsert', record);
      pushToast({ title: 'Settlement updated', variant: 'success' });
    },
    [appendLog, data.members, getRoleForTrip, pushToast, queueMutation]
  );

  const toggleSettlementStatus = useCallback(
    (settlementId: string) => {
      const existing = data.settlements.find((s) => s.id === settlementId);
      if (!existing || getRoleForTrip(existing.tripId) !== 'admin') return;
      const updated = {
        ...existing,
        status: (existing.status === 'completed' ? 'pending' : 'completed') as SettlementRecord['status'],
        completedAt:
          existing.status === 'completed' ? undefined : new Date().toISOString(),
      };
      setData((prev) => ({
        ...prev,
        settlements: prev.settlements.map((s) =>
          s.id === settlementId ? updated : s
        ),
      }));
      void queueMutation('settlement', 'upsert', updated);
    },
    [data.settlements, getRoleForTrip, queueMutation]
  );

  const deleteSettlement = useCallback(
    (settlementId: string) => {
      const existing = data.settlements.find((s) => s.id === settlementId);
      if (!existing || getRoleForTrip(existing.tripId) !== 'admin') return;
      const log = appendLog(existing.tripId, 'settlement', 'deleted', 'Deleted settlement record');
      setData((prev) => ({
        ...prev,
        settlements: prev.settlements.filter((s) => s.id !== settlementId),
        activityLogs: [log, ...prev.activityLogs],
      }));
      void queueMutation('settlement', 'delete', { id: settlementId });
    },
    [appendLog, data.settlements, getRoleForTrip, queueMutation]
  );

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
      void queueMutation('share', 'upsert', share);
      return share;
    },
    [appendLog, queueMutation]
  );

  const revokeShareLink = useCallback(
    (shareId: string) => {
      const existing = data.sharedReports.find((r) => r.id === shareId);
      setData((prev) => ({
        ...prev,
        sharedReports: prev.sharedReports.map((r) =>
          r.id === shareId ? { ...r, isRevoked: true } : r
        ),
      }));
      if (existing) {
        void queueMutation('share', 'upsert', { ...existing, isRevoked: true });
      }
      pushToast({ title: 'Share link revoked' });
    },
    [data.sharedReports, pushToast, queueMutation]
  );

  const updateSharePrivacy = useCallback(
    (shareId: string, updates: { includePhoneNumbers?: boolean; includeScreenshots?: boolean }) => {
      const existing = data.sharedReports.find((r) => r.id === shareId);
      setData((prev) => ({
        ...prev,
        sharedReports: prev.sharedReports.map((r) =>
          r.id === shareId ? { ...r, ...updates } : r
        ),
      }));
      if (existing) {
        void queueMutation('share', 'upsert', { ...existing, ...updates });
      }
    },
    [data.sharedReports, queueMutation]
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

  const dismissPendingInvite = useCallback(() => {
    setPendingInviteToken(null);
    setPendingInvitePreview(null);
    clearInviteUrlFromAddressBar();
    try {
      localStorage.removeItem(PENDING_INVITE_KEY);
    } catch {
      // ignore
    }
  }, []);

  const previewTripInvitation = useCallback(
    async (rawInput: string): Promise<InvitationPreview> => {
      const tokenOrCode = extractInviteCodeOrToken(rawInput);
      if (!tokenOrCode) {
        return { valid: false, error: 'Enter a valid invitation link or join code.' };
      }
      if (!isSupabaseConfigured || !supabase) {
        return { valid: false, error: 'Cloud connection is required to look up trip invitations.' };
      }
      const { data: preview, error } = await supabase.rpc('get_trip_invitation_preview', {
        p_token_or_code: tokenOrCode,
      });
      if (error || !preview) {
        return { valid: false, error: error?.message ?? 'Could not validate invitation.' };
      }
      return preview as InvitationPreview;
    },
    []
  );

  useEffect(() => {
    if (!pendingInviteToken || !isSupabaseConfigured || !supabase) {
      setPendingInvitePreview(null);
      return;
    }
    let active = true;
    void previewTripInvitation(pendingInviteToken).then((res) => {
      if (active) setPendingInvitePreview(res);
    });
    return () => {
      active = false;
    };
  }, [pendingInviteToken, previewTripInvitation]);

  const acceptTripInvitation = useCallback(
    async (
      rawInput: string,
      linkMemberId?: string,
      memberName?: string
    ): Promise<{ ok: boolean; tripId?: string; status?: string; error?: string }> => {
      if (!user || sessionKind !== 'authenticated') {
        return { ok: false, error: 'Please sign in first to join this trip.' };
      }
      if (!isSupabaseConfigured || !supabase) {
        return { ok: false, error: 'Cloud sync is required to join a shared trip.' };
      }
      const tokenOrCode = extractInviteCodeOrToken(rawInput);
      if (!tokenOrCode) {
        return { ok: false, error: 'Invalid invitation link.' };
      }

      const { data: resData, error } = await supabase.rpc('accept_trip_invitation', {
        p_token_or_code: tokenOrCode,
        p_link_member_id: linkMemberId ?? null,
        p_member_name: memberName?.trim() || null,
      });

      if (error || !resData || resData.error) {
        const errCode = resData?.error || error?.message || 'Could not join trip.';
        const friendly =
          errCode === 'invalid_or_expired_invite'
            ? 'This invitation link or code is invalid or has been revoked.'
            : errCode === 'trip_unavailable'
              ? 'This trip is archived or no longer available.'
              : String(errCode);
        return { ok: false, error: friendly };
      }

      const joinedTripId = String(resData.tripId);
      dismissPendingInvite();
      await pullAndMergeCloudData(user.id, { profile: user });
      setData((prev) => ({ ...prev, activeTripId: joinedTripId }));
      pushToast({
        title: resData.status === 'already_member' ? 'Opened shared trip' : 'Joined shared trip',
        description: 'All trip expenses, members, and settlements are synced.',
        variant: 'success',
      });
      return { ok: true, tripId: joinedTripId, status: String(resData.status) };
    },
    [dismissPendingInvite, pullAndMergeCloudData, pushToast, sessionKind, user]
  );

  const refreshPendingTripInvites = useCallback(async () => {
    if (!user || sessionKind !== 'authenticated' || !isSupabaseConfigured || !supabase) {
      setPendingTripInvites([]);
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    try {
      const { data: rows, error } = await supabase.rpc('get_my_pending_trip_invites');
      if (error || !Array.isArray(rows)) return;
      const mapped: PendingTripInvite[] = rows.map((r: Record<string, unknown>) => ({
        requestId: String(r.request_id),
        tripId: String(r.trip_id),
        tripName: String(r.trip_name),
        startDate: String(r.start_date),
        endDate: String(r.end_date),
        invitedByName: String(r.invited_by_name ?? 'Trip Member'),
        createdAt: String(r.created_at),
      }));
      setPendingTripInvites(mapped);
    } catch {
      // ignore offline or transient errors
    }
  }, [sessionKind, user]);

  useEffect(() => {
    refreshInvitesRef.current = refreshPendingTripInvites;
    if (!user || sessionKind !== 'authenticated' || user.profileCompleted === false) return;
    void refreshPendingTripInvites();
  }, [refreshPendingTripInvites, sessionKind, user, isCloudSynced]);

  const searchRegisteredUsers = useCallback(
    async (query: string, tripId?: string): Promise<RegisteredUserMatch[]> => {
      const trimmed = query.trim();
      if (!trimmed || !isSupabaseConfigured || !supabase || sessionKind !== 'authenticated') {
        return [];
      }
      const { data: rows, error } = await supabase.rpc('search_registered_users', {
        p_query: trimmed,
        p_trip_id: tripId ?? null,
      });
      if (error || !Array.isArray(rows)) return [];
      return rows.map((r: Record<string, unknown>) => ({
        userId: String(r.user_id),
        fullName: String(r.full_name ?? ''),
        username: r.username ? String(r.username) : undefined,
        avatarUrl: r.avatar_url ? String(r.avatar_url) : undefined,
        alreadyMember: Boolean(r.already_member),
        pendingInvite: Boolean(r.pending_invite),
      }));
    },
    [sessionKind]
  );

  const addRegisteredUserToTrip = useCallback(
    async (
      tripId: string,
      targetUserId: string
    ): Promise<{ ok: boolean; status?: string; error?: string }> => {
      if (!user || sessionKind !== 'authenticated' || !isSupabaseConfigured || !supabase) {
        return { ok: false, error: 'Internet connection is required to add members.' };
      }
      const { data: resData, error } = await supabase.rpc('add_registered_user_to_trip', {
        p_trip_id: tripId,
        p_target_user_id: targetUserId,
      });
      if (error) {
        return { ok: false, error: error.message };
      }
      const res = (resData ?? {}) as {
        ok?: boolean;
        status?: string;
        error?: string;
        fullName?: string;
      };
      if (!res.ok) {
        const msgMap: Record<string, string> = {
          not_a_trip_member: 'Only trip members can add other users.',
          trip_unavailable: 'This trip is closed or unavailable.',
          user_not_found: 'User not found.',
        };
        return { ok: false, error: (res.error && msgMap[res.error]) || 'Could not add member.' };
      }

      await pullAndMergeCloudData(user.id, { profile: user });
      if (res.status === 'already_member') {
        pushToast({
          title: `${res.fullName ?? 'User'} is already on this trip`,
          variant: 'default',
        });
      } else {
        pushToast({
          title: `Added ${res.fullName ?? 'member'}`,
          variant: 'success',
        });
      }
      return { ok: true, status: res.status };
    },
    [pullAndMergeCloudData, pushToast, sessionKind, user]
  );

  const inviteUserToTrip = useCallback(
    async (tripId: string, targetUserId: string): Promise<{ ok: boolean; error?: string }> => {
      if (!user || sessionKind !== 'authenticated' || !isSupabaseConfigured || !supabase) {
        return { ok: false, error: 'Internet connection is required to invite users.' };
      }
      const { data: resData, error } = await supabase.rpc('invite_user_to_trip', {
        p_trip_id: tripId,
        p_target_user_id: targetUserId,
      });
      if (error) {
        return { ok: false, error: error.message };
      }
      const res = (resData ?? {}) as { ok?: boolean; error?: string; fullName?: string };
      if (!res.ok) {
        const msgMap: Record<string, string> = {
          already_member: 'This user is already a member of this trip.',
          not_a_trip_member: 'Only trip members can invite other users.',
          trip_unavailable: 'This trip is closed or unavailable.',
          user_not_found: 'User not found.',
        };
        return { ok: false, error: (res.error && msgMap[res.error]) || 'Could not send invitation.' };
      }
      pushToast({
        title: 'Invitation sent',
        description: res.fullName ? `${res.fullName} will be notified to join.` : undefined,
        variant: 'success',
      });
      await pullAndMergeCloudData(user.id, { profile: user });
      return { ok: true };
    },
    [pullAndMergeCloudData, pushToast, sessionKind, user]
  );

  const respondToTripInvite = useCallback(
    async (
      requestId: string,
      accept: boolean
    ): Promise<{ ok: boolean; status?: string; tripId?: string; error?: string }> => {
      if (!user || sessionKind !== 'authenticated' || !isSupabaseConfigured || !supabase) {
        return { ok: false, error: 'Internet connection is required.' };
      }
      const { data: resData, error } = await supabase.rpc('respond_to_trip_invite', {
        p_request_id: requestId,
        p_accept: accept,
      });
      if (error) {
        return { ok: false, error: error.message };
      }
      const res = (resData ?? {}) as { ok?: boolean; status?: string; tripId?: string; error?: string };
      if (!res.ok) {
        return { ok: false, error: res.error ?? 'Could not respond to invitation.' };
      }
      setPendingTripInvites((prev) => prev.filter((item) => item.requestId !== requestId));
      if (accept && res.tripId) {
        const joinedTripId = res.tripId;
        await pullAndMergeCloudData(user.id, { profile: user });
        setData((prev) => ({ ...prev, activeTripId: joinedTripId }));
        pushToast({ title: 'Joined trip', variant: 'success' });
      } else {
        pushToast({ title: 'Invitation declined' });
      }
      return { ok: true, status: res.status, tripId: res.tripId };
    },
    [pullAndMergeCloudData, pushToast, sessionKind, user]
  );

  const transferTripOwnership = useCallback(
    async (tripId: string, newLeadMemberId: string): Promise<{ ok: boolean; error?: string }> => {
      if (!user || sessionKind !== 'authenticated' || !isSupabaseConfigured || !supabase) {
        return { ok: false, error: 'Internet connection is required to transfer ownership.' };
      }
      if (getRoleForTrip(tripId) !== 'admin') {
        return { ok: false, error: 'Only the Trip Lead can transfer ownership.' };
      }
      const { data: resData, error } = await supabase.rpc('transfer_trip_ownership', {
        p_trip_id: tripId,
        p_new_lead_member_id: newLeadMemberId,
      });
      if (error) {
        return { ok: false, error: error.message };
      }
      const res = (resData ?? {}) as {
        ok?: boolean;
        error?: string;
        newOrganizerId?: string;
        newLeadMemberId?: string;
      };
      if (!res.ok || !res.newOrganizerId) {
        const msgMap: Record<string, string> = {
          only_trip_lead_can_transfer: 'Only the current Trip Lead can transfer ownership.',
          target_must_be_registered_member: 'Only a linked registered member can become Trip Lead.',
        };
        return { ok: false, error: (res.error && msgMap[res.error]) || 'Transfer failed.' };
      }
      setData((prev) => ({
        ...prev,
        trips: prev.trips.map((t) =>
          t.id === tripId ? { ...t, organizerId: res.newOrganizerId! } : t
        ),
        members: prev.members.map((m) =>
          m.tripId === tripId
            ? { ...m, role: m.id === newLeadMemberId ? 'admin' : 'member' }
            : m
        ),
      }));
      pushToast({ title: 'Trip Lead transferred', variant: 'success' });
      await pullAndMergeCloudData(user.id, { profile: user });
      return { ok: true };
    },
    [getRoleForTrip, pullAndMergeCloudData, pushToast, sessionKind, user]
  );

  const createOrGetTripInvitation = useCallback(
    (tripId: string): TripInvitation | null => {
      if (!user) return null;
      const targetTrip = (dataRef.current.trips ?? []).find((t) => t.id === tripId);
      const isMember =
        targetTrip?.organizerId === user.id ||
        dataRef.current.members.some((m) => m.tripId === tripId && m.userId === user.id);
      if (!isMember) return null;
      const existing = (dataRef.current.tripInvitations ?? []).find(
        (inv) => inv.tripId === tripId && inv.isActive
      );

      // Automatically shorten/slugify any legacy un-slugged or overly long invitation token
      const needsShortening =
        existing &&
        (!existing.inviteToken.includes('-') ||
          /^[0-9a-f]{24,}$/i.test(existing.inviteToken) ||
          existing.inviteToken.length > 36);
      if (existing && !needsShortening) return existing;

      if (existing && needsShortening) {
        const shortened: TripInvitation = {
          ...existing,
          inviteToken: generateTripInviteToken(targetTrip?.name ?? 'trip'),
        };
        setData((prev) => ({
          ...prev,
          tripInvitations: (prev.tripInvitations ?? []).map((inv) =>
            inv.id === existing.id ? shortened : inv
          ),
        }));
        void queueMutation('invitation', 'upsert', shortened);
        return shortened;
      }

      const inv: TripInvitation = {
        id: generateId('inv'),
        tripId,
        inviteToken: generateTripInviteToken(targetTrip?.name ?? 'trip'),
        joinCode: generateJoinCode(),
        createdBy: user.id,
        isActive: true,
        createdAt: new Date().toISOString(),
      };
      const log = appendLog(tripId, 'invitation', 'created', 'Generated trip invitation link');
      setData((prev) => ({
        ...prev,
        tripInvitations: [inv, ...(prev.tripInvitations ?? [])],
        activityLogs: [log, ...prev.activityLogs],
      }));
      void queueMutation('invitation', 'upsert', inv);
      return inv;
    },
    [appendLog, queueMutation, user]
  );

  const regenerateTripInvitation = useCallback(
    (tripId: string): TripInvitation | null => {
      if (!user || getRoleForTrip(tripId) !== 'admin') return null;
      const activeExisting = (dataRef.current.tripInvitations ?? []).filter(
        (inv) => inv.tripId === tripId && inv.isActive
      );
      const targetTrip = (dataRef.current.trips ?? []).find((t) => t.id === tripId);
      const nextInv: TripInvitation = {
        id: generateId('inv'),
        tripId,
        inviteToken: generateTripInviteToken(targetTrip?.name ?? 'trip'),
        joinCode: generateJoinCode(),
        createdBy: user.id,
        isActive: true,
        createdAt: new Date().toISOString(),
      };
      const log = appendLog(tripId, 'invitation', 'regenerated', 'Generated new trip invitation link');
      setData((prev) => ({
        ...prev,
        tripInvitations: [
          nextInv,
          ...(prev.tripInvitations ?? []).map((inv) =>
            inv.tripId === tripId && inv.isActive ? { ...inv, isActive: false } : inv
          ),
        ],
        activityLogs: [log, ...prev.activityLogs],
      }));
      activeExisting.forEach((oldInv) => {
        void queueMutation('invitation', 'upsert', { ...oldInv, isActive: false });
      });
      void queueMutation('invitation', 'upsert', nextInv);
      pushToast({ title: 'New invitation link generated', variant: 'success' });
      return nextInv;
    },
    [appendLog, getRoleForTrip, pushToast, queueMutation, user]
  );

  const revokeTripInvitation = useCallback(
    (invitationId: string) => {
      const existing = (dataRef.current.tripInvitations ?? []).find(
        (inv) => inv.id === invitationId
      );
      if (!existing || getRoleForTrip(existing.tripId) !== 'admin') return;
      const updated = { ...existing, isActive: false };
      const log = appendLog(existing.tripId, 'invitation', 'revoked', 'Revoked trip invitation link');
      setData((prev) => ({
        ...prev,
        tripInvitations: (prev.tripInvitations ?? []).map((inv) =>
          inv.id === invitationId ? updated : inv
        ),
        activityLogs: [log, ...prev.activityLogs],
      }));
      void queueMutation('invitation', 'upsert', updated);
      pushToast({ title: 'Invitation link revoked' });
    },
    [appendLog, getRoleForTrip, pushToast, queueMutation]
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
        normalized.trips.forEach((t) => void queueMutation('trip', 'upsert', t));
        normalized.categories.forEach((c) => void queueMutation('category', 'upsert', c));
        normalized.members.forEach((m) => void queueMutation('member', 'upsert', m));
        normalized.contributions.forEach((c) => void queueMutation('contribution', 'upsert', c));
        normalized.expenses.forEach((e) => void queueMutation('expense', 'upsert', e));
        normalized.settlements.forEach((s) => void queueMutation('settlement', 'upsert', s));
        normalized.sharedReports.forEach((r) => void queueMutation('share', 'upsert', r));
        normalized.activityLogs.forEach((l) => void queueMutation('activity', 'upsert', l));
        pushToast({ title: 'Backup restored', variant: 'success' });
        return { ok: true };
      } catch {
        return { ok: false, error: 'Could not parse JSON backup file.' };
      }
    },
    [pushToast, queueMutation, sessionKind, user]
  );

  useEffect(() => {
    (window as unknown as Record<string, unknown>).__clearTripLedger = clearAllOfflineData;
  }, []);

  const value: TripLedgerContextValue = {
    isReady,
    isCloudSynced,
    isOnline,
    pendingSyncCount,
    failedSyncCount,
    lastSyncError,
    lastSyncedAt,
    isSyncing,
    theme,
    toggleTheme,
    user,
    sessionKind,
    authError,
    isPasswordRecovery,
    clearAuthError,
    signInWithEmail,
    signInWithUserId,
    signUpWithEmail,
    signUpWithUserId,
    completeSupabaseSession,
    getSupabaseAccessToken,
    markPhoneVerified,
    checkUsernameAvailable,
    completeProfileSetup,
    resendVerificationEmail,
    sendPasswordReset,
    completePasswordReset,
    cancelPasswordReset,
    changePassword,
    updateProfile,
    signOut,
    trips: userTrips,
    activeTrip,
    activeTripRole,
    isActiveTripAdmin,
    getRoleForTrip,
    canEditExpense,
    setActiveTripId,
    activeSummary,
    tripCategories,
    tripMembers,
    tripContributions,
    tripExpenses,
    tripSettlements,
    tripSharedReports,
    tripInvitations,
    tripActivityLogs,
    pendingInviteToken,
    pendingInvitePreview,
    pendingTripInvites,
    refreshPendingTripInvites,
    searchRegisteredUsers,
    addRegisteredUserToTrip,
    inviteUserToTrip,
    respondToTripInvite,
    transferTripOwnership,
    dismissPendingInvite,
    previewTripInvitation,
    acceptTripInvitation,
    createOrGetTripInvitation,
    regenerateTripInvitation,
    revokeTripInvitation,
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

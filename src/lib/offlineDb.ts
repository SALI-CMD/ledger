import { openDB, type IDBPDatabase } from 'idb';
import type {
  ActivityLog,
  Category,
  Contribution,
  Expense,
  Member,
  MemberPayMode,
  SettlementRecord,
  SharedReport,
  Trip,
  UserProfile,
} from '@/types';

export interface UserScopedData {
  trips: Trip[];
  categories: Category[];
  members: Member[];
  contributions: Contribution[];
  expenses: Expense[];
  settlements: SettlementRecord[];
  sharedReports: SharedReport[];
  activityLogs: ActivityLog[];
  activeTripId: string | null;
  lastUpdatedAt: string;
}

export interface OfflineSyncItem {
  id: string;
  userId: string;
  entityType: 'trip' | 'member' | 'contribution' | 'expense' | 'category' | 'settlement' | 'share' | 'activity';
  operation: 'upsert' | 'delete';
  payload: unknown;
  createdAt: string;
}

const DB_NAME = 'triple-ledger-db';
const DB_VERSION = 2;
const LOCAL_SESSION_KEY = 'triple_ledger_local_session_v2';
const LEGACY_BACKUP_KEY = 'triple_ledger_backup';

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDb(): Promise<IDBPDatabase> {
  if (typeof indexedDB === 'undefined' || indexedDB === null) {
    return Promise.reject(new Error('IndexedDB unavailable'));
  }
  if (!dbPromise) {
    const openPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('state')) {
          db.createObjectStore('state');
        }
        if (!db.objectStoreNames.contains('syncQueue')) {
          db.createObjectStore('syncQueue', { keyPath: 'id' });
        }
      },
    });

    // Guard against iOS Safari / WKWebView indexedDB.open() hanging indefinitely
    const timeoutPromise = new Promise<IDBPDatabase>((_, reject) => {
      setTimeout(() => reject(new Error('IndexedDB open timeout')), 1500);
    });

    dbPromise = Promise.race([openPromise, timeoutPromise]).catch((err) => {
      dbPromise = null;
      throw err;
    });
  }
  return dbPromise;
}

export function createEmptyUserData(): UserScopedData {
  return {
    trips: [],
    categories: [],
    members: [],
    contributions: [],
    expenses: [],
    settlements: [],
    sharedReports: [],
    activityLogs: [],
    activeTripId: null,
    lastUpdatedAt: new Date().toISOString(),
  };
}

function userStateKey(userId: string): string {
  return `user_state:${userId}`;
}

function userLocalStorageKey(userId: string): string {
  return `triple_ledger_user_state:${userId}`;
}

/**
 * Purges legacy global unscoped storage ('app_state' and 'triple_ledger_backup')
 * so stale unscoped cache cannot bleed across accounts.
 */
export async function purgeLegacyGlobalState(): Promise<void> {
  try {
    localStorage.removeItem(LEGACY_BACKUP_KEY);
  } catch {
    // ignore
  }
  try {
    const db = await getDb();
    await db.delete('state', 'app_state');
  } catch {
    // ignore
  }
}

function resolveLegacyPayMode(member: Member, contributions: Contribution[]): MemberPayMode {
  if (member.payMode === 'cash' || member.payMode === 'gpay') {
    return member.payMode;
  }
  const memberContribs = contributions.filter((c) => c.memberId === member.id);
  if (memberContribs.length > 0) {
    const latest = [...memberContribs].sort((a, b) => {
      const dateCmp = (b.paymentDate || '').localeCompare(a.paymentDate || '');
      if (dateCmp !== 0) return dateCmp;
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    })[0];
    if (latest && String(latest.paymentMethod).toUpperCase() === 'UPI') {
      return 'gpay';
    }
    return 'cash';
  }
  const legacyRaw = (member as unknown as { paymentMethod?: string }).paymentMethod;
  if (typeof legacyRaw === 'string' && legacyRaw.toUpperCase() === 'UPI') {
    return 'gpay';
  }
  return 'cash';
}

/**
 * One-time non-destructive migration: sums each member's legacy `contributions`
 * into `member.fundMinor` ONLY when `member.fundMinor` is undefined, and maps
 * legacy payment methods (UPI -> "gpay", everything else -> "cash") into `payMode`
 * when `member.payMode` is unset. Preserves `phone`, `notes`,
 * `expectedContributionMinor`, and `data.contributions` untouched.
 */
export function migrateContributionsToMemberFund(data: UserScopedData): UserScopedData {
  if (data.members.length === 0) return data;
  const needsMigration = data.members.some(
    (m) =>
      typeof m.fundMinor !== 'number' ||
      (m.payMode !== 'cash' && m.payMode !== 'gpay')
  );
  if (!needsMigration) return data;

  const legacySumByMember = new Map<string, number>();
  for (const c of data.contributions) {
    legacySumByMember.set(
      c.memberId,
      (legacySumByMember.get(c.memberId) ?? 0) + Math.max(0, c.amountMinor)
    );
  }

  return {
    ...data,
    members: data.members.map((m) => ({
      ...m,
      fundMinor:
        typeof m.fundMinor === 'number'
          ? m.fundMinor
          : (legacySumByMember.get(m.id) ?? 0),
      payMode: resolveLegacyPayMode(m, data.contributions),
    })),
  };
}

/**
 * Sanitizes loaded data so only trips owned by `userId` are returned,
 * `activeTripId` is valid for this user, and legacy contributions are
 * migrated once into `member.fundMinor`.
 */
export function sanitizeUserScopedData(
  raw: Partial<UserScopedData> | null | undefined,
  userId: string
): UserScopedData {
  if (!raw || !userId) return createEmptyUserData();

  const trips = (raw.trips ?? []).filter((t) => t.organizerId === userId);
  const tripIds = new Set(trips.map((t) => t.id));
  const expenses = (raw.expenses ?? []).filter((e) => tripIds.has(e.tripId));

  const validActive =
    raw.activeTripId && tripIds.has(raw.activeTripId)
      ? raw.activeTripId
      : trips.find((t) => !t.archived)?.id ?? trips[0]?.id ?? null;

  const scoped: UserScopedData = {
    trips,
    categories: (raw.categories ?? []).filter((c) => tripIds.has(c.tripId)),
    members: (raw.members ?? []).filter((m) => tripIds.has(m.tripId)),
    contributions: (raw.contributions ?? []).filter((c) => tripIds.has(c.tripId)),
    expenses,
    settlements: (raw.settlements ?? []).filter((s) => tripIds.has(s.tripId)),
    sharedReports: (raw.sharedReports ?? []).filter((r) => tripIds.has(r.tripId)),
    activityLogs: (raw.activityLogs ?? []).filter((l) => tripIds.has(l.tripId)),
    activeTripId: validActive,
    lastUpdatedAt: raw.lastUpdatedAt ?? new Date().toISOString(),
  };

  return migrateContributionsToMemberFund(scoped);
}

export async function loadUserScopedData(userId: string): Promise<UserScopedData> {
  if (!userId) {
    return createEmptyUserData();
  }
  try {
    const db = await getDb();
    const data = (await db.get('state', userStateKey(userId))) as
      | Partial<UserScopedData>
      | undefined;
    if (data) {
      return sanitizeUserScopedData(data, userId);
    }
  } catch {
    // fallback below
  }
  try {
    const raw = localStorage.getItem(userLocalStorageKey(userId));
    if (raw) {
      return sanitizeUserScopedData(JSON.parse(raw) as Partial<UserScopedData>, userId);
    }
  } catch {
    // ignore
  }
  return createEmptyUserData();
}

export async function saveUserScopedData(
  userId: string,
  data: UserScopedData
): Promise<void> {
  if (!userId) return;
  const clean = sanitizeUserScopedData(data, userId);
  try {
    const db = await getDb();
    await db.put('state', clean, userStateKey(userId));
  } catch {
    // fallback below
  }
  try {
    localStorage.setItem(userLocalStorageKey(userId), JSON.stringify(clean));
  } catch {
    // ignore storage quota overflow
  }
}

export function loadLocalSessionUser(): UserProfile | null {
  try {
    const raw = localStorage.getItem(LOCAL_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UserProfile;
    if (!parsed?.id) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveLocalSessionUser(user: UserProfile | null): void {
  try {
    if (!user) {
      localStorage.removeItem(LOCAL_SESSION_KEY);
    } else {
      localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(user));
    }
  } catch {
    // ignore
  }
}

export async function enqueueSyncItem(item: OfflineSyncItem): Promise<void> {
  if (!item.userId) return;
  try {
    const db = await getDb();
    await db.put('syncQueue', item);
  } catch {
    // noop
  }
}

export async function getPendingSyncItems(userId?: string): Promise<OfflineSyncItem[]> {
  try {
    const db = await getDb();
    const all = (await db.getAll('syncQueue')) as OfflineSyncItem[];
    return userId ? all.filter((i) => i.userId === userId) : all;
  } catch {
    return [];
  }
}

export async function removeSyncItem(id: string): Promise<void> {
  try {
    const db = await getDb();
    await db.delete('syncQueue', id);
  } catch {
    // noop
  }
}

export async function clearAllOfflineData(): Promise<void> {
  try {
    const db = await getDb();
    await db.clear('state');
    await db.clear('syncQueue');
  } catch {
    // noop
  }
  try {
    localStorage.removeItem(LEGACY_BACKUP_KEY);
    localStorage.removeItem(LOCAL_SESSION_KEY);
    const keysToDelete: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('triple_ledger_user_state:')) {
        keysToDelete.push(k);
      }
    }
    keysToDelete.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore
  }
}

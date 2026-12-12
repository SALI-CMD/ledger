import { openDB, type IDBPDatabase } from 'idb';
import type {
  ActivityLog,
  Category,
  Contribution,
  Expense,
  Member,
  SettlementRecord,
  SharedReport,
  Trip,
  UserProfile,
} from '@/types';

export const DEMO_USER_ID = 'demo-sandbox-organizer';
export const DEMO_TRIP_ID = 'demo-wayanad-trip';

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
  entityType: 'trip' | 'member' | 'contribution' | 'expense' | 'category' | 'settlement' | 'share';
  operation: 'upsert' | 'delete';
  payload: unknown;
  createdAt: string;
}

const DB_NAME = 'triple-ledger-db';
const DB_VERSION = 2;
const LOCAL_SESSION_KEY = 'triple_ledger_local_session_v2';
const LEGACY_BACKUP_KEY = 'triple_ledger_backup';

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDb() {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('state')) {
          db.createObjectStore('state');
        }
        if (!db.objectStoreNames.contains('syncQueue')) {
          db.createObjectStore('syncQueue', { keyPath: 'id' });
        }
      },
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
 * so pre-fix cached demo data can never leak into a real user's account.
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

/**
 * One-time non-destructive migration: sums each member's legacy `contributions`
 * into `member.fundMinor` ONLY when `member.fundMinor` is undefined.
 * Preserves `data.contributions` untouched until confirmed.
 */
export function migrateContributionsToMemberFund(data: UserScopedData): UserScopedData {
  if (data.members.length === 0) return data;
  const needsMigration = data.members.some((m) => typeof m.fundMinor !== 'number');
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
    members: data.members.map((m) =>
      typeof m.fundMinor === 'number'
        ? m
        : { ...m, fundMinor: legacySumByMember.get(m.id) ?? 0 }
    ),
  };
}

/**
 * Sanitizes loaded data so only trips owned by `userId` (and never demo data)
 * are returned, `activeTripId` is valid for this user, and legacy contributions
 * are migrated once into `member.fundMinor`.
 */
export function sanitizeUserScopedData(
  raw: Partial<UserScopedData> | null | undefined,
  userId: string
): UserScopedData {
  if (!raw) return createEmptyUserData();

  const trips = (raw.trips ?? []).filter(
    (t) => t.organizerId === userId && t.id !== DEMO_TRIP_ID
  );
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
  if (!userId || userId === DEMO_USER_ID) {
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
  if (!userId || userId === DEMO_USER_ID) {
    // Demo data lives strictly in its own in-memory sandbox and is never persisted to user storage.
    return;
  }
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
    if (!parsed?.id || parsed.id === DEMO_USER_ID) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveLocalSessionUser(user: UserProfile | null): void {
  try {
    if (!user || user.id === DEMO_USER_ID) {
      localStorage.removeItem(LOCAL_SESSION_KEY);
    } else {
      localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(user));
    }
  } catch {
    // ignore
  }
}

export async function enqueueSyncItem(item: OfflineSyncItem): Promise<void> {
  if (!item.userId || item.userId === DEMO_USER_ID) return;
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

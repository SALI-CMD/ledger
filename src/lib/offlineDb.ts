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
  TripInvitation,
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
  tripInvitations: TripInvitation[];
  activityLogs: ActivityLog[];
  activeTripId: string | null;
  lastUpdatedAt: string;
}

export interface OfflineSyncItem {
  id: string;
  userId: string;
  entityType:
    | 'trip'
    | 'member'
    | 'contribution'
    | 'expense'
    | 'category'
    | 'settlement'
    | 'share'
    | 'invitation'
    | 'activity';
  operation: 'upsert' | 'delete';
  payload: unknown;
  createdAt: string;
  entityKey?: string;
  retryCount?: number;
  lastError?: string;
  lastAttemptAt?: string;
}

export interface PreSyncBackupSnapshot {
  savedAt: string;
  userId: string;
  data: UserScopedData;
  pendingQueue: OfflineSyncItem[];
}

const DB_NAME = 'triple-ledger-db';
const DB_VERSION = 2;
const LOCAL_SESSION_KEY = 'triple_ledger_local_session_v2';
const LEGACY_BACKUP_KEY = 'triple_ledger_backup';
const LOCAL_SYNC_QUEUE_KEY = 'triple_ledger_sync_queue_v1';
const PRE_SYNC_BACKUP_PREFIX = 'triple_ledger_pre_sync_backup:';
const SYNCED_TRIPS_PREFIX = 'triple_ledger_synced_trips:';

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
    tripInvitations: [],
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

  const joinedTripIds = new Set(
    (raw.members ?? [])
      .filter((m) => m.userId === userId)
      .map((m) => m.tripId)
  );
  const trips = (raw.trips ?? []).filter(
    (t) => t.organizerId === userId || joinedTripIds.has(t.id)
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
    tripInvitations: (raw.tripInvitations ?? []).filter((inv) => tripIds.has(inv.tripId)),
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
    // Never treat localStorage as authoritative proof of phone verification
    const { phoneVerified: _pv, phoneVerificationMethod: _pvm, ...safeProfile } = parsed;
    return {
      ...safeProfile,
      phoneVerified: false,
      phoneVerificationMethod: null,
    };
  } catch {
    return null;
  }
}

export function saveLocalSessionUser(user: UserProfile | null): void {
  try {
    if (!user) {
      localStorage.removeItem(LOCAL_SESSION_KEY);
    } else {
      const { phoneVerified: _pv, phoneVerificationMethod: _pvm, ...safeProfile } = user;
      localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(safeProfile));
    }
  } catch {
    // ignore
  }
}

export function getSyncEntityId(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const id = (payload as { id?: unknown }).id;
  return typeof id === 'string' && id.trim() ? id.trim() : null;
}

export function getSyncEntityKey(
  item: Pick<OfflineSyncItem, 'userId' | 'entityType' | 'payload'>
): string | null {
  const entityId = getSyncEntityId(item.payload);
  if (!item.userId || !entityId) return null;
  return `${item.userId}:${item.entityType}:${entityId}`;
}

function readLocalSyncQueue(): OfflineSyncItem[] {
  try {
    const raw = localStorage.getItem(LOCAL_SYNC_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as OfflineSyncItem[]) : [];
  } catch {
    return [];
  }
}

function writeLocalSyncQueue(items: OfflineSyncItem[]): void {
  try {
    localStorage.setItem(LOCAL_SYNC_QUEUE_KEY, JSON.stringify(items));
  } catch {
    // ignore storage errors
  }
}

async function readAllRawSyncItems(): Promise<{ items: OfflineSyncItem[]; fromIdb: boolean }> {
  try {
    const db = await getDb();
    const all = (await db.getAll('syncQueue')) as OfflineSyncItem[];
    return { items: all, fromIdb: true };
  } catch {
    return { items: readLocalSyncQueue(), fromIdb: false };
  }
}

/**
 * Enqueues a mutation into the per-user offline sync queue while coalescing
 * redundant pending operations for the same entity to prevent duplicate writes.
 */
export async function enqueueSyncItem(item: OfflineSyncItem): Promise<void> {
  if (!item.userId) return;
  const entityKey = item.entityKey ?? getSyncEntityKey(item) ?? undefined;
  const normalizedItem: OfflineSyncItem = {
    ...item,
    entityKey,
    retryCount: 0,
    lastError: undefined,
    lastAttemptAt: undefined,
  };

  const { items, fromIdb } = await readAllRawSyncItems();
  const supersededIds = entityKey
    ? items
        .filter((existing) => (existing.entityKey ?? getSyncEntityKey(existing)) === entityKey)
        .map((existing) => existing.id)
    : [];

  if (fromIdb) {
    try {
      const db = await getDb();
      const tx = db.transaction('syncQueue', 'readwrite');
      for (const oldId of supersededIds) {
        await tx.store.delete(oldId);
      }
      await tx.store.put(normalizedItem);
      await tx.done;
      return;
    } catch {
      // Fall through to localStorage fallback
    }
  }

  const next = items.filter((existing) => !supersededIds.includes(existing.id));
  next.push(normalizedItem);
  writeLocalSyncQueue(next);
}

export async function getPendingSyncItems(userId?: string): Promise<OfflineSyncItem[]> {
  const { items } = await readAllRawSyncItems();
  return userId ? items.filter((i) => i.userId === userId) : items;
}

export async function updateSyncItemError(id: string, errorMessage: string): Promise<void> {
  const { items, fromIdb } = await readAllRawSyncItems();
  const existing = items.find((i) => i.id === id);
  if (!existing) return;

  const updated: OfflineSyncItem = {
    ...existing,
    retryCount: (existing.retryCount ?? 0) + 1,
    lastError: errorMessage,
    lastAttemptAt: new Date().toISOString(),
  };

  if (fromIdb) {
    try {
      const db = await getDb();
      await db.put('syncQueue', updated);
      return;
    } catch {
      // fall through
    }
  }

  writeLocalSyncQueue(items.map((i) => (i.id === id ? updated : i)));
}

export async function removeSyncItem(id: string): Promise<void> {
  try {
    const db = await getDb();
    await db.delete('syncQueue', id);
  } catch {
    // fallback below
  }
  const local = readLocalSyncQueue();
  if (local.some((i) => i.id === id)) {
    writeLocalSyncQueue(local.filter((i) => i.id !== id));
  }
}

export function loadSyncedTripIds(userId: string): Set<string> {
  if (!userId) return new Set();
  try {
    const raw = localStorage.getItem(`${SYNCED_TRIPS_PREFIX}${userId}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? new Set(parsed.filter((v): v is string => typeof v === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

export function markTripsSynced(userId: string, tripIds: string[]): void {
  if (!userId || tripIds.length === 0) return;
  try {
    const existing = loadSyncedTripIds(userId);
    tripIds.forEach((id) => existing.add(id));
    localStorage.setItem(`${SYNCED_TRIPS_PREFIX}${userId}`, JSON.stringify(Array.from(existing)));
  } catch {
    // ignore
  }
}

export function forgetSyncedTripId(userId: string, tripId: string): void {
  if (!userId || !tripId) return;
  try {
    const existing = loadSyncedTripIds(userId);
    if (!existing.delete(tripId)) return;
    localStorage.setItem(`${SYNCED_TRIPS_PREFIX}${userId}`, JSON.stringify(Array.from(existing)));
  } catch {
    // ignore
  }
}

/**
 * Saves a non-destructive snapshot of local unsynchronized user data prior to
 * cloud migration or sync. Never overwrites a non-empty backup with empty state.
 */
export async function savePreSyncBackup(
  userId: string,
  data: UserScopedData,
  pendingQueue: OfflineSyncItem[]
): Promise<void> {
  if (!userId) return;
  const clean = sanitizeUserScopedData(data, userId);
  if (clean.trips.length === 0 && pendingQueue.length === 0) return;

  const snapshot: PreSyncBackupSnapshot = {
    savedAt: new Date().toISOString(),
    userId,
    data: clean,
    pendingQueue,
  };
  try {
    const db = await getDb();
    await db.put('state', snapshot, `pre_sync_backup:${userId}`);
  } catch {
    // fallback below
  }
  try {
    localStorage.setItem(`${PRE_SYNC_BACKUP_PREFIX}${userId}`, JSON.stringify(snapshot));
  } catch {
    // ignore storage quota overflow
  }
}

export async function loadPreSyncBackup(userId: string): Promise<PreSyncBackupSnapshot | null> {
  if (!userId) return null;
  try {
    const db = await getDb();
    const snap = (await db.get('state', `pre_sync_backup:${userId}`)) as PreSyncBackupSnapshot | undefined;
    if (snap?.userId === userId) return snap;
  } catch {
    // fallback below
  }
  try {
    const raw = localStorage.getItem(`${PRE_SYNC_BACKUP_PREFIX}${userId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PreSyncBackupSnapshot;
    return parsed?.userId === userId ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Detects local trips owned by `userId` (and all of their child records) that do not yet
 * exist in Supabase and are not already queued for upsert or deletion, so existing
 * offline/mobile trips safely migrate to the cloud on login.
 */
export function buildMigrationQueueForUnsyncedLocalData(
  remoteData: UserScopedData,
  localData: UserScopedData,
  pendingQueue: OfflineSyncItem[],
  userId: string,
  previouslySyncedTripIds: Set<string> = loadSyncedTripIds(userId)
): OfflineSyncItem[] {
  if (!userId || localData.trips.length === 0) return [];

  const remoteTripIds = new Set(remoteData.trips.map((t) => t.id));
  const pendingDeletedTripIds = new Set(
    pendingQueue
      .filter((item) => item.entityType === 'trip' && item.operation === 'delete')
      .map((item) => getSyncEntityId(item.payload))
      .filter((id): id is string => Boolean(id))
  );
  const queuedKeys = new Set(
    pendingQueue
      .map((item) => item.entityKey ?? getSyncEntityKey(item))
      .filter((k): k is string => Boolean(k))
  );

  const unsyncedTrips = localData.trips.filter(
    (t) =>
      t.organizerId === userId &&
      !remoteTripIds.has(t.id) &&
      !pendingDeletedTripIds.has(t.id) &&
      !previouslySyncedTripIds.has(t.id)
  );

  if (unsyncedTrips.length === 0) return [];

  const unsyncedTripIds = new Set(unsyncedTrips.map((t) => t.id));
  const now = new Date().toISOString();
  const toQueue: OfflineSyncItem[] = [];

  const pushIfMissing = (
    entityType: OfflineSyncItem['entityType'],
    id: string,
    payload: unknown
  ) => {
    const entityKey = `${userId}:${entityType}:${id}`;
    if (queuedKeys.has(entityKey)) return;
    queuedKeys.add(entityKey);
    toQueue.push({
      id: `migrate-${entityType}-${id}`,
      userId,
      entityType,
      operation: 'upsert',
      payload,
      createdAt: now,
      entityKey,
    });
  };

  unsyncedTrips.forEach((t) => pushIfMissing('trip', t.id, t));
  localData.categories
    .filter((c) => unsyncedTripIds.has(c.tripId))
    .forEach((c) => pushIfMissing('category', c.id, c));
  localData.members
    .filter((m) => unsyncedTripIds.has(m.tripId))
    .forEach((m) => pushIfMissing('member', m.id, m));
  localData.contributions
    .filter((c) => unsyncedTripIds.has(c.tripId))
    .forEach((c) => pushIfMissing('contribution', c.id, c));
  localData.expenses
    .filter((e) => unsyncedTripIds.has(e.tripId))
    .forEach((e) => pushIfMissing('expense', e.id, e));
  localData.settlements
    .filter((s) => unsyncedTripIds.has(s.tripId))
    .forEach((s) => pushIfMissing('settlement', s.id, s));
  localData.sharedReports
    .filter((r) => unsyncedTripIds.has(r.tripId))
    .forEach((r) => pushIfMissing('share', r.id, r));
  (localData.tripInvitations ?? [])
    .filter((inv) => unsyncedTripIds.has(inv.tripId))
    .forEach((inv) => pushIfMissing('invitation', inv.id, inv));
  localData.activityLogs
    .filter((l) => unsyncedTripIds.has(l.tripId))
    .forEach((l) => pushIfMissing('activity', l.id, l));

  return toQueue;
}

function mergeEntityArray<T extends { id: string }>(
  remoteItems: T[],
  pendingUpserts: T[],
  pendingDeleteIds: Set<string>
): T[] {
  const byId = new Map<string, T>();
  for (const item of remoteItems) {
    if (!pendingDeleteIds.has(item.id)) {
      byId.set(item.id, item);
    }
  }
  for (const item of pendingUpserts) {
    if (!pendingDeleteIds.has(item.id)) {
      byId.set(item.id, item);
    }
  }
  return Array.from(byId.values());
}

/**
 * Merges authoritative cloud data with any remaining pending/unsynchronized local records
 * so neither remote cloud trips nor offline/pending local edits are lost.
 */
export function mergeRemoteAndLocalData(
  remoteData: UserScopedData,
  localData: UserScopedData,
  pendingQueue: OfflineSyncItem[],
  userId: string,
  previouslySyncedTripIds: Set<string> = loadSyncedTripIds(userId)
): UserScopedData {
  const pendingUpsertByType = new Map<OfflineSyncItem['entityType'], unknown[]>();
  const pendingDeleteByType = new Map<OfflineSyncItem['entityType'], Set<string>>();
  const pendingStatusById = new Map<string, 'pending' | 'failed'>();

  for (const item of pendingQueue) {
    const id = getSyncEntityId(item.payload);
    if (item.operation === 'upsert') {
      const list = pendingUpsertByType.get(item.entityType) ?? [];
      list.push(item.payload);
      pendingUpsertByType.set(item.entityType, list);
      if (id) {
        pendingStatusById.set(id, item.lastError ? 'failed' : 'pending');
      }
    } else if (id) {
      const set = pendingDeleteByType.get(item.entityType) ?? new Set<string>();
      set.add(id);
      pendingDeleteByType.set(item.entityType, set);
    }
  }

  const deletedTripIds = pendingDeleteByType.get('trip') ?? new Set<string>();
  const remoteTripIds = new Set(remoteData.trips.map((t) => t.id));
  const unsyncedLocalTrips = localData.trips.filter(
    (t) =>
      t.organizerId === userId &&
      !remoteTripIds.has(t.id) &&
      !deletedTripIds.has(t.id) &&
      !previouslySyncedTripIds.has(t.id)
  );
  const unsyncedTripIds = new Set(unsyncedLocalTrips.map((t) => t.id));

  const trips = mergeEntityArray(
    remoteData.trips,
    [...(pendingUpsertByType.get('trip') as Trip[] | undefined ?? []), ...unsyncedLocalTrips],
    deletedTripIds
  );

  const categories = mergeEntityArray(
    remoteData.categories,
    [
      ...(pendingUpsertByType.get('category') as Category[] | undefined ?? []),
      ...localData.categories.filter((c) => unsyncedTripIds.has(c.tripId)),
    ],
    pendingDeleteByType.get('category') ?? new Set()
  );

  const members = mergeEntityArray(
    remoteData.members,
    [
      ...(pendingUpsertByType.get('member') as Member[] | undefined ?? []),
      ...localData.members.filter((m) => unsyncedTripIds.has(m.tripId)),
    ],
    pendingDeleteByType.get('member') ?? new Set()
  );

  const contributions: Contribution[] = mergeEntityArray(
    remoteData.contributions,
    [
      ...(pendingUpsertByType.get('contribution') as Contribution[] | undefined ?? []),
      ...localData.contributions.filter((c) => unsyncedTripIds.has(c.tripId)),
    ],
    pendingDeleteByType.get('contribution') ?? new Set()
  ).map((c) => ({
    ...c,
    syncStatus: pendingStatusById.get(c.id) ?? ('synced' as const),
  }));

  const expenses: Expense[] = mergeEntityArray(
    remoteData.expenses,
    [
      ...(pendingUpsertByType.get('expense') as Expense[] | undefined ?? []),
      ...localData.expenses.filter((e) => unsyncedTripIds.has(e.tripId)),
    ],
    pendingDeleteByType.get('expense') ?? new Set()
  ).map((e) => ({
    ...e,
    syncStatus: pendingStatusById.get(e.id) ?? ('synced' as const),
  }));

  const settlements = mergeEntityArray(
    remoteData.settlements,
    [
      ...(pendingUpsertByType.get('settlement') as SettlementRecord[] | undefined ?? []),
      ...localData.settlements.filter((s) => unsyncedTripIds.has(s.tripId)),
    ],
    pendingDeleteByType.get('settlement') ?? new Set()
  );

  const sharedReports = mergeEntityArray(
    remoteData.sharedReports,
    [
      ...(pendingUpsertByType.get('share') as SharedReport[] | undefined ?? []),
      ...localData.sharedReports.filter((r) => unsyncedTripIds.has(r.tripId)),
    ],
    pendingDeleteByType.get('share') ?? new Set()
  );

  const tripInvitations = mergeEntityArray(
    remoteData.tripInvitations ?? [],
    [
      ...(pendingUpsertByType.get('invitation') as TripInvitation[] | undefined ?? []),
      ...(localData.tripInvitations ?? []).filter((inv) => unsyncedTripIds.has(inv.tripId)),
    ],
    pendingDeleteByType.get('invitation') ?? new Set()
  );

  const activityLogs = mergeEntityArray(
    remoteData.activityLogs,
    [
      ...(pendingUpsertByType.get('activity') as ActivityLog[] | undefined ?? []),
      ...localData.activityLogs.filter((l) => unsyncedTripIds.has(l.tripId)),
    ],
    pendingDeleteByType.get('activity') ?? new Set()
  );

  const preferredActive =
    localData.activeTripId && trips.some((t) => t.id === localData.activeTripId)
      ? localData.activeTripId
      : remoteData.activeTripId;

  return sanitizeUserScopedData(
    {
      trips,
      categories,
      members,
      contributions,
      expenses,
      settlements,
      sharedReports,
      tripInvitations,
      activityLogs,
      activeTripId: preferredActive,
      lastUpdatedAt: new Date().toISOString(),
    },
    userId
  );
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
    localStorage.removeItem(LOCAL_SYNC_QUEUE_KEY);
    const keysToDelete: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (
        k &&
        (k.startsWith('triple_ledger_user_state:') ||
          k.startsWith(PRE_SYNC_BACKUP_PREFIX) ||
          k.startsWith(SYNCED_TRIPS_PREFIX))
      ) {
        keysToDelete.push(k);
      }
    }
    keysToDelete.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore
  }
}

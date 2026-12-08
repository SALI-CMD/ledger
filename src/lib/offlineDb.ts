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

export interface AppDataState {
  user: UserProfile | null;
  trips: Trip[];
  categories: Category[];
  members: Member[];
  contributions: Contribution[];
  expenses: Expense[];
  settlements: SettlementRecord[];
  sharedReports: SharedReport[];
  activityLogs: ActivityLog[];
  activeTripId: string | null;
  demoDismissed: boolean;
  lastUpdatedAt: string;
}

export interface OfflineSyncItem {
  id: string;
  entityType: 'trip' | 'member' | 'contribution' | 'expense' | 'category' | 'settlement' | 'share';
  operation: 'upsert' | 'delete';
  payload: unknown;
  createdAt: string;
}

const DB_NAME = 'triple-ledger-db';
const DB_VERSION = 1;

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

export async function loadAppState(): Promise<AppDataState | null> {
  try {
    const db = await getDb();
    const data = await db.get('state', 'app_state');
    return (data as AppDataState) ?? null;
  } catch {
    const raw = localStorage.getItem('triple_ledger_backup');
    return raw ? (JSON.parse(raw) as AppDataState) : null;
  }
}

export async function saveAppState(state: AppDataState): Promise<void> {
  try {
    const db = await getDb();
    await db.put('state', state, 'app_state');
  } catch {
    // fallback handled below
  }
  try {
    localStorage.setItem('triple_ledger_backup', JSON.stringify(state));
  } catch {
    // ignore storage quota overflow on large base64 backups
  }
}

export async function enqueueSyncItem(item: OfflineSyncItem): Promise<void> {
  try {
    const db = await getDb();
    await db.put('syncQueue', item);
  } catch {
    // noop
  }
}

export async function getPendingSyncItems(): Promise<OfflineSyncItem[]> {
  try {
    const db = await getDb();
    return (await db.getAll('syncQueue')) as OfflineSyncItem[];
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
  localStorage.removeItem('triple_ledger_backup');
}

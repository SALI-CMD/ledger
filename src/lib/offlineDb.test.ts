import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildMigrationQueueForUnsyncedLocalData,
  createEmptyUserData,
  enqueueSyncItem,
  getPendingSyncItems,
  loadLocalSessionUser,
  loadPreSyncBackup,
  loadUserScopedData,
  mergeRemoteAndLocalData,
  purgeLegacyGlobalState,
  sanitizeUserScopedData,
  saveLocalSessionUser,
  savePreSyncBackup,
  saveUserScopedData,
  updateSyncItemError,
} from './offlineDb';
import type { Trip } from '@/types';

// Minimal in-memory localStorage mock for Node Vitest environment
function installLocalStorageMock() {
  const store = new Map<string, string>();
  const mock = {
    get length() {
      return store.size;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
    removeItem(key: string) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: mock,
    configurable: true,
    writable: true,
  });
}

function makeTrip(id: string, organizerId: string, name: string): Trip {
  return {
    id,
    organizerId,
    name,
    destination: 'Munnar',
    startDate: '2026-12-20',
    endDate: '2026-12-22',
    estimatedBudgetMinor: 100000,
    expectedContributionMinor: 100000,
    currency: 'INR',
    status: 'upcoming',
    archived: false,
    readOnly: false,
    createdAt: '2026-12-12T00:00:00Z',
    updatedAt: '2026-12-12T00:00:00Z',
  };
}

describe('Per-user storage isolation & contributions migration', () => {
  beforeEach(() => {
    installLocalStorageMock();
  });

  it('1. Brand-new email account gets an empty state and purges legacy unscoped cache', async () => {
    localStorage.setItem(
      'triple_ledger_backup',
      JSON.stringify({
        user: { id: 'legacy-1', email: 'old@example.com', fullName: 'Legacy User' },
        trips: [makeTrip('legacy-trip', 'legacy-1', 'Legacy Trip')],
        activeTripId: 'legacy-trip',
      })
    );

    await purgeLegacyGlobalState();
    expect(localStorage.getItem('triple_ledger_backup')).toBeNull();

    const user1Data = await loadUserScopedData('user-1');
    expect(user1Data.trips).toEqual([]);
    expect(user1Data.activeTripId).toBeNull();
  });

  it('2. Existing account restores its own trip across sign-out and sign-in', async () => {
    const testTrip = makeTrip('trip-test-1', 'user-1', 'Test');
    await saveUserScopedData('user-1', {
      ...createEmptyUserData(),
      trips: [testTrip],
      activeTripId: testTrip.id,
    });

    saveLocalSessionUser(null);
    expect(loadLocalSessionUser()).toBeNull();

    const restored = await loadUserScopedData('user-1');
    expect(restored.trips.map((t) => t.name)).toEqual(['Test']);
    expect(restored.activeTripId).toBe('trip-test-1');
  });

  it('3. Two different accounts in the same browser never see each other’s data', async () => {
    const tripA = makeTrip('trip-a', 'user-a', 'Goa Trip');
    const tripB = makeTrip('trip-b', 'user-b', 'Coorg Trip');

    await saveUserScopedData('user-a', {
      ...createEmptyUserData(),
      trips: [tripA],
      activeTripId: tripA.id,
    });
    await saveUserScopedData('user-b', {
      ...createEmptyUserData(),
      trips: [tripB],
      activeTripId: tripB.id,
    });

    const loadedA = await loadUserScopedData('user-a');
    const loadedB = await loadUserScopedData('user-b');

    expect(loadedA.trips.map((t) => t.name)).toEqual(['Goa Trip']);
    expect(loadedB.trips.map((t) => t.name)).toEqual(['Coorg Trip']);
  });

  it('4. Sanitizer strips foreign trips and stale activeTripId', () => {
    const ownTrip = makeTrip('trip-own', 'user-1', 'Own Trip');
    const foreignTrip = makeTrip('trip-foreign', 'user-2', 'Foreign Trip');

    const cleaned = sanitizeUserScopedData(
      {
        trips: [ownTrip, foreignTrip],
        activeTripId: 'trip-foreign',
      },
      'user-1'
    );

    expect(cleaned.trips.map((t) => t.id)).toEqual(['trip-own']);
    expect(cleaned.activeTripId).toBe('trip-own');
  });

  it('5. Migrates legacy contributions once into member.fundMinor without deleting old contributions and preserves 0', async () => {
    const ownTrip = makeTrip('trip-mig', 'user-1', 'Munnar');
    await saveUserScopedData('user-1', {
      ...createEmptyUserData(),
      trips: [ownTrip],
      members: [
        {
          id: 'mem-1',
          tripId: 'trip-mig',
          fullName: 'Arjun',
          expectedContributionMinor: 250000,
          createdAt: '2026-12-01T00:00:00Z',
        },
        {
          id: 'mem-2',
          tripId: 'trip-mig',
          fullName: 'Priya',
          expectedContributionMinor: 250000,
          createdAt: '2026-12-01T00:00:00Z',
        },
      ],
      contributions: [
        {
          id: 'c-1',
          tripId: 'trip-mig',
          memberId: 'mem-1',
          amountMinor: 150000,
          paymentDate: '2026-12-02',
          paymentMethod: 'UPI',
          createdAt: '',
        },
        {
          id: 'c-2',
          tripId: 'trip-mig',
          memberId: 'mem-1',
          amountMinor: 100000,
          paymentDate: '2026-12-03',
          paymentMethod: 'Cash',
          createdAt: '',
        },
      ],
      activeTripId: 'trip-mig',
    });

    const migrated = await loadUserScopedData('user-1');
    expect(migrated.members.find((m) => m.id === 'mem-1')?.fundMinor).toBe(250000);
    expect(migrated.members.find((m) => m.id === 'mem-2')?.fundMinor).toBe(0);
    expect(migrated.contributions).toHaveLength(2);

    await saveUserScopedData('user-1', {
      ...migrated,
      members: migrated.members.map((m) =>
        m.id === 'mem-1' ? { ...m, fundMinor: 0 } : m
      ),
    });

    const reloaded = await loadUserScopedData('user-1');
    expect(reloaded.members.find((m) => m.id === 'mem-1')?.fundMinor).toBe(0);
  });

  it('6. Maps legacy UPI contributions to gpay and everything else to cash without deleting phone/notes/expected', async () => {
    const ownTrip = makeTrip('trip-pay', 'user-1', 'Gokarna');
    await saveUserScopedData('user-1', {
      ...createEmptyUserData(),
      trips: [ownTrip],
      members: [
        {
          id: 'mem-upi',
          tripId: 'trip-pay',
          fullName: 'Kiran',
          phone: '+91 90000 00001',
          expectedContributionMinor: 300000,
          fundMinor: 200000,
          notes: 'Window seat',
          createdAt: '2026-12-01T00:00:00Z',
        },
        {
          id: 'mem-card',
          tripId: 'trip-pay',
          fullName: 'Meera',
          expectedContributionMinor: 200000,
          fundMinor: 200000,
          createdAt: '2026-12-01T00:00:00Z',
        },
        {
          id: 'mem-none',
          tripId: 'trip-pay',
          fullName: 'Sita',
          expectedContributionMinor: 0,
          fundMinor: 0,
          createdAt: '2026-12-01T00:00:00Z',
        },
      ],
      contributions: [
        {
          id: 'c-upi',
          tripId: 'trip-pay',
          memberId: 'mem-upi',
          amountMinor: 200000,
          paymentDate: '2026-12-02',
          paymentMethod: 'UPI',
          createdAt: '2026-12-02T10:00:00Z',
        },
        {
          id: 'c-card',
          tripId: 'trip-pay',
          memberId: 'mem-card',
          amountMinor: 200000,
          paymentDate: '2026-12-02',
          paymentMethod: 'Card',
          createdAt: '2026-12-02T10:00:00Z',
        },
      ],
      activeTripId: 'trip-pay',
    });

    const loaded = await loadUserScopedData('user-1');
    const kiran = loaded.members.find((m) => m.id === 'mem-upi');
    const meera = loaded.members.find((m) => m.id === 'mem-card');
    const sita = loaded.members.find((m) => m.id === 'mem-none');

    expect(kiran?.payMode).toBe('gpay');
    expect(kiran?.phone).toBe('+91 90000 00001');
    expect(kiran?.notes).toBe('Window seat');
    expect(kiran?.expectedContributionMinor).toBe(300000);
    expect(meera?.payMode).toBe('cash');
    expect(sita?.payMode).toBe('cash');
  });

  it('7. Sync queue deduplicates repeated edits, tracks failed items, and backs up unsynced data', async () => {
    const trip1 = makeTrip('trip-waynd', 'user-1', 'Waynd');
    await enqueueSyncItem({
      id: 'sync-1',
      userId: 'user-1',
      entityType: 'trip',
      operation: 'upsert',
      payload: trip1,
      createdAt: '2026-12-18T01:00:00Z',
    });
    await enqueueSyncItem({
      id: 'sync-2',
      userId: 'user-1',
      entityType: 'trip',
      operation: 'upsert',
      payload: { ...trip1, destination: 'Wayanad' },
      createdAt: '2026-12-18T01:01:00Z',
    });

    const pending = await getPendingSyncItems('user-1');
    expect(pending).toHaveLength(1);
    expect((pending[0].payload as Trip).destination).toBe('Wayanad');

    await updateSyncItemError('sync-2', 'PGRST205: table missing');
    const afterErr = await getPendingSyncItems('user-1');
    expect(afterErr[0].retryCount).toBe(1);
    expect(afterErr[0].lastError).toBe('PGRST205: table missing');

    const localData = {
      ...createEmptyUserData(),
      trips: [{ ...trip1, destination: 'Wayanad' }],
      activeTripId: 'trip-waynd',
    };
    await savePreSyncBackup('user-1', localData, afterErr);
    // Saving empty state must not erase the non-empty pre-sync backup
    await savePreSyncBackup('user-1', createEmptyUserData(), []);
    const backup = await loadPreSyncBackup('user-1');
    expect(backup?.data.trips.map((t) => t.name)).toEqual(['Waynd']);
  });

  it('8. Migration queue & remote merge preserve unsynced local Waynd trip when cloud is empty', () => {
    const wayndTrip = makeTrip('trip-waynd', 'user-1', 'Waynd');
    const localData = {
      ...createEmptyUserData(),
      trips: [wayndTrip],
      members: [
        {
          id: 'mem-1',
          tripId: 'trip-waynd',
          fullName: 'Sali',
          expectedContributionMinor: 500000,
          fundMinor: 500000,
          payMode: 'gpay' as const,
          createdAt: '2026-12-18T00:00:00Z',
        },
      ],
      activeTripId: 'trip-waynd',
    };
    const emptyRemote = createEmptyUserData();

    const migrationQueue = buildMigrationQueueForUnsyncedLocalData(
      emptyRemote,
      localData,
      [],
      'user-1',
      new Set()
    );
    expect(migrationQueue.map((i) => i.entityType)).toEqual(['trip', 'member']);

    const merged = mergeRemoteAndLocalData(
      emptyRemote,
      localData,
      migrationQueue,
      'user-1',
      new Set()
    );
    expect(merged.trips.map((t) => t.name)).toEqual(['Waynd']);
    expect(merged.members.map((m) => m.fullName)).toEqual(['Sali']);
  });

  it('9. sanitizeUserScopedData retains both owned trips and joined shared trips while dropping unrelated trips', () => {
    const ownedTrip = makeTrip('trip-owned', 'user-1', 'My Trip');
    const joinedTrip = makeTrip('trip-joined', 'other-admin', 'Shared Goa');
    const strangerTrip = makeTrip('trip-stranger', 'stranger', 'Private Trip');

    const raw = {
      ...createEmptyUserData(),
      trips: [ownedTrip, joinedTrip, strangerTrip],
      members: [
        {
          id: 'mem-joined',
          tripId: 'trip-joined',
          userId: 'user-1',
          role: 'member' as const,
          fullName: 'Participant',
          expectedContributionMinor: 0,
          createdAt: '2026-12-18T00:00:00Z',
        },
        {
          id: 'mem-stranger',
          tripId: 'trip-stranger',
          userId: 'stranger',
          role: 'admin' as const,
          fullName: 'Stranger',
          expectedContributionMinor: 0,
          createdAt: '2026-12-18T00:00:00Z',
        },
      ],
      tripInvitations: [
        {
          id: 'inv-owned',
          tripId: 'trip-owned',
          inviteToken: 'tok-1',
          joinCode: 'TL-111111',
          createdBy: 'user-1',
          isActive: true,
          createdAt: '2026-12-18T00:00:00Z',
        },
        {
          id: 'inv-stranger',
          tripId: 'trip-stranger',
          inviteToken: 'tok-2',
          joinCode: 'TL-222222',
          createdBy: 'stranger',
          isActive: true,
          createdAt: '2026-12-18T00:00:00Z',
        },
      ],
      activeTripId: 'trip-joined',
    };

    const sanitized = sanitizeUserScopedData(raw, 'user-1');
    expect(sanitized.trips.map((t) => t.id)).toEqual(['trip-owned', 'trip-joined']);
    expect(sanitized.members.map((m) => m.id)).toEqual(['mem-joined']);
    expect(sanitized.tripInvitations.map((inv) => inv.id)).toEqual(['inv-owned']);
    expect(sanitized.activeTripId).toBe('trip-joined');
  });

  it('10. Never uses localStorage as proof of phone verification', () => {
    saveLocalSessionUser({
      id: 'user-1',
      email: '',
      phone: '+919876543210',
      phoneVerified: true,
      phoneVerificationMethod: 'whatsapp_inbound',
      fullName: 'Arjun',
      defaultCurrency: 'INR',
      profileCompleted: true,
      createdAt: '2026-12-20T00:00:00Z',
    });

    const loaded = loadLocalSessionUser();
    expect(loaded?.id).toBe('user-1');
    expect(loaded?.phoneVerified).toBe(false);
    expect(loaded?.phoneVerificationMethod).toBeNull();

    // Even direct manual tampering in localStorage must not yield phoneVerified: true
    localStorage.setItem(
      'triple_ledger_session_user_v2',
      JSON.stringify({ id: 'user-1', phoneVerified: true, phoneVerificationMethod: 'forged' })
    );
    const tampered = loadLocalSessionUser();
    expect(tampered?.phoneVerified).toBe(false);
  });
});

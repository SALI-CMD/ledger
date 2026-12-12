import { beforeEach, describe, expect, it } from 'vitest';
import {
  createEmptyUserData,
  loadLocalSessionUser,
  loadUserScopedData,
  purgeLegacyGlobalState,
  sanitizeUserScopedData,
  saveLocalSessionUser,
  saveUserScopedData,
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

  it('1. Brand-new Google account gets an empty state and purges legacy unscoped cache', async () => {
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

    const user1Data = await loadUserScopedData('google-user-1');
    expect(user1Data.trips).toEqual([]);
    expect(user1Data.activeTripId).toBeNull();
  });

  it('2. Existing account restores its own trip across sign-out and sign-in', async () => {
    const testTrip = makeTrip('trip-test-1', 'google-user-1', 'Test');
    await saveUserScopedData('google-user-1', {
      ...createEmptyUserData(),
      trips: [testTrip],
      activeTripId: testTrip.id,
    });

    saveLocalSessionUser(null);
    expect(loadLocalSessionUser()).toBeNull();

    const restored = await loadUserScopedData('google-user-1');
    expect(restored.trips.map((t) => t.name)).toEqual(['Test']);
    expect(restored.activeTripId).toBe('trip-test-1');
  });

  it('3. Two different Google accounts in the same browser never see each other’s data', async () => {
    const tripA = makeTrip('trip-a', 'google-user-a', 'Goa Trip');
    const tripB = makeTrip('trip-b', 'google-user-b', 'Coorg Trip');

    await saveUserScopedData('google-user-a', {
      ...createEmptyUserData(),
      trips: [tripA],
      activeTripId: tripA.id,
    });
    await saveUserScopedData('google-user-b', {
      ...createEmptyUserData(),
      trips: [tripB],
      activeTripId: tripB.id,
    });

    const loadedA = await loadUserScopedData('google-user-a');
    const loadedB = await loadUserScopedData('google-user-b');

    expect(loadedA.trips.map((t) => t.name)).toEqual(['Goa Trip']);
    expect(loadedB.trips.map((t) => t.name)).toEqual(['Coorg Trip']);
  });

  it('4. Sanitizer strips foreign trips and stale activeTripId', () => {
    const ownTrip = makeTrip('trip-own', 'google-user-1', 'Own Trip');
    const foreignTrip = makeTrip('trip-foreign', 'google-user-2', 'Foreign Trip');

    const cleaned = sanitizeUserScopedData(
      {
        trips: [ownTrip, foreignTrip],
        activeTripId: 'trip-foreign',
      },
      'google-user-1'
    );

    expect(cleaned.trips.map((t) => t.id)).toEqual(['trip-own']);
    expect(cleaned.activeTripId).toBe('trip-own');
  });

  it('5. Migrates legacy contributions once into member.fundMinor without deleting old contributions and preserves 0', async () => {
    const ownTrip = makeTrip('trip-mig', 'google-user-1', 'Munnar');
    await saveUserScopedData('google-user-1', {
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

    const migrated = await loadUserScopedData('google-user-1');
    expect(migrated.members.find((m) => m.id === 'mem-1')?.fundMinor).toBe(250000);
    expect(migrated.members.find((m) => m.id === 'mem-2')?.fundMinor).toBe(0);
    expect(migrated.contributions).toHaveLength(2);

    await saveUserScopedData('google-user-1', {
      ...migrated,
      members: migrated.members.map((m) =>
        m.id === 'mem-1' ? { ...m, fundMinor: 0 } : m
      ),
    });

    const reloaded = await loadUserScopedData('google-user-1');
    expect(reloaded.members.find((m) => m.id === 'mem-1')?.fundMinor).toBe(0);
  });

  it('6. Maps legacy UPI contributions to gpay and everything else to cash without deleting phone/notes/expected', async () => {
    const ownTrip = makeTrip('trip-pay', 'google-user-1', 'Gokarna');
    await saveUserScopedData('google-user-1', {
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

    const loaded = await loadUserScopedData('google-user-1');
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
});

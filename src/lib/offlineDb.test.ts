import { beforeEach, describe, expect, it } from 'vitest';
import { createDemoDataset } from './demoData';
import {
  createEmptyUserData,
  DEMO_TRIP_ID,
  DEMO_USER_ID,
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

describe('Per-user storage isolation & demo sandboxing', () => {
  beforeEach(() => {
    installLocalStorageMock();
  });

  it('1. Brand-new Google account gets an empty state and purges legacy Wayanad cache', async () => {
    const legacyDemo = createDemoDataset('local-organizer-1');
    localStorage.setItem(
      'triple_ledger_backup',
      JSON.stringify({
        user: { id: 'local-organizer-1', email: 'organizer@tripleledger.app', fullName: 'Arjun Nair' },
        trips: [legacyDemo.trip],
        activeTripId: legacyDemo.trip.id,
      })
    );

    await purgeLegacyGlobalState();
    expect(localStorage.getItem('triple_ledger_backup')).toBeNull();

    const user1Data = await loadUserScopedData('google-user-1');
    expect(user1Data.trips).toEqual([]);
    expect(user1Data.activeTripId).toBeNull();
  });

  it('2. Demo sandbox never writes to user storage and never leaks into Google sign-in', async () => {
    const demo = createDemoDataset(DEMO_USER_ID);
    await saveUserScopedData(DEMO_USER_ID, {
      ...createEmptyUserData(),
      trips: [demo.trip],
      activeTripId: demo.trip.id,
    });
    saveLocalSessionUser({
      id: DEMO_USER_ID,
      email: 'demo@tripleledger.app',
      fullName: 'Demo',
      defaultCurrency: 'INR',
      createdAt: '',
    });

    expect(loadLocalSessionUser()).toBeNull();
    const googleUserData = await loadUserScopedData('google-user-1');
    expect(googleUserData.trips).toEqual([]);
    expect(googleUserData.activeTripId).toBeNull();
  });

  it('3. Google account keeps its own "Test" trip across sign-out and demo session', async () => {
    const testTrip = makeTrip('trip-test-1', 'google-user-1', 'Test');
    await saveUserScopedData('google-user-1', {
      ...createEmptyUserData(),
      trips: [testTrip],
      activeTripId: testTrip.id,
    });

    // Simulate entering demo (in-memory only) and exiting
    const demo = createDemoDataset(DEMO_USER_ID);
    expect(demo.trip.id).toBe(DEMO_TRIP_ID);

    // Sign back into google-user-1
    const restored = await loadUserScopedData('google-user-1');
    expect(restored.trips.map((t) => t.name)).toEqual(['Test']);
    expect(restored.activeTripId).toBe('trip-test-1');
  });

  it('4. Two different Google accounts in the same browser never see each other’s data', async () => {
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

  it('5. Sanitizer strips foreign trips, demo trip, and stale activeTripId', () => {
    const ownTrip = makeTrip('trip-own', 'google-user-1', 'Own Trip');
    const foreignTrip = makeTrip('trip-foreign', 'google-user-2', 'Foreign Trip');
    const demo = createDemoDataset('google-user-1');

    const cleaned = sanitizeUserScopedData(
      {
        trips: [ownTrip, foreignTrip, demo.trip],
        activeTripId: DEMO_TRIP_ID,
      },
      'google-user-1'
    );

    expect(cleaned.trips.map((t) => t.id)).toEqual(['trip-own']);
    expect(cleaned.activeTripId).toBe('trip-own');
  });

  it('6. Migrates legacy contributions once into member.fundMinor without deleting old contributions and preserves 0', async () => {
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
    // Old contributions are preserved until user confirms migration
    expect(migrated.contributions).toHaveLength(2);

    // Editing mem-1 fundMinor to 0 (empty field) must persist and NOT revert to legacy contributions
    await saveUserScopedData('google-user-1', {
      ...migrated,
      members: migrated.members.map((m) =>
        m.id === 'mem-1' ? { ...m, fundMinor: 0 } : m
      ),
    });

    const reloaded = await loadUserScopedData('google-user-1');
    expect(reloaded.members.find((m) => m.id === 'mem-1')?.fundMinor).toBe(0);
  });
});

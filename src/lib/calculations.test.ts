import { describe, expect, it } from 'vitest';
import {
  buildEqualSplits,
  buildPercentageSplits,
  calculateTripFinancials,
  derivePaymentStatus,
  getMemberExpenseUsageCount,
  getMemberExplicitExpenseUsageCount,
  recalculateSharedExpenseSplits,
  resolveTripRole,
} from './calculations';
import { formatCurrency, toMinorUnits } from './currency';
import type { Category, Contribution, Expense, Member, SettlementRecord, Trip } from '@/types';

const baseTrip: Trip = {
  id: 'trip-kerala',
  organizerId: 'org-1',
  name: 'Kerala Group Trip',
  destination: 'Munnar, Kerala',
  startDate: '2026-12-10',
  endDate: '2026-12-13',
  estimatedBudgetMinor: toMinorUnits(25000),
  expectedContributionMinor: toMinorUnits(2500),
  currency: 'INR',
  status: 'ongoing',
  archived: false,
  readOnly: false,
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
};

const baseCategories: Category[] = [
  { id: 'cat-veh', tripId: 'trip-kerala', name: 'Vehicle Rental', budgetMinor: toMinorUnits(6000), isCustom: false, color: '#134E3D' },
  { id: 'cat-pet', tripId: 'trip-kerala', name: 'Petrol / Diesel', budgetMinor: toMinorUnits(2500), isCustom: false, color: '#D97706' },
  { id: 'cat-food', tripId: 'trip-kerala', name: 'Food', budgetMinor: toMinorUnits(3000), isCustom: false, color: '#2563EB' },
  { id: 'cat-acc', tripId: 'trip-kerala', name: 'Accommodation', budgetMinor: toMinorUnits(5000), isCustom: false, color: '#7C3AED' },
  { id: 'cat-oth', tripId: 'trip-kerala', name: 'Others', budgetMinor: toMinorUnits(2000), isCustom: false, color: '#64748B' },
];

describe('TripLedger Financial Calculations', () => {
  it('verifies exact pooled figures (10 members, ₹25,000 collected, ₹12,550 spent, ₹12,450 balance, ₹1,245 refund each)', () => {
    const members: Member[] = Array.from({ length: 10 }, (_, i) => ({
      id: `m-${i + 1}`,
      tripId: 'trip-kerala',
      fullName: `Member ${i + 1}`,
      expectedContributionMinor: toMinorUnits(2500),
      createdAt: '2026-12-01T00:00:00Z',
    }));

    const contributions: Contribution[] = members.map((m, i) => ({
      id: `c-${i + 1}`,
      tripId: 'trip-kerala',
      memberId: m.id,
      amountMinor: toMinorUnits(2500),
      paymentDate: '2026-12-05',
      paymentMethod: 'UPI',
      createdAt: '2026-12-05T10:00:00Z',
    }));

    const memberIds = members.map((m) => m.id);
    const expenses: Expense[] = [
      {
        id: 'e-1',
        tripId: 'trip-kerala',
        title: 'Tempo Traveller Rental',
        amountMinor: toMinorUnits(5000),
        categoryId: 'cat-veh',
        categoryName: 'Vehicle Rental',
        dateTime: '2026-12-10T08:00:00Z',
        paymentMethod: 'UPI',
        paymentSource: 'pooled_fund',
        splitType: 'equal_all',
        splits: buildEqualSplits('e-1', toMinorUnits(5000), memberIds),
        createdAt: '2026-12-10T08:00:00Z',
        updatedAt: '2026-12-10T08:00:00Z',
      },
      {
        id: 'e-2',
        tripId: 'trip-kerala',
        title: 'Diesel Refill',
        amountMinor: toMinorUnits(2000),
        categoryId: 'cat-pet',
        categoryName: 'Petrol / Diesel',
        dateTime: '2026-12-10T14:00:00Z',
        paymentMethod: 'Cash',
        paymentSource: 'pooled_fund',
        splitType: 'equal_all',
        splits: buildEqualSplits('e-2', toMinorUnits(2000), memberIds),
        createdAt: '2026-12-10T14:00:00Z',
        updatedAt: '2026-12-10T14:00:00Z',
      },
      {
        id: 'e-3',
        tripId: 'trip-kerala',
        title: 'Group Meals',
        amountMinor: toMinorUnits(1550),
        categoryId: 'cat-food',
        categoryName: 'Food',
        dateTime: '2026-12-11T13:00:00Z',
        paymentMethod: 'UPI',
        paymentSource: 'pooled_fund',
        splitType: 'equal_all',
        splits: buildEqualSplits('e-3', toMinorUnits(1550), memberIds),
        createdAt: '2026-12-11T13:00:00Z',
        updatedAt: '2026-12-11T13:00:00Z',
      },
      {
        id: 'e-4',
        tripId: 'trip-kerala',
        title: 'Homestay Cottages',
        amountMinor: toMinorUnits(3000),
        categoryId: 'cat-acc',
        categoryName: 'Accommodation',
        dateTime: '2026-12-11T20:00:00Z',
        paymentMethod: 'Bank Transfer',
        paymentSource: 'pooled_fund',
        splitType: 'equal_all',
        splits: buildEqualSplits('e-4', toMinorUnits(3000), memberIds),
        createdAt: '2026-12-11T20:00:00Z',
        updatedAt: '2026-12-11T20:00:00Z',
      },
      {
        id: 'e-5',
        tripId: 'trip-kerala',
        title: 'Misc & Toll',
        amountMinor: toMinorUnits(1000),
        categoryId: 'cat-oth',
        categoryName: 'Others',
        dateTime: '2026-12-12T11:00:00Z',
        paymentMethod: 'Cash',
        paymentSource: 'pooled_fund',
        splitType: 'equal_all',
        splits: buildEqualSplits('e-5', toMinorUnits(1000), memberIds),
        createdAt: '2026-12-12T11:00:00Z',
        updatedAt: '2026-12-12T11:00:00Z',
      },
    ];

    const summary = calculateTripFinancials({
      trip: baseTrip,
      members,
      contributions,
      expenses,
      categories: baseCategories,
      settlements: [],
    });

    expect(summary.totalMembers).toBe(10);
    expect(summary.totalExpectedFundMinor).toBe(2500000);
    expect(summary.totalCollectedFundMinor).toBe(2500000);
    expect(summary.pendingContributionsMinor).toBe(0);
    expect(summary.totalExpensesMinor).toBe(1255000);
    expect(summary.availablePooledBalanceMinor).toBe(1245000);
    expect(summary.averageExpensePerPersonMinor).toBe(125500);
    expect(summary.memberSummaries.every((m) => m.refundAmountMinor === 124500)).toBe(true);
    expect(summary.memberSummaries.every((m) => m.paymentStatus === 'Fully Paid')).toBe(true);
    expect(formatCurrency(summary.availablePooledBalanceMinor, 'INR')).toBe('₹12,450');
  });

  it('handles partial contributions, unequal contributions, overpaid status, personal payments, reimbursements without double-counting, and negative balances', () => {
    const members: Member[] = [
      { id: 'm-1', tripId: 'trip-kerala', fullName: 'Aarav', expectedContributionMinor: toMinorUnits(2000), createdAt: '' },
      { id: 'm-2', tripId: 'trip-kerala', fullName: 'Diya', expectedContributionMinor: toMinorUnits(2000), createdAt: '' },
      { id: 'm-3', tripId: 'trip-kerala', fullName: 'Kabir', expectedContributionMinor: toMinorUnits(2000), createdAt: '' },
    ];

    const contributions: Contribution[] = [
      { id: 'c1', tripId: 'trip-kerala', memberId: 'm-1', amountMinor: toMinorUnits(2500), paymentDate: '2026-12-01', paymentMethod: 'UPI', createdAt: '' },
      { id: 'c2', tripId: 'trip-kerala', memberId: 'm-2', amountMinor: toMinorUnits(600), paymentDate: '2026-12-01', paymentMethod: 'Cash', createdAt: '' },
      { id: 'c3', tripId: 'trip-kerala', memberId: 'm-2', amountMinor: toMinorUnits(400), paymentDate: '2026-12-02', paymentMethod: 'UPI', createdAt: '' },
    ];

    const expenses: Expense[] = [
      {
        id: 'e1',
        tripId: 'trip-kerala',
        title: 'Pooled Lunch',
        amountMinor: toMinorUnits(1500),
        categoryId: 'cat-food',
        categoryName: 'Food',
        dateTime: '2026-12-10T12:00:00Z',
        paymentMethod: 'Cash',
        paymentSource: 'pooled_fund',
        splitType: 'equal_all',
        splits: buildEqualSplits('e1', toMinorUnits(1500), ['m-1', 'm-2', 'm-3']),
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 'e2',
        tripId: 'trip-kerala',
        title: 'Diya Paid Fuel Personally',
        amountMinor: toMinorUnits(900),
        categoryId: 'cat-pet',
        categoryName: 'Petrol / Diesel',
        dateTime: '2026-12-10T16:00:00Z',
        paymentMethod: 'Card',
        paymentSource: 'personal',
        paidByMemberId: 'm-2',
        splitType: 'custom_percentage',
        splits: buildPercentageSplits('e2', toMinorUnits(900), [
          { memberId: 'm-1', percentage: 40 },
          { memberId: 'm-2', percentage: 30 },
          { memberId: 'm-3', percentage: 30 },
        ]),
        createdAt: '',
        updatedAt: '',
      },
    ];

    const settlements: SettlementRecord[] = [
      {
        id: 's1',
        tripId: 'trip-kerala',
        memberId: 'm-2',
        kind: 'reimbursement',
        amountMinor: toMinorUnits(900),
        status: 'completed',
        completedAt: '2026-12-11T10:00:00Z',
        createdAt: '',
      },
    ];

    const summary = calculateTripFinancials({
      trip: baseTrip,
      members,
      contributions,
      expenses,
      categories: baseCategories,
      settlements,
    });

    expect(summary.totalCollectedFundMinor).toBe(toMinorUnits(3500));
    expect(summary.totalExpensesMinor).toBe(toMinorUnits(2400));
    expect(summary.availablePooledBalanceMinor).toBe(toMinorUnits(1100));
    expect(summary.pendingReimbursementsMinor).toBe(0);

    const aarav = summary.memberSummaries.find((m) => m.memberId === 'm-1')!;
    const diya = summary.memberSummaries.find((m) => m.memberId === 'm-2')!;
    const kabir = summary.memberSummaries.find((m) => m.memberId === 'm-3')!;

    expect(aarav.paymentStatus).toBe('Overpaid');
    expect(diya.paymentStatus).toBe('Partially Paid');
    expect(kabir.paymentStatus).toBe('Pending');

    const netSum = summary.memberSummaries.reduce((s, m) => s + m.netBalanceMinor, 0);
    expect(netSum).toBe(summary.availablePooledBalanceMinor);

    expect(kabir.netBalanceMinor).toBe(-toMinorUnits(770));
    expect(kabir.additionalPayableMinor).toBe(toMinorUnits(770));
    expect(kabir.settlementStatus).toBe('Payment Due');

    expect(diya.netBalanceMinor).toBe(toMinorUnits(230));
    expect(diya.refundAmountMinor).toBe(toMinorUnits(230));
  });

  it('distributes odd paise deterministically without rounding loss', () => {
    const splits = buildEqualSplits('odd', 10000, ['a', 'b', 'c']);
    expect(splits.map((s) => s.amountMinor)).toEqual([3334, 3333, 3333]);
    expect(splits.reduce((s, x) => s + x.amountMinor, 0)).toBe(10000);

    const pctSplits = buildPercentageSplits('pct', 10000, [
      { memberId: 'a', percentage: 33.33 },
      { memberId: 'b', percentage: 33.33 },
      { memberId: 'c', percentage: 33.34 },
    ]);
    expect(pctSplits.reduce((s, x) => s + x.amountMinor, 0)).toBe(10000);
    expect(derivePaymentStatus(250000, 250000)).toBe('Fully Paid');
  });

  it('uses member.fundMinor for total fund, available balance, and member settlements', () => {
    const members: Member[] = [
      { id: 'm-1', tripId: 'trip-kerala', fullName: 'Aarav', expectedContributionMinor: 0, fundMinor: toMinorUnits(2000), createdAt: '' },
      { id: 'm-2', tripId: 'trip-kerala', fullName: 'Diya', expectedContributionMinor: 0, fundMinor: 0, createdAt: '' },
    ];
    const expenses: Expense[] = [
      {
        id: 'e-1',
        tripId: 'trip-kerala',
        title: 'Dinner',
        amountMinor: toMinorUnits(800),
        categoryId: 'cat-food',
        categoryName: 'Food',
        dateTime: '2026-12-10T12:00:00Z',
        paymentMethod: 'UPI',
        paymentSource: 'pooled_fund',
        splitType: 'equal_all',
        splits: buildEqualSplits('e-1', toMinorUnits(800), ['m-1', 'm-2']),
        createdAt: '',
        updatedAt: '',
      },
    ];

    const summary = calculateTripFinancials({
      trip: baseTrip,
      members,
      contributions: [],
      expenses,
      categories: baseCategories,
      settlements: [],
    });

    expect(summary.totalCollectedFundMinor).toBe(toMinorUnits(2000));
    expect(summary.availablePooledBalanceMinor).toBe(toMinorUnits(1200));
    expect(summary.memberSummaries[0].totalContributedMinor).toBe(toMinorUnits(2000));
    expect(summary.memberSummaries[0].refundAmountMinor).toBe(toMinorUnits(1600));
    expect(summary.memberSummaries[1].totalContributedMinor).toBe(0);
    expect(summary.memberSummaries[1].additionalPayableMinor).toBe(toMinorUnits(400));
  });

  it('detects member references in expense splits and personal paid-by before deletion', () => {
    const expenses: Expense[] = [
      {
        id: 'e-1',
        tripId: 'trip-kerala',
        title: 'Dinner',
        amountMinor: toMinorUnits(800),
        categoryId: 'cat-food',
        categoryName: 'Food',
        dateTime: '2026-12-10T12:00:00Z',
        paymentMethod: 'UPI',
        paymentSource: 'pooled_fund',
        splitType: 'selected',
        splits: buildEqualSplits('e-1', toMinorUnits(800), ['m-1', 'm-2']),
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 'e-2',
        tripId: 'trip-kerala',
        title: 'Parking',
        amountMinor: toMinorUnits(100),
        categoryId: 'cat-other',
        categoryName: 'Others',
        dateTime: '2026-12-11T09:00:00Z',
        paymentMethod: 'Cash',
        paymentSource: 'personal',
        paidByMemberId: 'm-3',
        splitType: 'selected',
        splits: buildEqualSplits('e-2', toMinorUnits(100), ['m-1']),
        createdAt: '',
        updatedAt: '',
      },
    ];

    expect(getMemberExpenseUsageCount('m-1', expenses)).toBe(2);
    expect(getMemberExpenseUsageCount('m-2', expenses)).toBe(1);
    expect(getMemberExpenseUsageCount('m-3', expenses)).toBe(1);
    expect(getMemberExpenseUsageCount('m-unused', expenses)).toBe(0);
  });

  it('recalculates historical shared expense shares when a new member joins or leaves and preserves prior settlements', () => {
    const m1: Member = { id: 'm-1', tripId: 'trip-kerala', fullName: 'Aarav', expectedContributionMinor: 0, fundMinor: toMinorUnits(3000), createdAt: '' };
    const m2: Member = { id: 'm-2', tripId: 'trip-kerala', fullName: 'Diya', expectedContributionMinor: 0, fundMinor: toMinorUnits(1000), createdAt: '' };
    const m3: Member = { id: 'm-3', tripId: 'trip-kerala', fullName: 'Kabir', expectedContributionMinor: 0, fundMinor: 0, createdAt: '' };

    // Historical shared expenses created when only 3 members existed (stale 3-member splits stored)
    const historicalExpenses: Expense[] = [
      {
        id: 'e-pool',
        tripId: 'trip-kerala',
        title: 'Hotel Stay',
        amountMinor: toMinorUnits(2000),
        categoryId: 'cat-acc',
        categoryName: 'Accommodation',
        dateTime: '2026-12-10T10:00:00Z',
        paymentMethod: 'UPI',
        paymentSource: 'pooled_fund',
        splitType: 'equal_all',
        splits: buildEqualSplits('e-pool', toMinorUnits(2000), ['m-1', 'm-2', 'm-3']),
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 'e-personal-shared',
        tripId: 'trip-kerala',
        title: 'Cab Paid by Diya',
        amountMinor: toMinorUnits(1000),
        categoryId: 'cat-veh',
        categoryName: 'Vehicle Rental',
        dateTime: '2026-12-10T14:00:00Z',
        paymentMethod: 'Cash',
        paymentSource: 'personal',
        paidByMemberId: 'm-2',
        splitType: 'equal_all',
        splits: buildEqualSplits('e-personal-shared', toMinorUnits(1000), ['m-1', 'm-2', 'm-3']),
        createdAt: '',
        updatedAt: '',
      },
    ];

    // Prior completed settlement: Aarav already received a ₹500 refund before 4th member joined
    const settlements: SettlementRecord[] = [
      {
        id: 'st-1',
        tripId: 'trip-kerala',
        memberId: 'm-1',
        kind: 'refund',
        amountMinor: toMinorUnits(500),
        status: 'completed',
        completedAt: '2026-12-11T09:00:00Z',
        createdAt: '',
      },
    ];

    // 4th member joins AFTER historical expenses & prior refund were recorded
    const m4: Member = { id: 'm-4', tripId: 'trip-kerala', fullName: 'Meera', expectedContributionMinor: 0, fundMinor: toMinorUnits(500), createdAt: '' };
    const allMembers = [m1, m2, m3, m4];

    const summaryAfterJoin = calculateTripFinancials({
      trip: baseTrip,
      members: allMembers,
      contributions: [],
      expenses: historicalExpenses,
      categories: baseCategories,
      settlements,
    });

    // Total shared = ₹3,000 across 4 members => ₹750 each (even though splits only listed 3 members!)
    const totalAllocated = summaryAfterJoin.memberSummaries.reduce(
      (sum, m) => sum + m.allocatedExpenseShareMinor,
      0
    );
    expect(totalAllocated).toBe(toMinorUnits(3000));

    const s1 = summaryAfterJoin.memberSummaries.find((m) => m.memberId === 'm-1')!;
    const s2 = summaryAfterJoin.memberSummaries.find((m) => m.memberId === 'm-2')!;
    const s3 = summaryAfterJoin.memberSummaries.find((m) => m.memberId === 'm-3')!;
    const s4 = summaryAfterJoin.memberSummaries.find((m) => m.memberId === 'm-4')!;

    expect(s1.allocatedExpenseShareMinor).toBe(toMinorUnits(750));
    expect(s2.allocatedExpenseShareMinor).toBe(toMinorUnits(750));
    expect(s3.allocatedExpenseShareMinor).toBe(toMinorUnits(750));
    expect(s4.allocatedExpenseShareMinor).toBe(toMinorUnits(750));

    // Contributions & personal payments unchanged; prior ₹500 refund preserved on Aarav
    // Aarav: 3000 + 0 - 750 - 500 = +1750 refund remaining
    expect(s1.netBalanceMinor).toBe(toMinorUnits(1750));
    expect(s1.refundsReceivedMinor).toBe(toMinorUnits(500));
    // Diya: 1000 + 1000 - 750 = +1250 refund/reimbursement due
    expect(s2.netBalanceMinor).toBe(toMinorUnits(1250));
    // Kabir: 0 + 0 - 750 = -750 payment due
    expect(s3.netBalanceMinor).toBe(-toMinorUnits(750));
    // Meera (new member): 500 + 0 - 750 = -250 payment due
    expect(s4.netBalanceMinor).toBe(-toMinorUnits(250));

    // Sum of all member net balances == availablePooledBalanceMinor (4500 - 2000 - 500 = 2000)
    const netSum = summaryAfterJoin.memberSummaries.reduce((sum, m) => sum + m.netBalanceMinor, 0);
    expect(netSum).toBe(summaryAfterJoin.availablePooledBalanceMinor);

    // Persisted splits sync helper updates all shared expenses to 4 members
    const syncedExpenses = recalculateSharedExpenseSplits(
      historicalExpenses,
      allMembers.map((m) => m.id),
      'trip-kerala'
    );
    expect(syncedExpenses.every((e) => e.splits.length === 4)).toBe(true);

    // Meera (only in equal_all expenses, not personal payer) can be safely removed; Diya (personal payer) cannot
    expect(getMemberExplicitExpenseUsageCount('m-4', syncedExpenses)).toBe(0);
    expect(getMemberExplicitExpenseUsageCount('m-2', syncedExpenses)).toBe(1);
  });

  it('distributes total shared expense rounding across all members so shares differ by at most 1 paisa', () => {
    const members: Member[] = [
      { id: 'm-1', tripId: 'trip-kerala', fullName: 'A', expectedContributionMinor: 0, fundMinor: 0, createdAt: '' },
      { id: 'm-2', tripId: 'trip-kerala', fullName: 'B', expectedContributionMinor: 0, fundMinor: 0, createdAt: '' },
      { id: 'm-3', tripId: 'trip-kerala', fullName: 'C', expectedContributionMinor: 0, fundMinor: 0, createdAt: '' },
    ];
    // Two ₹10 shared expenses = ₹20 (2000 paise) across 3 members -> [667, 667, 666]
    const expenses: Expense[] = [
      {
        id: 'e-1',
        tripId: 'trip-kerala',
        title: 'Tea 1',
        amountMinor: 1000,
        categoryId: 'cat-food',
        categoryName: 'Food',
        dateTime: '2026-12-10T10:00:00Z',
        paymentMethod: 'Cash',
        paymentSource: 'pooled_fund',
        splitType: 'equal_all',
        splits: buildEqualSplits('e-1', 1000, ['m-1', 'm-2', 'm-3']),
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 'e-2',
        tripId: 'trip-kerala',
        title: 'Tea 2',
        amountMinor: 1000,
        categoryId: 'cat-food',
        categoryName: 'Food',
        dateTime: '2026-12-10T12:00:00Z',
        paymentMethod: 'Cash',
        paymentSource: 'pooled_fund',
        splitType: 'equal_all',
        splits: buildEqualSplits('e-2', 1000, ['m-1', 'm-2', 'm-3']),
        createdAt: '',
        updatedAt: '',
      },
    ];

    const summary = calculateTripFinancials({
      trip: baseTrip,
      members,
      contributions: [],
      expenses,
      categories: baseCategories,
      settlements: [],
    });

    const shares = summary.memberSummaries.map((m) => m.allocatedExpenseShareMinor);
    expect(shares).toEqual([667, 667, 666]);
    expect(shares.reduce((a, b) => a + b, 0)).toBe(2000);
  });

  it('resolves trip roles correctly for organizer, linked admin member, linked member, and guest', () => {
    const members: Member[] = [
      { id: 'm-1', tripId: 'trip-kerala', userId: 'user-admin', role: 'admin', fullName: 'Co-Admin', expectedContributionMinor: 0, createdAt: '' },
      { id: 'm-2', tripId: 'trip-kerala', userId: 'user-member', role: 'member', fullName: 'Friend', expectedContributionMinor: 0, createdAt: '' },
      { id: 'm-3', tripId: 'trip-kerala', fullName: 'Unlinked', expectedContributionMinor: 0, createdAt: '' },
    ];

    expect(resolveTripRole(baseTrip, members, 'org-1')).toBe('admin');
    expect(resolveTripRole(baseTrip, members, 'user-admin')).toBe('admin');
    expect(resolveTripRole(baseTrip, members, 'user-member')).toBe('member');
    expect(resolveTripRole(baseTrip, members, undefined)).toBe('member');
  });
});

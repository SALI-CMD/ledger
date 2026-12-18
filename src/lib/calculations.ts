import type {
  Category,
  Contribution,
  Expense,
  ExpenseSplit,
  Member,
  MemberFinancialSummary,
  PaymentStatus,
  SettlementRecord,
  Trip,
  TripFinancialSummary,
  TripRole,
} from '@/types';
import { getCategoryMeta } from './constants';
import { generateId } from './utils';

/**
 * Resolves the signed-in user's role on a given trip ('admin' or 'member').
 */
export function resolveTripRole(
  trip: Pick<Trip, 'id' | 'organizerId'> | null | undefined,
  members: Pick<Member, 'tripId' | 'userId' | 'role'>[],
  userId: string | null | undefined
): TripRole {
  if (!trip || !userId) return 'member';
  if (trip.organizerId === userId) return 'admin';
  const linked = members.find((m) => m.tripId === trip.id && m.userId === userId);
  return linked?.role === 'admin' ? 'admin' : 'member';
}

/**
 * Returns true when an expense is shared equally across all current trip members
 * (any pooled_fund expense or explicit equal_all split).
 */
export function isSharedEqualExpense(
  exp: Pick<Expense, 'paymentSource' | 'splitType'>
): boolean {
  return exp.paymentSource === 'pooled_fund' || exp.splitType === 'equal_all';
}

/**
 * Rebuilds `splits` for all shared expenses in a list using the current `memberIds`
 * so persisted `expense_splits` rows stay synchronized across devices.
 */
export function recalculateSharedExpenseSplits(
  expenses: Expense[],
  memberIds: string[],
  tripId?: string
): Expense[] {
  const now = new Date().toISOString();
  return expenses.map((exp) => {
    if (tripId && exp.tripId !== tripId) return exp;
    if (!isSharedEqualExpense(exp)) return exp;
    return {
      ...exp,
      splitType: 'equal_all',
      splits: buildEqualSplits(exp.id, exp.amountMinor, memberIds),
      updatedAt: now,
    };
  });
}

/**
 * Distributes `totalMinor` equally across `memberIds`, assigning any leftover single minor units
 * deterministically to the first members so the sum of splits ALWAYS equals `totalMinor`.
 */
export function buildEqualSplits(
  expenseId: string,
  totalMinor: number,
  memberIds: string[]
): ExpenseSplit[] {
  if (memberIds.length === 0 || totalMinor <= 0) return [];
  const count = memberIds.length;
  const base = Math.floor(totalMinor / count);
  let remainder = totalMinor % count;

  return memberIds.map((memberId) => {
    const extra = remainder > 0 ? 1 : 0;
    if (remainder > 0) remainder -= 1;
    return {
      id: generateId('split'),
      expenseId,
      memberId,
      amountMinor: base + extra,
    };
  });
}

/**
 * Distributes `totalMinor` according to member percentages (summing to 100)
 * using the largest remainder method so the sum of splits ALWAYS equals `totalMinor`.
 */
export function buildPercentageSplits(
  expenseId: string,
  totalMinor: number,
  entries: { memberId: string; percentage: number }[]
): ExpenseSplit[] {
  if (entries.length === 0 || totalMinor <= 0) return [];
  const raw = entries.map((entry, idx) => {
    const exact = (totalMinor * entry.percentage) / 100;
    const floored = Math.floor(exact);
    return {
      idx,
      memberId: entry.memberId,
      percentage: entry.percentage,
      floored,
      fraction: exact - floored,
    };
  });

  const allocated = raw.reduce((acc, item) => acc + item.floored, 0);
  let remainder = totalMinor - allocated;

  const sortedByFraction = [...raw].sort((a, b) => b.fraction - a.fraction);
  for (let i = 0; i < sortedByFraction.length && remainder > 0; i++) {
    sortedByFraction[i].floored += 1;
    remainder -= 1;
  }

  return raw.map((item) => ({
    id: generateId('split'),
    expenseId,
    memberId: item.memberId,
    amountMinor: item.floored,
    percentage: item.percentage,
  }));
}

export function derivePaymentStatus(
  expectedMinor: number,
  contributedMinor: number
): PaymentStatus {
  if (contributedMinor <= 0) {
    return expectedMinor <= 0 ? 'Fully Paid' : 'Pending';
  }
  if (contributedMinor > expectedMinor && expectedMinor > 0) {
    return 'Overpaid';
  }
  if (contributedMinor >= expectedMinor) {
    return 'Fully Paid';
  }
  return 'Partially Paid';
}

export interface CalculateTripFinancialsInput {
  trip: Trip;
  members: Member[];
  contributions: Contribution[];
  expenses: Expense[];
  categories: Category[];
  settlements: SettlementRecord[];
}

export function calculateTripFinancials(
  input: CalculateTripFinancialsInput
): TripFinancialSummary {
  const { trip, members, contributions, expenses, categories, settlements } = input;

  const totalMembers = members.length;
  const totalExpectedFundMinor = members.reduce(
    (sum, m) => sum + Math.max(0, m.expectedContributionMinor),
    0
  );

  // Resolve each member's total fund: prefer `member.fundMinor` when set,
  // falling back to summing legacy `contributions` for pre-migration records.
  const legacyByMember = new Map<string, number>();
  for (const c of contributions) {
    legacyByMember.set(
      c.memberId,
      (legacyByMember.get(c.memberId) ?? 0) + c.amountMinor
    );
  }

  const contributedByMember = new Map<string, number>();
  let totalCollectedFundMinor = 0;
  for (const m of members) {
    const memberFund =
      typeof m.fundMinor === 'number'
        ? Math.max(0, m.fundMinor)
        : (legacyByMember.get(m.id) ?? 0);
    contributedByMember.set(m.id, memberFund);
    totalCollectedFundMinor += memberFund;
  }

  const pendingContributionsMinor = members.reduce((sum, m) => {
    const paid = contributedByMember.get(m.id) ?? 0;
    return sum + Math.max(0, m.expectedContributionMinor - paid);
  }, 0);

  // Sum expenses (pooled vs personal) and allocated splits per member.
  // All shared (pooled_fund / equal_all) expenses are totaled and divided equally
  // across ALL current trip members so adding or removing a member automatically
  // recalculates historical shared expense shares with exact minor-unit rounding.
  let pooledExpensesMinor = 0;
  let personalExpensesMinor = 0;
  let sharedEqualExpensesMinor = 0;
  const personallyPaidByMember = new Map<string, number>();
  const allocatedShareByMember = new Map<string, number>();
  const currentMemberIds = members.map((m) => m.id);
  const currentMemberIdSet = new Set(currentMemberIds);

  for (const exp of expenses) {
    if (exp.paymentSource === 'pooled_fund') {
      pooledExpensesMinor += exp.amountMinor;
    } else {
      personalExpensesMinor += exp.amountMinor;
      if (exp.paidByMemberId) {
        personallyPaidByMember.set(
          exp.paidByMemberId,
          (personallyPaidByMember.get(exp.paidByMemberId) ?? 0) + exp.amountMinor
        );
      }
    }

    if (isSharedEqualExpense(exp)) {
      sharedEqualExpensesMinor += exp.amountMinor;
      continue;
    }

    // Explicit non-shared split (selected / custom_amount / custom_percentage):
    // filter to current members, falling back to shared equal split if orphaned.
    const validSplits = (exp.splits ?? []).filter((sp) => currentMemberIdSet.has(sp.memberId));
    const validSplitSum = validSplits.reduce((sum, sp) => sum + sp.amountMinor, 0);
    if (validSplits.length > 0 && validSplitSum === exp.amountMinor) {
      for (const sp of validSplits) {
        allocatedShareByMember.set(
          sp.memberId,
          (allocatedShareByMember.get(sp.memberId) ?? 0) + sp.amountMinor
        );
      }
    } else {
      sharedEqualExpensesMinor += exp.amountMinor;
    }
  }

  if (sharedEqualExpensesMinor > 0 && currentMemberIds.length > 0) {
    const sharedSplits = buildEqualSplits(
      'shared-trip-expenses',
      sharedEqualExpensesMinor,
      currentMemberIds
    );
    for (const sp of sharedSplits) {
      allocatedShareByMember.set(
        sp.memberId,
        (allocatedShareByMember.get(sp.memberId) ?? 0) + sp.amountMinor
      );
    }
  }

  const totalExpensesMinor = pooledExpensesMinor + personalExpensesMinor;

  // Completed settlements per member
  let reimbursementsIssuedMinor = 0;
  let refundsIssuedMinor = 0;
  let dueCollectionsReceivedMinor = 0;

  const reimbursementsByMember = new Map<string, number>();
  const refundsByMember = new Map<string, number>();
  const dueCollectionsByMember = new Map<string, number>();

  for (const st of settlements) {
    if (st.status !== 'completed') continue;
    if (st.kind === 'reimbursement') {
      reimbursementsIssuedMinor += st.amountMinor;
      reimbursementsByMember.set(
        st.memberId,
        (reimbursementsByMember.get(st.memberId) ?? 0) + st.amountMinor
      );
    } else if (st.kind === 'refund') {
      refundsIssuedMinor += st.amountMinor;
      refundsByMember.set(
        st.memberId,
        (refundsByMember.get(st.memberId) ?? 0) + st.amountMinor
      );
    } else if (st.kind === 'due_collection') {
      dueCollectionsReceivedMinor += st.amountMinor;
      dueCollectionsByMember.set(
        st.memberId,
        (dueCollectionsByMember.get(st.memberId) ?? 0) + st.amountMinor
      );
    }
  }

  // Available pooled cash balance:
  // Total collected + any post-trip due collections - pooled expenses - reimbursements - refunds
  const availablePooledBalanceMinor =
    totalCollectedFundMinor +
    dueCollectionsReceivedMinor -
    pooledExpensesMinor -
    reimbursementsIssuedMinor -
    refundsIssuedMinor;

  // Member-level financial summary
  let pendingReimbursementsMinor = 0;

  const memberSummaries: MemberFinancialSummary[] = members.map((m) => {
    const totalContributedMinor = contributedByMember.get(m.id) ?? 0;
    const remainingContributionDueMinor = Math.max(
      0,
      m.expectedContributionMinor - totalContributedMinor
    );
    const overpaidContributionMinor = Math.max(
      0,
      totalContributedMinor - m.expectedContributionMinor
    );
    const paymentStatus = derivePaymentStatus(
      m.expectedContributionMinor,
      totalContributedMinor
    );

    const allocatedExpenseShareMinor = allocatedShareByMember.get(m.id) ?? 0;
    const personallyPaidMinor = personallyPaidByMember.get(m.id) ?? 0;
    const reimbursementsReceivedMinor = reimbursementsByMember.get(m.id) ?? 0;
    const refundsReceivedMinor = refundsByMember.get(m.id) ?? 0;
    const dueCollectionsReceivedForMember = dueCollectionsByMember.get(m.id) ?? 0;

    // Track unreimbursed personal expenditure separately for reporting
    const unreimbursedPersonalMinor = Math.max(
      0,
      personallyPaidMinor - reimbursementsReceivedMinor
    );
    pendingReimbursementsMinor += unreimbursedPersonalMinor;

    // Exact net settlement position:
    // Outlays by member (contributions + personal payments + post-trip due settlements paid)
    // minus (their share of expenses + refunds received + reimbursements received)
    const netBalanceMinor =
      totalContributedMinor +
      personallyPaidMinor +
      dueCollectionsReceivedForMember -
      (allocatedExpenseShareMinor + refundsReceivedMinor + reimbursementsReceivedMinor);

    const refundAmountMinor = Math.max(0, netBalanceMinor);
    const additionalPayableMinor = Math.max(0, -netBalanceMinor);

    let settlementStatus: MemberFinancialSummary['settlementStatus'] = 'Settled';
    if (netBalanceMinor > 0) {
      settlementStatus =
        unreimbursedPersonalMinor > 0 ? 'Reimbursement Due' : 'Refund Due';
    } else if (netBalanceMinor < 0) {
      settlementStatus = 'Payment Due';
    }

    return {
      memberId: m.id,
      fullName: m.fullName,
      phone: m.phone,
      expectedContributionMinor: m.expectedContributionMinor,
      totalContributedMinor,
      remainingContributionDueMinor,
      overpaidContributionMinor,
      paymentStatus,
      allocatedExpenseShareMinor,
      personallyPaidMinor,
      reimbursementsReceivedMinor,
      refundsReceivedMinor,
      dueCollectionsReceivedMinor: dueCollectionsReceivedForMember,
      netBalanceMinor,
      refundAmountMinor,
      additionalPayableMinor,
      settlementStatus,
    };
  });

  const averageExpensePerPersonMinor =
    totalMembers > 0 ? Math.round(totalExpensesMinor / totalMembers) : 0;

  const budgetUtilizationPercent =
    trip.estimatedBudgetMinor > 0
      ? Math.round((totalExpensesMinor / trip.estimatedBudgetMinor) * 100)
      : 0;
  const isOverBudget =
    trip.estimatedBudgetMinor > 0 && totalExpensesMinor > trip.estimatedBudgetMinor;

  // Category breakdown
  const actualByCategoryId = new Map<string, number>();
  const actualByCategoryName = new Map<string, number>();
  for (const exp of expenses) {
    actualByCategoryId.set(
      exp.categoryId,
      (actualByCategoryId.get(exp.categoryId) ?? 0) + exp.amountMinor
    );
    actualByCategoryName.set(
      exp.categoryName,
      (actualByCategoryName.get(exp.categoryName) ?? 0) + exp.amountMinor
    );
  }

  const seenCatIds = new Set<string>();
  const categoryBreakdown = categories.map((cat) => {
    seenCatIds.add(cat.id);
    const actualMinor = actualByCategoryId.get(cat.id) ?? 0;
    const remainingMinor = cat.budgetMinor > 0 ? cat.budgetMinor - actualMinor : 0;
    const utilizationPercent =
      cat.budgetMinor > 0 ? Math.round((actualMinor / cat.budgetMinor) * 100) : 0;
    return {
      categoryId: cat.id,
      categoryName: cat.name,
      color: getCategoryMeta(cat.name, cat.color).color,
      plannedMinor: cat.budgetMinor,
      actualMinor,
      remainingMinor,
      utilizationPercent,
      isOverBudget: cat.budgetMinor > 0 && actualMinor > cat.budgetMinor,
    };
  });

  // Include any orphaned expense categories safely
  for (const exp of expenses) {
    if (!seenCatIds.has(exp.categoryId)) {
      seenCatIds.add(exp.categoryId);
      const actualMinor = actualByCategoryId.get(exp.categoryId) ?? 0;
      categoryBreakdown.push({
        categoryId: exp.categoryId,
        categoryName: exp.categoryName,
        color: getCategoryMeta(exp.categoryName).color,
        plannedMinor: 0,
        actualMinor,
        remainingMinor: 0,
        utilizationPercent: 0,
        isOverBudget: false,
      });
    }
  }

  categoryBreakdown.sort((a, b) => b.actualMinor - a.actualMinor);

  // Daily breakdown sorted ascending by YYYY-MM-DD
  const dailyMap = new Map<
    string,
    { date: string; totalMinor: number; pooledMinor: number; personalMinor: number; count: number }
  >();
  for (const exp of expenses) {
    const dateKey = exp.dateTime.slice(0, 10);
    const existing = dailyMap.get(dateKey) ?? {
      date: dateKey,
      totalMinor: 0,
      pooledMinor: 0,
      personalMinor: 0,
      count: 0,
    };
    existing.totalMinor += exp.amountMinor;
    if (exp.paymentSource === 'pooled_fund') {
      existing.pooledMinor += exp.amountMinor;
    } else {
      existing.personalMinor += exp.amountMinor;
    }
    existing.count += 1;
    dailyMap.set(dateKey, existing);
  }
  const dailyBreakdown = Array.from(dailyMap.values()).sort((a, b) =>
    a.date.localeCompare(b.date)
  );

  return {
    totalMembers,
    totalExpectedFundMinor,
    totalCollectedFundMinor,
    pendingContributionsMinor,
    totalExpensesMinor,
    pooledExpensesMinor,
    personalExpensesMinor,
    reimbursementsIssuedMinor,
    refundsIssuedMinor,
    dueCollectionsReceivedMinor,
    availablePooledBalanceMinor,
    pendingReimbursementsMinor,
    averageExpensePerPersonMinor,
    budgetUtilizationPercent,
    isOverBudget,
    memberSummaries,
    categoryBreakdown,
    dailyBreakdown,
  };
}

/**
 * Counts how many trip expenses reference a given member (either as personal payer
 * or in expense splits) so members with financial links cannot be orphaned.
 */
export function getMemberExpenseUsageCount(
  memberId: string,
  expenses: Expense[]
): number {
  return expenses.filter(
    (e) =>
      e.paidByMemberId === memberId ||
      (Array.isArray(e.splits) && e.splits.some((s) => s.memberId === memberId))
  ).length;
}

/**
 * Counts expenses that explicitly bind `memberId` as personal payer or in a
 * non-shared custom/selected split (shared equal_all expenses auto-recalculate).
 */
export function getMemberExplicitExpenseUsageCount(
  memberId: string,
  expenses: Expense[]
): number {
  return expenses.filter(
    (e) =>
      e.paidByMemberId === memberId ||
      (!isSharedEqualExpense(e) &&
        Array.isArray(e.splits) &&
        e.splits.some((s) => s.memberId === memberId && s.amountMinor > 0))
  ).length;
}

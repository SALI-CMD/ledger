import { useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Circle,
  Clock,
  Info,
  MapPin,
  Paperclip,
  Plus,
  Receipt,
  Scale,
  Sparkles,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { CategoryIcon } from '@/components/ui/category-icon';
import { useTripLedger } from '@/context/TripLedgerContext';
import { formatCurrency } from '@/lib/currency';
import { formatShortDate, getTripProgress } from '@/lib/utils';
import type { Contribution, Expense } from '@/types';

interface DashboardPageProps {
  onAddFund: () => void;
  onAddExpense: () => void;
  onEditExpense: (expense: Expense) => void;
  onEditContribution: (contribution: Contribution) => void;
  onAddMember: () => void;
  onViewReport: () => void;
  onCreateTrip: () => void;
  onOpenExpenses: () => void;
}

export function DashboardPage({
  onAddFund,
  onAddExpense,
  onEditExpense,
  onEditContribution,
  onAddMember,
  onViewReport,
  onCreateTrip,
  onOpenExpenses,
}: DashboardPageProps) {
  const {
    user,
    isDemoMode,
    activeTrip,
    activeSummary,
    tripContributions,
    tripExpenses,
    tripMembers,
    exitDemo,
    pushToast,
  } = useTripLedger();

  const [showMoneyTip, setShowMoneyTip] = useState(false);

  if (!activeTrip || !activeSummary) {
    return (
      <div className="mx-auto max-w-xl mt-4 space-y-4">
        <Card>
          <CardContent className="p-6 sm:p-8 text-center space-y-4">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#DCEFE5] text-[#134E3D]">
              <Wallet className="h-7 w-7" />
            </div>
            <div className="space-y-1.5">
              <h1 className="font-display text-2xl font-extrabold">Create your first trip</h1>
              <p className="text-sm text-[var(--muted-foreground)]">
                Set up a trip in seconds to track member contributions, expenses, and final settlements.
              </p>
            </div>
            <div className="flex justify-center pt-1">
              <Button size="lg" onClick={onCreateTrip}>
                <Plus className="h-4 w-4" />
                Create your first trip
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle>Get started in 3 steps</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5 text-sm">
            <div className="flex items-center gap-3 rounded-xl bg-[var(--muted)]/60 p-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#134E3D] text-xs font-bold text-white">
                1
              </span>
              <div>
                <p className="font-semibold">Add members</p>
                <p className="text-xs text-[var(--muted-foreground)]">
                  Add people joining the trip and their expected contribution.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 rounded-xl bg-[var(--muted)]/60 p-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#134E3D] text-xs font-bold text-white">
                2
              </span>
              <div>
                <p className="font-semibold">Record contributions</p>
                <p className="text-xs text-[var(--muted-foreground)]">
                  Log money collected from members as full or partial payments.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 rounded-xl bg-[var(--muted)]/60 p-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#134E3D] text-xs font-bold text-white">
                3
              </span>
              <div>
                <p className="font-semibold">Add your first expense</p>
                <p className="text-xs text-[var(--muted-foreground)]">
                  Record trip spend and settle up transparently at the end.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const c = activeTrip.currency;
  const isDemoTrip = isDemoMode;
  const progress = getTripProgress(activeTrip.startDate, activeTrip.endDate);
  const memberNameMap = new Map(tripMembers.map((m) => [m.id, m.fullName]));
  const expenseMap = new Map(tripExpenses.map((e) => [e.id, e]));
  const contributionMap = new Map(tripContributions.map((ct) => [ct.id, ct]));
  const organizerFirstName = user?.fullName?.split(' ')[0] || 'Organizer';

  // Pending member names for merged Contributions tile
  const unpaidMembers = activeSummary.memberSummaries.filter(
    (m) => m.remainingContributionDueMinor > 0
  );
  const unpaidPreview =
    unpaidMembers.length === 0
      ? `All ${activeSummary.totalMembers} members paid`
      : unpaidMembers.length <= 2
        ? `Pending: ${unpaidMembers.map((m) => m.fullName.split(' ')[0]).join(', ')}`
        : `Pending: ${unpaidMembers
            .slice(0, 2)
            .map((m) => m.fullName.split(' ')[0])
            .join(', ')} +${unpaidMembers.length - 2} more`;

  // Show budget bar only if a distinct spending cap is configured (different from expected contributions)
  const hasSeparateBudget =
    activeTrip.estimatedBudgetMinor > 0 &&
    activeTrip.estimatedBudgetMinor !== activeSummary.totalExpectedFundMinor;

  // Onboarding checklist when active trip setup is incomplete
  const needsOnboarding =
    !activeTrip.readOnly &&
    (tripMembers.length === 0 || tripContributions.length === 0 || tripExpenses.length === 0);

  // Last-day / post-trip settle up prompt
  const showSettleUpPrompt =
    !isDemoTrip &&
    (progress.isLastDayOrPast || activeTrip.status === 'completed') &&
    (activeSummary.availablePooledBalanceMinor !== 0 ||
      activeSummary.pendingReimbursementsMinor > 0);
  const showDemoSettleCta =
    isDemoTrip && (progress.isLastDayOrPast || activeTrip.status === 'completed');

  // Combine recent contributions & expenses into scannable, tappable feed
  const recentTransactions = [
    ...tripExpenses.map((e) => {
      const payerName = e.paidByMemberId
        ? memberNameMap.get(e.paidByMemberId)?.split(' ')[0] ?? 'Member'
        : organizerFirstName;
      return {
        id: e.id,
        kind: 'expense' as const,
        title: e.title,
        categoryName: e.categoryName,
        payerText:
          e.paymentSource === 'personal'
            ? `Paid by ${payerName} (Personal)`
            : `Paid by ${payerName} · Pool`,
        hasReceipt: Boolean(e.receiptUrl),
        amountMinor: e.amountMinor,
        date: e.dateTime,
      };
    }),
    ...tripContributions.map((ct) => {
      const memberFirst = memberNameMap.get(ct.memberId)?.split(' ')[0] ?? 'Member';
      return {
        id: ct.id,
        kind: 'contribution' as const,
        title: `Contribution · ${memberNameMap.get(ct.memberId) ?? 'Member'}`,
        categoryName: 'Contribution',
        payerText: `Paid by ${memberFirst} · ${ct.paymentMethod}`,
        hasReceipt: Boolean(ct.screenshotUrl),
        amountMinor: ct.amountMinor,
        date: `${ct.paymentDate}T23:59:00`,
      };
    }),
  ]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 6);

  const chartData = activeSummary.categoryBreakdown.filter((cat) => cat.actualMinor > 0);
  const clampedUtilization = Math.min(100, Math.max(0, activeSummary.budgetUtilizationPercent));
  const balanceNegative = activeSummary.availablePooledBalanceMinor < 0;
  const isReadOnly = activeTrip.readOnly;

  return (
    <div className="space-y-5">
      {/* Demo Mode Marker Banner */}
      {isDemoTrip && (
        <div className="flex flex-col gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-100 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
            <div>
              <p className="text-sm font-bold">Demo mode — Sample Wayanad Trip</p>
              <p className="text-xs text-amber-900/90 dark:text-amber-200/90">
                You are viewing sample figures. Create your own trip anytime to track real expenses.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              size="sm"
              onClick={() => {
                exitDemo();
                pushToast({
                  title: 'Sign in to create your own trip',
                  description: 'Use Google or Email sign-in to keep your trips saved to your account.',
                });
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              Create my own trip
            </Button>
            <Button size="sm" variant="outline" onClick={exitDemo}>
              Exit demo
            </Button>
          </div>
        </div>
      )}

      {/* Trip Hero Card */}
      <Card className="overflow-hidden border-[#134E3D]/15 bg-[#134E3D] text-white dark:bg-[#132922]">
        <CardContent className="p-5 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Badge className="bg-white/15 text-white hover:bg-white/20">
                  {activeTrip.status.toUpperCase()}
                </Badge>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#DCEFE5] px-2.5 py-0.5 text-xs font-bold text-[#134E3D]">
                  <Clock className="h-3 w-3" />
                  {progress.label}
                </span>
                <span className="inline-flex items-center gap-1 text-xs text-[#DCEFE5]">
                  <Users className="h-3.5 w-3.5" />
                  {activeSummary.totalMembers} Members
                </span>
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight truncate">
                {activeTrip.name}
              </h1>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs sm:text-sm text-[#DCEFE5]">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 shrink-0" />
                  {activeTrip.destination}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5 shrink-0" />
                  {formatShortDate(activeTrip.startDate)} – {formatShortDate(activeTrip.endDate)}
                </span>
              </div>
            </div>

            <div className="rounded-2xl bg-white/10 px-4 py-3 sm:text-right shrink-0">
              <div className="flex items-center sm:justify-end gap-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#DCEFE5]">
                  Available Pool Balance
                </p>
                <button
                  type="button"
                  onClick={() => setShowMoneyTip((v) => !v)}
                  aria-label="Explain budget versus pooled contributions"
                  title="Budget is your planned spending cap; Contributions are the money members pooled together."
                  className="rounded-full p-0.5 text-[#DCEFE5] hover:bg-white/15 cursor-pointer"
                >
                  <Info className="h-3.5 w-3.5" />
                </button>
              </div>
              <p
                className={`font-display text-2xl sm:text-3xl font-extrabold tabular-nums mt-0.5 ${
                  balanceNegative ? 'text-red-300' : 'text-white'
                }`}
              >
                {formatCurrency(activeSummary.availablePooledBalanceMinor, c)}
              </p>
            </div>
          </div>

          {showMoneyTip && (
            <div className="mt-3 rounded-xl bg-white/10 px-3.5 py-2.5 text-xs text-[#DCEFE5]">
              <strong>Contributions vs. Budget:</strong> Contributions are the money members actually pooled together ({formatCurrency(activeSummary.totalCollectedFundMinor, c)}). Budget is your optional spending cap ({activeTrip.estimatedBudgetMinor > 0 ? formatCurrency(activeTrip.estimatedBudgetMinor, c) : 'not set'}).
            </div>
          )}

          {/* Budget Utilization Bar — shown only when a separate budget is set */}
          {hasSeparateBudget && (
            <div className="mt-5 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-[#DCEFE5]">
                <span>
                  Spending Cap ({formatCurrency(activeSummary.totalExpensesMinor, c)} of{' '}
                  {formatCurrency(activeTrip.estimatedBudgetMinor, c)} budget)
                </span>
                <span className="font-bold tabular-nums">
                  {activeSummary.budgetUtilizationPercent}%
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/15">
                <div
                  className={`h-full rounded-full transition-smooth ${
                    activeSummary.isOverBudget ? 'bg-red-400' : 'bg-[#DCEFE5]'
                  }`}
                  style={{ width: `${clampedUtilization}%` }}
                />
              </div>
              {activeSummary.isOverBudget && (
                <p className="flex items-center gap-1.5 text-xs font-semibold text-red-200 pt-0.5">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Spending cap exceeded by{' '}
                  {formatCurrency(
                    activeSummary.totalExpensesMinor - activeTrip.estimatedBudgetMinor,
                    c
                  )}
                </p>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Prominent Settle Up Step on Last Day / Completed */}
      {(showSettleUpPrompt || showDemoSettleCta) && (
        <Card className="border-[#134E3D]/30 bg-[#DCEFE5]/50 dark:border-[#2D8A6B]/40 dark:bg-[#193229]/50">
          <CardContent className="p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#134E3D] text-white dark:bg-[#2D8A6B]">
                <Scale className="h-5 w-5" />
              </div>
              <div>
                <p className="font-display text-sm font-bold text-[#134E3D] dark:text-[#BCE3D1]">
                  {progress.phase === 'ended' || activeTrip.status === 'completed'
                    ? 'Trip ended — Ready to settle up'
                    : 'Last day of trip — Time to settle up'}
                </p>
                <p className="text-xs text-[#244E40] dark:text-[#A8B9B1]">
                  Review each member&apos;s refund or payable amount and mark settlements complete.
                </p>
              </div>
            </div>
            <Button onClick={onViewReport} className="shrink-0">
              Settle up
              <ArrowRight className="h-4 w-4" />
            </Button>
          </CardContent>
        </Card>
      )}

      {/* First-Time 3-Step Trip Setup Checklist */}
      {needsOnboarding && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle>Finish setting up {activeTrip.name}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <button
              type="button"
              onClick={onAddMember}
              className="w-full min-h-[44px] flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] px-3.5 py-2.5 text-left hover:bg-[var(--muted)] transition-smooth cursor-pointer"
            >
              <div className="flex items-center gap-2.5 text-sm font-semibold">
                {tripMembers.length > 0 ? (
                  <CheckCircle2 className="h-4 w-4 text-[#134E3D] dark:text-[#6EE7B7]" />
                ) : (
                  <Circle className="h-4 w-4 text-[var(--muted-foreground)]" />
                )}
                <span>1. Add members ({tripMembers.length})</span>
              </div>
              <span className="text-xs font-semibold text-[#134E3D] dark:text-[#6EE7B7]">
                {tripMembers.length > 0 ? 'Add more' : 'Start'}
              </span>
            </button>
            <button
              type="button"
              onClick={onAddFund}
              disabled={tripMembers.length === 0}
              className="w-full min-h-[44px] flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] px-3.5 py-2.5 text-left hover:bg-[var(--muted)] disabled:opacity-50 transition-smooth cursor-pointer"
            >
              <div className="flex items-center gap-2.5 text-sm font-semibold">
                {tripContributions.length > 0 ? (
                  <CheckCircle2 className="h-4 w-4 text-[#134E3D] dark:text-[#6EE7B7]" />
                ) : (
                  <Circle className="h-4 w-4 text-[var(--muted-foreground)]" />
                )}
                <span>2. Record contributions ({tripContributions.length})</span>
              </div>
              <span className="text-xs font-semibold text-[#134E3D] dark:text-[#6EE7B7]">
                Record
              </span>
            </button>
            <button
              type="button"
              onClick={onAddExpense}
              className="w-full min-h-[44px] flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] px-3.5 py-2.5 text-left hover:bg-[var(--muted)] transition-smooth cursor-pointer"
            >
              <div className="flex items-center gap-2.5 text-sm font-semibold">
                {tripExpenses.length > 0 ? (
                  <CheckCircle2 className="h-4 w-4 text-[#134E3D] dark:text-[#6EE7B7]" />
                ) : (
                  <Circle className="h-4 w-4 text-[var(--muted-foreground)]" />
                )}
                <span>3. Add your first expense ({tripExpenses.length})</span>
              </div>
              <span className="text-xs font-semibold text-[#134E3D] dark:text-[#6EE7B7]">
                Add
              </span>
            </button>
          </CardContent>
        </Card>
      )}

      {/* Action Hierarchy: Add Expense = single primary button; Record contribution & Add Member = secondary */}
      {!isReadOnly && (
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <Button
            variant="default"
            size="lg"
            className="w-full rounded-2xl shadow-sm"
            onClick={onAddExpense}
          >
            <Receipt className="h-5 w-5" />
            Add Expense
          </Button>
          <div className="grid grid-cols-2 gap-2.5 sm:col-span-2">
            <Button
              variant="secondary"
              size="lg"
              className="w-full rounded-2xl"
              onClick={onAddFund}
            >
              <Wallet className="h-4 w-4" />
              Record contribution
            </Button>
            <Button
              variant="outline"
              size="lg"
              className="w-full rounded-2xl"
              onClick={onAddMember}
            >
              <UserPlus className="h-4 w-4 text-[#134E3D] dark:text-[#6EE7B7]" />
              Add Member
            </Button>
          </div>
        </div>
      )}

      {/* Consolidated Non-Redundant KPI Tiles */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {/* Merged Contributions Tile */}
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold text-[var(--muted-foreground)]">
              Contributions
            </p>
            <p className="font-display text-xl font-extrabold tabular-nums mt-1">
              {formatCurrency(activeSummary.totalCollectedFundMinor, c)}{' '}
              <span className="text-sm font-semibold text-[var(--muted-foreground)]">
                of {formatCurrency(activeSummary.totalExpectedFundMinor, c)}
              </span>
            </p>
            <p
              className={`text-xs font-semibold mt-1 ${
                unpaidMembers.length > 0
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-[#134E3D] dark:text-[#6EE7B7]'
              }`}
            >
              {unpaidPreview}
            </p>
          </CardContent>
        </Card>

        {/* Remaining Balance + Days Left Tile */}
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold text-[var(--muted-foreground)]">
              Remaining Pool &amp; Pace
            </p>
            <p
              className={`font-display text-xl font-extrabold tabular-nums mt-1 ${
                balanceNegative ? 'text-red-600 dark:text-red-400' : ''
              }`}
            >
              {formatCurrency(activeSummary.availablePooledBalanceMinor, c)} left
            </p>
            <p className="text-xs font-medium text-[var(--muted-foreground)] mt-1">
              {progress.tileLabel}
            </p>
          </CardContent>
        </Card>

        {/* Total Expenses Tile */}
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[var(--muted-foreground)]">
                Total Expenses
              </p>
              <button
                type="button"
                onClick={onViewReport}
                className="text-xs font-semibold text-[#134E3D] hover:underline dark:text-[#6EE7B7] cursor-pointer"
              >
                Settlements →
              </button>
            </div>
            <p className="font-display text-xl font-extrabold tabular-nums mt-1">
              {formatCurrency(activeSummary.totalExpensesMinor, c)}
            </p>
            {activeSummary.pendingReimbursementsMinor > 0 ? (
              <p className="text-xs font-semibold text-red-600 dark:text-red-400 mt-1">
                {formatCurrency(activeSummary.pendingReimbursementsMinor, c)} personal reimbursement due
              </p>
            ) : (
              <p className="text-xs font-medium text-[var(--muted-foreground)] mt-1">
                {tripExpenses.length} {tripExpenses.length === 1 ? 'expense' : 'expenses'} · Avg{' '}
                {formatCurrency(activeSummary.averageExpensePerPersonMinor, c)}/member
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Category Chart & Scannable Recent Transactions */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Category Expense Sorted Bars */}
        <Card>
          <CardHeader className="pb-2 flex-row items-center justify-between">
            <CardTitle>Spending by Category</CardTitle>
            <span className="text-xs font-bold tabular-nums text-[var(--muted-foreground)]">
              Total {formatCurrency(activeSummary.totalExpensesMinor, c)}
            </span>
          </CardHeader>
          <CardContent>
            {chartData.length === 0 ? (
              <div className="py-10 text-center text-sm text-[var(--muted-foreground)]">
                No expenses recorded yet.
              </div>
            ) : (
              <div className="space-y-3.5 pt-1">
                {chartData.map((cat) => {
                  const pct =
                    activeSummary.totalExpensesMinor > 0
                      ? Math.round((cat.actualMinor / activeSummary.totalExpensesMinor) * 100)
                      : 0;
                  const maxMinor = chartData[0]?.actualMinor || 1;
                  const barWidth = Math.max(4, Math.round((cat.actualMinor / maxMinor) * 100));
                  return (
                    <div key={cat.categoryId} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-white"
                            style={{ backgroundColor: cat.color }}
                          >
                            <CategoryIcon categoryName={cat.categoryName} className="h-3.5 w-3.5" />
                          </span>
                          <span className="truncate font-semibold">{cat.categoryName}</span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 tabular-nums">
                          <span className="text-[11px] font-semibold text-[var(--muted-foreground)]">
                            {pct}%
                          </span>
                          <span className="font-bold">
                            {formatCurrency(cat.actualMinor, c)}
                          </span>
                        </div>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--muted)]">
                        <div
                          className="h-full rounded-full transition-smooth"
                          style={{
                            width: `${barWidth}%`,
                            backgroundColor: cat.color,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Scannable Recent Transactions (Tappable to Edit) */}
        <Card>
          <CardHeader className="pb-2 flex-row items-center justify-between">
            <CardTitle>Recent Transactions</CardTitle>
            <button
              type="button"
              onClick={onOpenExpenses}
              className="min-h-[36px] px-2 text-xs font-semibold text-[#134E3D] hover:underline dark:text-[#6EE7B7] cursor-pointer"
            >
              View All
            </button>
          </CardHeader>
          <CardContent>
            {recentTransactions.length === 0 ? (
              <div className="py-10 text-center text-sm text-[var(--muted-foreground)]">
                Transactions will appear here once contributions or expenses are added.
              </div>
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {recentTransactions.map((tx) => {
                  const catColor =
                    tx.kind === 'expense'
                      ? activeSummary.categoryBreakdown.find(
                          (b) => b.categoryName === tx.categoryName
                        )?.color ?? '#64748B'
                      : '#134E3D';
                  const handleRowClick = () => {
                    if (isReadOnly) return;
                    if (tx.kind === 'expense') {
                      const exp = expenseMap.get(tx.id);
                      if (exp) onEditExpense(exp);
                    } else {
                      const ct = contributionMap.get(tx.id);
                      if (ct) onEditContribution(ct);
                    }
                  };

                  return (
                    <button
                      key={`${tx.kind}-${tx.id}`}
                      type="button"
                      onClick={handleRowClick}
                      disabled={isReadOnly}
                      title={isReadOnly ? undefined : 'Tap to edit'}
                      className="w-full min-h-[56px] flex items-center justify-between gap-3 py-2.5 px-1.5 -mx-1.5 rounded-xl text-left hover:bg-[var(--muted)]/60 disabled:hover:bg-transparent transition-smooth cursor-pointer disabled:cursor-default"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white"
                          style={{ backgroundColor: catColor }}
                        >
                          {tx.kind === 'contribution' ? (
                            <ArrowDownLeft className="h-4 w-4" />
                          ) : (
                            <CategoryIcon categoryName={tx.categoryName} className="h-4 w-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="text-sm font-semibold truncate">{tx.title}</p>
                            {tx.hasReceipt && (
                              <span
                                title="Receipt attached"
                                className="inline-flex items-center gap-0.5 rounded-md bg-[var(--muted)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--foreground)] shrink-0"
                              >
                                <Paperclip className="h-2.5 w-2.5" />
                                Receipt
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[var(--muted-foreground)] truncate">
                            {tx.payerText}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p
                          className={`text-sm font-bold tabular-nums ${
                            tx.kind === 'contribution'
                              ? 'text-[#134E3D] dark:text-[#6EE7B7]'
                              : 'text-[var(--foreground)]'
                          }`}
                        >
                          {tx.kind === 'contribution' ? '+' : '-'}
                          {formatCurrency(tx.amountMinor, c)}
                        </p>
                        <p className="text-[11px] text-[var(--muted-foreground)]">
                          {formatShortDate(tx.date.slice(0, 10))}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

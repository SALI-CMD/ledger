import { useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Circle,
  Clock,
  History,
  Info,
  Link2,
  MapPin,
  Paperclip,
  Plus,
  Receipt,
  Share2,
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
import type { Expense } from '@/types';

interface DashboardPageProps {
  onOpenContributions: () => void;
  onAddExpense: () => void;
  onEditExpense: (expense: Expense) => void;
  onAddMember: () => void;
  onViewReport: () => void;
  onCreateTrip: () => void;
  onJoinTrip: () => void;
  onShareTrip: () => void;
  onOpenActivityHistory: () => void;
  onOpenExpenses: () => void;
}

function getMemberInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'M';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function DashboardPage({
  onOpenContributions,
  onAddExpense,
  onEditExpense,
  onAddMember,
  onViewReport,
  onCreateTrip,
  onJoinTrip,
  onShareTrip,
  onOpenActivityHistory,
  onOpenExpenses,
}: DashboardPageProps) {
  const {
    user,
    activeTrip,
    activeTripRole,
    isActiveTripAdmin,
    canEditExpense,
    activeSummary,
    tripExpenses,
    tripMembers,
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
            <div className="flex flex-wrap justify-center gap-2.5 pt-1">
              <Button size="lg" onClick={onCreateTrip}>
                <Plus className="h-4 w-4" />
                Create your first trip
              </Button>
              <Button size="lg" variant="outline" onClick={onJoinTrip}>
                <Link2 className="h-4 w-4 text-[#134E3D] dark:text-[#6EE7B7]" />
                Join Shared Trip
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
  const progress = getTripProgress(activeTrip.startDate, activeTrip.endDate);
  const memberNameMap = new Map(tripMembers.map((m) => [m.id, m.fullName]));
  const expenseMap = new Map(tripExpenses.map((e) => [e.id, e]));
  const organizerFirstName = user?.fullName?.split(' ')[0] || 'Organizer';

  // Show budget bar only if a distinct spending cap is configured (different from expected contributions)
  const hasSeparateBudget =
    activeTrip.estimatedBudgetMinor > 0 &&
    activeTrip.estimatedBudgetMinor !== activeSummary.totalExpectedFundMinor;

  // Onboarding checklist when active trip setup is incomplete (Admin only)
  const needsOnboarding =
    isActiveTripAdmin &&
    !activeTrip.readOnly &&
    (tripMembers.length === 0 || activeSummary.totalCollectedFundMinor === 0 || tripExpenses.length === 0);

  // Scannable recent expenses feed
  const recentTransactions = tripExpenses
    .map((e) => {
      const payerName = e.paidByMemberId
        ? memberNameMap.get(e.paidByMemberId)?.split(' ')[0] ?? 'Member'
        : organizerFirstName;
      return {
        id: e.id,
        title: e.title,
        categoryName: e.categoryName,
        payerText:
          e.paymentSource === 'personal'
            ? `Paid by ${payerName} (Personal)`
            : `Paid by ${payerName} · Pool`,
        createdByName: e.createdByName,
        hasReceipt: Boolean(e.receiptUrl),
        amountMinor: e.amountMinor,
        date: e.dateTime,
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 6);

  const chartData = activeSummary.categoryBreakdown.filter((cat) => cat.actualMinor > 0);
  const clampedUtilization = Math.min(100, Math.max(0, activeSummary.budgetUtilizationPercent));
  const balanceNegative = activeSummary.availablePooledBalanceMinor < 0;
  const isReadOnly = activeTrip.readOnly;

  return (
    <div className="space-y-5">
      {/* Trip Hero Card */}
      <Card className="overflow-hidden border-[#134E3D]/15 bg-[#134E3D] text-white dark:bg-[#132922]">
        <CardContent className="p-5 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Badge className="bg-white/15 text-white hover:bg-white/20">
                  {activeTrip.status.toUpperCase()}
                </Badge>
                <Badge className="bg-white/15 text-white hover:bg-white/20">
                  {activeTripRole === 'admin' ? 'Admin' : 'Member'}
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
              {tripMembers.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {tripMembers.slice(0, 6).map((m) => {
                    const isMemberAdmin =
                      m.role === 'admin' || m.userId === activeTrip.organizerId;
                    return (
                      <span
                        key={m.id}
                        title={`${m.fullName} (${isMemberAdmin ? 'Admin' : 'Member'})`}
                        className="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-2 py-0.5 text-[11px] font-medium text-white"
                      >
                        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#DCEFE5] text-[9px] font-bold text-[#134E3D]">
                          {getMemberInitials(m.fullName)}
                        </span>
                        <span className="max-w-[80px] truncate">{m.fullName.split(' ')[0]}</span>
                        {isMemberAdmin && (
                          <span className="text-[9px] font-bold uppercase text-[#6EE7B7]">
                            Admin
                          </span>
                        )}
                      </span>
                    );
                  })}
                  {tripMembers.length > 6 && (
                    <span className="text-[11px] font-semibold text-[#DCEFE5]">
                      +{tripMembers.length - 6} more
                    </span>
                  )}
                </div>
              )}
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
              onClick={onOpenContributions}
              disabled={tripMembers.length === 0}
              className="w-full min-h-[44px] flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] px-3.5 py-2.5 text-left hover:bg-[var(--muted)] disabled:opacity-50 transition-smooth cursor-pointer"
            >
              <div className="flex items-center gap-2.5 text-sm font-semibold">
                {activeSummary.totalCollectedFundMinor > 0 ? (
                  <CheckCircle2 className="h-4 w-4 text-[#134E3D] dark:text-[#6EE7B7]" />
                ) : (
                  <Circle className="h-4 w-4 text-[var(--muted-foreground)]" />
                )}
                <span>2. Set member contributions</span>
              </div>
              <span className="text-xs font-semibold text-[#134E3D] dark:text-[#6EE7B7]">
                Edit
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

      {/* Action Hierarchy: Add Expense = primary; secondary actions respect role & readOnly */}
      <div className="space-y-2.5">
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
            {isActiveTripAdmin ? (
              <div className="grid grid-cols-2 gap-2.5 sm:col-span-2">
                <Button
                  variant="secondary"
                  size="lg"
                  className="w-full rounded-2xl"
                  onClick={onShareTrip}
                >
                  <Share2 className="h-4 w-4" />
                  Share Trip
                </Button>
                <Button
                  variant="outline"
                  size="lg"
                  className="w-full rounded-2xl"
                  onClick={onAddMember}
                >
                  <UserPlus className="h-4 w-4 text-[#134E3D] dark:text-[#6EE7B7]" />
                  Manage Members
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5 sm:col-span-2">
                <Button
                  variant="secondary"
                  size="lg"
                  className="w-full rounded-2xl"
                  onClick={onOpenContributions}
                >
                  <Users className="h-4 w-4" />
                  Members
                </Button>
                <Button
                  variant="outline"
                  size="lg"
                  className="w-full rounded-2xl"
                  onClick={onOpenActivityHistory}
                >
                  <History className="h-4 w-4 text-[#134E3D] dark:text-[#6EE7B7]" />
                  Activity History
                </Button>
              </div>
            )}
          </div>
        )}

        {(isActiveTripAdmin || isReadOnly) && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="rounded-xl"
              onClick={onOpenContributions}
            >
              <Wallet className="h-3.5 w-3.5 text-[#134E3D] dark:text-[#6EE7B7]" />
              {isActiveTripAdmin ? 'Contributions & Members' : 'Members'}
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="rounded-xl"
              onClick={onOpenActivityHistory}
            >
              <History className="h-3.5 w-3.5 text-[#134E3D] dark:text-[#6EE7B7]" />
              Activity History
            </Button>
            {isActiveTripAdmin && isReadOnly && (
              <Button
                variant="outline"
                size="sm"
                className="rounded-xl"
                onClick={onShareTrip}
              >
                <Share2 className="h-3.5 w-3.5 text-[#134E3D] dark:text-[#6EE7B7]" />
                Share Trip
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Consolidated Non-Redundant KPI Tiles */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {/* Total Fund Tile */}
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold text-[var(--muted-foreground)]">
              Total fund
            </p>
            <p className="font-display text-xl font-extrabold tabular-nums text-[#134E3D] dark:text-[#6EE7B7] mt-1">
              {formatCurrency(activeSummary.totalCollectedFundMinor, c)}
            </p>
            <p className="text-xs font-medium text-[var(--muted-foreground)] mt-1">
              {activeSummary.totalMembers}{' '}
              {activeSummary.totalMembers === 1 ? 'member' : 'members'}
            </p>
          </CardContent>
        </Card>

        {/* Available Balance Tile (= total fund - total expenses) */}
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold text-[var(--muted-foreground)]">
              Available balance
            </p>
            <p
              className={`font-display text-xl font-extrabold tabular-nums mt-1 ${
                balanceNegative ? 'text-red-600 dark:text-red-400' : ''
              }`}
            >
              {formatCurrency(activeSummary.availablePooledBalanceMinor, c)}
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
                Expenses will appear here once recorded.
              </div>
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {recentTransactions.map((tx) => {
                  const catColor =
                    activeSummary.categoryBreakdown.find(
                      (b) => b.categoryName === tx.categoryName
                    )?.color ?? '#64748B';
                  const exp = expenseMap.get(tx.id);
                  const canEditRow = Boolean(exp && canEditExpense(exp));
                  const handleRowClick = () => {
                    if (!canEditRow || !exp) return;
                    onEditExpense(exp);
                  };

                  return (
                    <button
                      key={tx.id}
                      type="button"
                      onClick={handleRowClick}
                      disabled={!canEditRow}
                      title={canEditRow ? 'Tap to edit' : undefined}
                      className="w-full min-h-[56px] flex items-center justify-between gap-3 py-2.5 px-1.5 -mx-1.5 rounded-xl text-left hover:bg-[var(--muted)]/60 disabled:hover:bg-transparent transition-smooth cursor-pointer disabled:cursor-default"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white"
                          style={{ backgroundColor: catColor }}
                        >
                          <CategoryIcon categoryName={tx.categoryName} className="h-4 w-4" />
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
                            {tx.createdByName ? ` · Added by ${tx.createdByName}` : ''}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-sm font-bold tabular-nums text-[var(--foreground)]">
                          -{formatCurrency(tx.amountMinor, c)}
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

import { Calendar, ChevronDown, Link2, Paperclip, Plus, Share2, Users, Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { CategoryIcon } from '@/components/ui/category-icon';
import { useTripLedger } from '@/context/TripLedgerContext';
import { formatCurrency } from '@/lib/currency';
import { formatShortDate } from '@/lib/utils';
import type { Expense } from '@/types';

interface DashboardPageProps {
  onAddExpense: () => void;
  onEditExpense: (expense: Expense) => void;
  onCreateTrip: () => void;
  onJoinTrip: () => void;
  onShareTrip: () => void;
  onOpenTripSwitcher: () => void;
  onOpenExpenses: () => void;
}

export function DashboardPage({
  onAddExpense,
  onEditExpense,
  onCreateTrip,
  onJoinTrip,
  onShareTrip,
  onOpenTripSwitcher,
  onOpenExpenses,
}: DashboardPageProps) {
  const {
    user,
    activeTrip,
    isActiveTripAdmin,
    canEditExpense,
    activeSummary,
    tripExpenses,
    tripMembers,
  } = useTripLedger();

  if (!activeTrip || !activeSummary) {
    return (
      <div className="mx-auto max-w-md mt-6">
        <Card>
          <CardContent className="p-6 sm:p-8 text-center space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E3F1EB] text-[#124D3E]">
              <Wallet className="h-6 w-6" />
            </div>
            <div className="space-y-1.5">
              <h1 className="font-display text-xl sm:text-2xl font-extrabold">
                Create your first trip
              </h1>
              <p className="text-sm text-[var(--muted-foreground)]">
                Track trip spending with friends and settle up fairly in seconds.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2.5 pt-1">
              <Button size="default" onClick={onCreateTrip}>
                <Plus className="h-4 w-4" />
                Create Trip
              </Button>
              <Button size="default" variant="outline" onClick={onJoinTrip}>
                <Link2 className="h-4 w-4 text-[#124D3E] dark:text-[#6EE7B7]" />
                Join Trip
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const c = activeTrip.currency;
  const isReadOnly = activeTrip.readOnly;
  const memberNameMap = new Map(tripMembers.map((m) => [m.id, m.fullName]));
  const memberByUserIdMap = new Map(
    tripMembers.filter((m) => m.userId).map((m) => [m.userId!, m.fullName])
  );
  const expenseMap = new Map(tripExpenses.map((e) => [e.id, e]));
  const organizerFirstName = user?.fullName?.split(' ')[0] || 'Organizer';

  const currentUserEmail = user?.email?.trim().toLowerCase();
  const currentUserName = user?.fullName?.trim().toLowerCase();
  const matchedMember =
    tripMembers.find((m) => user?.id && m.userId === user.id) ??
    tripMembers.find((m) => currentUserEmail && m.email?.trim().toLowerCase() === currentUserEmail) ??
    tripMembers.find((m) => currentUserName && m.fullName.trim().toLowerCase() === currentUserName);

  const mySummary = matchedMember
    ? activeSummary.memberSummaries.find((s) => s.memberId === matchedMember.id)
    : undefined;

  const recentTransactions = tripExpenses
    .map((e) => {
      const resolvedPayer =
        (e.paidByMemberId && memberNameMap.get(e.paidByMemberId)) ||
        e.createdByName ||
        (e.createdByUserId && memberByUserIdMap.get(e.createdByUserId)) ||
        (e.createdByUserId && user?.id === e.createdByUserId ? user.fullName : undefined) ||
        organizerFirstName;
      const payerName = resolvedPayer.trim().split(/\s+/)[0] || organizerFirstName;
      return {
        id: e.id,
        title: e.title,
        categoryName: e.categoryName,
        payerText: `Paid by ${payerName}`,
        hasReceipt: Boolean(e.receiptUrl),
        amountMinor: e.amountMinor,
        date: e.dateTime,
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 6);

  const balanceNegative = activeSummary.availablePooledBalanceMinor < 0;

  return (
    <div className="space-y-4">
      {/* Trip Header: Name & Switcher, Dates & Members, Share Link */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <button
            type="button"
            onClick={onOpenTripSwitcher}
            className="group inline-flex items-center gap-1.5 min-w-0 rounded-xl py-0.5 pr-1.5 text-left hover:bg-[var(--muted)]/60 transition-smooth cursor-pointer"
          >
            <h1 className="font-display text-xl sm:text-2xl font-extrabold tracking-tight truncate">
              {activeTrip.name}
            </h1>
            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--card)] text-[var(--muted-foreground)]">
              <ChevronDown className="h-3.5 w-3.5" />
            </span>
          </button>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--muted-foreground)]">
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5 shrink-0" />
              {formatShortDate(activeTrip.startDate)} – {formatShortDate(activeTrip.endDate)}
            </span>
            <span>·</span>
            <span className="inline-flex items-center gap-1">
              <Users className="h-3.5 w-3.5 shrink-0" />
              {activeSummary.totalMembers}{' '}
              {activeSummary.totalMembers === 1 ? 'member' : 'members'}
            </span>
          </div>
        </div>

        {isActiveTripAdmin && (
          <Button
            variant="outline"
            size="sm"
            className="min-h-[40px] px-3.5"
            onClick={onShareTrip}
          >
            <Share2 className="h-4 w-4 text-[#124D3E] dark:text-[#6EE7B7]" />
            Share Link
          </Button>
        )}
      </div>

      {/* Summary Card: Total Spent, Money Collected, Money Left + My Expense Share */}
      <div className="overflow-hidden rounded-2xl border border-[#124D3E]/15 shadow-[0_1px_3px_rgba(16,24,20,0.04)]">
        <div className="bg-[#124D3E] dark:bg-[#132922] px-4 py-4 sm:px-6 sm:py-5 text-white">
          <div className="grid grid-cols-3 gap-3 sm:gap-6">
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-white/75 truncate">Total Spent</p>
              <p className="font-display text-lg sm:text-2xl font-extrabold tabular-nums mt-0.5 truncate">
                {formatCurrency(activeSummary.totalExpensesMinor, c)}
              </p>
            </div>
            <div className="min-w-0 border-l border-white/15 pl-3 sm:pl-6">
              <p className="text-[11px] font-medium text-white/75 truncate">Money Collected</p>
              <p className="font-display text-lg sm:text-2xl font-extrabold tabular-nums mt-0.5 truncate">
                {formatCurrency(activeSummary.totalCollectedFundMinor, c)}
              </p>
            </div>
            <div className="min-w-0 border-l border-white/15 pl-3 sm:pl-6">
              <p className="text-[11px] font-medium text-white/75 truncate">Money Left</p>
              <p
                className={`font-display text-lg sm:text-2xl font-extrabold tabular-nums mt-0.5 truncate ${
                  balanceNegative ? 'text-red-300' : 'text-white'
                }`}
              >
                {formatCurrency(activeSummary.availablePooledBalanceMinor, c)}
              </p>
            </div>
          </div>
        </div>

        <div className="bg-[#E3F1EB] dark:bg-[#193229] px-4 py-2.5 sm:px-6 flex flex-wrap items-center justify-between gap-2 text-xs text-[#124D3E] dark:text-[#BCE3D1]">
          <div className="flex items-center gap-2">
            <span className="font-medium">My Expense Share:</span>
            <span className="font-display text-sm font-extrabold tabular-nums">
              {formatCurrency(
                mySummary
                  ? mySummary.allocatedExpenseShareMinor
                  : activeSummary.averageExpensePerPersonMinor,
                c
              )}
            </span>
          </div>
          {mySummary && mySummary.refundAmountMinor > 0 && (
            <span className="font-semibold">
              Gets back {formatCurrency(mySummary.refundAmountMinor, c)}
            </span>
          )}
          {mySummary && mySummary.additionalPayableMinor > 0 && (
            <span className="font-semibold text-red-700 dark:text-red-300">
              To pay {formatCurrency(mySummary.additionalPayableMinor, c)}
            </span>
          )}
        </div>
      </div>

      {/* Single Prominent Add Expense Button */}
      {!isReadOnly && (
        <Button
          variant="default"
          size="lg"
          className="w-full rounded-2xl shadow-xs"
          onClick={onAddExpense}
        >
          <Plus className="h-5 w-5" />
          Add Expense
        </Button>
      )}

      {/* Recent Expenses */}
      <Card>
        <CardHeader className="pb-2 flex-row items-center justify-between">
          <CardTitle>Recent Expenses</CardTitle>
          {tripExpenses.length > 0 && (
            <button
              type="button"
              onClick={onOpenExpenses}
              className="text-xs font-semibold text-[#124D3E] hover:underline dark:text-[#6EE7B7] cursor-pointer"
            >
              See all →
            </button>
          )}
        </CardHeader>
        <CardContent>
          {recentTransactions.length === 0 ? (
            <p className="py-6 text-center text-sm text-[var(--muted-foreground)]">
              No expenses added yet.
            </p>
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {recentTransactions.map((tx) => {
                const catColor =
                  activeSummary.categoryBreakdown.find(
                    (b) => b.categoryName === tx.categoryName
                  )?.color ?? '#64748B';
                const exp = expenseMap.get(tx.id);
                const canEditRow = Boolean(exp && canEditExpense(exp));

                return (
                  <button
                    key={tx.id}
                    type="button"
                    onClick={() => {
                      if (canEditRow && exp) onEditExpense(exp);
                    }}
                    disabled={!canEditRow}
                    className="w-full min-h-[54px] flex items-center justify-between gap-3 py-2.5 px-2 -mx-2 rounded-xl text-left hover:bg-[var(--muted)]/60 disabled:hover:bg-transparent transition-smooth cursor-pointer disabled:cursor-default"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white"
                        style={{ backgroundColor: catColor }}
                      >
                        <CategoryIcon categoryName={tx.categoryName} className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="text-sm font-semibold truncate">{tx.title}</p>
                          {tx.hasReceipt && (
                            <Paperclip className="h-3 w-3 shrink-0 text-[var(--muted-foreground)]" />
                          )}
                        </div>
                        <p className="text-xs text-[var(--muted-foreground)] truncate">
                          {tx.payerText}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-bold tabular-nums text-[var(--foreground)]">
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
  );
}

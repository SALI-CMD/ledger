import {
  Calendar,
  ChevronDown,
  Link2,
  Paperclip,
  Plus,
  Share2,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { CategoryIcon } from '@/components/ui/category-icon';
import { useTripLedger } from '@/context/TripLedgerContext';
import { formatCurrency } from '@/lib/currency';
import { formatShortDate } from '@/lib/utils';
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
  onOpenTripSwitcher: () => void;
  onOpenExpenses: () => void;
}

function getInitials(name: string): string {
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
      <div className="mx-auto max-w-lg mt-6 space-y-4">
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
                Track shared trip expenses, member contributions, and instant settlements.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2.5 pt-1">
              <Button size="default" onClick={onCreateTrip}>
                <Plus className="h-4 w-4" />
                Create Trip
              </Button>
              <Button size="default" variant="outline" onClick={onJoinTrip}>
                <Link2 className="h-4 w-4 text-[#124D3E] dark:text-[#6EE7B7]" />
                Join Shared Trip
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
  const memberMap = new Map(tripMembers.map((m) => [m.id, m]));
  const expenseMap = new Map(tripExpenses.map((e) => [e.id, e]));
  const organizerFirstName = user?.fullName?.split(' ')[0] || 'Organizer';

  // Resolve logged-in user's own member profile and financial summary for this trip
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
    .slice(0, 7);

  const balanceNegative = activeSummary.availablePooledBalanceMinor < 0;

  return (
    <div className="space-y-4">
      {/* Compact Trip Header & Actions */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onOpenTripSwitcher}
              title="Switch trip"
              className="group inline-flex items-center gap-1.5 min-w-0 rounded-xl py-0.5 pr-1.5 text-left hover:bg-[var(--muted)]/70 transition-smooth cursor-pointer"
            >
              <h1 className="font-display text-xl sm:text-2xl font-extrabold tracking-tight truncate">
                {activeTrip.name}
              </h1>
              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--card)] text-[var(--muted-foreground)] group-hover:text-[var(--foreground)]">
                <ChevronDown className="h-3.5 w-3.5" />
              </span>
            </button>
            {isReadOnly && (
              <span className="shrink-0 rounded-full bg-[var(--muted)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--muted-foreground)]">
                Closed
              </span>
            )}
          </div>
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

        <div className="flex items-center gap-2 shrink-0">
          {isActiveTripAdmin && (
            <Button
              variant="outline"
              size="sm"
              className="min-h-[40px] px-3.5"
              onClick={onShareTrip}
            >
              <Share2 className="h-4 w-4 text-[#124D3E] dark:text-[#6EE7B7]" />
              Share Trip
            </Button>
          )}
          {!isReadOnly && (
            <Button
              variant="default"
              size="sm"
              className="min-h-[40px] px-4"
              onClick={onAddExpense}
            >
              <Plus className="h-4 w-4" />
              Add Expense
            </Button>
          )}
        </div>
      </div>

      {/* Compact Dark Green Financial Summary Card + Light Green User Share Strip */}
      <div className="overflow-hidden rounded-2xl border border-[#124D3E]/15 shadow-[0_1px_3px_rgba(16,24,20,0.05)]">
        <div className="bg-[#124D3E] dark:bg-[#132922] px-4 py-4 sm:px-6 sm:py-5 text-white">
          <div className="grid grid-cols-3 gap-3 sm:gap-6">
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-white/75 truncate">
                Total Spent
              </p>
              <p className="font-display text-lg sm:text-2xl font-extrabold tabular-nums mt-0.5 truncate">
                {formatCurrency(activeSummary.totalExpensesMinor, c)}
              </p>
            </div>
            <div className="min-w-0 border-l border-white/15 pl-3 sm:pl-6">
              <p className="text-[11px] font-medium text-white/75 truncate">
                Money Collected
              </p>
              <p className="font-display text-lg sm:text-2xl font-extrabold tabular-nums mt-0.5 truncate">
                {formatCurrency(activeSummary.totalCollectedFundMinor, c)}
              </p>
            </div>
            <div className="min-w-0 border-l border-white/15 pl-3 sm:pl-6">
              <p className="text-[11px] font-medium text-white/75 truncate">
                Money Left
              </p>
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
          {mySummary ? (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-medium">Your Expense Share:</span>
              <span className="font-display text-sm font-extrabold tabular-nums">
                {formatCurrency(mySummary.allocatedExpenseShareMinor, c)}
              </span>
              {mySummary.refundAmountMinor > 0 && (
                <span className="rounded-full bg-white/75 dark:bg-black/20 px-2 py-0.5 text-[11px] font-semibold">
                  Refund {formatCurrency(mySummary.refundAmountMinor, c)}
                </span>
              )}
              {mySummary.additionalPayableMinor > 0 && (
                <span className="rounded-full bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300 px-2 py-0.5 text-[11px] font-semibold">
                  Due {formatCurrency(mySummary.additionalPayableMinor, c)}
                </span>
              )}
              {mySummary.settlementStatus === 'Settled' && (
                <span className="rounded-full bg-white/75 dark:bg-black/20 px-2 py-0.5 text-[11px] font-semibold">
                  Settled
                </span>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <span className="font-medium">Your Expense Share (Equal / Member):</span>
              <span className="font-display text-sm font-extrabold tabular-nums">
                {formatCurrency(activeSummary.averageExpensePerPersonMinor, c)}
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={onViewReport}
            className="font-semibold hover:underline cursor-pointer"
          >
            Settlement →
          </button>
        </div>
      </div>

      {/* Two-Column Content: Recent Expenses (70%) + Trip Members (30%) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-10 items-start">
        {/* Recent Expenses (70% on desktop) */}
        <Card className="lg:col-span-7">
          <CardHeader className="pb-2 flex-row items-center justify-between">
            <CardTitle>Recent Expenses</CardTitle>
            <button
              type="button"
              onClick={onOpenExpenses}
              className="text-xs font-semibold text-[#124D3E] hover:underline dark:text-[#6EE7B7] cursor-pointer"
            >
              View all →
            </button>
          </CardHeader>
          <CardContent>
            {recentTransactions.length === 0 ? (
              <div className="py-8 text-center space-y-2">
                <p className="text-sm text-[var(--muted-foreground)]">
                  No expenses recorded yet.
                </p>
                {!isReadOnly && (
                  <Button size="sm" variant="secondary" onClick={onAddExpense}>
                    <Plus className="h-3.5 w-3.5" />
                    Add first expense
                  </Button>
                )}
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

                  return (
                    <button
                      key={tx.id}
                      type="button"
                      onClick={() => {
                        if (canEditRow && exp) onEditExpense(exp);
                      }}
                      disabled={!canEditRow}
                      title={canEditRow ? 'Tap to edit' : undefined}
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
                              <span
                                title="Receipt attached"
                                className="inline-flex items-center gap-0.5 rounded-md bg-[var(--muted)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--foreground)] shrink-0"
                              >
                                <Paperclip className="h-2.5 w-2.5" />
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

        {/* Trip Members (30% on desktop) */}
        <Card className="lg:col-span-3">
          <CardHeader className="pb-2 flex-row items-center justify-between gap-2">
            <CardTitle>Trip Members ({tripMembers.length})</CardTitle>
            {isActiveTripAdmin && !isReadOnly ? (
              <button
                type="button"
                onClick={onAddMember}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#124D3E] hover:underline dark:text-[#6EE7B7] cursor-pointer"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Add
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenContributions}
                className="text-xs font-semibold text-[#124D3E] hover:underline dark:text-[#6EE7B7] cursor-pointer"
              >
                View →
              </button>
            )}
          </CardHeader>
          <CardContent>
            {activeSummary.memberSummaries.length === 0 ? (
              <div className="py-6 text-center space-y-2.5">
                <p className="text-xs text-[var(--muted-foreground)]">
                  Add trip members to track contributions and equal splits.
                </p>
                {isActiveTripAdmin && !isReadOnly && (
                  <Button size="sm" variant="secondary" onClick={onAddMember}>
                    <UserPlus className="h-3.5 w-3.5" />
                    Add Member
                  </Button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {activeSummary.memberSummaries.map((ms) => {
                  const memberRecord = memberMap.get(ms.memberId);
                  const isMemberAdmin =
                    memberRecord?.role === 'admin' ||
                    (memberRecord?.userId && memberRecord.userId === activeTrip.organizerId);

                  return (
                    <button
                      key={ms.memberId}
                      type="button"
                      onClick={onOpenContributions}
                      className="w-full flex items-center justify-between gap-2.5 py-2.5 px-1.5 -mx-1.5 rounded-xl text-left hover:bg-[var(--muted)]/60 transition-smooth cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#E3F1EB] text-[11px] font-bold text-[#124D3E] dark:bg-[#193229] dark:text-[#BCE3D1]">
                          {getInitials(ms.fullName)}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="text-sm font-semibold truncate">{ms.fullName}</p>
                            {isMemberAdmin && (
                              <span className="text-[10px] font-bold text-[#124D3E] dark:text-[#6EE7B7]">
                                Admin
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-[var(--muted-foreground)] tabular-nums truncate">
                            Fund {formatCurrency(ms.totalContributedMinor, c)}
                          </p>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        {ms.refundAmountMinor > 0 ? (
                          <span className="text-xs font-bold tabular-nums text-[#124D3E] dark:text-[#6EE7B7]">
                            +{formatCurrency(ms.refundAmountMinor, c)}
                          </span>
                        ) : ms.additionalPayableMinor > 0 ? (
                          <span className="text-xs font-bold tabular-nums text-red-600 dark:text-red-400">
                            -{formatCurrency(ms.additionalPayableMinor, c)}
                          </span>
                        ) : (
                          <span className="text-[11px] font-semibold text-[var(--muted-foreground)]">
                            Settled
                          </span>
                        )}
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

import { Calendar, ChevronDown, Link2, Paperclip, Plus, Share2, Users, Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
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
      <div className="mx-auto max-w-md mt-8">
        <Card>
          <CardContent className="p-8 text-center space-y-5">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#F3F3F3] text-[#111111] dark:bg-[#292929] dark:text-white">
              <Wallet className="h-6 w-6" strokeWidth={1.75} />
            </div>
            <div className="space-y-1.5">
              <h1 className="font-display text-xl sm:text-2xl font-extrabold tracking-tight">
                Create your first trip
              </h1>
              <p className="text-sm text-[var(--muted-foreground)]">
                Track trip spending with friends and settle up fairly in seconds.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2.5 pt-1">
              <Button size="lg" className="min-h-[46px] px-6" onClick={onCreateTrip}>
                <Plus className="h-4 w-4" />
                Create Trip
              </Button>
              <Button size="lg" variant="outline" className="min-h-[46px] px-6 rounded-full" onClick={onJoinTrip}>
                <Link2 className="h-4 w-4" />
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
  const myShareMinor = mySummary
    ? mySummary.allocatedExpenseShareMinor
    : activeSummary.averageExpensePerPersonMinor;

  return (
    <div className="space-y-5">
      {/* Dark Charcoal Gradient Summary Card */}
      <div
        className="rounded-[28px] p-5 sm:p-7 text-white shadow-[0_14px_34px_rgba(17,17,17,0.16)] border border-white/10"
        style={{ background: 'linear-gradient(145deg, #292929 0%, #111111 100%)' }}
      >
        {/* Top Row: Trip Switcher & Dates + Admin Share Trip */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1.5">
            <button
              type="button"
              onClick={onOpenTripSwitcher}
              className="group inline-flex items-center gap-2 min-w-0 text-left cursor-pointer"
            >
              <h1 className="font-display text-lg sm:text-xl font-bold tracking-tight text-white truncate">
                {activeTrip.name}
              </h1>
              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 text-white/80 group-hover:bg-white/20 transition-smooth">
                <ChevronDown className="h-3.5 w-3.5" />
              </span>
            </button>

            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-white/60">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                {formatShortDate(activeTrip.startDate)} – {formatShortDate(activeTrip.endDate)}
              </span>
              <span>·</span>
              <span className="inline-flex items-center gap-1">
                <Users className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                {activeSummary.totalMembers}{' '}
                {activeSummary.totalMembers === 1 ? 'member' : 'members'}
              </span>
            </div>
          </div>

          {isActiveTripAdmin && (
            <button
              type="button"
              onClick={onShareTrip}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/20 transition-smooth cursor-pointer"
            >
              <Share2 className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Share Trip</span>
            </button>
          )}
        </div>

        {/* Main Focus Figure: Total Spent */}
        <div className="mt-6 sm:mt-7">
          <p className="text-xs font-medium uppercase tracking-wider text-white/55">
            Total Spent
          </p>
          <p className="mt-1 font-display text-4xl sm:text-5xl font-extrabold tracking-tight text-white tabular-nums">
            {formatCurrency(activeSummary.totalExpensesMinor, c)}
          </p>
        </div>

        {/* Secondary Figures: Money Collected, Money Left, My Expense Share */}
        <div className="mt-6 grid grid-cols-3 gap-3 sm:gap-6 border-t border-white/10 pt-4">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-white/55 truncate">Money Collected</p>
            <p className="mt-0.5 font-display text-sm sm:text-base font-bold text-white tabular-nums truncate">
              {formatCurrency(activeSummary.totalCollectedFundMinor, c)}
            </p>
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-white/55 truncate">Money Left</p>
            <p
              className={`mt-0.5 font-display text-sm sm:text-base font-bold tabular-nums truncate ${
                balanceNegative ? 'text-red-300' : 'text-white'
              }`}
            >
              {formatCurrency(activeSummary.availablePooledBalanceMinor, c)}
            </p>
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-white/55 truncate">My Expense Share</p>
            <p className="mt-0.5 font-display text-sm sm:text-base font-bold text-white tabular-nums truncate">
              {formatCurrency(myShareMinor, c)}
            </p>
          </div>
        </div>
      </div>

      {/* Prominent Rounded Add Expense Button */}
      {!isReadOnly && (
        <Button
          variant="default"
          size="lg"
          className="w-full min-h-[54px] rounded-full text-base font-bold"
          onClick={onAddExpense}
        >
          <Plus className="h-5 w-5" strokeWidth={2.2} />
          Add Expense
        </Button>
      )}

      {/* Recent Expenses */}
      <section className="space-y-3 pt-1">
        <div className="flex items-center justify-between px-1">
          <h2 className="font-display text-base font-bold tracking-tight">
            Recent Expenses
          </h2>
          {tripExpenses.length > 0 && (
            <button
              type="button"
              onClick={onOpenExpenses}
              className="text-xs font-semibold text-[#888888] hover:text-[#111111] dark:hover:text-white transition-smooth cursor-pointer"
            >
              See all →
            </button>
          )}
        </div>

        {recentTransactions.length === 0 ? (
          <div className="rounded-3xl bg-[#F3F3F3] dark:bg-[#1A1A1A] p-8 text-center text-sm text-[var(--muted-foreground)]">
            No expenses added yet.
          </div>
        ) : (
          <div className="space-y-2.5">
            {recentTransactions.map((tx) => {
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
                  className="w-full min-h-[64px] flex items-center justify-between gap-3 rounded-2xl bg-[#F3F3F3] hover:bg-[#EAEAEA] disabled:hover:bg-[#F3F3F3] dark:bg-[#1A1A1A] dark:hover:bg-[#242424] px-4 py-3 text-left transition-smooth cursor-pointer disabled:cursor-default"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-[#E5E5E5] bg-white text-[#111111] dark:border-[#2E2E2E] dark:bg-[#292929] dark:text-white">
                      <CategoryIcon categoryName={tx.categoryName} className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="text-sm font-semibold text-[var(--foreground)] truncate">
                          {tx.title}
                        </p>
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
      </section>
    </div>
  );
}

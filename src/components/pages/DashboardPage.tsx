import { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  Link2,
  Paperclip,
  Plus,
  Share2,
  Wallet,
  X,
} from 'lucide-react';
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
  onOpenMembers: () => void;
  onOpenSettings: () => void;
}

export function DashboardPage({
  onAddExpense,
  onEditExpense,
  onCreateTrip,
  onJoinTrip,
  onShareTrip,
  onOpenTripSwitcher,
  onOpenExpenses,
  onOpenMembers,
  onOpenSettings,
}: DashboardPageProps) {
  const {
    user,
    activeTrip,
    isActiveTripAdmin,
    canEditExpense,
    activeSummary,
    tripExpenses,
    tripMembers,
    pendingTripInvites,
    respondToTripInvite,
  } = useTripLedger();

  const [avatarFailed, setAvatarFailed] = useState(false);
  const [respondingInviteId, setRespondingInviteId] = useState<string | null>(null);

  useEffect(() => {
    setAvatarFailed(false);
  }, [user?.avatarUrl]);

  const handleRespondInvite = async (requestId: string, accept: boolean) => {
    setRespondingInviteId(requestId);
    try {
      await respondToTripInvite(requestId, accept);
    } finally {
      setRespondingInviteId(null);
    }
  };

  const pendingInvitesSection =
    pendingTripInvites.length > 0 ? (
      <section className="space-y-2.5 px-4 sm:px-6 lg:px-0">
        {pendingTripInvites.map((inv) => {
          const busy = respondingInviteId === inv.requestId;
          return (
            <div
              key={inv.requestId}
              className="rounded-3xl border border-[var(--border)] bg-[#F3F3F3] dark:bg-[#1A1A1A] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
                  Trip Invitation
                </p>
                <p className="font-display text-base font-bold truncate mt-0.5">
                  {inv.tripName}
                </p>
                <p className="text-xs text-[var(--muted-foreground)]">
                  {formatShortDate(inv.startDate)} – {formatShortDate(inv.endDate)} · Invited by{' '}
                  {inv.invitedByName}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void handleRespondInvite(inv.requestId, false)}
                  className="rounded-full"
                >
                  <X className="h-3.5 w-3.5" />
                  Decline
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={busy}
                  onClick={() => void handleRespondInvite(inv.requestId, true)}
                  className="rounded-full"
                >
                  <Check className="h-3.5 w-3.5" />
                  Accept
                </Button>
              </div>
            </div>
          );
        })}
      </section>
    ) : null;

  if (!activeTrip || !activeSummary) {
    return (
      <div className="mx-auto max-w-md mt-8 space-y-4">
        {pendingInvitesSection}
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
              <Button
                size="lg"
                variant="outline"
                className="min-h-[46px] px-6 rounded-full"
                onClick={onJoinTrip}
              >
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
  const userInitials =
    user?.fullName
      ?.split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || 'TL';
  const showAvatarImg = Boolean(user?.avatarUrl && !avatarFailed);

  const currentUserEmail = user?.email?.trim().toLowerCase();
  const currentUserName = user?.fullName?.trim().toLowerCase();
  const matchedMember =
    tripMembers.find((m) => user?.id && m.userId === user.id) ??
    tripMembers.find(
      (m) => currentUserEmail && m.email?.trim().toLowerCase() === currentUserEmail
    ) ??
    tripMembers.find(
      (m) => currentUserName && m.fullName.trim().toLowerCase() === currentUserName
    );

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

  const canAddFund = isActiveTripAdmin && !isReadOnly;
  const canShare = Boolean(activeTrip);

  return (
    <div className="space-y-7">
      {/* Main Charcoal-to-Black Gradient Summary Card */}
      <section
        className="relative overflow-hidden rounded-b-[36px] lg:rounded-[36px] px-5 pt-[calc(env(safe-area-inset-top,0px)+1rem)] pb-7 lg:px-8 lg:py-8 text-white shadow-[0_24px_54px_rgba(0,0,0,0.22)] lg:border lg:border-white/10"
        style={{
          background: 'linear-gradient(165deg, #383838 0%, #202020 45%, #0D0D0D 100%)',
        }}
      >
        {/* Subtle metallic top sheen */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent"
        />

        {/* Top Bar: Profile Avatar (left), Centered Trip Name + Dates, Share Trip (right) */}
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <div className="flex justify-start">
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Open account settings"
              className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/20 bg-white/10 text-xs font-bold text-white backdrop-blur-sm hover:bg-white/20 transition-smooth cursor-pointer"
            >
              {showAvatarImg ? (
                <img
                  src={user?.avatarUrl}
                  alt={user?.fullName || 'Profile'}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                userInitials
              )}
            </button>
          </div>

          <div className="min-w-0 text-center">
            <button
              type="button"
              onClick={onOpenTripSwitcher}
              className="group inline-flex max-w-[200px] sm:max-w-xs items-center justify-center gap-1.5 rounded-full px-2 py-0.5 hover:bg-white/10 transition-smooth cursor-pointer"
            >
              <h1 className="font-display text-base sm:text-lg font-bold tracking-tight text-white truncate">
                {activeTrip.name}
              </h1>
              <ChevronDown className="h-4 w-4 shrink-0 text-white/70 group-hover:text-white transition-smooth" />
            </button>
            <p className="mt-0.5 text-[11px] text-white/60">
              {formatShortDate(activeTrip.startDate)} – {formatShortDate(activeTrip.endDate)} ·{' '}
              {activeSummary.totalMembers}{' '}
              {activeSummary.totalMembers === 1 ? 'member' : 'members'}
            </p>
          </div>

          <div className="flex justify-end">
            {canShare ? (
              <button
                type="button"
                onClick={onShareTrip}
                aria-label="Share Trip"
                className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-2 text-xs font-semibold text-white backdrop-blur-sm hover:bg-white/20 transition-smooth cursor-pointer"
              >
                <Share2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span className="hidden sm:inline">Share Trip</span>
              </button>
            ) : (
              <div className="h-10 w-10" aria-hidden="true" />
            )}
          </div>
        </div>

        {/* Hero Amount with Silver-White Gradient Effect */}
        <div className="mt-7 sm:mt-8 text-center">
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-white/55">
            Total Spent
          </p>
          <p className="mt-1.5 font-display text-5xl sm:text-6xl font-extrabold tracking-tight tabular-nums bg-gradient-to-b from-white via-[#F0F0F0] to-[#9E9E9E] bg-clip-text text-transparent">
            {formatCurrency(activeSummary.totalExpensesMinor, c)}
          </p>
        </div>

        {/* Secondary Figures: Money Collected, Money Left, My Expense Share */}
        <div className="mt-6 mx-auto grid max-w-md grid-cols-3 gap-2 sm:gap-4 text-center">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-white/50 truncate">Money Collected</p>
            <p className="mt-0.5 font-display text-sm sm:text-base font-semibold text-white/90 tabular-nums truncate">
              {formatCurrency(activeSummary.totalCollectedFundMinor, c)}
            </p>
          </div>
          <div className="min-w-0 border-x border-white/10 px-2">
            <p className="text-[11px] font-medium text-white/50 truncate">Money Left</p>
            <p
              className={`mt-0.5 font-display text-sm sm:text-base font-semibold tabular-nums truncate ${
                balanceNegative ? 'text-red-300' : 'text-white/90'
              }`}
            >
              {formatCurrency(activeSummary.availablePooledBalanceMinor, c)}
            </p>
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-white/50 truncate">My Share</p>
            <p className="mt-0.5 font-display text-sm sm:text-base font-semibold text-white/90 tabular-nums truncate">
              {formatCurrency(myShareMinor, c)}
            </p>
          </div>
        </div>

        {/* Three Horizontally Aligned Centered Action Buttons Inside Main Card */}
        <div className="mt-7 flex items-center justify-center gap-3.5 sm:gap-6">
          {/* Left: Add Fund */}
          <div
            className={`rounded-full p-[1px] bg-gradient-to-b from-white/30 to-white/5 ${
              canAddFund ? '' : 'opacity-45'
            }`}
          >
            <button
              type="button"
              disabled={!canAddFund}
              onClick={onOpenMembers}
              title={
                !isActiveTripAdmin
                  ? 'Only the trip admin can add funds'
                  : isReadOnly
                    ? 'Trip is closed'
                    : 'Add or update member fund'
              }
              className="min-h-[42px] min-w-[98px] sm:min-w-[116px] rounded-full bg-[#1C1C1C]/90 px-4 py-2 text-xs font-semibold text-white/90 backdrop-blur-md hover:bg-[#2A2A2A] active:scale-[0.97] disabled:cursor-not-allowed transition-all cursor-pointer"
            >
              Add Fund
            </button>
          </div>

          {/* Center: 64px Metallic Circular Plus (+) Button for Add Expense */}
          <button
            type="button"
            disabled={isReadOnly}
            onClick={onAddExpense}
            aria-label="Add Expense"
            title={isReadOnly ? 'Trip is closed' : 'Add Expense'}
            style={{
              background:
                'linear-gradient(145deg, #424242 0%, #1F1F1F 55%, #0E0E0E 100%)',
            }}
            className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border border-white/35 text-white shadow-[inset_0_1px_1px_rgba(255,255,255,0.4),0_12px_26px_rgba(0,0,0,0.55)] hover:brightness-110 active:scale-95 disabled:opacity-45 disabled:cursor-not-allowed transition-all duration-150 cursor-pointer"
          >
            <Plus className="h-7 w-7 text-white" strokeWidth={2.25} />
          </button>

          {/* Right: Share Trip */}
          <div
            className={`rounded-full p-[1px] bg-gradient-to-b from-white/30 to-white/5 ${
              canShare ? '' : 'opacity-45'
            }`}
          >
            <button
              type="button"
              disabled={!canShare}
              onClick={onShareTrip}
              title={
                !isActiveTripAdmin
                  ? 'Only the trip admin can share invitation links'
                  : 'Share invitation link'
              }
              className="min-h-[42px] min-w-[98px] sm:min-w-[116px] rounded-full bg-[#1C1C1C]/90 px-4 py-2 text-xs font-semibold text-white/90 backdrop-blur-md hover:bg-[#2A2A2A] active:scale-[0.97] disabled:cursor-not-allowed transition-all cursor-pointer"
            >
              Share Trip
            </button>
          </div>
        </div>
      </section>

      {/* Recent Expenses on Clean White Background */}
      {pendingInvitesSection}
      <section className="space-y-3.5 px-4 sm:px-6 lg:px-0">
        <div className="flex items-center justify-between px-1">
          <h2 className="font-display text-base font-bold tracking-tight text-[var(--foreground)]">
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
            No expenses added yet. Tap + to record the first expense.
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
                  className="w-full min-h-[66px] flex items-center justify-between gap-3 rounded-2xl bg-[#F3F3F3] hover:bg-[#EAEAEA] disabled:hover:bg-[#F3F3F3] dark:bg-[#1A1A1A] dark:hover:bg-[#242424] px-4 py-3.5 text-left transition-smooth cursor-pointer disabled:cursor-default"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white text-[#111111] shadow-[0_1px_2px_rgba(0,0,0,0.04)] dark:bg-[#292929] dark:text-white">
                      <CategoryIcon categoryName={tx.categoryName} className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="text-sm font-semibold text-[var(--foreground)] truncate">
                          {tx.title}
                        </p>
                        {tx.hasReceipt && (
                          <Paperclip className="h-3 w-3 shrink-0 text-[#888888]" />
                        )}
                      </div>
                      <p className="text-xs text-[#888888] truncate">{tx.payerText}</p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-bold tabular-nums text-[var(--foreground)]">
                      {formatCurrency(tx.amountMinor, c)}
                    </p>
                    <p className="text-[11px] text-[#888888]">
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

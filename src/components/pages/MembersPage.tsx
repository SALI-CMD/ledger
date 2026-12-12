import { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Edit3,
  Phone,
  Search,
  Trash2,
  UserPlus,
  Wallet,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
import { useTripLedger } from '@/context/TripLedgerContext';
import { formatCurrency } from '@/lib/currency';
import { formatShortDate } from '@/lib/utils';
import type { Contribution, Member, PaymentStatus } from '@/types';

interface MembersPageProps {
  onAddMember: () => void;
  onEditMember: (member: Member) => void;
  onCollectFund: (memberId?: string) => void;
  onEditContribution: (contribution: Contribution) => void;
}

export function MembersPage({
  onAddMember,
  onEditMember,
  onCollectFund,
  onEditContribution,
}: MembersPageProps) {
  const {
    activeTrip,
    activeSummary,
    tripMembers,
    tripContributions,
    deleteMember,
    deleteContribution,
  } = useTripLedger();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | PaymentStatus>('all');
  const [expandedMemberId, setExpandedMemberId] = useState<string | null>(null);
  const [confirmDeleteMember, setConfirmDeleteMember] = useState<Member | null>(null);
  const [confirmDeleteContribution, setConfirmDeleteContribution] = useState<Contribution | null>(
    null
  );

  if (!activeTrip || !activeSummary) {
    return (
      <Card>
        <CardContent className="p-8 text-center text-sm text-[var(--muted-foreground)]">
          Select or create a trip first to manage team members and fund collections.
        </CardContent>
      </Card>
    );
  }

  const c = activeTrip.currency;
  const isReadOnly = activeTrip.readOnly;
  const memberById = new Map(tripMembers.map((m) => [m.id, m]));

  const filtered = activeSummary.memberSummaries.filter((ms) => {
    const matchesSearch = ms.fullName.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === 'all' || ms.paymentStatus === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const statusBadgeVariant = (status: PaymentStatus) => {
    switch (status) {
      case 'Fully Paid':
        return 'default';
      case 'Partially Paid':
        return 'warning';
      case 'Pending':
        return 'danger';
      case 'Overpaid':
        return 'info';
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight">
            Members &amp; Contributions
          </h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            {activeSummary.totalMembers} members ·{' '}
            {formatCurrency(activeSummary.totalCollectedFundMinor, c)} of{' '}
            {formatCurrency(activeSummary.totalExpectedFundMinor, c)} collected
          </p>
        </div>
        {!isReadOnly && (
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={() => onCollectFund()}>
              <Wallet className="h-4 w-4" />
              Record contribution
            </Button>
            <Button onClick={onAddMember}>
              <UserPlus className="h-4 w-4" />
              Add Member
            </Button>
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-3.5 h-4 w-4 text-[var(--muted-foreground)]" />
          <Input
            placeholder="Search member by name..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-10"
          />
        </div>
        <div className="flex gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          {(['all', 'Fully Paid', 'Partially Paid', 'Pending', 'Overpaid'] as const).map(
            (st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition-smooth cursor-pointer ${
                  statusFilter === st
                    ? 'bg-[#134E3D] text-white dark:bg-[#2D8A6B]'
                    : 'bg-[var(--card)] border border-[var(--border)] text-[var(--muted-foreground)]'
                }`}
              >
                {st === 'all' ? 'All' : st}
              </button>
            )
          )}
        </div>
      </div>

      {/* Members List */}
      {filtered.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center space-y-3">
            <p className="font-display text-lg font-bold">No members found</p>
            <p className="text-sm text-[var(--muted-foreground)]">
              Add individual members, paste a list of names, or import from CSV.
            </p>
            {!isReadOnly && (
              <Button onClick={onAddMember}>
                <UserPlus className="h-4 w-4" />
                Add Trip Members
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map((ms) => {
            const member = memberById.get(ms.memberId);
            const payments = tripContributions
              .filter((ct) => ct.memberId === ms.memberId)
              .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate));
            const isExpanded = expandedMemberId === ms.memberId;

            return (
              <Card key={ms.memberId}>
                <CardContent className="p-4 sm:p-5 space-y-3">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#DCEFE5] text-xs font-bold text-[#134E3D] dark:bg-[#193229] dark:text-[#BCE3D1]">
                        {ms.fullName
                          .split(' ')
                          .map((p) => p[0])
                          .join('')
                          .slice(0, 2)
                          .toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-base font-bold truncate">
                            {ms.fullName}
                          </h3>
                          <Badge variant={statusBadgeVariant(ms.paymentStatus)}>
                            {ms.paymentStatus}
                          </Badge>
                        </div>
                        {ms.phone && (
                          <p className="mt-0.5 flex items-center gap-1 text-xs text-[var(--muted-foreground)]">
                            <Phone className="h-3 w-3" />
                            {ms.phone}
                          </p>
                        )}
                        {member?.notes && (
                          <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">
                            {member.notes}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {!isReadOnly && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => onCollectFund(ms.memberId)}
                        >
                          <Wallet className="h-3.5 w-3.5" />
                          Record
                        </Button>
                      )}
                      {!isReadOnly && member && (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => onEditMember(member)}
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="sm"
                            variant="destructiveOutline"
                            onClick={() => setConfirmDeleteMember(member)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Contribution Metrics */}
                  <div className="grid grid-cols-3 gap-2 rounded-xl bg-[var(--muted)]/60 p-3 text-xs">
                    <div>
                      <span className="text-[var(--muted-foreground)]">Expected</span>
                      <p className="font-bold tabular-nums mt-0.5">
                        {formatCurrency(ms.expectedContributionMinor, c)}
                      </p>
                    </div>
                    <div>
                      <span className="text-[var(--muted-foreground)]">Paid</span>
                      <p className="font-bold tabular-nums text-[#134E3D] dark:text-[#6EE7B7] mt-0.5">
                        {formatCurrency(ms.totalContributedMinor, c)}
                      </p>
                    </div>
                    <div>
                      <span className="text-[var(--muted-foreground)]">Remaining</span>
                      <p
                        className={`font-bold tabular-nums mt-0.5 ${
                          ms.remainingContributionDueMinor > 0
                            ? 'text-red-600 dark:text-red-400'
                            : ''
                        }`}
                      >
                        {formatCurrency(ms.remainingContributionDueMinor, c)}
                      </p>
                    </div>
                  </div>

                  {/* Expandable Payment History */}
                  <div>
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedMemberId(isExpanded ? null : ms.memberId)
                      }
                      className="flex items-center gap-1.5 text-xs font-semibold text-[#134E3D] dark:text-[#6EE7B7] cursor-pointer"
                    >
                      {isExpanded ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                      Payment History ({payments.length})
                    </button>

                    {isExpanded && (
                      <div className="mt-2.5 space-y-2 border-t border-[var(--border)] pt-2.5">
                        {payments.length === 0 ? (
                          <p className="text-xs text-[var(--muted-foreground)]">
                            No payments recorded from this member yet.
                          </p>
                        ) : (
                          payments.map((ct) => (
                            <div
                              key={ct.id}
                              className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] px-3 py-2 text-xs"
                            >
                              <div className="min-w-0">
                                <p className="font-bold tabular-nums">
                                  {formatCurrency(ct.amountMinor, c)} · {ct.paymentMethod}
                                </p>
                                <p className="text-[var(--muted-foreground)] truncate">
                                  {formatShortDate(ct.paymentDate)}
                                  {ct.transactionRef ? ` · ${ct.transactionRef}` : ''}
                                  {ct.notes ? ` · ${ct.notes}` : ''}
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {ct.screenshotUrl && (
                                  <a
                                    href={ct.screenshotUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-[#134E3D] underline font-semibold"
                                  >
                                    Proof
                                  </a>
                                )}
                                {!isReadOnly && (
                                  <>
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      className="h-7 px-2"
                                      onClick={() => onEditContribution(ct)}
                                    >
                                      <Edit3 className="h-3 w-3" />
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      className="h-7 px-2 text-red-600"
                                      onClick={() => setConfirmDeleteContribution(ct)}
                                    >
                                      <Trash2 className="h-3 w-3" />
                                    </Button>
                                  </>
                                )}
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDeleteMember)}
        onOpenChange={(o) => !o && setConfirmDeleteMember(null)}
        title="Remove Member?"
        description={`Removing "${confirmDeleteMember?.fullName}" will also remove their recorded contributions.`}
        confirmLabel="Remove Member"
        onConfirm={() => {
          if (confirmDeleteMember) deleteMember(confirmDeleteMember.id);
        }}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteContribution)}
        onOpenChange={(o) => !o && setConfirmDeleteContribution(null)}
        title="Delete Fund Payment?"
        description="This will deduct the payment from the member's paid total and the trip pool."
        confirmLabel="Delete Payment"
        onConfirm={() => {
          if (confirmDeleteContribution) deleteContribution(confirmDeleteContribution.id);
        }}
      />
    </div>
  );
}

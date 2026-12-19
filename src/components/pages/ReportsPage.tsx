import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  Link2,
  MessageCircle,
  MoreVertical,
  RotateCcw,
  Share2,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useTripLedger } from '@/context/TripLedgerContext';
import { calculateTripFinancials } from '@/lib/calculations';
import { formatCurrency } from '@/lib/currency';
import {
  buildFormattedTextSummary,
  downloadCompleteReportPdf,
  downloadOnePageSummaryPdf,
  exportExpensesCsv,
  exportSettlementsCsv,
} from '@/lib/exports';
import { formatShortDate } from '@/lib/utils';
import type { MemberFinancialSummary } from '@/types';

export function ReportsPage() {
  const {
    activeTrip,
    isActiveTripAdmin,
    tripCategories,
    tripMembers,
    tripContributions,
    tripExpenses,
    tripSettlements,
    tripSharedReports,
    recordSettlement,
    deleteSettlement,
    createShareLink,
    revokeShareLink,
    pushToast,
  } = useTripLedger();

  const [menuOpen, setMenuOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [sharePassword, setSharePassword] = useState('');
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  const summary = useMemo(() => {
    if (!activeTrip) return null;
    return calculateTripFinancials({
      trip: activeTrip,
      members: tripMembers,
      contributions: tripContributions,
      expenses: tripExpenses,
      categories: tripCategories,
      settlements: tripSettlements,
    });
  }, [
    activeTrip,
    tripMembers,
    tripContributions,
    tripExpenses,
    tripCategories,
    tripSettlements,
  ]);

  if (!activeTrip || !summary) {
    return (
      <Card className="mx-auto max-w-md mt-6">
        <CardContent className="p-8 text-center text-sm text-[var(--muted-foreground)]">
          Select or create a trip to view settlement details.
        </CardContent>
      </Card>
    );
  }

  const c = activeTrip.currency;
  const isReadOnly = activeTrip.readOnly;
  const memberNameMap = new Map(tripMembers.map((m) => [m.id, m.fullName]));

  const refundMembers = summary.memberSummaries.filter((m) => m.refundAmountMinor > 0);
  const payableMembers = summary.memberSummaries.filter((m) => m.additionalPayableMinor > 0);
  const settledMembers = summary.memberSummaries.filter(
    (m) => m.refundAmountMinor === 0 && m.additionalPayableMinor === 0
  );

  const latestActiveShare = tripSharedReports.find((r) => !r.isRevoked);
  const activeShareUrl = latestActiveShare
    ? `${window.location.origin}/?share=${encodeURIComponent(latestActiveShare.shareToken)}`
    : undefined;

  async function handleMarkRefundPaid(m: MemberFinancialSummary) {
    if (!activeTrip || m.refundAmountMinor <= 0 || isReadOnly || !isActiveTripAdmin) return;
    setSubmittingId(m.memberId);
    try {
      const unreimbursedPersonal = Math.max(
        0,
        m.personallyPaidMinor - m.reimbursementsReceivedMinor
      );
      const isReimbursement = unreimbursedPersonal > 0;
      const amount = isReimbursement
        ? Math.min(unreimbursedPersonal, m.refundAmountMinor)
        : m.refundAmountMinor;

      await recordSettlement({
        tripId: activeTrip.id,
        memberId: m.memberId,
        kind: isReimbursement ? 'reimbursement' : 'refund',
        amountMinor: amount,
        status: 'completed',
        completedAt: new Date().toISOString(),
        notes: isReimbursement
          ? 'Personal expense reimbursed'
          : 'Excess contribution refunded',
      });
      pushToast({ title: `Recorded payment for ${m.fullName}`, variant: 'success' });
    } catch (err) {
      pushToast({
        title: err instanceof Error ? err.message : 'Failed to record payment',
        variant: 'error',
      });
    } finally {
      setSubmittingId(null);
    }
  }

  async function handleMarkDueCollected(m: MemberFinancialSummary) {
    if (!activeTrip || m.additionalPayableMinor <= 0 || isReadOnly || !isActiveTripAdmin) return;
    setSubmittingId(m.memberId);
    try {
      await recordSettlement({
        tripId: activeTrip.id,
        memberId: m.memberId,
        kind: 'due_collection',
        amountMinor: m.additionalPayableMinor,
        status: 'completed',
        completedAt: new Date().toISOString(),
        notes: 'Remaining balance settled',
      });
      pushToast({ title: `Collected payment from ${m.fullName}`, variant: 'success' });
    } catch (err) {
      pushToast({
        title: err instanceof Error ? err.message : 'Failed to record payment',
        variant: 'error',
      });
    } finally {
      setSubmittingId(null);
    }
  }

  async function handleUndoSettlement(id: string) {
    if (!isActiveTripAdmin || isReadOnly) return;
    try {
      await deleteSettlement(id);
      pushToast({ title: 'Payment removed' });
    } catch (err) {
      pushToast({
        title: err instanceof Error ? err.message : 'Failed to remove payment',
        variant: 'error',
      });
    }
  }

  async function handleCopySummary() {
    if (!activeTrip || !summary) return;
    const text = buildFormattedTextSummary(activeTrip, summary, activeShareUrl);
    await navigator.clipboard.writeText(text);
    setMenuOpen(false);
    pushToast({ title: 'Settlement summary copied', variant: 'success' });
  }

  function handleWhatsAppShare() {
    if (!activeTrip || !summary) return;
    const text = buildFormattedTextSummary(activeTrip, summary, activeShareUrl);
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
    setMenuOpen(false);
  }

  function renderInitials(name: string) {
    return name
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('');
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight">Settlement</h1>
          <p className="mt-0.5 text-sm text-[var(--muted-foreground)]">
            {activeTrip.name} • {summary.totalMembers}{' '}
            {summary.totalMembers === 1 ? 'member' : 'members'}
          </p>
        </div>

        <div className="relative">
          <Button
            variant="outline"
            size="sm"
            className="rounded-full"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-label="Export or share settlement"
          >
            <Download className="h-4 w-4" />
            <span className="hidden sm:inline">Export</span>
            <MoreVertical className="h-3.5 w-3.5 sm:hidden" />
          </Button>

          {menuOpen && (
            <>
              <div
                className="fixed inset-0 z-30"
                onClick={() => setMenuOpen(false)}
              />
              <div className="absolute right-0 top-10 z-40 w-52 rounded-3xl border border-[var(--border)] bg-[var(--card)] p-2 shadow-xl">
                <button
                  type="button"
                  onClick={handleCopySummary}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold hover:bg-[var(--muted)] cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5 text-[var(--muted-foreground)]" />
                  Copy Text Summary
                </button>
                <button
                  type="button"
                  onClick={handleWhatsAppShare}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold hover:bg-[var(--muted)] cursor-pointer"
                >
                  <MessageCircle className="h-3.5 w-3.5 text-[var(--muted-foreground)]" />
                  Share via WhatsApp
                </button>
                <button
                  type="button"
                  onClick={() => {
                    downloadOnePageSummaryPdf(activeTrip, summary);
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold hover:bg-[var(--muted)] cursor-pointer"
                >
                  <FileText className="h-3.5 w-3.5 text-[var(--muted-foreground)]" />
                  1-Page PDF Summary
                </button>
                <button
                  type="button"
                  onClick={() => {
                    downloadCompleteReportPdf(activeTrip, summary, tripMembers, tripExpenses);
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold hover:bg-[var(--muted)] cursor-pointer"
                >
                  <FileText className="h-3.5 w-3.5 text-[var(--muted-foreground)]" />
                  Full PDF Report
                </button>
                <button
                  type="button"
                  onClick={() => {
                    exportSettlementsCsv(activeTrip, summary);
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold hover:bg-[var(--muted)] cursor-pointer"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-[var(--muted-foreground)]" />
                  Settlements CSV
                </button>
                <button
                  type="button"
                  onClick={() => {
                    exportExpensesCsv(activeTrip, tripExpenses, tripMembers);
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold hover:bg-[var(--muted)] cursor-pointer"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-[var(--muted-foreground)]" />
                  Expenses CSV
                </button>
                {isActiveTripAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setShareOpen(true);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold hover:bg-[var(--muted)] cursor-pointer"
                  >
                    <Share2 className="h-3.5 w-3.5 text-[var(--muted-foreground)]" />
                    Read-Only Report Link
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Equal Share Summary Card */}
      <div
        className="rounded-[32px] p-5 sm:p-7 text-white shadow-[0_18px_40px_rgba(0,0,0,0.18)] border border-white/10"
        style={{ background: 'linear-gradient(165deg, #383838 0%, #202020 45%, #0D0D0D 100%)' }}
      >
        <div className="grid grid-cols-2 gap-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-white/55">
              Total Expenses
            </p>
            <p className="mt-1 font-display text-2xl sm:text-4xl font-extrabold tracking-tight tabular-nums bg-gradient-to-b from-white via-[#F0F0F0] to-[#9E9E9E] bg-clip-text text-transparent">
              {formatCurrency(summary.totalExpensesMinor, c)}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-white/55">
              Equal Share / Person
            </p>
            <p className="mt-1 font-display text-2xl sm:text-4xl font-extrabold tracking-tight tabular-nums bg-gradient-to-b from-white via-[#F0F0F0] to-[#9E9E9E] bg-clip-text text-transparent">
              {formatCurrency(summary.averageExpensePerPersonMinor, c)}
            </p>
          </div>
        </div>
        <p className="mt-4 border-t border-white/10 pt-3 text-xs text-white/65">
          Money collected: {formatCurrency(summary.totalCollectedFundMinor, c)} · Shared
          expenses split equally across all {summary.totalMembers} current{' '}
          {summary.totalMembers === 1 ? 'member' : 'members'}.
        </p>
      </div>

      {tripMembers.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-[var(--muted-foreground)]">
            Add members to calculate equal expense shares and settlements.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-5">
          {/* Gets Money Back */}
          {refundMembers.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--muted-foreground)] px-1">
                Gets Money Back ({refundMembers.length})
              </h2>
              <div className="space-y-2">
                {refundMembers.map((m) => (
                  <div
                    key={m.memberId}
                    className="flex items-center justify-between gap-3 rounded-2xl bg-[#F3F3F3] dark:bg-[#1A1A1A] p-4"
                  >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#E5E5E5] bg-white text-xs font-bold text-[#111111] dark:border-[#2E2E2E] dark:bg-[#292929] dark:text-white">
                          {renderInitials(m.fullName)}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">{m.fullName}</p>
                          <p className="text-xs text-[var(--muted-foreground)] tabular-nums">
                            Paid{' '}
                            {formatCurrency(
                              m.totalContributedMinor + m.personallyPaidMinor,
                              c
                            )}{' '}
                            · Share {formatCurrency(m.allocatedExpenseShareMinor, c)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <div className="text-right">
                          <p className="text-sm font-extrabold text-[#111111] dark:text-white tabular-nums">
                            +{formatCurrency(m.refundAmountMinor, c)}
                          </p>
                          <p className="text-[11px] text-[var(--muted-foreground)]">
                            Gets back
                          </p>
                        </div>
                        {isActiveTripAdmin && !isReadOnly && (
                          <Button
                            size="sm"
                            variant="default"
                            className="rounded-full"
                            disabled={submittingId === m.memberId}
                            onClick={() => handleMarkRefundPaid(m)}
                          >
                            Mark Paid
                          </Button>
                        )}
                      </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Needs to Pay */}
          {payableMembers.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--muted-foreground)] px-1">
                Needs to Pay ({payableMembers.length})
              </h2>
              <div className="space-y-2">
                {payableMembers.map((m) => (
                  <div
                    key={m.memberId}
                    className="flex items-center justify-between gap-3 rounded-2xl bg-[#F3F3F3] dark:bg-[#1A1A1A] p-4"
                  >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#111111] text-xs font-bold text-white dark:bg-white dark:text-[#111111]">
                          {renderInitials(m.fullName)}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">{m.fullName}</p>
                          <p className="text-xs text-[var(--muted-foreground)] tabular-nums">
                            Paid{' '}
                            {formatCurrency(
                              m.totalContributedMinor + m.personallyPaidMinor,
                              c
                            )}{' '}
                            · Share {formatCurrency(m.allocatedExpenseShareMinor, c)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <div className="text-right">
                          <p className="text-sm font-extrabold text-[#111111] dark:text-white tabular-nums">
                            {formatCurrency(m.additionalPayableMinor, c)}
                          </p>
                          <p className="text-[11px] text-[var(--muted-foreground)]">
                            To pay
                          </p>
                        </div>
                        {isActiveTripAdmin && !isReadOnly && (
                          <Button
                            size="sm"
                            className="rounded-full"
                            disabled={submittingId === m.memberId}
                            onClick={() => handleMarkDueCollected(m)}
                          >
                            Mark Collected
                          </Button>
                        )}
                      </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Settled Members */}
          {settledMembers.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--muted-foreground)] px-1">
                Settled ({settledMembers.length})
              </h2>
              <Card>
                <CardContent className="divide-y divide-[var(--border)] p-0">
                  {settledMembers.map((m) => (
                    <div
                      key={m.memberId}
                      className="flex items-center justify-between gap-3 px-4 py-3.5"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F3F3F3] text-xs font-bold text-[#111111] dark:bg-[#292929] dark:text-white">
                          {renderInitials(m.fullName)}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">{m.fullName}</p>
                          <p className="text-xs text-[var(--muted-foreground)] tabular-nums">
                            Share {formatCurrency(m.allocatedExpenseShareMinor, c)}
                          </p>
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#F3F3F3] px-2.5 py-1 text-xs font-semibold text-[#111111] dark:bg-[#292929] dark:text-white">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Settled
                      </span>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </section>
          )}

          {/* Completed Payments */}
          {tripSettlements.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--muted-foreground)] px-1">
                Completed Payments ({tripSettlements.length})
              </h2>
              <Card>
                <CardContent className="divide-y divide-[var(--border)] p-0">
                  {tripSettlements.map((st) => {
                    const kindLabel =
                      st.kind === 'due_collection'
                        ? 'Collected'
                        : st.kind === 'reimbursement'
                          ? 'Reimbursed'
                          : 'Refunded';
                    return (
                      <div
                        key={st.id}
                        className="flex items-center justify-between gap-3 px-4 py-3"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">
                            {memberNameMap.get(st.memberId) ?? 'Member'}
                          </p>
                          <p className="text-xs text-[var(--muted-foreground)]">
                            {kindLabel} • {formatShortDate(st.completedAt || st.createdAt)}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-sm font-bold tabular-nums">
                            {formatCurrency(st.amountMinor, c)}
                          </span>
                          {isActiveTripAdmin && !isReadOnly && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleUndoSettlement(st.id)}
                              aria-label="Undo settlement payment"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              Undo
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </CardContent>
              </Card>
            </section>
          )}
        </div>
      )}

      {/* Read-Only Shared Report Modal */}
      <Dialog open={shareOpen} onOpenChange={setShareOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Share Read-Only Report</DialogTitle>
            <DialogDescription>
              Anyone with this link can view a read-only settlement summary for{' '}
              {activeTrip.name}.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[var(--foreground)]">
                Optional Passcode
              </label>
              <input
                type="text"
                value={sharePassword}
                onChange={(e) => setSharePassword(e.target.value)}
                placeholder="Leave blank for open read-only access"
                className="h-11 w-full rounded-2xl border border-[var(--border)] bg-[var(--background)] px-3.5 text-sm outline-none focus:border-[#111111] dark:focus:border-white"
              />
            </div>

            <Button
              className="w-full"
              onClick={async () => {
                try {
                  await createShareLink(activeTrip.id, {
                    password: sharePassword || undefined,
                    includePhoneNumbers: false,
                    includeScreenshots: false,
                  });
                  setSharePassword('');
                  pushToast({ title: 'Read-only report link created', variant: 'success' });
                } catch (err) {
                  pushToast({
                    title: err instanceof Error ? err.message : 'Failed to create link',
                    variant: 'error',
                  });
                }
              }}
            >
              <Link2 className="h-4 w-4" />
              Create Report Link
            </Button>

            {tripSharedReports.filter((r) => !r.isRevoked).length > 0 && (
              <div className="space-y-2 border-t border-[var(--border)] pt-3">
                <p className="text-xs font-semibold text-[var(--muted-foreground)]">
                  Active Report Links
                </p>
                {tripSharedReports
                  .filter((r) => !r.isRevoked)
                  .map((r) => {
                    const url = `${window.location.origin}/?share=${encodeURIComponent(
                      r.shareToken
                    )}`;
                    return (
                      <div
                        key={r.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] p-2.5 text-xs"
                      >
                        <span className="truncate font-mono text-[11px]">{url}</span>
                        <div className="flex items-center gap-1 shrink-0">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={async () => {
                              await navigator.clipboard.writeText(url);
                              pushToast({ title: 'Report link copied', variant: 'success' });
                            }}
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={async () => {
                              await revokeShareLink(r.id);
                              pushToast({ title: 'Report link revoked' });
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-red-600" />
                          </Button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

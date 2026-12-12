import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Link2,
  Lock,
  MessageCircle,
  Share2,
  ShieldOff,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input, Label, Select } from '@/components/ui/input';
import { useTripLedger } from '@/context/TripLedgerContext';
import { calculateTripFinancials } from '@/lib/calculations';
import { formatCurrency } from '@/lib/currency';
import {
  buildFormattedTextSummary,
  downloadCompleteReportPdf,
  downloadOnePageSummaryPdf,
  exportContributionsCsv,
  exportExpensesCsv,
  exportSettlementsCsv,
} from '@/lib/exports';
import { formatShortDate } from '@/lib/utils';

export function ReportsPage() {
  const {
    activeTrip,
    tripCategories,
    tripMembers,
    tripContributions,
    tripExpenses,
    tripSettlements,
    tripSharedReports,
    tripActivityLogs,
    recordSettlement,
    deleteSettlement,
    createShareLink,
    revokeShareLink,
    pushToast,
  } = useTripLedger();

  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [memberFilter, setMemberFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [shareOpen, setShareOpen] = useState(false);
  const [sharePassword, setSharePassword] = useState('');
  const [includePhones, setIncludePhones] = useState(false);
  const [includeScreenshots, setIncludeScreenshots] = useState(false);

  const filteredExpenses = useMemo(() => {
    return tripExpenses.filter((e) => {
      const day = e.dateTime.slice(0, 10);
      if (dateFrom && day < dateFrom) return false;
      if (dateTo && day > dateTo) return false;
      if (categoryFilter !== 'all' && e.categoryId !== categoryFilter) return false;
      if (
        memberFilter !== 'all' &&
        e.paidByMemberId !== memberFilter &&
        !e.splits.some((s) => s.memberId === memberFilter && s.amountMinor > 0)
      ) {
        return false;
      }
      return true;
    });
  }, [tripExpenses, dateFrom, dateTo, categoryFilter, memberFilter]);

  const reportSummary = useMemo(() => {
    if (!activeTrip) return null;
    return calculateTripFinancials({
      trip: activeTrip,
      members: tripMembers,
      contributions: tripContributions,
      expenses: filteredExpenses,
      categories: tripCategories,
      settlements: tripSettlements,
    });
  }, [activeTrip, tripMembers, tripContributions, filteredExpenses, tripCategories, tripSettlements]);

  if (!activeTrip || !reportSummary) {
    return (
      <Card>
        <CardContent className="p-8 text-center text-sm text-[var(--muted-foreground)]">
          Select or create a trip to view reports and settlement summaries.
        </CardContent>
      </Card>
    );
  }

  const c = activeTrip.currency;
  const isReadOnly = activeTrip.readOnly;
  const memberMap = new Map(tripMembers.map((m) => [m.id, m.fullName]));
  const activeShare = tripSharedReports.find((r) => !r.isRevoked);
  const activeShareUrl = activeShare
    ? `${window.location.origin}/?share=${activeShare.shareToken}`
    : undefined;

  const pieData = reportSummary.categoryBreakdown.filter((cat) => cat.actualMinor > 0);
  const dailyChartData = reportSummary.dailyBreakdown.map((d) => ({
    ...d,
    label: formatShortDate(d.date),
  }));

  const handleCopySummary = async () => {
    const text = buildFormattedTextSummary(activeTrip, reportSummary, activeShareUrl);
    await navigator.clipboard.writeText(text);
    pushToast({ title: 'Summary copied to clipboard', variant: 'success' });
  };

  const handleWhatsAppShare = () => {
    const text = buildFormattedTextSummary(activeTrip, reportSummary, activeShareUrl);
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  };

  const handleCreateShare = async (e: React.FormEvent) => {
    e.preventDefault();
    await createShareLink(activeTrip.id, {
      password: sharePassword,
      includePhoneNumbers: includePhones,
      includeScreenshots: includeScreenshots,
    });
    setSharePassword('');
    pushToast({ title: 'Read-only share link created', variant: 'success' });
  };

  return (
    <div className="space-y-5">
      {/* Header & Export Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight">
            Final Trip Report & Settlement
          </h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            {activeTrip.name} · {activeTrip.destination} · {formatShortDate(activeTrip.startDate)} –{' '}
            {formatShortDate(activeTrip.endDate)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="default"
            size="sm"
            onClick={() =>
              downloadCompleteReportPdf(
                activeTrip,
                reportSummary,
                tripMembers,
                tripContributions,
                filteredExpenses
              )
            }
          >
            <Download className="h-3.5 w-3.5" />
            Full PDF
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => downloadOnePageSummaryPdf(activeTrip, reportSummary)}
          >
            <FileText className="h-3.5 w-3.5" />
            1-Page PDF
          </Button>
          <Button variant="outline" size="sm" onClick={() => setShareOpen(true)}>
            <Share2 className="h-3.5 w-3.5" />
            Share Link
          </Button>
        </div>
      </div>

      {/* Quick Share & CSV Bar */}
      <Card>
        <CardContent className="p-4 flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => void handleCopySummary()}>
            <Copy className="h-3.5 w-3.5" />
            Copy Summary
          </Button>
          <Button size="sm" variant="outline" onClick={handleWhatsAppShare}>
            <MessageCircle className="h-3.5 w-3.5 text-[#134E3D]" />
            WhatsApp
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => exportExpensesCsv(activeTrip, filteredExpenses, tripMembers)}
          >
            Expenses CSV
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => exportContributionsCsv(activeTrip, tripContributions, tripMembers)}
          >
            Contributions CSV
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => exportSettlementsCsv(activeTrip, reportSummary)}
          >
            Settlements CSV
          </Button>
        </CardContent>
      </Card>

      {/* Filters */}
      <Card>
        <CardContent className="p-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
          <div>
            <Label htmlFor="rep-from">From Date</Label>
            <Input
              id="rep-from"
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="rep-to">To Date</Label>
            <Input
              id="rep-to"
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="rep-mem">Member</Label>
            <Select
              id="rep-mem"
              value={memberFilter}
              onChange={(e) => setMemberFilter(e.target.value)}
            >
              <option value="all">All Members</option>
              {tripMembers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.fullName}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="rep-cat">Category</Label>
            <Select
              id="rep-cat"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="all">All Categories</option>
              {tripCategories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Report Summary Metrics */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        <Card>
          <CardContent className="p-3.5">
            <p className="text-[11px] font-semibold text-[var(--muted-foreground)]">Members</p>
            <p className="font-display text-lg font-extrabold mt-0.5">
              {reportSummary.totalMembers}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3.5">
            <p className="text-[11px] font-semibold text-[var(--muted-foreground)]">
              Fund Collected
            </p>
            <p className="font-display text-lg font-extrabold tabular-nums text-[#134E3D] dark:text-[#6EE7B7] mt-0.5">
              {formatCurrency(reportSummary.totalCollectedFundMinor, c)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3.5">
            <p className="text-[11px] font-semibold text-[var(--muted-foreground)]">
              Total Expenses
            </p>
            <p className="font-display text-lg font-extrabold tabular-nums mt-0.5">
              {formatCurrency(reportSummary.totalExpensesMinor, c)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3.5">
            <p className="text-[11px] font-semibold text-[var(--muted-foreground)]">
              Pooled Balance
            </p>
            <p
              className={`font-display text-lg font-extrabold tabular-nums mt-0.5 ${
                reportSummary.availablePooledBalanceMinor < 0 ? 'text-red-600' : ''
              }`}
            >
              {formatCurrency(reportSummary.availablePooledBalanceMinor, c)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3.5">
            <p className="text-[11px] font-semibold text-[var(--muted-foreground)]">
              Avg / Person
            </p>
            <p className="font-display text-lg font-extrabold tabular-nums mt-0.5">
              {formatCurrency(reportSummary.averageExpensePerPersonMinor, c)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3.5">
            <p className="text-[11px] font-semibold text-[var(--muted-foreground)]">
              Pending Reimb.
            </p>
            <p
              className={`font-display text-lg font-extrabold tabular-nums mt-0.5 ${
                reportSummary.pendingReimbursementsMinor > 0 ? 'text-red-600' : ''
              }`}
            >
              {formatCurrency(reportSummary.pendingReimbursementsMinor, c)}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Interactive Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Category-Wise Spend</CardTitle>
          </CardHeader>
          <CardContent>
            {pieData.length === 0 ? (
              <p className="py-10 text-center text-sm text-[var(--muted-foreground)]">
                No expenses in this filter range.
              </p>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieData}
                      dataKey="actualMinor"
                      nameKey="categoryName"
                      innerRadius={56}
                      outerRadius={88}
                      paddingAngle={3}
                    >
                      {pieData.map((entry) => (
                        <Cell key={entry.categoryId} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(val: number) => formatCurrency(val, c)} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Daily Spending Breakdown</CardTitle>
          </CardHeader>
          <CardContent>
            {dailyChartData.length === 0 ? (
              <p className="py-10 text-center text-sm text-[var(--muted-foreground)]">
                No daily spending data available.
              </p>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dailyChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis
                      tickFormatter={(v: number) => formatCurrency(v, c)}
                      tick={{ fontSize: 11 }}
                      width={72}
                    />
                    <Tooltip formatter={(val: number) => formatCurrency(val, c)} />
                    <Bar dataKey="totalMinor" name="Daily Total" fill="#134E3D" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Member Settlement Summary */}
      <Card>
        <CardHeader>
          <CardTitle>Settle Up — Member Settlement Statement</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {/* Mobile Settlement Cards (Zero horizontal scroll) */}
          <div className="space-y-3 md:hidden">
            {reportSummary.memberSummaries.map((m) => {
              const settledOut = m.refundsReceivedMinor + m.reimbursementsReceivedMinor;
              return (
                <div
                  key={m.memberId}
                  className="rounded-2xl border border-[var(--border)] p-3.5 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-display text-sm font-bold">{m.fullName}</p>
                      <Badge
                        variant={
                          m.settlementStatus === 'Settled'
                            ? 'default'
                            : m.settlementStatus === 'Payment Due'
                              ? 'danger'
                              : 'info'
                        }
                        className="mt-1"
                      >
                        {m.settlementStatus}
                      </Badge>
                    </div>
                    <div className="text-right">
                      <p
                        className={`font-display text-sm font-extrabold tabular-nums ${
                          m.additionalPayableMinor > 0
                            ? 'text-red-600 dark:text-red-400'
                            : m.refundAmountMinor > 0
                              ? 'text-[#134E3D] dark:text-[#6EE7B7]'
                              : ''
                        }`}
                      >
                        {m.refundAmountMinor > 0
                          ? `Refund ${formatCurrency(m.refundAmountMinor, c)}`
                          : m.additionalPayableMinor > 0
                            ? `Pay ${formatCurrency(m.additionalPayableMinor, c)}`
                            : formatCurrency(0, c)}
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 rounded-xl bg-[var(--muted)]/60 p-2.5 text-xs">
                    <div>
                      <span className="text-[var(--muted-foreground)]">Contributed: </span>
                      <strong className="tabular-nums">{formatCurrency(m.totalContributedMinor, c)}</strong>
                    </div>
                    <div>
                      <span className="text-[var(--muted-foreground)]">Personal: </span>
                      <strong className="tabular-nums">{formatCurrency(m.personallyPaidMinor, c)}</strong>
                    </div>
                    <div>
                      <span className="text-[var(--muted-foreground)]">Share: </span>
                      <strong className="tabular-nums">{formatCurrency(m.allocatedExpenseShareMinor, c)}</strong>
                    </div>
                    <div>
                      <span className="text-[var(--muted-foreground)]">Settled: </span>
                      <strong className="tabular-nums">{formatCurrency(settledOut, c)}</strong>
                    </div>
                  </div>
                  {!isReadOnly && m.refundAmountMinor > 0 && (
                    <Button
                      size="sm"
                      variant="secondary"
                      className="w-full"
                      onClick={() => {
                        const unreimbursed = Math.max(
                          0,
                          m.personallyPaidMinor - m.reimbursementsReceivedMinor
                        );
                        const kind = unreimbursed > 0 ? 'reimbursement' : 'refund';
                        const amt =
                          kind === 'reimbursement'
                            ? Math.min(unreimbursed, m.refundAmountMinor)
                            : m.refundAmountMinor;
                        recordSettlement({
                          tripId: activeTrip.id,
                          memberId: m.memberId,
                          kind,
                          amountMinor: amt,
                          status: 'completed',
                          completedAt: new Date().toISOString(),
                        });
                      }}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Mark Paid
                    </Button>
                  )}
                  {!isReadOnly && m.additionalPayableMinor > 0 && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="w-full"
                      onClick={() =>
                        recordSettlement({
                          tripId: activeTrip.id,
                          memberId: m.memberId,
                          kind: 'due_collection',
                          amountMinor: m.additionalPayableMinor,
                          status: 'completed',
                          completedAt: new Date().toISOString(),
                        })
                      }
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Mark Collected
                    </Button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm border-collapse">
              <thead>
                <tr className="border-b border-[var(--border)] text-[var(--muted-foreground)]">
                  <th className="py-2.5 pr-3 font-semibold">Member</th>
                  <th className="py-2.5 px-2 text-right font-semibold">Contributed</th>
                  <th className="py-2.5 px-2 text-right font-semibold">Personal Paid</th>
                  <th className="py-2.5 px-2 text-right font-semibold">Expense Share</th>
                  <th className="py-2.5 px-2 text-right font-semibold">Settled</th>
                  <th className="py-2.5 px-2 text-right font-semibold">Net Position</th>
                  <th className="py-2.5 pl-2 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {reportSummary.memberSummaries.map((m) => {
                  const settledOut = m.refundsReceivedMinor + m.reimbursementsReceivedMinor;
                  return (
                    <tr key={m.memberId}>
                      <td className="py-3 pr-3 font-semibold">
                        <div>{m.fullName}</div>
                        <Badge
                          variant={
                            m.settlementStatus === 'Settled'
                              ? 'default'
                              : m.settlementStatus === 'Payment Due'
                                ? 'danger'
                                : 'info'
                          }
                          className="mt-1"
                        >
                          {m.settlementStatus}
                        </Badge>
                      </td>
                      <td className="py-3 px-2 text-right tabular-nums">
                        {formatCurrency(m.totalContributedMinor, c)}
                      </td>
                      <td className="py-3 px-2 text-right tabular-nums">
                        {formatCurrency(m.personallyPaidMinor, c)}
                      </td>
                      <td className="py-3 px-2 text-right tabular-nums">
                        {formatCurrency(m.allocatedExpenseShareMinor, c)}
                      </td>
                      <td className="py-3 px-2 text-right tabular-nums">
                        {formatCurrency(settledOut, c)}
                      </td>
                      <td
                        className={`py-3 px-2 text-right font-bold tabular-nums ${
                          m.additionalPayableMinor > 0
                            ? 'text-red-600 dark:text-red-400'
                            : m.refundAmountMinor > 0
                              ? 'text-[#134E3D] dark:text-[#6EE7B7]'
                              : ''
                        }`}
                      >
                        {m.refundAmountMinor > 0
                          ? `Refund ${formatCurrency(m.refundAmountMinor, c)}`
                          : m.additionalPayableMinor > 0
                            ? `Pay ${formatCurrency(m.additionalPayableMinor, c)}`
                            : formatCurrency(0, c)}
                      </td>
                      <td className="py-3 pl-2 text-right">
                        {!isReadOnly && m.refundAmountMinor > 0 && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              const unreimbursed = Math.max(
                                0,
                                m.personallyPaidMinor - m.reimbursementsReceivedMinor
                              );
                              const kind =
                                unreimbursed > 0 ? 'reimbursement' : 'refund';
                              const amt =
                                kind === 'reimbursement'
                                  ? Math.min(unreimbursed, m.refundAmountMinor)
                                  : m.refundAmountMinor;
                              recordSettlement({
                                tripId: activeTrip.id,
                                memberId: m.memberId,
                                kind,
                                amountMinor: amt,
                                status: 'completed',
                                completedAt: new Date().toISOString(),
                              });
                            }}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Mark Paid
                          </Button>
                        )}
                        {!isReadOnly && m.additionalPayableMinor > 0 && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              recordSettlement({
                                tripId: activeTrip.id,
                                memberId: m.memberId,
                                kind: 'due_collection',
                                amountMinor: m.additionalPayableMinor,
                                status: 'completed',
                                completedAt: new Date().toISOString(),
                              })
                            }
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Mark Collected
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {tripSettlements.length > 0 && (
            <div className="pt-3 border-t border-[var(--border)] space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--muted-foreground)]">
                Recorded Settlements ({tripSettlements.length})
              </p>
              {tripSettlements.map((st) => (
                <div
                  key={st.id}
                  className="flex items-center justify-between gap-2 rounded-xl bg-[var(--muted)]/60 px-3 py-2 text-xs"
                >
                  <span>
                    <strong>{memberMap.get(st.memberId) ?? 'Member'}</strong> ·{' '}
                    {st.kind.replace('_', ' ')} ·{' '}
                    <strong className="tabular-nums">
                      {formatCurrency(st.amountMinor, c)}
                    </strong>
                  </span>
                  {!isReadOnly && (
                    <button
                      type="button"
                      onClick={() => deleteSettlement(st.id)}
                      className="text-red-600 hover:underline cursor-pointer"
                    >
                      Undo
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Complete Expense Breakdown Table */}
      <Card>
        <CardHeader>
          <CardTitle>Complete Expense List ({filteredExpenses.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {filteredExpenses.length === 0 ? (
            <p className="text-sm text-[var(--muted-foreground)]">
              No expenses match the selected filters.
            </p>
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {filteredExpenses.map((e) => (
                <div
                  key={e.id}
                  className="flex items-center justify-between gap-3 py-2.5 text-xs sm:text-sm"
                >
                  <div className="min-w-0">
                    <p className="font-semibold truncate">{e.title}</p>
                    <p className="text-xs text-[var(--muted-foreground)]">
                      {formatShortDate(e.dateTime.slice(0, 10))} · {e.categoryName} ·{' '}
                      {e.paymentSource === 'pooled_fund'
                        ? 'Trip Fund'
                        : `Personal (${memberMap.get(e.paidByMemberId ?? '') ?? 'Member'})`}
                    </p>
                  </div>
                  <span className="font-bold tabular-nums shrink-0">
                    {formatCurrency(e.amountMinor, c)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Activity History */}
      {tripActivityLogs.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Trip Activity History</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {tripActivityLogs.slice(0, 10).map((log) => (
              <div
                key={log.id}
                className="flex items-center justify-between gap-3 text-xs py-1.5 border-b border-[var(--border)] last:border-0"
              >
                <span className="font-medium">{log.summary}</span>
                <span className="shrink-0 text-[var(--muted-foreground)]">
                  {formatShortDate(log.createdAt)}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Share Report Modal */}
      <Dialog open={shareOpen} onOpenChange={setShareOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Share Read-Only Trip Report</DialogTitle>
            <DialogDescription>
              Members can view the live financial report without creating an account.
              Phone numbers and screenshots are hidden by default.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={(e) => void handleCreateShare(e)} className="space-y-4">
            <div>
              <Label htmlFor="share-pw">Optional Password Protection</Label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-3.5 h-4 w-4 text-[var(--muted-foreground)]" />
                <Input
                  id="share-pw"
                  type="password"
                  placeholder="Leave blank for open read-only link"
                  value={sharePassword}
                  onChange={(e) => setSharePassword(e.target.value)}
                  className="pl-10"
                />
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includePhones}
                  onChange={(e) => setIncludePhones(e.target.checked)}
                />
                <span>Include member phone numbers (hidden by default)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeScreenshots}
                  onChange={(e) => setIncludeScreenshots(e.target.checked)}
                />
                <span>Include payment screenshots & receipts (hidden by default)</span>
              </label>
            </div>

            <Button type="submit" className="w-full">
              <Link2 className="h-4 w-4" />
              Generate New Share Link
            </Button>
          </form>

          {tripSharedReports.length > 0 && (
            <div className="mt-4 border-t border-[var(--border)] pt-3 space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--muted-foreground)]">
                Generated Links
              </p>
              {tripSharedReports.map((sr) => {
                const url = `${window.location.origin}/?share=${sr.shareToken}`;
                return (
                  <div
                    key={sr.id}
                    className="rounded-xl border border-[var(--border)] p-3 text-xs space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono truncate">{url}</span>
                      {sr.isRevoked ? (
                        <Badge variant="danger">Revoked</Badge>
                      ) : (
                        <Badge variant="default">Active</Badge>
                      )}
                    </div>
                    {!sr.isRevoked && (
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            void navigator.clipboard.writeText(url);
                            pushToast({ title: 'Link copied', variant: 'success' });
                          }}
                        >
                          <Copy className="h-3 w-3" />
                          Copy
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => window.open(url, '_blank')}
                        >
                          Preview
                        </Button>
                        <Button
                          size="sm"
                          variant="destructiveOutline"
                          onClick={() => revokeShareLink(sr.id)}
                        >
                          <ShieldOff className="h-3 w-3" />
                          Revoke
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

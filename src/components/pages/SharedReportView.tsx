import { useEffect, useState } from 'react';
import { Lock, MapPin, ShieldAlert, Users, Wallet } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { useTripLedger } from '@/context/TripLedgerContext';
import { formatCurrency } from '@/lib/currency';
import { formatShortDate } from '@/lib/utils';
import type { Category, Contribution, Expense, Member, SettlementRecord, SharedReport, Trip, TripFinancialSummary } from '@/types';

interface SharedReportViewProps {
  token: string;
  onExitShareView: () => void;
}

export function SharedReportView({ token, onExitShareView }: SharedReportViewProps) {
  const { isReady, resolveSharedReport } = useTripLedger();
  const [status, setStatus] = useState<'loading' | 'ok' | 'password_required' | 'not_found'>(
    'loading'
  );
  const [password, setPassword] = useState('');
  const [pwError, setPwError] = useState(false);
  const [payload, setPayload] = useState<{
    trip: Trip;
    categories: Category[];
    members: Member[];
    contributions: Contribution[];
    expenses: Expense[];
    settlements: SettlementRecord[];
    share: SharedReport;
    summary: TripFinancialSummary;
  } | null>(null);

  const load = async (pw?: string) => {
    const res = await resolveSharedReport(token, pw);
    setStatus(res.status);
    if (res.status === 'ok' && res.data) {
      setPayload(res.data);
      setPwError(false);
    } else if (pw && res.status === 'password_required') {
      setPwError(true);
    }
  };

  useEffect(() => {
    if (!isReady) return;
    void load();
  }, [isReady, token]);

  if (status === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--background)] p-4">
        <p className="text-sm font-medium text-[var(--muted-foreground)]">
          Loading shared trip report...
        </p>
      </div>
    );
  }

  if (status === 'not_found') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--background)] p-4">
        <Card className="max-w-md w-full">
          <CardContent className="p-6 text-center space-y-4">
            <ShieldAlert className="mx-auto h-10 w-10 text-red-600" />
            <h1 className="font-display text-xl font-bold">Report Unavailable</h1>
            <p className="text-sm text-[var(--muted-foreground)]">
              This share link is invalid, expired, or has been revoked by the trip organizer.
            </p>
            <Button variant="outline" onClick={onExitShareView}>
              Go to TripLedger
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (status === 'password_required') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--background)] p-4">
        <Card className="max-w-md w-full">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Lock className="h-5 w-5 text-[#111111] dark:text-white" />
              <CardTitle>Protected Trip Report</CardTitle>
            </div>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void load(password);
              }}
              className="space-y-4"
            >
              {pwError && (
                <p className="text-xs font-semibold text-red-600">
                  Incorrect password. Try again.
                </p>
              )}
              <div>
                <Label htmlFor="shared-pw">Enter Report Password</Label>
                <Input
                  id="shared-pw"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
              <Button type="submit" className="w-full">
                Unlock Report
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!payload) return null;
  const { trip, summary, expenses } = payload;
  const c = trip.currency;

  return (
    <div className="min-h-screen bg-[var(--background)] py-6 px-4">
      <div className="mx-auto max-w-4xl space-y-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[#111111] text-white dark:bg-white dark:text-[#111111]">
              <Wallet className="h-4 w-4" strokeWidth={1.75} />
            </div>
            <div>
              <p className="font-display text-sm font-bold">TripLedger</p>
              <p className="text-[11px] text-[var(--muted-foreground)]">
                Read-Only Shared Report
              </p>
            </div>
          </div>
          <Button size="sm" variant="outline" onClick={onExitShareView}>
            Organizer Login
          </Button>
        </div>

        <div
          className="rounded-[32px] p-6 text-white shadow-lg border border-white/10"
          style={{ background: 'linear-gradient(165deg, #383838 0%, #202020 45%, #0D0D0D 100%)' }}
        >
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge className="bg-white/15 text-white">{trip.status.toUpperCase()}</Badge>
              <span className="inline-flex items-center gap-1 text-xs text-white/70">
                <Users className="h-3.5 w-3.5" />
                {summary.totalMembers} Members
              </span>
            </div>
            <h1 className="font-display text-2xl font-extrabold">{trip.name}</h1>
            <p className="flex items-center gap-1.5 text-xs text-white/70">
              <MapPin className="h-3.5 w-3.5" />
              {trip.destination} · {formatShortDate(trip.startDate)} – {formatShortDate(trip.endDate)}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Card>
            <CardContent className="p-4">
              <p className="text-xs text-[var(--muted-foreground)]">Fund Collected</p>
              <p className="font-display text-lg font-extrabold mt-1">
                {formatCurrency(summary.totalCollectedFundMinor, c)}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs text-[var(--muted-foreground)]">Total Expenses</p>
              <p className="font-display text-lg font-extrabold mt-1">
                {formatCurrency(summary.totalExpensesMinor, c)}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs text-[var(--muted-foreground)]">Pooled Balance</p>
              <p className="font-display text-lg font-extrabold mt-1">
                {formatCurrency(summary.availablePooledBalanceMinor, c)}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs text-[var(--muted-foreground)]">Avg / Person</p>
              <p className="font-display text-lg font-extrabold mt-1">
                {formatCurrency(summary.averageExpensePerPersonMinor, c)}
              </p>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Member Settlement Summary</CardTitle>
          </CardHeader>
          <CardContent>
            {/* Mobile Cards */}
            <div className="space-y-2.5 md:hidden">
              {summary.memberSummaries.map((m) => (
                <div
                  key={m.memberId}
                  className="rounded-xl border border-[var(--border)] p-3 flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <p className="font-bold text-sm">{m.fullName}</p>
                    <p className="text-[var(--muted-foreground)] mt-0.5">
                      Paid {formatCurrency(m.totalContributedMinor + m.personallyPaidMinor, c)} · Share{' '}
                      {formatCurrency(m.allocatedExpenseShareMinor, c)}
                    </p>
                  </div>
                  <span
                    className={`font-bold tabular-nums shrink-0 ${
                      m.additionalPayableMinor > 0 ? 'text-red-600' : 'text-[#111111] dark:text-white'
                    }`}
                  >
                    {m.refundAmountMinor > 0
                      ? `Refund ${formatCurrency(m.refundAmountMinor, c)}`
                      : m.additionalPayableMinor > 0
                        ? `Pay ${formatCurrency(m.additionalPayableMinor, c)}`
                        : 'Settled'}
                  </span>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-[var(--border)] text-[var(--muted-foreground)]">
                    <th className="py-2 pr-2">Member</th>
                    <th className="py-2 px-2 text-right">Paid</th>
                    <th className="py-2 px-2 text-right">Share</th>
                    <th className="py-2 pl-2 text-right">Settlement</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {summary.memberSummaries.map((m) => (
                    <tr key={m.memberId}>
                      <td className="py-2.5 pr-2 font-semibold">{m.fullName}</td>
                      <td className="py-2.5 px-2 text-right tabular-nums">
                        {formatCurrency(m.totalContributedMinor + m.personallyPaidMinor, c)}
                      </td>
                      <td className="py-2.5 px-2 text-right tabular-nums">
                        {formatCurrency(m.allocatedExpenseShareMinor, c)}
                      </td>
                      <td
                        className={`py-2.5 pl-2 text-right font-bold tabular-nums ${
                          m.additionalPayableMinor > 0
                            ? 'text-red-600'
                            : 'text-[#111111] dark:text-white'
                        }`}
                      >
                        {m.refundAmountMinor > 0
                          ? `Refund ${formatCurrency(m.refundAmountMinor, c)}`
                          : m.additionalPayableMinor > 0
                            ? `Pay ${formatCurrency(m.additionalPayableMinor, c)}`
                            : 'Settled'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Expense Ledger ({expenses.length})</CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-[var(--border)]">
            {expenses.map((e) => (
              <div key={e.id} className="flex items-center justify-between py-2.5 text-xs sm:text-sm">
                <div>
                  <p className="font-semibold">{e.title}</p>
                  <p className="text-xs text-[var(--muted-foreground)]">
                    {formatShortDate(e.dateTime.slice(0, 10))} · {e.categoryName}
                  </p>
                </div>
                <span className="font-bold tabular-nums">{formatCurrency(e.amountMinor, c)}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

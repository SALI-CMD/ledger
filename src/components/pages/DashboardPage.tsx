import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  Calendar,
  MapPin,
  Plus,
  Receipt,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useTripLedger } from '@/context/TripLedgerContext';
import { formatCurrency } from '@/lib/currency';
import { formatShortDate } from '@/lib/utils';

interface DashboardPageProps {
  onAddFund: () => void;
  onAddExpense: () => void;
  onAddMember: () => void;
  onViewReport: () => void;
  onCreateTrip: () => void;
  onOpenExpenses: () => void;
}

export function DashboardPage({
  onAddFund,
  onAddExpense,
  onAddMember,
  onViewReport,
  onCreateTrip,
  onOpenExpenses,
}: DashboardPageProps) {
  const {
    activeTrip,
    activeSummary,
    tripContributions,
    tripExpenses,
    tripMembers,
    tripActivityLogs,
    loadDemoData,
  } = useTripLedger();

  if (!activeTrip || !activeSummary) {
    return (
      <Card className="mx-auto max-w-lg mt-8">
        <CardContent className="p-8 text-center space-y-4">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#DCEFE5] text-[#134E3D]">
            <Wallet className="h-7 w-7" />
          </div>
          <div className="space-y-1">
            <h2 className="font-display text-xl font-bold">No Active Trip</h2>
            <p className="text-sm text-[var(--muted-foreground)]">
              Create your first trip to start collecting funds and tracking expenses, or load the Wayanad Trip demo.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5 justify-center pt-2">
            <Button onClick={onCreateTrip}>
              <Plus className="h-4 w-4" />
              Create Trip
            </Button>
            <Button variant="secondary" onClick={loadDemoData}>
              Load Wayanad Demo Trip
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  const c = activeTrip.currency;
  const memberNameMap = new Map(tripMembers.map((m) => [m.id, m.fullName]));

  // Combine recent contributions & expenses into unified feed
  const recentTransactions = [
    ...tripExpenses.map((e) => ({
      id: `exp-${e.id}`,
      type: 'expense' as const,
      title: e.title,
      subtitle: `${e.categoryName} · ${
        e.paymentSource === 'pooled_fund'
          ? 'Trip Fund'
          : `Paid by ${memberNameMap.get(e.paidByMemberId ?? '') ?? 'Member'}`
      }`,
      amountMinor: e.amountMinor,
      date: e.dateTime,
    })),
    ...tripContributions.map((ct) => ({
      id: `fund-${ct.id}`,
      type: 'fund' as const,
      title: `Fund from ${memberNameMap.get(ct.memberId) ?? 'Member'}`,
      subtitle: `${ct.paymentMethod}${ct.transactionRef ? ` · ${ct.transactionRef}` : ''}`,
      amountMinor: ct.amountMinor,
      date: `${ct.paymentDate}T23:59:00`,
    })),
  ]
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
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#DCEFE5]">
                Available Trip Balance
              </p>
              <p
                className={`font-display text-2xl sm:text-3xl font-extrabold tabular-nums mt-0.5 ${
                  balanceNegative ? 'text-red-300' : 'text-white'
                }`}
              >
                {formatCurrency(activeSummary.availablePooledBalanceMinor, c)}
              </p>
            </div>
          </div>

          {/* Budget Utilization Bar */}
          {activeTrip.estimatedBudgetMinor > 0 && (
            <div className="mt-5 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-[#DCEFE5]">
                <span>
                  Budget Utilization ({formatCurrency(activeSummary.totalExpensesMinor, c)} of{' '}
                  {formatCurrency(activeTrip.estimatedBudgetMinor, c)})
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
                  Trip budget exceeded by{' '}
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

      {/* Prominent Quick Action Buttons */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <Button
          variant="default"
          className="h-auto py-3 flex-col gap-1.5 rounded-2xl"
          disabled={isReadOnly}
          onClick={onAddFund}
        >
          <Wallet className="h-5 w-5" />
          <span className="text-xs font-bold">Add Fund</span>
        </Button>
        <Button
          variant="secondary"
          className="h-auto py-3 flex-col gap-1.5 rounded-2xl"
          disabled={isReadOnly}
          onClick={onAddExpense}
        >
          <Receipt className="h-5 w-5" />
          <span className="text-xs font-bold">Add Expense</span>
        </Button>
        <Button
          variant="outline"
          className="h-auto py-3 flex-col gap-1.5 rounded-2xl"
          disabled={isReadOnly}
          onClick={onAddMember}
        >
          <UserPlus className="h-5 w-5 text-[#134E3D] dark:text-[#6EE7B7]" />
          <span className="text-xs font-bold">Add Member</span>
        </Button>
        <Button
          variant="outline"
          className="h-auto py-3 flex-col gap-1.5 rounded-2xl"
          onClick={onViewReport}
        >
          <BarChart3 className="h-5 w-5 text-[#134E3D] dark:text-[#6EE7B7]" />
          <span className="text-xs font-bold">View Report</span>
        </Button>
      </div>

      {/* KPI Metrics Grid */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold text-[var(--muted-foreground)]">
              Total Expected Fund
            </p>
            <p className="font-display text-xl font-extrabold tabular-nums mt-1">
              {formatCurrency(activeSummary.totalExpectedFundMinor, c)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold text-[var(--muted-foreground)]">
              Total Collected Fund
            </p>
            <p className="font-display text-xl font-extrabold tabular-nums text-[#134E3D] dark:text-[#6EE7B7] mt-1">
              {formatCurrency(activeSummary.totalCollectedFundMinor, c)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold text-[var(--muted-foreground)]">
              Pending Contributions
            </p>
            <p
              className={`font-display text-xl font-extrabold tabular-nums mt-1 ${
                activeSummary.pendingContributionsMinor > 0
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-[var(--foreground)]'
              }`}
            >
              {formatCurrency(activeSummary.pendingContributionsMinor, c)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold text-[var(--muted-foreground)]">
              Total Expenses
            </p>
            <p className="font-display text-xl font-extrabold tabular-nums mt-1">
              {formatCurrency(activeSummary.totalExpensesMinor, c)}
            </p>
            {activeSummary.pendingReimbursementsMinor > 0 && (
              <p className="text-[11px] font-semibold text-red-600 dark:text-red-400 mt-0.5">
                {formatCurrency(activeSummary.pendingReimbursementsMinor, c)} personal due
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Category Chart & Recent Transactions */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Category Expense Chart */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle>Category-Wise Expenses</CardTitle>
          </CardHeader>
          <CardContent>
            {chartData.length === 0 ? (
              <div className="py-10 text-center text-sm text-[var(--muted-foreground)]">
                No expenses recorded yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 items-center">
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={chartData}
                        dataKey="actualMinor"
                        nameKey="categoryName"
                        innerRadius={52}
                        outerRadius={80}
                        paddingAngle={3}
                      >
                        {chartData.map((entry) => (
                          <Cell key={entry.categoryId} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(value: number) => formatCurrency(value, c)}
                        contentStyle={{
                          borderRadius: '12px',
                          border: '1px solid var(--border)',
                          background: 'var(--card)',
                          color: 'var(--foreground)',
                          fontSize: '12px',
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                  {chartData.map((cat) => (
                    <div
                      key={cat.categoryId}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: cat.color }}
                        />
                        <span className="truncate font-medium">{cat.categoryName}</span>
                      </div>
                      <span className="font-bold tabular-nums shrink-0">
                        {formatCurrency(cat.actualMinor, c)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Recent Transactions */}
        <Card>
          <CardHeader className="pb-2 flex-row items-center justify-between">
            <CardTitle>Recent Transactions</CardTitle>
            <button
              type="button"
              onClick={onOpenExpenses}
              className="text-xs font-semibold text-[#134E3D] hover:underline dark:text-[#6EE7B7] cursor-pointer"
            >
              View All
            </button>
          </CardHeader>
          <CardContent>
            {recentTransactions.length === 0 ? (
              <div className="py-10 text-center text-sm text-[var(--muted-foreground)]">
                Transactions will appear here once funds or expenses are added.
              </div>
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {recentTransactions.map((tx) => (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-1"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                          tx.type === 'fund'
                            ? 'bg-[#DCEFE5] text-[#134E3D] dark:bg-[#193229] dark:text-[#BCE3D1]'
                            : 'bg-[var(--muted)] text-[var(--foreground)]'
                        }`}
                      >
                        {tx.type === 'fund' ? (
                          <ArrowDownLeft className="h-4 w-4" />
                        ) : (
                          <ArrowUpRight className="h-4 w-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{tx.title}</p>
                        <p className="text-xs text-[var(--muted-foreground)] truncate">
                          {tx.subtitle}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p
                        className={`text-sm font-bold tabular-nums ${
                          tx.type === 'fund'
                            ? 'text-[#134E3D] dark:text-[#6EE7B7]'
                            : 'text-[var(--foreground)]'
                        }`}
                      >
                        {tx.type === 'fund' ? '+' : '-'}
                        {formatCurrency(tx.amountMinor, c)}
                      </p>
                      <p className="text-[11px] text-[var(--muted-foreground)]">
                        {formatShortDate(tx.date.slice(0, 10))}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Activity History */}
      {tripActivityLogs.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle>Trip Activity History</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {tripActivityLogs.slice(0, 5).map((log) => (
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
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

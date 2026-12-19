import { useState } from 'react';
import {
  Copy,
  Edit3,
  Image as ImageIcon,
  Paperclip,
  PieChart,
  Plus,
  Receipt,
  Search,
  Trash2,
} from 'lucide-react';
import { BudgetsPage } from '@/components/pages/BudgetsPage';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { CategoryIcon } from '@/components/ui/category-icon';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input, Select } from '@/components/ui/input';
import { useTripLedger } from '@/context/TripLedgerContext';
import { isSharedEqualExpense } from '@/lib/calculations';
import { formatCurrency } from '@/lib/currency';
import { formatDateTime, formatShortDate } from '@/lib/utils';
import type { Expense } from '@/types';

interface ExpensesPageProps {
  onAddExpense: () => void;
  onEditExpense: (expense: Expense) => void;
}

export function ExpensesPage({ onAddExpense, onEditExpense }: ExpensesPageProps) {
  const {
    activeTrip,
    canEditExpense,
    tripCategories,
    tripExpenses,
    tripMembers,
    duplicateExpense,
    deleteExpense,
  } = useTripLedger();

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'pooled_fund' | 'personal'>('all');
  const [viewMode, setViewMode] = useState<'list' | 'receipts' | 'budgets'>('list');
  const [previewImage, setPreviewImage] = useState<{ title: string; url: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Expense | null>(null);

  if (!activeTrip) {
    return (
      <Card>
        <CardContent className="p-8 text-center text-sm text-[var(--muted-foreground)]">
          Select or create a trip first to record and filter expenses.
        </CardContent>
      </Card>
    );
  }

  const c = activeTrip.currency;
  const isReadOnly = activeTrip.readOnly;
  const memberMap = new Map(tripMembers.map((m) => [m.id, m.fullName]));

  const filtered = tripExpenses
    .filter((e) => {
      const q = search.toLowerCase();
      const matchesSearch =
        !q ||
        e.title.toLowerCase().includes(q) ||
        e.categoryName.toLowerCase().includes(q) ||
        (e.notes ?? '').toLowerCase().includes(q);
      const matchesCat = categoryFilter === 'all' || e.categoryId === categoryFilter;
      const matchesSrc = sourceFilter === 'all' || e.paymentSource === sourceFilter;
      return matchesSearch && matchesCat && matchesSrc;
    })
    .sort((a, b) => b.dateTime.localeCompare(a.dateTime));

  // Group by YYYY-MM-DD
  const grouped = new Map<string, Expense[]>();
  for (const exp of filtered) {
    const day = exp.dateTime.slice(0, 10);
    const list = grouped.get(day) ?? [];
    list.push(exp);
    grouped.set(day, list);
  }

  const receiptItems = tripExpenses.filter((e) => Boolean(e.receiptUrl));

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight">
            Expenses
          </h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            {filtered.length} transactions · Total{' '}
            {formatCurrency(
              filtered.reduce((s, e) => s + e.amountMinor, 0),
              c
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-full bg-[#F3F3F3] dark:bg-[#1D1D1D] p-1">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`min-h-[36px] rounded-full px-3.5 py-1 text-xs font-semibold transition-smooth cursor-pointer ${
                viewMode === 'list'
                  ? 'bg-[#111111] text-white shadow-xs dark:bg-white dark:text-[#111111]'
                  : 'text-[var(--muted-foreground)]'
              }`}
            >
              Transactions
            </button>
            <button
              type="button"
              onClick={() => setViewMode('receipts')}
              className={`min-h-[36px] inline-flex items-center gap-1 rounded-full px-3.5 py-1 text-xs font-semibold transition-smooth cursor-pointer ${
                viewMode === 'receipts'
                  ? 'bg-[#111111] text-white shadow-xs dark:bg-white dark:text-[#111111]'
                  : 'text-[var(--muted-foreground)]'
              }`}
            >
              <ImageIcon className="h-3.5 w-3.5" />
              Receipts ({receiptItems.length})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('budgets')}
              className={`min-h-[36px] inline-flex items-center gap-1 rounded-full px-3.5 py-1 text-xs font-semibold transition-smooth cursor-pointer ${
                viewMode === 'budgets'
                  ? 'bg-[#111111] text-white shadow-xs dark:bg-white dark:text-[#111111]'
                  : 'text-[var(--muted-foreground)]'
              }`}
            >
              <PieChart className="h-3.5 w-3.5" />
              Budgets
            </button>
          </div>
          {!isReadOnly && viewMode !== 'budgets' && (
            <Button className="rounded-full" onClick={onAddExpense}>
              <Plus className="h-4 w-4" />
              Add Expense
            </Button>
          )}
        </div>
      </div>

      {/* Filters (Transactions & Receipts) */}
      {viewMode !== 'budgets' && (
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <div className="relative">
            <Search className="absolute left-3.5 top-3.5 h-4 w-4 text-[var(--muted-foreground)]" />
            <Input
              placeholder="Search expenses, notes..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-10"
            />
          </div>
          <Select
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
          <Select
            value={sourceFilter}
            onChange={(e) =>
              setSourceFilter(e.target.value as 'all' | 'pooled_fund' | 'personal')
            }
          >
            <option value="all">All Payment Sources</option>
            <option value="pooled_fund">Shared Trip Expenses</option>
            <option value="personal">Paid Personally (Reimbursable)</option>
          </Select>
        </div>
      )}

      {/* Budgets Tab */}
      {viewMode === 'budgets' ? (
        <BudgetsPage embedded />
      ) : viewMode === 'receipts' ? (
        receiptItems.length === 0 ? (
          <Card>
            <CardContent className="p-8 text-center text-sm text-[var(--muted-foreground)]">
              No receipt images uploaded for this trip yet.
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {receiptItems.map((exp) => (
              <Card
                key={exp.id}
                className="overflow-hidden cursor-pointer hover:border-[#111111] dark:hover:border-white"
                onClick={() =>
                  setPreviewImage({ title: exp.title, url: exp.receiptUrl! })
                }
              >
                <img
                  src={exp.receiptUrl}
                  alt={exp.title}
                  className="h-36 w-full object-cover"
                />
                <CardContent className="p-3">
                  <p className="text-xs font-bold truncate">{exp.title}</p>
                  <p className="text-[11px] text-[var(--muted-foreground)]">
                    {formatCurrency(exp.amountMinor, c)}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        )
      ) : grouped.size === 0 ? (
        <Card>
          <CardContent className="p-8 text-center space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#F3F3F3] text-[#111111] dark:bg-[#292929] dark:text-white">
              <Receipt className="h-6 w-6" strokeWidth={1.75} />
            </div>
            <p className="font-display text-lg font-bold">No expenses match</p>
            <p className="text-sm text-[var(--muted-foreground)]">
              Adjust your filters or add a new trip expense.
            </p>
            {!isReadOnly && (
              <Button onClick={onAddExpense}>
                <Plus className="h-4 w-4" />
                Add Expense
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-5">
          {Array.from(grouped.entries()).map(([day, items]) => {
            const dayTotal = items.reduce((s, e) => s + e.amountMinor, 0);
            return (
              <div key={day} className="space-y-2.5">
                <div className="flex items-center justify-between px-1">
                  <h2 className="font-display text-sm font-bold text-[var(--muted-foreground)] uppercase tracking-wider">
                    {formatShortDate(day)}
                  </h2>
                  <span className="text-xs font-bold tabular-nums text-[var(--muted-foreground)]">
                    Day Total: {formatCurrency(dayTotal, c)}
                  </span>
                </div>

                <div className="space-y-2.5">
                  {items.map((exp) => {
                    const resolvedPayer =
                      (exp.paidByMemberId && memberMap.get(exp.paidByMemberId)) ||
                      exp.createdByName ||
                      (exp.createdByUserId &&
                        tripMembers.find((m) => m.userId === exp.createdByUserId)?.fullName) ||
                      'Member';
                    const payer = resolvedPayer.trim().split(/\s+/)[0] || 'Member';
                    return (
                    <div
                      key={exp.id}
                      className="rounded-2xl bg-[#F3F3F3] dark:bg-[#1A1A1A] p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                        <div className="flex items-start gap-3.5 min-w-0">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-[#E5E5E5] bg-white text-[#111111] dark:border-[#2E2E2E] dark:bg-[#292929] dark:text-white mt-0.5">
                            <CategoryIcon categoryName={exp.categoryName} className="h-4 w-4" />
                          </div>
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="font-display text-base font-bold truncate">
                                {exp.title}
                              </h3>
                              <Badge variant="default" className="bg-white dark:bg-[#292929] border border-[var(--border)]">
                                {exp.categoryName}
                              </Badge>
                              <span className="text-xs font-medium text-[var(--muted-foreground)]">
                                Paid by {payer}
                                {exp.paymentSource === 'personal' ? ' (Personal)' : ''}
                              </span>
                            </div>
                            <p className="text-xs text-[var(--muted-foreground)]">
                              {formatDateTime(exp.dateTime)} · Split:{' '}
                              {exp.splitType.replace('_', ' ')} (
                              {isSharedEqualExpense(exp) ? tripMembers.length : exp.splits.length}{' '}
                              members)
                            </p>
                            {exp.notes && (
                              <p className="text-xs text-[var(--muted-foreground)]">
                                {exp.notes}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                          <div className="text-left sm:text-right">
                            <p className="font-display text-lg font-extrabold tabular-nums">
                              {formatCurrency(exp.amountMinor, c)}
                            </p>
                            {exp.receiptUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewImage({ title: exp.title, url: exp.receiptUrl! })
                                }
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#111111] hover:underline dark:text-white cursor-pointer"
                              >
                                <Paperclip className="h-3 w-3" />
                                View Receipt
                              </button>
                            )}
                          </div>

                          {!isReadOnly && (
                            <div className="flex items-center gap-1">
                              {canEditExpense(exp) && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => onEditExpense(exp)}
                                  title="Edit expense"
                                  className="min-h-[40px] min-w-[40px]"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                </Button>
                              )}
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => duplicateExpense(exp.id)}
                                title="Duplicate expense"
                                className="min-h-[40px] min-w-[40px]"
                              >
                                <Copy className="h-3.5 w-3.5" />
                              </Button>
                              {canEditExpense(exp) && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="text-red-600 min-h-[40px] min-w-[40px]"
                                  onClick={() => setConfirmDelete(exp)}
                                  title="Delete expense"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              )}
                            </div>
                          )}
                        </div>
                    </div>
                  );})}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Dialog open={Boolean(previewImage)} onOpenChange={(o) => !o && setPreviewImage(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{previewImage?.title}</DialogTitle>
          </DialogHeader>
          {previewImage && (
            <img
              src={previewImage.url}
              alt={previewImage.title}
              className="w-full max-h-[70vh] rounded-xl object-contain"
            />
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        onOpenChange={(o) => !o && setConfirmDelete(null)}
        title="Delete Expense?"
        description={`Remove "${confirmDelete?.title}" (${confirmDelete ? formatCurrency(confirmDelete.amountMinor, c) : ''})? You can undo right after deleting.`}
        confirmLabel="Delete Expense"
        onConfirm={() => {
          if (confirmDelete) deleteExpense(confirmDelete.id);
        }}
      />
    </div>
  );
}

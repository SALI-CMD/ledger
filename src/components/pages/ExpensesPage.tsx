import { useEffect, useRef, useState } from 'react';
import {
  Edit3,
  Paperclip,
  Plus,
  Receipt,
  Search,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { CategoryIcon } from '@/components/ui/category-icon';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input, Select } from '@/components/ui/input';
import { useTripLedger } from '@/context/TripLedgerContext';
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
    deleteExpense,
  } = useTripLedger();

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'pooled_fund' | 'personal'>('all');
  const [previewImage, setPreviewImage] = useState<{ title: string; url: string } | null>(null);
  const [actionExpense, setActionExpense] = useState<Expense | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Expense | null>(null);

  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pressOriginRef = useRef<{ x: number; y: number } | null>(null);

  const clearLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    pressOriginRef.current = null;
  };

  useEffect(() => clearLongPress, []);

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

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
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
        {!isReadOnly && (
          <Button className="rounded-full shrink-0" onClick={onAddExpense}>
            <Plus className="h-4 w-4" />
            Add Expense
          </Button>
        )}
      </div>

      {/* Filters */}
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

      {grouped.size === 0 ? (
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
                    const canManage = !isReadOnly && canEditExpense(exp);
                    return (
                      <div
                        key={exp.id}
                        role={canManage ? 'button' : undefined}
                        tabIndex={canManage ? 0 : undefined}
                        onPointerDown={(e) => {
                          if (!canManage || e.button === 2) return;
                          clearLongPress();
                          pressOriginRef.current = { x: e.clientX, y: e.clientY };
                          longPressTimerRef.current = setTimeout(() => {
                            clearLongPress();
                            setActionExpense(exp);
                          }, 480);
                        }}
                        onPointerMove={(e) => {
                          if (!pressOriginRef.current) return;
                          const dx = Math.abs(e.clientX - pressOriginRef.current.x);
                          const dy = Math.abs(e.clientY - pressOriginRef.current.y);
                          if (dx > 10 || dy > 10) {
                            clearLongPress();
                          }
                        }}
                        onPointerUp={clearLongPress}
                        onPointerCancel={clearLongPress}
                        onContextMenu={(e) => {
                          if (!canManage) return;
                          e.preventDefault();
                          clearLongPress();
                          setActionExpense(exp);
                        }}
                        onKeyDown={(e) => {
                          if (!canManage) return;
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setActionExpense(exp);
                          }
                        }}
                        style={{ WebkitTouchCallout: 'none' }}
                        className={`rounded-2xl bg-[#F3F3F3] dark:bg-[#1A1A1A] p-4 flex items-center justify-between gap-3 select-none transition-smooth ${
                          canManage ? 'active:scale-[0.99] cursor-pointer' : ''
                        }`}
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-[#E5E5E5] bg-white text-[#111111] dark:border-[#2E2E2E] dark:bg-[#292929] dark:text-white">
                            <CategoryIcon categoryName={exp.categoryName} className="h-4 w-4" />
                          </div>
                          <div className="space-y-0.5 min-w-0">
                            <h3 className="font-display text-base font-bold truncate">
                              {exp.title}
                            </h3>
                            <p className="text-xs font-medium text-[var(--muted-foreground)] truncate">
                              Paid by {payer}
                            </p>
                            <p className="text-xs text-[var(--muted-foreground)] truncate">
                              {formatDateTime(exp.dateTime)}
                            </p>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <p className="font-display text-lg font-extrabold tabular-nums">
                            {formatCurrency(exp.amountMinor, c)}
                          </p>
                          {exp.receiptUrl && (
                            <button
                              type="button"
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                setPreviewImage({ title: exp.title, url: exp.receiptUrl! });
                              }}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#111111] hover:underline dark:text-white cursor-pointer"
                            >
                              <Paperclip className="h-3 w-3" />
                              View Receipt
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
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

      {/* Long-Press Expense Options */}
      <Dialog
        open={Boolean(actionExpense)}
        onOpenChange={(o) => !o && setActionExpense(null)}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="truncate">{actionExpense?.title}</DialogTitle>
            {actionExpense && (
              <DialogDescription>
                {formatCurrency(actionExpense.amountMinor, c)} ·{' '}
                {formatDateTime(actionExpense.dateTime)}
              </DialogDescription>
            )}
          </DialogHeader>
          <div className="space-y-2">
            <Button
              type="button"
              variant="secondary"
              size="lg"
              className="w-full justify-start rounded-2xl"
              onClick={() => {
                const target = actionExpense;
                setActionExpense(null);
                if (target) onEditExpense(target);
              }}
            >
              <Edit3 className="h-4 w-4" />
              Edit Expense
            </Button>
            <Button
              type="button"
              variant="destructiveOutline"
              size="lg"
              className="w-full justify-start rounded-2xl"
              onClick={() => {
                const target = actionExpense;
                setActionExpense(null);
                if (target) setConfirmDelete(target);
              }}
            >
              <Trash2 className="h-4 w-4" />
              Delete Expense
            </Button>
          </div>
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

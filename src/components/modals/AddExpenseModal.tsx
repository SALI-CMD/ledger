import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Camera,
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
  Plus,
  Receipt,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CategoryIcon } from '@/components/ui/category-icon';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input, Label, Select } from '@/components/ui/input';
import { useTripLedger } from '@/context/TripLedgerContext';
import { buildEqualSplits, buildPercentageSplits } from '@/lib/calculations';
import { getCategoryMeta } from '@/lib/constants';
import {
  formatCurrency,
  formatMajorInput,
  getCurrencyConfig,
  toMinorUnits,
} from '@/lib/currency';
import { cn, fileToDataUrl, generateId, nowLocalDateTimeInput, todayIsoDate } from '@/lib/utils';
import type { Expense, ExpenseSplit, PaymentSource, SplitType } from '@/types';

interface AddExpenseModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingExpense?: Expense | null;
}

const TOP_CATEGORY_CHIPS: { fullName: string; shortLabel: string }[] = [
  { fullName: 'Food', shortLabel: 'Food' },
  { fullName: 'Petrol / Diesel', shortLabel: 'Fuel' },
  { fullName: 'Accommodation', shortLabel: 'Stay' },
  { fullName: 'Vehicle Rental', shortLabel: 'Vehicle' },
  { fullName: 'Entry Tickets', shortLabel: 'Tickets' },
  { fullName: 'Others', shortLabel: 'Other' },
];

function formatCompactDateTimeLabel(dtLocal: string): string {
  if (!dtLocal) return 'Now';
  const d = new Date(dtLocal);
  if (Number.isNaN(d.getTime())) return dtLocal;
  const datePart = dtLocal.slice(0, 10);
  const timeStr = d.toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
  });
  if (datePart === todayIsoDate()) {
    return `Today, ${timeStr}`;
  }
  const dayStr = d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
  });
  return `${dayStr}, ${timeStr}`;
}

export function AddExpenseModal({
  open,
  onOpenChange,
  editingExpense,
}: AddExpenseModalProps) {
  const {
    activeTrip,
    activeSummary,
    tripCategories,
    tripMembers,
    addExpense,
    updateExpense,
    addCategory,
    pushToast,
  } = useTripLedger();

  const amountInputRef = useRef<HTMLInputElement | null>(null);

  const [amountOnlyMode, setAmountOnlyMode] = useState(false);
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [showMoreCategories, setShowMoreCategories] = useState(false);
  const [showNewCat, setShowNewCat] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [title, setTitle] = useState('');
  const [dateTime, setDateTime] = useState(nowLocalDateTimeInput());
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [paymentSource, setPaymentSource] = useState<PaymentSource>('pooled_fund');
  const [paidByMemberId, setPaidByMemberId] = useState('');
  const [splitType, setSplitType] = useState<SplitType>('equal_all');
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [customAmounts, setCustomAmounts] = useState<Record<string, string>>({});
  const [customPercentages, setCustomPercentages] = useState<Record<string, string>>({});
  const [showNotes, setShowNotes] = useState(false);
  const [notes, setNotes] = useState('');
  const [receiptUrl, setReceiptUrl] = useState<string | undefined>(undefined);

  // Field-level inline validation errors
  const [amountError, setAmountError] = useState<string | null>(null);
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [payerError, setPayerError] = useState<string | null>(null);
  const [splitError, setSplitError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);

  const resetForNewEntry = (keepMode = false) => {
    const allIds = tripMembers.map((m) => m.id);
    if (!keepMode) setAmountOnlyMode(false);
    setAmount('');
    setCategoryId('');
    setShowMoreCategories(false);
    setShowNewCat(false);
    setNewCategoryName('');
    setTitle('');
    setDateTime(nowLocalDateTimeInput());
    setShowDatePicker(false);
    setPaymentSource('pooled_fund');
    setPaidByMemberId(tripMembers[0]?.id ?? '');
    setSplitType('equal_all');
    setSelectedMemberIds(allIds);
    setCustomAmounts({});
    setCustomPercentages({});
    setShowNotes(false);
    setNotes('');
    setReceiptUrl(undefined);
    setAmountError(null);
    setCategoryError(null);
    setPayerError(null);
    setSplitError(null);
    setFormError(null);
    setTimeout(() => amountInputRef.current?.focus(), 60);
  };

  useEffect(() => {
    if (!open || !activeTrip) return;
    setAmountError(null);
    setCategoryError(null);
    setPayerError(null);
    setSplitError(null);
    setFormError(null);
    setShowNewCat(false);
    setNewCategoryName('');
    setShowDatePicker(false);

    if (editingExpense) {
      setAmountOnlyMode(false);
      setAmount(formatMajorInput(editingExpense.amountMinor));
      setCategoryId(editingExpense.categoryId);
      const isTopCat = TOP_CATEGORY_CHIPS.some(
        (tc) => tc.fullName.toLowerCase() === editingExpense.categoryName.toLowerCase()
      );
      setShowMoreCategories(!isTopCat);
      setTitle(editingExpense.title);
      setDateTime(editingExpense.dateTime.slice(0, 16));
      setPaymentSource(editingExpense.paymentSource);
      setPaidByMemberId(editingExpense.paidByMemberId ?? tripMembers[0]?.id ?? '');
      setNotes(editingExpense.notes ?? '');
      setShowNotes(Boolean(editingExpense.notes));
      setReceiptUrl(editingExpense.receiptUrl);
      setSplitType(editingExpense.splitType);
      setSelectedMemberIds(editingExpense.splits.map((s) => s.memberId));
      const amtMap: Record<string, string> = {};
      const pctMap: Record<string, string> = {};
      editingExpense.splits.forEach((s) => {
        amtMap[s.memberId] = formatMajorInput(s.amountMinor);
        if (s.percentage !== undefined) pctMap[s.memberId] = String(s.percentage);
      });
      setCustomAmounts(amtMap);
      setCustomPercentages(pctMap);
    } else {
      resetForNewEntry(false);
    }
  }, [open, editingExpense, activeTrip]);

  if (!activeTrip) return null;
  const currencyCfg = getCurrencyConfig(activeTrip.currency);
  const c = activeTrip.currency;

  const isDirty = editingExpense
    ? amount !== formatMajorInput(editingExpense.amountMinor) ||
      categoryId !== editingExpense.categoryId ||
      title !== editingExpense.title ||
      notes !== (editingExpense.notes ?? '') ||
      receiptUrl !== editingExpense.receiptUrl ||
      paymentSource !== editingExpense.paymentSource
    : Boolean(amount.trim() || title.trim() || notes.trim() || receiptUrl);

  const attemptClose = () => {
    if (isDirty) {
      setConfirmDiscardOpen(true);
    } else {
      onOpenChange(false);
    }
  };

  // Resolve top 6 chips + remaining "More" categories
  const topChips = TOP_CATEGORY_CHIPS.map((tc) => {
    const match = tripCategories.find(
      (cat) => cat.name.toLowerCase() === tc.fullName.toLowerCase()
    );
    return match ? { cat: match, shortLabel: tc.shortLabel } : null;
  }).filter((x): x is { cat: (typeof tripCategories)[number]; shortLabel: string } => Boolean(x));

  const topCatIds = new Set(topChips.map((x) => x.cat.id));
  const moreCategories = tripCategories.filter((cat) => !topCatIds.has(cat.id));
  const selectedCat = tripCategories.find((cat) => cat.id === categoryId) ?? null;

  // Live fund balance projection
  const enteredMinor = toMinorUnits(amount || '0', currencyCfg.decimals);
  const currentPoolMinor = activeSummary?.availablePooledBalanceMinor ?? 0;
  const basePoolMinor =
    editingExpense && editingExpense.paymentSource === 'pooled_fund'
      ? currentPoolMinor + editingExpense.amountMinor
      : currentPoolMinor;
  const projectedPoolMinor =
    paymentSource === 'pooled_fund' ? basePoolMinor - enteredMinor : basePoolMinor;

  const handleReceiptChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const url = await fileToDataUrl(file);
      setReceiptUrl(url);
    } catch {
      setFormError('Failed to process receipt image.');
    }
  };

  const handleAddCustomCategory = () => {
    if (!newCategoryName.trim()) return;
    const cat = addCategory(activeTrip.id, newCategoryName.trim());
    setCategoryId(cat.id);
    setCategoryError(null);
    setNewCategoryName('');
    setShowNewCat(false);
  };

  const toggleMemberSelected = (memberId: string) => {
    setSelectedMemberIds((prev) =>
      prev.includes(memberId) ? prev.filter((id) => id !== memberId) : [...prev, memberId]
    );
    setSplitError(null);
  };

  const saveExpense = (addAnother: boolean) => {
    setAmountError(null);
    setCategoryError(null);
    setPayerError(null);
    setSplitError(null);
    setFormError(null);

    let hasError = false;
    const amountMinor = toMinorUnits(amount, currencyCfg.decimals);
    if (amountMinor <= 0) {
      setAmountError('Enter an amount greater than 0.');
      hasError = true;
    }

    if (!selectedCat) {
      setCategoryError('Select a category.');
      hasError = true;
    }

    if (paymentSource === 'personal' && !paidByMemberId) {
      setPayerError('Select which member paid this expense.');
      hasError = true;
    }

    if (hasError || !selectedCat) return;

    const finalTitle = title.trim() || selectedCat.name;
    const expId = editingExpense?.id ?? 'temp';

    // When paid from Trip Pool, always split equally among all members
    const effectiveSplitType: SplitType =
      paymentSource === 'pooled_fund' ? 'equal_all' : splitType;

    let splits: ExpenseSplit[] = [];
    if (effectiveSplitType === 'equal_all') {
      splits = buildEqualSplits(
        expId,
        amountMinor,
        tripMembers.map((m) => m.id)
      );
    } else if (effectiveSplitType === 'selected') {
      if (selectedMemberIds.length === 0) {
        setSplitError('Select at least one member to split this expense.');
        return;
      }
      splits = buildEqualSplits(expId, amountMinor, selectedMemberIds);
    } else if (effectiveSplitType === 'custom_amount') {
      const entries = tripMembers
        .map((m) => ({
          id: generateId('split'),
          expenseId: expId,
          memberId: m.id,
          amountMinor: toMinorUnits(customAmounts[m.id] || '0', currencyCfg.decimals),
        }))
        .filter((s) => s.amountMinor > 0);
      const sum = entries.reduce((acc, s) => acc + s.amountMinor, 0);
      if (sum !== amountMinor) {
        setSplitError(
          `Custom split total (${formatCurrency(sum, c)}) must equal ${formatCurrency(amountMinor, c)}.`
        );
        return;
      }
      splits = entries;
    } else if (effectiveSplitType === 'custom_percentage') {
      const entries = tripMembers
        .map((m) => ({
          memberId: m.id,
          percentage: parseFloat(customPercentages[m.id] || '0') || 0,
        }))
        .filter((x) => x.percentage > 0);
      const pctSum = entries.reduce((acc, x) => acc + x.percentage, 0);
      if (Math.abs(pctSum - 100) > 0.1) {
        setSplitError(
          `Percentages must add up to 100% (currently ${pctSum.toFixed(1)}%).`
        );
        return;
      }
      splits = buildPercentageSplits(expId, amountMinor, entries);
    }

    if (editingExpense) {
      updateExpense(editingExpense.id, {
        title: finalTitle,
        amountMinor,
        categoryId: selectedCat.id,
        categoryName: selectedCat.name,
        dateTime,
        paymentMethod: editingExpense.paymentMethod,
        paymentSource,
        paidByMemberId: paymentSource === 'personal' ? paidByMemberId : undefined,
        notes: notes.trim() || undefined,
        receiptUrl,
        splitType: effectiveSplitType,
        splits,
      });
      pushToast({ title: 'Expense updated', variant: 'success' });
      onOpenChange(false);
      return;
    }

    const res = addExpense({
      tripId: activeTrip.id,
      title: finalTitle,
      amountMinor,
      categoryId: selectedCat.id,
      categoryName: selectedCat.name,
      dateTime,
      paymentMethod: 'UPI',
      paymentSource,
      paidByMemberId: paymentSource === 'personal' ? paidByMemberId : undefined,
      notes: notes.trim() || undefined,
      receiptUrl,
      splitType: effectiveSplitType,
      splits,
    });

    if (!res.ok) {
      setFormError(res.error ?? 'Could not save expense.');
      return;
    }

    if (addAnother) {
      resetForNewEntry(true);
    } else {
      onOpenChange(false);
    }
  };

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) attemptClose();
          else onOpenChange(true);
        }}
      >
        <DialogContent flush className="sm:max-w-xl">
          {/* Pinned Header */}
          <div className="shrink-0 border-b border-[var(--border)] px-5 pt-3 pb-3 sm:px-6 sm:pt-5">
            <DialogHeader className="mb-0">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#DCEFE5] text-[#134E3D]">
                  <Receipt className="h-4 w-4" />
                </div>
                <DialogTitle>{editingExpense ? 'Edit Expense' : 'Add Expense'}</DialogTitle>
              </div>
            </DialogHeader>

            {!editingExpense && (
              <div className="mt-3 grid grid-cols-2 rounded-xl bg-[var(--muted)] p-1">
                <button
                  type="button"
                  onClick={() => setAmountOnlyMode(false)}
                  className={cn(
                    'min-h-[38px] rounded-lg py-1.5 text-xs font-semibold transition-smooth cursor-pointer',
                    !amountOnlyMode
                      ? 'bg-[var(--card)] text-[var(--foreground)] shadow-xs'
                      : 'text-[var(--muted-foreground)]'
                  )}
                >
                  Full details
                </button>
                <button
                  type="button"
                  onClick={() => setAmountOnlyMode(true)}
                  className={cn(
                    'min-h-[38px] rounded-lg py-1.5 text-xs font-semibold transition-smooth cursor-pointer',
                    amountOnlyMode
                      ? 'bg-[var(--card)] text-[var(--foreground)] shadow-xs'
                      : 'text-[var(--muted-foreground)]'
                  )}
                >
                  Amount only
                </button>
              </div>
            )}
          </div>

          {/* Scrollable Body */}
          <form
            id="add-expense-form"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              saveExpense(false);
            }}
            className="flex flex-1 flex-col min-h-0"
          >
            <div className="flex-1 overflow-y-auto px-5 py-4 sm:px-6 space-y-4">
              {formError && (
                <div className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 dark:bg-red-950/40 dark:text-red-300">
                  {formError}
                </div>
              )}

              {/* 1. Amount First — Large, Auto-Focused, Numeric Keypad */}
              <div>
                <Label htmlFor="exp-amount">Amount ({currencyCfg.symbol.trim()})</Label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-display text-2xl font-extrabold text-[var(--muted-foreground)]">
                    {currencyCfg.symbol.trim()}
                  </span>
                  <Input
                    ref={amountInputRef}
                    id="exp-amount"
                    type="number"
                    step="0.01"
                    min="0.01"
                    inputMode="decimal"
                    placeholder="0"
                    value={amount}
                    onChange={(e) => {
                      setAmount(e.target.value);
                      if (amountError) setAmountError(null);
                    }}
                    className={cn(
                      'h-14 pl-10 text-2xl sm:text-3xl font-extrabold tabular-nums',
                      amountError && 'border-red-500 focus-visible:ring-red-500'
                    )}
                    autoFocus
                  />
                </div>

                {amountError && (
                  <p className="mt-1.5 text-xs font-semibold text-red-600 dark:text-red-400">
                    {amountError}
                  </p>
                )}

                {/* Live Fund Balance Impact */}
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                  {paymentSource === 'pooled_fund' ? (
                    <>
                      <span className="text-[var(--muted-foreground)]">
                        Fund balance{' '}
                        <strong className="tabular-nums text-[var(--foreground)]">
                          {formatCurrency(basePoolMinor, c)}
                        </strong>{' '}
                        →{' '}
                        <strong
                          className={cn(
                            'tabular-nums',
                            projectedPoolMinor < 0
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-[#134E3D] dark:text-[#6EE7B7]'
                          )}
                        >
                          {formatCurrency(projectedPoolMinor, c)}
                        </strong>{' '}
                        after this
                      </span>
                      {enteredMinor > 0 && projectedPoolMinor < 0 && (
                        <span className="inline-flex items-center gap-1 font-semibold text-red-600 dark:text-red-400">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          Exceeds balance by {formatCurrency(Math.abs(projectedPoolMinor), c)}
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="text-[var(--muted-foreground)]">
                      Fund balance stays{' '}
                      <strong className="tabular-nums text-[var(--foreground)]">
                        {formatCurrency(basePoolMinor, c)}
                      </strong>{' '}
                      (tracked for personal reimbursement)
                    </span>
                  )}
                </div>
              </div>

              {/* 2. Category Icon Chips (No pre-selected category on new entry) */}
              <div>
                <Label>Category</Label>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {topChips.map(({ cat, shortLabel }) => {
                    const selected = categoryId === cat.id;
                    const color = getCategoryMeta(cat.name, cat.color).color;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => {
                          setCategoryId(cat.id);
                          setCategoryError(null);
                        }}
                        className={cn(
                          'min-h-[44px] flex items-center gap-2 rounded-xl border px-2.5 py-2 text-xs font-semibold transition-smooth cursor-pointer',
                          selected
                            ? 'border-[#134E3D] bg-[#DCEFE5]/70 text-[#134E3D] ring-1 ring-[#134E3D] dark:border-[#2D8A6B] dark:bg-[#193229] dark:text-[#BCE3D1]'
                            : 'border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:bg-[var(--muted)]'
                        )}
                      >
                        <span
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-white"
                          style={{ backgroundColor: color }}
                        >
                          <CategoryIcon categoryName={cat.name} className="h-3.5 w-3.5" />
                        </span>
                        <span className="truncate">{shortLabel}</span>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => setShowMoreCategories((v) => !v)}
                    className={cn(
                      'min-h-[44px] flex items-center justify-center gap-1 rounded-xl border px-2.5 py-2 text-xs font-semibold transition-smooth cursor-pointer',
                      showMoreCategories
                        ? 'border-[#134E3D] bg-[var(--muted)] text-[var(--foreground)]'
                        : 'border-[var(--border)] bg-[var(--card)] text-[var(--muted-foreground)] hover:bg-[var(--muted)]'
                    )}
                  >
                    <span>More</span>
                    {showMoreCategories ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>

                {showMoreCategories && (
                  <div className="mt-2.5 space-y-2 border-t border-[var(--border)] pt-2.5">
                    <div className="flex flex-wrap gap-2">
                      {moreCategories.map((cat) => {
                        const selected = categoryId === cat.id;
                        const color = getCategoryMeta(cat.name, cat.color).color;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => {
                              setCategoryId(cat.id);
                              setCategoryError(null);
                            }}
                            className={cn(
                              'min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-smooth cursor-pointer',
                              selected
                                ? 'border-[#134E3D] bg-[#DCEFE5]/70 text-[#134E3D] ring-1 ring-[#134E3D] dark:border-[#2D8A6B] dark:bg-[#193229] dark:text-[#BCE3D1]'
                                : 'border-[var(--border)] bg-[var(--card)] hover:bg-[var(--muted)]'
                            )}
                          >
                            <span
                              className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-white"
                              style={{ backgroundColor: color }}
                            >
                              <CategoryIcon categoryName={cat.name} className="h-3 w-3" />
                            </span>
                            <span>{cat.name}</span>
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => setShowNewCat((v) => !v)}
                        className="min-h-[40px] inline-flex items-center gap-1 rounded-xl border border-dashed border-[#134E3D]/40 px-3 py-1.5 text-xs font-semibold text-[#134E3D] hover:bg-[#DCEFE5]/40 dark:text-[#6EE7B7] cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Custom
                      </button>
                    </div>

                    {showNewCat && (
                      <div className="flex gap-2">
                        <Input
                          placeholder="New category name"
                          value={newCategoryName}
                          onChange={(e) => setNewCategoryName(e.target.value)}
                        />
                        <Button type="button" size="sm" onClick={handleAddCustomCategory}>
                          Add
                        </Button>
                      </div>
                    )}
                  </div>
                )}

                {categoryError && (
                  <p className="mt-1.5 text-xs font-semibold text-red-600 dark:text-red-400">
                    {categoryError}
                  </p>
                )}
              </div>

              {/* 3. Optional Title (Defaults to Category Name) */}
              <div>
                <Label htmlFor="exp-title">
                  Title (Optional — defaults to {selectedCat ? `"${selectedCat.name}"` : 'category'})
                </Label>
                <Input
                  id="exp-title"
                  type="text"
                  placeholder={selectedCat ? selectedCat.name : 'e.g., Lunch at highway stop'}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>

              {!amountOnlyMode && (
                <>
                  {/* 4. Compact Date & Time Row */}
                  <div>
                    <div className="flex items-center justify-between rounded-xl border border-[var(--border)] px-3.5 py-2.5 text-xs">
                      <span className="inline-flex items-center gap-2 font-semibold">
                        <Calendar className="h-4 w-4 text-[var(--muted-foreground)]" />
                        {formatCompactDateTimeLabel(dateTime)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowDatePicker((v) => !v)}
                        className="font-semibold text-[#134E3D] hover:underline dark:text-[#6EE7B7] cursor-pointer"
                      >
                        {showDatePicker ? 'Done' : 'Change'}
                      </button>
                    </div>
                    {showDatePicker && (
                      <div className="mt-2">
                        <Input
                          id="exp-dt"
                          type="datetime-local"
                          value={dateTime}
                          onChange={(e) => setDateTime(e.target.value)}
                        />
                      </div>
                    )}
                  </div>

                  {/* 5. Payment Source + Conditional Paid By & Split Between */}
                  <div className="space-y-3">
                    <div>
                      <Label>Paid From</Label>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setPaymentSource('pooled_fund');
                            setPayerError(null);
                            setSplitError(null);
                          }}
                          className={cn(
                            'min-h-[48px] rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-smooth cursor-pointer',
                            paymentSource === 'pooled_fund'
                              ? 'border-[#134E3D] bg-[#DCEFE5]/70 text-[#134E3D] dark:border-[#2D8A6B] dark:bg-[#193229] dark:text-[#BCE3D1]'
                              : 'border-[var(--border)] text-[var(--muted-foreground)]'
                          )}
                        >
                          <p className="font-bold">Trip Fund</p>
                          <p className="text-[11px] opacity-85">Deducts from pool</p>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPaymentSource('personal')}
                          className={cn(
                            'min-h-[48px] rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-smooth cursor-pointer',
                            paymentSource === 'personal'
                              ? 'border-[#134E3D] bg-[#DCEFE5]/70 text-[#134E3D] dark:border-[#2D8A6B] dark:bg-[#193229] dark:text-[#BCE3D1]'
                              : 'border-[var(--border)] text-[var(--muted-foreground)]'
                          )}
                        >
                          <p className="font-bold">Paid Personally</p>
                          <p className="text-[11px] opacity-85">For reimbursement</p>
                        </button>
                      </div>
                    </div>

                    {/* Paid by [member] + Flat Split Between — shown ONLY for Paid Personally */}
                    {paymentSource === 'personal' && (
                      <div className="space-y-3 border-t border-[var(--border)] pt-3">
                        <div>
                          <Label htmlFor="exp-paidby">Paid by</Label>
                          {tripMembers.length === 0 ? (
                            <p className="text-xs font-semibold text-red-600">
                              Add at least one member before recording a personal payment.
                            </p>
                          ) : (
                            <Select
                              id="exp-paidby"
                              value={paidByMemberId}
                              onChange={(e) => {
                                setPaidByMemberId(e.target.value);
                                setPayerError(null);
                              }}
                            >
                              {tripMembers.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.fullName}
                                </option>
                              ))}
                            </Select>
                          )}
                          {payerError && (
                            <p className="mt-1 text-xs font-semibold text-red-600 dark:text-red-400">
                              {payerError}
                            </p>
                          )}
                        </div>

                        {tripMembers.length > 0 && (
                          <div className="space-y-2">
                            <Label className="mb-0">Split Between</Label>
                            <Select
                              value={splitType}
                              onChange={(e) => {
                                setSplitType(e.target.value as SplitType);
                                setSplitError(null);
                              }}
                            >
                              <option value="equal_all">
                                Equal split among all ({tripMembers.length} members)
                              </option>
                              <option value="selected">Selected members only</option>
                              <option value="custom_amount">Custom amounts</option>
                              <option value="custom_percentage">Custom percentages</option>
                            </Select>

                            {splitType === 'selected' && (
                              <div className="flex flex-wrap gap-1.5 pt-1">
                                {tripMembers.map((m) => {
                                  const active = selectedMemberIds.includes(m.id);
                                  return (
                                    <button
                                      key={m.id}
                                      type="button"
                                      onClick={() => toggleMemberSelected(m.id)}
                                      className={cn(
                                        'min-h-[36px] rounded-full px-3 py-1 text-xs font-semibold transition-smooth cursor-pointer',
                                        active
                                          ? 'bg-[#134E3D] text-white dark:bg-[#2D8A6B]'
                                          : 'bg-[var(--muted)] text-[var(--muted-foreground)]'
                                      )}
                                    >
                                      {m.fullName}
                                    </button>
                                  );
                                })}
                              </div>
                            )}

                            {splitType === 'custom_amount' && (
                              <div className="max-h-40 overflow-y-auto space-y-2 pt-1">
                                {tripMembers.map((m) => (
                                  <div
                                    key={m.id}
                                    className="flex items-center justify-between gap-3"
                                  >
                                    <span className="text-xs font-medium truncate">
                                      {m.fullName}
                                    </span>
                                    <Input
                                      type="number"
                                      step="0.01"
                                      min="0"
                                      inputMode="decimal"
                                      placeholder="0"
                                      className="w-28 min-h-[38px] text-right"
                                      value={customAmounts[m.id] ?? ''}
                                      onChange={(e) => {
                                        setCustomAmounts((prev) => ({
                                          ...prev,
                                          [m.id]: e.target.value,
                                        }));
                                        setSplitError(null);
                                      }}
                                    />
                                  </div>
                                ))}
                              </div>
                            )}

                            {splitType === 'custom_percentage' && (
                              <div className="max-h-40 overflow-y-auto space-y-2 pt-1">
                                {tripMembers.map((m) => (
                                  <div
                                    key={m.id}
                                    className="flex items-center justify-between gap-3"
                                  >
                                    <span className="text-xs font-medium truncate">
                                      {m.fullName}
                                    </span>
                                    <div className="flex items-center gap-1">
                                      <Input
                                        type="number"
                                        step="0.1"
                                        min="0"
                                        max="100"
                                        inputMode="decimal"
                                        placeholder="0"
                                        className="w-24 min-h-[38px] text-right"
                                        value={customPercentages[m.id] ?? ''}
                                        onChange={(e) => {
                                          setCustomPercentages((prev) => ({
                                            ...prev,
                                            [m.id]: e.target.value,
                                          }));
                                          setSplitError(null);
                                        }}
                                      />
                                      <span className="text-xs text-[var(--muted-foreground)]">
                                        %
                                      </span>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}

                            {splitError && (
                              <p className="text-xs font-semibold text-red-600 dark:text-red-400">
                                {splitError}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* 6. Receipt: Take Photo + Gallery + Thumbnail */}
                  <div>
                    <Label>Receipt (Optional)</Label>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3.5 py-2 text-xs font-semibold hover:bg-[var(--muted)] cursor-pointer transition-smooth">
                        <Camera className="h-4 w-4 text-[#134E3D] dark:text-[#6EE7B7]" />
                        Take photo
                        <input
                          type="file"
                          accept="image/*"
                          capture="environment"
                          className="hidden"
                          onChange={(e) => void handleReceiptChange(e)}
                        />
                      </label>
                      <label className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3.5 py-2 text-xs font-semibold hover:bg-[var(--muted)] cursor-pointer transition-smooth">
                        <ImageIcon className="h-4 w-4 text-[var(--muted-foreground)]" />
                        Gallery
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => void handleReceiptChange(e)}
                        />
                      </label>
                    </div>
                    {receiptUrl && (
                      <div className="mt-2.5 flex items-center gap-3">
                        <img
                          src={receiptUrl}
                          alt="Receipt thumbnail"
                          className="h-14 w-14 rounded-xl object-cover border border-[var(--border)]"
                        />
                        <button
                          type="button"
                          onClick={() => setReceiptUrl(undefined)}
                          className="text-xs font-semibold text-red-600 hover:underline cursor-pointer"
                        >
                          Remove receipt
                        </button>
                      </div>
                    )}
                  </div>

                  {/* 8. Compact Notes behind "+ Add note" */}
                  <div>
                    {!showNotes ? (
                      <button
                        type="button"
                        onClick={() => setShowNotes(true)}
                        className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-semibold text-[#134E3D] hover:underline dark:text-[#6EE7B7] cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add note
                      </button>
                    ) : (
                      <div>
                        <Label htmlFor="exp-notes">Note (Optional)</Label>
                        <Input
                          id="exp-notes"
                          type="text"
                          placeholder="Location, bill number, or remarks..."
                          value={notes}
                          onChange={(e) => setNotes(e.target.value)}
                        />
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>

            {/* Pinned Footer — Always Visible */}
            <div className="shrink-0 border-t border-[var(--border)] bg-[var(--card)] px-5 py-3 sm:px-6 pb-safe">
              <div className="flex flex-wrap items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={attemptClose}
                  className="mr-auto sm:mr-0"
                >
                  Cancel
                </Button>
                {!editingExpense && (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => saveExpense(true)}
                  >
                    Save &amp; add another
                  </Button>
                )}
                <Button type="submit" variant="default">
                  {editingExpense ? 'Update expense' : 'Save expense'}
                </Button>
              </div>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmDiscardOpen}
        onOpenChange={setConfirmDiscardOpen}
        title="Discard unsaved expense?"
        description="You have entered expense details that have not been saved yet."
        confirmLabel="Discard"
        onConfirm={() => onOpenChange(false)}
      />
    </>
  );
}

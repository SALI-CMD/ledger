import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Camera,
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CategoryIcon } from '@/components/ui/category-icon';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input, Label, Select } from '@/components/ui/input';
import { useTripLedger } from '@/context/TripLedgerContext';
import { buildEqualSplits, buildPercentageSplits } from '@/lib/calculations';
import { getCategoryMeta } from '@/lib/constants';
import { formatCurrency, formatMajorInput, getCurrencyConfig, toMinorUnits } from '@/lib/currency';
import { cn, fileToDataUrl, generateId, nowLocalDateTimeInput, todayIsoDate } from '@/lib/utils';
import type { Category, Expense, ExpenseSplit, PaymentSource, SplitType } from '@/types';

interface AddExpenseModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingExpense?: Expense | null;
}

interface SimpleCategoryDef {
  label: 'Food' | 'Fuel' | 'Travel' | 'Stay' | 'Tickets' | 'Other';
  matchNames: string[];
  fallbackCategoryName: string;
  color: string;
}

const SIMPLE_CATEGORIES: SimpleCategoryDef[] = [
  {
    label: 'Food',
    matchNames: ['Food', 'Tea and Snacks'],
    fallbackCategoryName: 'Food',
    color: '#2563EB',
  },
  {
    label: 'Fuel',
    matchNames: ['Petrol / Diesel', 'Fuel'],
    fallbackCategoryName: 'Petrol / Diesel',
    color: '#D97706',
  },
  {
    label: 'Travel',
    matchNames: ['Vehicle Rental', 'Travel', 'Toll Charges', 'Parking'],
    fallbackCategoryName: 'Vehicle Rental',
    color: '#124D3E',
  },
  {
    label: 'Stay',
    matchNames: ['Accommodation', 'Stay'],
    fallbackCategoryName: 'Accommodation',
    color: '#7C3AED',
  },
  {
    label: 'Tickets',
    matchNames: ['Entry Tickets', 'Tickets', 'Activities'],
    fallbackCategoryName: 'Entry Tickets',
    color: '#DB2777',
  },
  {
    label: 'Other',
    matchNames: ['Others', 'Other', 'Shopping', 'Emergency'],
    fallbackCategoryName: 'Others',
    color: '#64748B',
  },
];

function formatCompactDateTimeLabel(dtLocal: string): string {
  if (!dtLocal) return 'Today';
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
    user,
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

  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [selectedLabel, setSelectedLabel] = useState<string>('');
  const [note, setNote] = useState('');
  const [dateTime, setDateTime] = useState(nowLocalDateTimeInput());
  const [paymentSource, setPaymentSource] = useState<PaymentSource>('pooled_fund');
  const [paidByMemberId, setPaidByMemberId] = useState('');
  const [splitType, setSplitType] = useState<SplitType>('equal_all');
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [customAmounts, setCustomAmounts] = useState<Record<string, string>>({});
  const [customPercentages, setCustomPercentages] = useState<Record<string, string>>({});
  const [receiptUrl, setReceiptUrl] = useState<string | undefined>(undefined);
  const [showAdjustments, setShowAdjustments] = useState(false);

  const [amountError, setAmountError] = useState<string | null>(null);
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [payerError, setPayerError] = useState<string | null>(null);
  const [splitError, setSplitError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);

  // Resolve logged-in user's matching trip member ID for personal payments
  const defaultPayerMemberId = useMemo(() => {
    const email = user?.email?.trim().toLowerCase();
    const fullName = user?.fullName?.trim().toLowerCase();
    const matched =
      tripMembers.find((m) => user?.id && m.userId === user.id) ??
      tripMembers.find((m) => email && m.email?.trim().toLowerCase() === email) ??
      tripMembers.find((m) => fullName && m.fullName.trim().toLowerCase() === fullName);
    return matched?.id ?? tripMembers[0]?.id ?? '';
  }, [tripMembers, user?.email, user?.fullName, user?.id]);

  // Map the 6 simple categories to trip's existing Category rows
  const categoryOptions = useMemo(() => {
    return SIMPLE_CATEGORIES.map((def) => {
      const cat =
        def.matchNames
          .map((name) =>
            tripCategories.find((c) => c.name.toLowerCase() === name.toLowerCase())
          )
          .find(Boolean) ??
        tripCategories.find((c) => c.name.toLowerCase() === def.label.toLowerCase()) ??
        null;
      return {
        ...def,
        cat,
      };
    });
  }, [tripCategories]);

  useEffect(() => {
    if (!open || !activeTrip) return;
    setAmountError(null);
    setCategoryError(null);
    setPayerError(null);
    setSplitError(null);
    setFormError(null);
    setShowAdjustments(false);

    if (editingExpense) {
      setAmount(formatMajorInput(editingExpense.amountMinor));
      setCategoryId(editingExpense.categoryId);
      const matchedOpt = categoryOptions.find(
        (opt) =>
          opt.cat?.id === editingExpense.categoryId ||
          opt.matchNames.some(
            (n) => n.toLowerCase() === editingExpense.categoryName.toLowerCase()
          )
      );
      setSelectedLabel(matchedOpt?.label ?? editingExpense.categoryName);
      const initialNote =
        editingExpense.notes?.trim() ||
        (editingExpense.title !== editingExpense.categoryName &&
        editingExpense.title !== matchedOpt?.label
          ? editingExpense.title
          : '');
      setNote(initialNote);
      setDateTime(editingExpense.dateTime.slice(0, 16));
      setPaymentSource(editingExpense.paymentSource);
      setPaidByMemberId(editingExpense.paidByMemberId ?? defaultPayerMemberId);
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
      if (editingExpense.splitType !== 'equal_all') {
        setShowAdjustments(true);
      }
    } else {
      setAmount('');
      setCategoryId('');
      setSelectedLabel('');
      setNote('');
      setDateTime(nowLocalDateTimeInput());
      setPaymentSource('pooled_fund');
      setPaidByMemberId(defaultPayerMemberId);
      setSplitType('equal_all');
      setSelectedMemberIds(tripMembers.map((m) => m.id));
      setCustomAmounts({});
      setCustomPercentages({});
      setReceiptUrl(undefined);
      setTimeout(() => amountInputRef.current?.focus(), 60);
    }
  }, [open, editingExpense, activeTrip, defaultPayerMemberId, categoryOptions, tripMembers]);

  if (!activeTrip) return null;
  const currencyCfg = getCurrencyConfig(activeTrip.currency);
  const c = activeTrip.currency;

  const isDirty = editingExpense
    ? amount !== formatMajorInput(editingExpense.amountMinor) ||
      categoryId !== editingExpense.categoryId ||
      receiptUrl !== editingExpense.receiptUrl ||
      paymentSource !== editingExpense.paymentSource
    : Boolean(amount.trim() || note.trim() || receiptUrl);

  const attemptClose = () => {
    if (isDirty) setConfirmDiscardOpen(true);
    else onOpenChange(false);
  };

  const selectedCat: Category | null =
    tripCategories.find((cat) => cat.id === categoryId) ?? null;

  const enteredMinor = toMinorUnits(amount || '0', currencyCfg.decimals);
  const currentPoolMinor = activeSummary?.availablePooledBalanceMinor ?? 0;
  const basePoolMinor =
    editingExpense && editingExpense.paymentSource === 'pooled_fund'
      ? currentPoolMinor + editingExpense.amountMinor
      : currentPoolMinor;
  const projectedPoolMinor =
    paymentSource === 'pooled_fund' ? basePoolMinor - enteredMinor : basePoolMinor;

  const handleSelectSimpleCategory = (opt: (typeof categoryOptions)[number]) => {
    setSelectedLabel(opt.label);
    setCategoryError(null);
    if (opt.cat) {
      setCategoryId(opt.cat.id);
    } else {
      const created = addCategory(activeTrip.id, opt.fallbackCategoryName, 0, opt.color);
      setCategoryId(created.id);
    }
  };

  const handleReceiptChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const url = await fileToDataUrl(file);
      setReceiptUrl(url);
    } catch {
      setFormError('Failed to attach receipt image.');
    }
  };

  const toggleMemberSelected = (memberId: string) => {
    setSelectedMemberIds((prev) =>
      prev.includes(memberId) ? prev.filter((id) => id !== memberId) : [...prev, memberId]
    );
    setSplitError(null);
  };

  const saveExpense = () => {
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

    if (!selectedCat && !selectedLabel) {
      setCategoryError('Select a category.');
      hasError = true;
    }

    const effectivePayerId = paidByMemberId || defaultPayerMemberId;
    if (paymentSource === 'personal' && !effectivePayerId) {
      setPayerError('Add a trip member before recording a personal payment.');
      hasError = true;
    }

    if (hasError) return;

    const resolvedCat =
      selectedCat ??
      addCategory(
        activeTrip.id,
        selectedLabel || 'Others',
        0,
        getCategoryMeta(selectedLabel || 'Others').color
      );

    const trimmedNote = note.trim();
    const finalTitle = trimmedNote || selectedLabel || resolvedCat.name;
    const expId = editingExpense?.id ?? 'temp';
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
        setSplitError('Select at least one member.');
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
          `Split total (${formatCurrency(sum, c)}) must equal ${formatCurrency(amountMinor, c)}.`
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
        setSplitError(`Percentages must add up to 100%.`);
        return;
      }
      splits = buildPercentageSplits(expId, amountMinor, entries);
    }

    if (editingExpense) {
      updateExpense(editingExpense.id, {
        title: finalTitle,
        amountMinor,
        categoryId: resolvedCat.id,
        categoryName: resolvedCat.name,
        dateTime,
        paymentMethod: editingExpense.paymentMethod,
        paymentSource,
        paidByMemberId: paymentSource === 'personal' ? effectivePayerId : undefined,
        notes: trimmedNote || undefined,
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
      categoryId: resolvedCat.id,
      categoryName: resolvedCat.name,
      dateTime,
      paymentMethod: 'UPI',
      paymentSource,
      paidByMemberId: paymentSource === 'personal' ? effectivePayerId : undefined,
      notes: trimmedNote || undefined,
      receiptUrl,
      splitType: effectiveSplitType,
      splits,
    });

    if (!res.ok) {
      setFormError(res.error ?? 'Could not save expense.');
      return;
    }

    onOpenChange(false);
  };

  const selectedPayerName =
    tripMembers.find((m) => m.id === (paidByMemberId || defaultPayerMemberId))?.fullName ??
    'Select member';

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) attemptClose();
          else onOpenChange(true);
        }}
      >
        <DialogContent flush className="sm:max-w-lg">
          <div className="shrink-0 border-b border-[var(--border)] px-5 py-4 sm:px-6">
            <DialogHeader className="mb-0">
              <DialogTitle>{editingExpense ? 'Edit Expense' : 'Add Expense'}</DialogTitle>
            </DialogHeader>
          </div>

          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              saveExpense();
            }}
            className="flex flex-1 flex-col min-h-0"
          >
            <div className="flex-1 overflow-y-auto px-5 py-4 sm:px-6 space-y-4">
              {formError && (
                <div className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 dark:bg-red-950/40 dark:text-red-300">
                  {formError}
                </div>
              )}

              {/* Amount */}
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
                {paymentSource === 'pooled_fund' && enteredMinor > 0 && projectedPoolMinor < 0 && (
                  <p className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-red-600 dark:text-red-400">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Exceeds Trip Fund by {formatCurrency(Math.abs(projectedPoolMinor), c)}
                  </p>
                )}
              </div>

              {/* 6 Simple Categories */}
              <div>
                <Label>Category</Label>
                <div className="grid grid-cols-3 gap-2">
                  {categoryOptions.map((opt) => {
                    const selected =
                      selectedLabel === opt.label || (opt.cat && categoryId === opt.cat.id);
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => handleSelectSimpleCategory(opt)}
                        className={cn(
                          'min-h-[44px] flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-smooth cursor-pointer',
                          selected
                            ? 'border-[#124D3E] bg-[#E3F1EB] text-[#124D3E] ring-1 ring-[#124D3E] dark:border-[#2D8A6B] dark:bg-[#193229] dark:text-[#BCE3D1]'
                            : 'border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:bg-[var(--muted)]'
                        )}
                      >
                        <span
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-white"
                          style={{ backgroundColor: opt.color }}
                        >
                          <CategoryIcon
                            categoryName={opt.cat?.name ?? opt.fallbackCategoryName}
                            className="h-3.5 w-3.5"
                          />
                        </span>
                        <span className="truncate">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
                {categoryError && (
                  <p className="mt-1.5 text-xs font-semibold text-red-600 dark:text-red-400">
                    {categoryError}
                  </p>
                )}
              </div>

              {/* Payment Source: Trip Fund vs My Own Money */}
              <div>
                <Label>Paid From</Label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentSource('pooled_fund');
                      setPayerError(null);
                      setSplitError(null);
                    }}
                    className={cn(
                      'min-h-[48px] rounded-xl border px-3.5 py-2 text-left text-xs font-semibold transition-smooth cursor-pointer',
                      paymentSource === 'pooled_fund'
                        ? 'border-[#124D3E] bg-[#E3F1EB] text-[#124D3E] dark:border-[#2D8A6B] dark:bg-[#193229] dark:text-[#BCE3D1]'
                        : 'border-[var(--border)] text-[var(--muted-foreground)]'
                    )}
                  >
                    <p className="font-bold text-sm">Trip Fund</p>
                    <p className="text-[11px] opacity-80">Shared pool balance</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentSource('personal');
                      if (!paidByMemberId && defaultPayerMemberId) {
                        setPaidByMemberId(defaultPayerMemberId);
                      }
                    }}
                    className={cn(
                      'min-h-[48px] rounded-xl border px-3.5 py-2 text-left text-xs font-semibold transition-smooth cursor-pointer',
                      paymentSource === 'personal'
                        ? 'border-[#124D3E] bg-[#E3F1EB] text-[#124D3E] dark:border-[#2D8A6B] dark:bg-[#193229] dark:text-[#BCE3D1]'
                        : 'border-[var(--border)] text-[var(--muted-foreground)]'
                    )}
                  >
                    <p className="font-bold text-sm">My Own Money</p>
                    <p className="text-[11px] opacity-80">
                      {paymentSource === 'personal'
                        ? `Paid by ${selectedPayerName.split(' ')[0]}`
                        : 'Track for settlement'}
                    </p>
                  </button>
                </div>
                {payerError && (
                  <p className="mt-1.5 text-xs font-semibold text-red-600 dark:text-red-400">
                    {payerError}
                  </p>
                )}
              </div>

              {/* Optional Note */}
              <div>
                <Label htmlFor="exp-note">Note (Optional)</Label>
                <Input
                  id="exp-note"
                  type="text"
                  placeholder="e.g., Dinner, Petrol pump, Hotel..."
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </div>

              {/* Optional Receipt Attachment */}
              <div>
                <Label>Receipt (Optional)</Label>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3.5 py-2 text-xs font-semibold hover:bg-[var(--muted)] cursor-pointer transition-smooth">
                    <Camera className="h-4 w-4 text-[#124D3E] dark:text-[#6EE7B7]" />
                    Take photo
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => void handleReceiptChange(e)}
                    />
                  </label>
                  <label className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3.5 py-2 text-xs font-semibold hover:bg-[var(--muted)] cursor-pointer transition-smooth">
                    <ImageIcon className="h-4 w-4 text-[var(--muted-foreground)]" />
                    Upload photo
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

              {/* Subtle Toggle to Adjust Date, Payer, or Split when needed */}
              <div className="pt-1 border-t border-[var(--border)]">
                <button
                  type="button"
                  onClick={() => setShowAdjustments((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer"
                >
                  <Calendar className="h-3.5 w-3.5" />
                  <span>
                    {formatCompactDateTimeLabel(dateTime)}
                    {paymentSource === 'personal' ? ` · Payer: ${selectedPayerName}` : ''}
                  </span>
                  {showAdjustments ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>

                {showAdjustments && (
                  <div className="mt-3 space-y-3 rounded-xl bg-[var(--muted)]/40 p-3">
                    <div>
                      <Label htmlFor="exp-dt">Date &amp; Time</Label>
                      <Input
                        id="exp-dt"
                        type="datetime-local"
                        value={dateTime}
                        onChange={(e) => setDateTime(e.target.value)}
                      />
                    </div>

                    {paymentSource === 'personal' && tripMembers.length > 0 && (
                      <>
                        <div>
                          <Label htmlFor="exp-paidby">Paid By</Label>
                          <Select
                            id="exp-paidby"
                            value={paidByMemberId || defaultPayerMemberId}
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
                        </div>

                        <div>
                          <Label>Split Between</Label>
                          <Select
                            value={splitType}
                            onChange={(e) => {
                              setSplitType(e.target.value as SplitType);
                              setSplitError(null);
                            }}
                          >
                            <option value="equal_all">
                              Equal among all ({tripMembers.length} members)
                            </option>
                            <option value="selected">Selected members only</option>
                            <option value="custom_amount">Custom amounts</option>
                            <option value="custom_percentage">Custom percentages</option>
                          </Select>

                          {splitType === 'selected' && (
                            <div className="flex flex-wrap gap-1.5 pt-2">
                              {tripMembers.map((m) => {
                                const active = selectedMemberIds.includes(m.id);
                                return (
                                  <button
                                    key={m.id}
                                    type="button"
                                    onClick={() => toggleMemberSelected(m.id)}
                                    className={cn(
                                      'min-h-[34px] rounded-full px-3 py-1 text-xs font-semibold transition-smooth cursor-pointer',
                                      active
                                        ? 'bg-[#124D3E] text-white'
                                        : 'bg-[var(--card)] text-[var(--muted-foreground)] border border-[var(--border)]'
                                    )}
                                  >
                                    {m.fullName}
                                  </button>
                                );
                              })}
                            </div>
                          )}

                          {splitType === 'custom_amount' && (
                            <div className="max-h-36 overflow-y-auto space-y-2 pt-2">
                              {tripMembers.map((m) => (
                                <div key={m.id} className="flex items-center justify-between gap-3">
                                  <span className="text-xs font-medium truncate">{m.fullName}</span>
                                  <Input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    inputMode="decimal"
                                    placeholder="0"
                                    className="w-24 min-h-[36px] text-right"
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
                            <div className="max-h-36 overflow-y-auto space-y-2 pt-2">
                              {tripMembers.map((m) => (
                                <div key={m.id} className="flex items-center justify-between gap-3">
                                  <span className="text-xs font-medium truncate">{m.fullName}</span>
                                  <Input
                                    type="number"
                                    step="0.1"
                                    min="0"
                                    max="100"
                                    inputMode="decimal"
                                    placeholder="0%"
                                    className="w-24 min-h-[36px] text-right"
                                    value={customPercentages[m.id] ?? ''}
                                    onChange={(e) => {
                                      setCustomPercentages((prev) => ({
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

                          {splitError && (
                            <p className="mt-1.5 text-xs font-semibold text-red-600 dark:text-red-400">
                              {splitError}
                            </p>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="shrink-0 border-t border-[var(--border)] bg-[var(--card)] px-5 py-3 sm:px-6 pb-safe">
              <div className="flex items-center justify-end gap-2">
                <Button type="button" variant="outline" onClick={attemptClose}>
                  Cancel
                </Button>
                <Button type="submit" variant="default" className="min-w-[130px]">
                  {editingExpense ? 'Update Expense' : 'Save Expense'}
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

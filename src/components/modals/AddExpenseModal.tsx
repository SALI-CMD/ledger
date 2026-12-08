import { useEffect, useState } from 'react';
import { Plus, Receipt, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input, Label, Select, Textarea } from '@/components/ui/input';
import { useTripLedger } from '@/context/TripLedgerContext';
import { buildEqualSplits, buildPercentageSplits } from '@/lib/calculations';
import { PAYMENT_METHODS } from '@/lib/constants';
import { formatCurrency, formatMajorInput, getCurrencyConfig, toMinorUnits } from '@/lib/currency';
import { fileToDataUrl, nowLocalDateTimeInput } from '@/lib/utils';
import type { Expense, ExpenseSplit, PaymentMethod, PaymentSource, SplitType } from '@/types';

interface AddExpenseModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingExpense?: Expense | null;
}

export function AddExpenseModal({
  open,
  onOpenChange,
  editingExpense,
}: AddExpenseModalProps) {
  const {
    activeTrip,
    tripCategories,
    tripMembers,
    addExpense,
    updateExpense,
    addCategory,
    pushToast,
  } = useTripLedger();

  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [newCategoryName, setNewCategoryName] = useState('');
  const [showNewCat, setShowNewCat] = useState(false);
  const [dateTime, setDateTime] = useState(nowLocalDateTimeInput());
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [paymentSource, setPaymentSource] = useState<PaymentSource>('pooled_fund');
  const [paidByMemberId, setPaidByMemberId] = useState('');
  const [notes, setNotes] = useState('');
  const [receiptUrl, setReceiptUrl] = useState<string | undefined>(undefined);
  const [splitType, setSplitType] = useState<SplitType>('equal_all');
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [customAmounts, setCustomAmounts] = useState<Record<string, string>>({});
  const [customPercentages, setCustomPercentages] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !activeTrip) return;
    setError(null);
    setShowNewCat(false);
    setNewCategoryName('');

    const allIds = tripMembers.map((m) => m.id);
    if (editingExpense) {
      setTitle(editingExpense.title);
      setAmount(formatMajorInput(editingExpense.amountMinor));
      setCategoryId(editingExpense.categoryId);
      setDateTime(editingExpense.dateTime.slice(0, 16));
      setPaymentMethod(editingExpense.paymentMethod);
      setPaymentSource(editingExpense.paymentSource);
      setPaidByMemberId(editingExpense.paidByMemberId ?? tripMembers[0]?.id ?? '');
      setNotes(editingExpense.notes ?? '');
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
      setTitle('');
      setAmount('');
      setCategoryId(tripCategories[0]?.id ?? '');
      setDateTime(nowLocalDateTimeInput());
      setPaymentMethod('UPI');
      setPaymentSource('pooled_fund');
      setPaidByMemberId(tripMembers[0]?.id ?? '');
      setNotes('');
      setReceiptUrl(undefined);
      setSplitType('equal_all');
      setSelectedMemberIds(allIds);
      setCustomAmounts({});
      setCustomPercentages({});
    }
  }, [open, editingExpense, activeTrip, tripCategories, tripMembers]);

  if (!activeTrip) return null;
  const currencyCfg = getCurrencyConfig(activeTrip.currency);

  const handleReceiptChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const url = await fileToDataUrl(file);
      setReceiptUrl(url);
    } catch {
      setError('Failed to process receipt image.');
    }
  };

  const handleAddCustomCategory = () => {
    if (!newCategoryName.trim()) return;
    const cat = addCategory(activeTrip.id, newCategoryName.trim());
    setCategoryId(cat.id);
    setNewCategoryName('');
    setShowNewCat(false);
  };

  const toggleMemberSelected = (memberId: string) => {
    setSelectedMemberIds((prev) =>
      prev.includes(memberId) ? prev.filter((id) => id !== memberId) : [...prev, memberId]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!title.trim()) {
      setError('Enter an expense title.');
      return;
    }
    const amountMinor = toMinorUnits(amount, currencyCfg.decimals);
    if (amountMinor <= 0) {
      setError('Amount must be greater than 0.');
      return;
    }
    if (paymentSource === 'personal' && !paidByMemberId) {
      setError('Select which member paid this expense personally.');
      return;
    }

    const cat = tripCategories.find((c) => c.id === categoryId) ?? tripCategories[0];
    if (!cat) {
      setError('Please select a category.');
      return;
    }

    const expId = editingExpense?.id ?? 'temp';
    let splits: ExpenseSplit[] = [];

    if (splitType === 'equal_all') {
      splits = buildEqualSplits(
        expId,
        amountMinor,
        tripMembers.map((m) => m.id)
      );
    } else if (splitType === 'selected') {
      if (selectedMemberIds.length === 0) {
        setError('Select at least one member to split this expense.');
        return;
      }
      splits = buildEqualSplits(expId, amountMinor, selectedMemberIds);
    } else if (splitType === 'custom_amount') {
      const entries = tripMembers
        .map((m, idx) => ({
          id: `${expId}-split-${idx}`,
          expenseId: expId,
          memberId: m.id,
          amountMinor: toMinorUnits(customAmounts[m.id] || '0', currencyCfg.decimals),
        }))
        .filter((s) => s.amountMinor > 0);
      const sum = entries.reduce((acc, s) => acc + s.amountMinor, 0);
      if (sum !== amountMinor) {
        setError(
          `Custom split total (${formatCurrency(sum, activeTrip.currency)}) must equal ${formatCurrency(amountMinor, activeTrip.currency)}.`
        );
        return;
      }
      splits = entries;
    } else if (splitType === 'custom_percentage') {
      const entries = tripMembers
        .map((m) => ({
          memberId: m.id,
          percentage: parseFloat(customPercentages[m.id] || '0') || 0,
        }))
        .filter((x) => x.percentage > 0);
      const pctSum = entries.reduce((acc, x) => acc + x.percentage, 0);
      if (Math.abs(pctSum - 100) > 0.1) {
        setError(`Custom percentages must add up to 100% (currently ${pctSum.toFixed(1)}%).`);
        return;
      }
      splits = buildPercentageSplits(expId, amountMinor, entries);
    }

    if (editingExpense) {
      updateExpense(editingExpense.id, {
        title: title.trim(),
        amountMinor,
        categoryId: cat.id,
        categoryName: cat.name,
        dateTime,
        paymentMethod,
        paymentSource,
        paidByMemberId: paymentSource === 'personal' ? paidByMemberId : undefined,
        notes: notes.trim() || undefined,
        receiptUrl,
        splitType,
        splits,
      });
      pushToast({ title: 'Expense updated', variant: 'success' });
      onOpenChange(false);
      return;
    }

    const res = addExpense({
      tripId: activeTrip.id,
      title: title.trim(),
      amountMinor,
      categoryId: cat.id,
      categoryName: cat.name,
      dateTime,
      paymentMethod,
      paymentSource,
      paidByMemberId: paymentSource === 'personal' ? paidByMemberId : undefined,
      notes: notes.trim() || undefined,
      receiptUrl,
      splitType,
      splits,
    });
    if (!res.ok) {
      setError(res.error ?? 'Could not save expense.');
      return;
    }
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#DCEFE5] text-[#134E3D]">
              <Receipt className="h-4 w-4" />
            </div>
            <DialogTitle>{editingExpense ? 'Edit Expense' : 'Add Expense'}</DialogTitle>
          </div>
          <DialogDescription>
            Track trip fund spending or personal member payments for reimbursement.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="exp-title">Expense Title</Label>
              <Input
                id="exp-title"
                type="text"
                placeholder="e.g., Tempo Traveller Rental"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </div>
            <div>
              <Label htmlFor="exp-amount">Amount ({currencyCfg.symbol.trim()})</Label>
              <Input
                id="exp-amount"
                type="number"
                step="0.01"
                min="0.01"
                inputMode="decimal"
                placeholder="0"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <Label htmlFor="exp-cat" className="mb-0">
                  Category
                </Label>
                <button
                  type="button"
                  onClick={() => setShowNewCat((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#134E3D] dark:text-[#6EE7B7] cursor-pointer"
                >
                  <Plus className="h-3 w-3" />
                  Custom
                </button>
              </div>
              {showNewCat ? (
                <div className="flex gap-2">
                  <Input
                    placeholder="Category name"
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                  />
                  <Button type="button" size="sm" onClick={handleAddCustomCategory}>
                    Add
                  </Button>
                </div>
              ) : (
                <Select
                  id="exp-cat"
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                >
                  {tripCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              )}
            </div>

            <div>
              <Label htmlFor="exp-dt">Date & Time</Label>
              <Input
                id="exp-dt"
                type="datetime-local"
                value={dateTime}
                onChange={(e) => setDateTime(e.target.value)}
                required
              />
            </div>
          </div>

          {/* Payment Source */}
          <div>
            <Label>Payment Source</Label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPaymentSource('pooled_fund')}
                className={`rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition-smooth cursor-pointer ${
                  paymentSource === 'pooled_fund'
                    ? 'border-[#134E3D] bg-[#DCEFE5]/70 text-[#134E3D] dark:border-[#2D8A6B] dark:bg-[#193229] dark:text-[#BCE3D1]'
                    : 'border-[var(--border)] text-[var(--muted-foreground)]'
                }`}
              >
                <p className="font-bold">Collected Trip Fund</p>
                <p className="text-[11px] opacity-80">Deducts from pool balance</p>
              </button>
              <button
                type="button"
                onClick={() => setPaymentSource('personal')}
                className={`rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition-smooth cursor-pointer ${
                  paymentSource === 'personal'
                    ? 'border-[#134E3D] bg-[#DCEFE5]/70 text-[#134E3D] dark:border-[#2D8A6B] dark:bg-[#193229] dark:text-[#BCE3D1]'
                    : 'border-[var(--border)] text-[var(--muted-foreground)]'
                }`}
              >
                <p className="font-bold">Paid Personally</p>
                <p className="text-[11px] opacity-80">Tracked for reimbursement</p>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="exp-method">Payment Method</Label>
              <Select
                id="exp-method"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
              >
                {PAYMENT_METHODS.map((pm) => (
                  <option key={pm} value={pm}>
                    {pm}
                  </option>
                ))}
              </Select>
            </div>

            {paymentSource === 'personal' && (
              <div>
                <Label htmlFor="exp-paidby">Paid By Member</Label>
                <Select
                  id="exp-paidby"
                  value={paidByMemberId}
                  onChange={(e) => setPaidByMemberId(e.target.value)}
                >
                  {tripMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.fullName}
                    </option>
                  ))}
                </Select>
              </div>
            )}
          </div>

          {/* Split Method */}
          {tripMembers.length > 0 && (
            <div className="space-y-2.5 rounded-2xl border border-[var(--border)] p-3.5">
              <Label className="mb-0">Split Between</Label>
              <Select
                value={splitType}
                onChange={(e) => setSplitType(e.target.value as SplitType)}
              >
                <option value="equal_all">Equal split among all ({tripMembers.length} members)</option>
                <option value="selected">Split equally between selected members</option>
                <option value="custom_amount">Custom amount per member</option>
                <option value="custom_percentage">Custom percentage per member</option>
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
                        className={`rounded-full px-3 py-1 text-xs font-semibold transition-smooth cursor-pointer ${
                          active
                            ? 'bg-[#134E3D] text-white dark:bg-[#2D8A6B]'
                            : 'bg-[var(--muted)] text-[var(--muted-foreground)]'
                        }`}
                      >
                        {m.fullName}
                      </button>
                    );
                  })}
                </div>
              )}

              {splitType === 'custom_amount' && (
                <div className="max-h-44 overflow-y-auto space-y-2 pt-1">
                  {tripMembers.map((m) => (
                    <div key={m.id} className="flex items-center justify-between gap-3">
                      <span className="text-xs font-medium truncate">{m.fullName}</span>
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="0"
                        className="w-28 min-h-[36px] text-right"
                        value={customAmounts[m.id] ?? ''}
                        onChange={(e) =>
                          setCustomAmounts((prev) => ({ ...prev, [m.id]: e.target.value }))
                        }
                      />
                    </div>
                  ))}
                </div>
              )}

              {splitType === 'custom_percentage' && (
                <div className="max-h-44 overflow-y-auto space-y-2 pt-1">
                  {tripMembers.map((m) => (
                    <div key={m.id} className="flex items-center justify-between gap-3">
                      <span className="text-xs font-medium truncate">{m.fullName}</span>
                      <div className="flex items-center gap-1">
                        <Input
                          type="number"
                          step="0.1"
                          min="0"
                          max="100"
                          placeholder="0"
                          className="w-24 min-h-[36px] text-right"
                          value={customPercentages[m.id] ?? ''}
                          onChange={(e) =>
                            setCustomPercentages((prev) => ({
                              ...prev,
                              [m.id]: e.target.value,
                            }))
                          }
                        />
                        <span className="text-xs text-[var(--muted-foreground)]">%</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div>
            <Label htmlFor="exp-notes">Notes (Optional)</Label>
            <Textarea
              id="exp-notes"
              placeholder="Location, bill number, or remarks..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <div>
            <Label>Receipt / Bill Image (Optional)</Label>
            <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border)] px-4 py-3 text-xs font-semibold text-[var(--muted-foreground)] hover:bg-[var(--muted)] cursor-pointer transition-smooth">
              <Upload className="h-4 w-4" />
              {receiptUrl ? 'Replace Receipt Image' : 'Attach Receipt or Bill'}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => void handleReceiptChange(e)}
              />
            </label>
            {receiptUrl && (
              <div className="mt-2 flex items-center gap-3">
                <img
                  src={receiptUrl}
                  alt="Receipt"
                  className="h-14 w-14 rounded-lg object-cover border border-[var(--border)]"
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

          <Button type="submit" className="w-full" size="lg">
            {editingExpense ? 'Update Expense' : 'Save Expense'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

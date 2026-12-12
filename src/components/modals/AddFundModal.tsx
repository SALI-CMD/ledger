import { useEffect, useState } from 'react';
import { Upload, Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input, Label, Select, Textarea } from '@/components/ui/input';
import { useTripLedger } from '@/context/TripLedgerContext';
import { PAYMENT_METHODS } from '@/lib/constants';
import { formatMajorInput, getCurrencyConfig, toMinorUnits } from '@/lib/currency';
import { fileToDataUrl, todayIsoDate } from '@/lib/utils';
import type { Contribution, PaymentMethod } from '@/types';

interface AddFundModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingContribution?: Contribution | null;
  defaultMemberId?: string;
}

export function AddFundModal({
  open,
  onOpenChange,
  editingContribution,
  defaultMemberId,
}: AddFundModalProps) {
  const {
    activeTrip,
    tripMembers,
    addContribution,
    updateContribution,
    pushToast,
  } = useTripLedger();

  const [memberId, setMemberId] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(todayIsoDate());
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [transactionRef, setTransactionRef] = useState('');
  const [notes, setNotes] = useState('');
  const [screenshotUrl, setScreenshotUrl] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingContribution) {
      setMemberId(editingContribution.memberId);
      setAmount(formatMajorInput(editingContribution.amountMinor));
      setPaymentDate(editingContribution.paymentDate);
      setPaymentMethod(editingContribution.paymentMethod);
      setTransactionRef(editingContribution.transactionRef ?? '');
      setNotes(editingContribution.notes ?? '');
      setScreenshotUrl(editingContribution.screenshotUrl);
    } else {
      const mId = defaultMemberId || tripMembers[0]?.id || '';
      setMemberId(mId);
      const selected = tripMembers.find((m) => m.id === mId);
      setAmount(
        selected?.expectedContributionMinor
          ? formatMajorInput(selected.expectedContributionMinor)
          : ''
      );
      setPaymentDate(todayIsoDate());
      setPaymentMethod('UPI');
      setTransactionRef('');
      setNotes('');
      setScreenshotUrl(undefined);
    }
  }, [open, editingContribution, defaultMemberId, tripMembers]);

  if (!activeTrip) return null;
  const currencyCfg = getCurrencyConfig(activeTrip.currency);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const url = await fileToDataUrl(file);
      setScreenshotUrl(url);
    } catch {
      setError('Could not load screenshot image.');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!memberId) {
      setError('Please select a member.');
      return;
    }
    const amountMinor = toMinorUnits(amount, currencyCfg.decimals);
    if (amountMinor <= 0) {
      setError('Amount received must be greater than 0.');
      return;
    }

    if (editingContribution) {
      updateContribution(editingContribution.id, {
        memberId,
        amountMinor,
        paymentDate,
        paymentMethod,
        transactionRef: transactionRef.trim() || undefined,
        notes: notes.trim() || undefined,
        screenshotUrl,
      });
      pushToast({ title: 'Contribution updated', variant: 'success' });
      onOpenChange(false);
      return;
    }

    const res = addContribution({
      tripId: activeTrip.id,
      memberId,
      amountMinor,
      paymentDate,
      paymentMethod,
      transactionRef: transactionRef.trim() || undefined,
      notes: notes.trim() || undefined,
      screenshotUrl,
    });
    if (!res.ok) {
      setError(res.error ?? 'Failed to record contribution.');
      return;
    }
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#DCEFE5] text-[#134E3D]">
              <Wallet className="h-4 w-4" />
            </div>
            <DialogTitle>
              {editingContribution ? 'Edit Contribution' : 'Record Contribution'}
            </DialogTitle>
          </div>
          <DialogDescription>
            Record a full or partial contribution into {activeTrip.name}.
          </DialogDescription>
        </DialogHeader>

        {tripMembers.length === 0 ? (
          <div className="rounded-xl bg-[var(--muted)] p-4 text-sm text-[var(--muted-foreground)]">
            Add at least one member before recording contributions.
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:bg-red-950/40 dark:text-red-300">
                {error}
              </div>
            )}

            <div>
              <Label htmlFor="fund-member">Select Member</Label>
              <Select
                id="fund-member"
                value={memberId}
                onChange={(e) => setMemberId(e.target.value)}
              >
                {tripMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.fullName}
                  </option>
                ))}
              </Select>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="fund-amount">
                  Amount Received ({currencyCfg.symbol.trim()})
                </Label>
                <Input
                  id="fund-amount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  required
                />
              </div>
              <div>
                <Label htmlFor="fund-date">Payment Date</Label>
                <Input
                  id="fund-date"
                  type="date"
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="fund-method">Payment Method</Label>
                <Select
                  id="fund-method"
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
              <div>
                <Label htmlFor="fund-ref">Transaction Reference (Optional)</Label>
                <Input
                  id="fund-ref"
                  type="text"
                  placeholder="UPI / UTR / Ref #"
                  value={transactionRef}
                  onChange={(e) => setTransactionRef(e.target.value)}
                />
              </div>
            </div>

            <div>
              <Label htmlFor="fund-notes">Notes (Optional)</Label>
              <Textarea
                id="fund-notes"
                placeholder="Installment 1, cash handed in person, etc."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            <div>
              <Label>Payment Screenshot (Optional)</Label>
              <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border)] px-4 py-3 text-xs font-semibold text-[var(--muted-foreground)] hover:bg-[var(--muted)] cursor-pointer transition-smooth">
                <Upload className="h-4 w-4" />
                {screenshotUrl ? 'Replace Screenshot' : 'Upload Payment Screenshot'}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => void handleFileChange(e)}
                />
              </label>
              {screenshotUrl && (
                <div className="mt-2 flex items-center gap-3">
                  <img
                    src={screenshotUrl}
                    alt="Payment screenshot"
                    className="h-14 w-14 rounded-lg object-cover border border-[var(--border)]"
                  />
                  <button
                    type="button"
                    onClick={() => setScreenshotUrl(undefined)}
                    className="text-xs font-semibold text-red-600 hover:underline cursor-pointer"
                  >
                    Remove image
                  </button>
                </div>
              )}
            </div>

            <Button type="submit" className="w-full" size="lg">
              {editingContribution ? 'Save Changes' : 'Record Contribution'}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

import { useEffect, useState } from 'react';
import { Zap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input, Label, Select } from '@/components/ui/input';
import { useTripLedger } from '@/context/TripLedgerContext';
import { buildEqualSplits } from '@/lib/calculations';
import { getCurrencyConfig, toMinorUnits } from '@/lib/currency';
import { nowLocalDateTimeInput } from '@/lib/utils';

interface QuickExpenseModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function QuickExpenseModal({ open, onOpenChange }: QuickExpenseModalProps) {
  const { activeTrip, tripCategories, tripMembers, addExpense } = useTripLedger();
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setAmount('');
      setTitle('');
      setError(null);
      setCategoryId(tripCategories[2]?.id || tripCategories[0]?.id || '');
    }
  }, [open, tripCategories]);

  if (!activeTrip) return null;
  const currencyCfg = getCurrencyConfig(activeTrip.currency);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const amountMinor = toMinorUnits(amount, currencyCfg.decimals);
    if (amountMinor <= 0) {
      setError('Enter an amount greater than 0.');
      return;
    }
    const cat = tripCategories.find((c) => c.id === categoryId) ?? tripCategories[0];
    if (!cat) {
      setError('Please create a category first.');
      return;
    }

    const res = addExpense({
      tripId: activeTrip.id,
      title: title.trim() || `${cat.name} expense`,
      amountMinor,
      categoryId: cat.id,
      categoryName: cat.name,
      dateTime: nowLocalDateTimeInput(),
      paymentMethod: 'UPI',
      paymentSource: 'pooled_fund',
      splitType: 'equal_all',
      splits: buildEqualSplits(
        'temp',
        amountMinor,
        tripMembers.map((m) => m.id)
      ),
    });

    if (!res.ok) {
      setError(res.error ?? 'Could not save expense.');
      return;
    }
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#DCEFE5] text-[#134E3D]">
              <Zap className="h-4 w-4" />
            </div>
            <DialogTitle>Quick Expense</DialogTitle>
          </div>
          <DialogDescription>
            Records immediately from Trip Fund for today, split equally across all members.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSave} className="space-y-4">
          {error && (
            <div className="rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </div>
          )}

          <div>
            <Label htmlFor="quick-amount">Amount ({currencyCfg.symbol.trim()})</Label>
            <Input
              id="quick-amount"
              type="number"
              step="0.01"
              min="0.01"
              inputMode="decimal"
              placeholder="0"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="text-xl font-bold h-12"
              autoFocus
              required
            />
          </div>

          <div>
            <Label htmlFor="quick-cat">Category</Label>
            <Select
              id="quick-cat"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
            >
              {tripCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <Label htmlFor="quick-desc">Short Description</Label>
            <Input
              id="quick-desc"
              type="text"
              placeholder="e.g., Highway tea & snacks"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </div>

          <Button type="submit" className="w-full" size="lg">
            Save Expense
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

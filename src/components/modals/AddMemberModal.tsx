import { useEffect, useRef, useState } from 'react';
import { UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input, Label } from '@/components/ui/input';
import { useTripLedger } from '@/context/TripLedgerContext';
import { getCurrencyConfig, toMinorUnits } from '@/lib/currency';
import { cn } from '@/lib/utils';
import type { Member, MemberPayMode } from '@/types';

interface AddMemberModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingMember?: Member | null;
}

export function AddMemberModal({
  open,
  onOpenChange,
  editingMember,
}: AddMemberModalProps) {
  const { activeTrip, addMember, updateMember, pushToast } = useTripLedger();

  const [name, setName] = useState('');
  const [fundDigits, setFundDigits] = useState('');
  const [payMode, setPayMode] = useState<MemberPayMode>('cash');
  const [nameError, setNameError] = useState<string | null>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open || !activeTrip) return;
    setNameError(null);

    if (editingMember) {
      const currencyCfg = getCurrencyConfig(activeTrip.currency);
      const minor = typeof editingMember.fundMinor === 'number' ? editingMember.fundMinor : 0;
      const major = Math.round(minor / Math.pow(10, currencyCfg.decimals));
      setName(editingMember.fullName);
      setFundDigits(major > 0 ? String(major) : '');
      setPayMode(editingMember.payMode ?? 'cash');
    } else {
      setName('');
      setFundDigits('');
      setPayMode('cash');
    }

    const timer = requestAnimationFrame(() => {
      nameInputRef.current?.focus();
    });
    return () => cancelAnimationFrame(timer);
  }, [open, editingMember, activeTrip]);

  if (!activeTrip) return null;
  const currencyCfg = getCurrencyConfig(activeTrip.currency);
  const symbol = currencyCfg.symbol.trim();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setNameError('Enter a name');
      nameInputRef.current?.focus();
      return;
    }

    const fundMinor = fundDigits ? toMinorUnits(fundDigits, currencyCfg.decimals) : 0;

    if (editingMember) {
      updateMember(editingMember.id, {
        fullName: trimmedName,
        fundMinor,
        payMode,
      });
      pushToast({ title: 'Member updated', variant: 'success' });
    } else {
      addMember(activeTrip.id, {
        fullName: trimmedName,
        expectedContributionMinor: 0,
        fundMinor,
        payMode,
      });
      pushToast({ title: `Added ${trimmedName}`, variant: 'success' });
    }
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          nameInputRef.current?.focus();
        }}
      >
        <DialogHeader>
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F3F3F3] text-[#111111] dark:bg-[#292929] dark:text-white">
              <UserPlus className="h-4 w-4" />
            </div>
            <DialogTitle>{editingMember ? 'Edit member' : 'Add member'}</DialogTitle>
          </div>
        </DialogHeader>

        <form noValidate onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label htmlFor="mem-name">Name</Label>
            <Input
              ref={nameInputRef}
              id="mem-name"
              type="text"
              autoFocus
              placeholder="e.g., Priya Menon"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (nameError) setNameError(null);
              }}
              aria-invalid={Boolean(nameError)}
              className={nameError ? 'border-red-500 focus-visible:ring-red-500' : undefined}
            />
            {nameError && (
              <p role="alert" className="mt-1.5 text-xs font-semibold text-red-600 dark:text-red-400">
                {nameError}
              </p>
            )}
          </div>

          <div>
            <Label htmlFor="mem-fund">Fund ({symbol})</Label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-[var(--muted-foreground)]">
                {symbol}
              </span>
              <Input
                id="mem-fund"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                placeholder="0"
                value={fundDigits}
                onChange={(e) => setFundDigits(e.target.value.replace(/\D/g, ''))}
                className="pl-8 tabular-nums"
              />
            </div>
          </div>

          <div>
            <Label>Paid by</Label>
            <div className="grid grid-cols-2 gap-2.5">
              {(['cash', 'gpay'] as const).map((mode) => {
                const selected = payMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setPayMode(mode)}
                    aria-pressed={selected}
                    className={cn(
                      'min-h-[44px] rounded-xl border px-4 py-2 text-sm font-semibold transition-smooth cursor-pointer',
                      selected
                        ? 'border-[#111111] bg-[#111111] text-white dark:border-white dark:bg-white dark:text-[#111111]'
                        : 'border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] hover:bg-[var(--muted)]'
                    )}
                  >
                    {mode === 'cash' ? 'Cash' : 'GPay'}
                  </button>
                );
              })}
            </div>
          </div>

          <Button type="submit" className="w-full min-h-[48px]" size="lg">
            {editingMember ? 'Save member' : 'Add member'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

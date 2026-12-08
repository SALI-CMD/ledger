import { Receipt, UserPlus, Wallet, Zap } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useTripLedger } from '@/context/TripLedgerContext';

interface QuickActionsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAddFund: () => void;
  onAddExpense: () => void;
  onQuickExpense: () => void;
  onAddMember: () => void;
}

export function QuickActionsModal({
  open,
  onOpenChange,
  onAddFund,
  onAddExpense,
  onQuickExpense,
  onAddMember,
}: QuickActionsModalProps) {
  const { activeTrip } = useTripLedger();
  const disabled = !activeTrip || activeTrip.readOnly;

  const actions = [
    {
      label: 'Quick Expense',
      desc: 'Record from Trip Fund in seconds',
      icon: Zap,
      onClick: onQuickExpense,
      disabled,
    },
    {
      label: 'Full Expense',
      desc: 'Receipts, personal pay & custom splits',
      icon: Receipt,
      onClick: onAddExpense,
      disabled,
    },
    {
      label: 'Add Fund',
      desc: 'Collect member payment or installment',
      icon: Wallet,
      onClick: onAddFund,
      disabled,
    },
    {
      label: 'Add Member',
      desc: 'Single, bulk list, or CSV import',
      icon: UserPlus,
      onClick: onAddMember,
      disabled,
    },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Quick Actions</DialogTitle>
          <DialogDescription>
            {activeTrip?.readOnly
              ? 'This completed trip is read-only. Reopen it in Trips to add records.'
              : `Add a record to ${activeTrip?.name ?? 'your trip'}`}
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-3">
          {actions.map((a) => {
            const Icon = a.icon;
            return (
              <button
                key={a.label}
                type="button"
                disabled={a.disabled}
                onClick={() => {
                  onOpenChange(false);
                  a.onClick();
                }}
                className="flex flex-col items-start gap-2 rounded-2xl border border-[var(--border)] bg-[var(--background)] p-4 text-left hover:border-[#134E3D] hover:bg-[#DCEFE5]/30 disabled:opacity-40 transition-smooth cursor-pointer"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#DCEFE5] text-[#134E3D] dark:bg-[#193229] dark:text-[#BCE3D1]">
                  <Icon className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-bold">{a.label}</p>
                  <p className="text-[11px] text-[var(--muted-foreground)] leading-snug mt-0.5">
                    {a.desc}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}

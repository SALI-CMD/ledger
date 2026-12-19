import { Receipt, UserPlus, Wallet } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useTripLedger } from '@/context/TripLedgerContext';

interface QuickActionsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenContributions: () => void;
  onAddExpense: () => void;
  onAddMember: () => void;
}

export function QuickActionsModal({
  open,
  onOpenChange,
  onOpenContributions,
  onAddExpense,
  onAddMember,
}: QuickActionsModalProps) {
  const { activeTrip, isActiveTripAdmin } = useTripLedger();
  const disabled = !activeTrip || activeTrip.readOnly;

  const actions = [
    {
      label: 'Add Expense',
      desc: 'Record trip spending, receipts, or personal pay',
      icon: Receipt,
      onClick: onAddExpense,
      disabled,
      primary: true,
    },
    {
      label: isActiveTripAdmin ? 'Contributions' : 'Members & Contributions',
      desc: isActiveTripAdmin
        ? 'Edit how much each member put into the fund'
        : 'View member fund contributions and roles',
      icon: Wallet,
      onClick: onOpenContributions,
      disabled: !activeTrip,
      primary: false,
    },
    {
      label: 'Add Member',
      desc: isActiveTripAdmin
        ? 'Add a trip member and starting fund'
        : 'Only the trip admin can add members',
      icon: UserPlus,
      onClick: onAddMember,
      disabled: disabled || !isActiveTripAdmin,
      primary: false,
    },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Quick Add</DialogTitle>
          <DialogDescription>
            {activeTrip?.readOnly
              ? 'This completed trip is read-only. Reopen it in Trips to add records.'
              : `Choose what to add to ${activeTrip?.name ?? 'your trip'}.`}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2.5">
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
                className={`w-full min-h-[56px] flex items-center gap-3.5 rounded-2xl border p-3.5 text-left transition-smooth disabled:opacity-40 cursor-pointer ${
                  a.primary
                    ? 'border-[#111111] bg-[#F3F3F3] hover:bg-[#EAEAEA] dark:border-white dark:bg-[#222222]'
                    : 'border-[var(--border)] bg-[var(--background)] hover:border-[#111111]'
                }`}
              >
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
                    a.primary
                      ? 'bg-[#111111] text-white dark:bg-white dark:text-[#111111]'
                      : 'bg-[#F3F3F3] text-[#111111] dark:bg-[#292929] dark:text-white'
                  }`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold">{a.label}</p>
                  <p className="text-xs text-[var(--muted-foreground)] leading-snug mt-0.5">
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

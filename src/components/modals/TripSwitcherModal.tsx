import { Briefcase, Check, MapPin, Plus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useTripLedger } from '@/context/TripLedgerContext';
import { formatShortDate } from '@/lib/utils';

interface TripSwitcherModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreateTrip: () => void;
  onManageTrips: () => void;
}

export function TripSwitcherModal({
  open,
  onOpenChange,
  onCreateTrip,
  onManageTrips,
}: TripSwitcherModalProps) {
  const { trips, activeTrip, setActiveTripId } = useTripLedger();
  const visibleTrips = trips.filter((t) => !t.archived);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Switch Trip</DialogTitle>
          <DialogDescription>
            Choose an active trip, create a new trip, or manage archived trips.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2.5 max-h-80 overflow-y-auto">
          {visibleTrips.length === 0 ? (
            <p className="text-sm text-[var(--muted-foreground)] py-4 text-center">
              No active trips yet.
            </p>
          ) : (
            visibleTrips.map((t) => {
              const isSelected = activeTrip?.id === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setActiveTripId(t.id);
                    onOpenChange(false);
                  }}
                  className={`w-full min-h-[44px] flex items-center justify-between gap-3 rounded-2xl border p-3.5 text-left transition-smooth cursor-pointer ${
                    isSelected
                      ? 'border-[#134E3D] bg-[#DCEFE5]/40 dark:border-[#2D8A6B] dark:bg-[#193229]/60'
                      : 'border-[var(--border)] hover:bg-[var(--muted)]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="font-display text-sm font-bold truncate">{t.name}</p>
                      <Badge variant={t.status === 'completed' ? 'neutral' : 'default'}>
                        {t.status}
                      </Badge>
                    </div>
                    <p className="mt-1 flex items-center gap-1 text-xs text-[var(--muted-foreground)] truncate">
                      <MapPin className="h-3 w-3 shrink-0" />
                      {t.destination} · {formatShortDate(t.startDate)}
                    </p>
                  </div>
                  {isSelected && (
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#134E3D] text-white">
                      <Check className="h-4 w-4" />
                    </div>
                  )}
                </button>
              );
            })
          )}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <Button
            variant="outline"
            onClick={() => {
              onOpenChange(false);
              onManageTrips();
            }}
          >
            <Briefcase className="h-4 w-4" />
            All trips
          </Button>
          <Button
            onClick={() => {
              onOpenChange(false);
              onCreateTrip();
            }}
          >
            <Plus className="h-4 w-4" />
            New trip
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

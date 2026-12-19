import { Briefcase, Check, Link2, MapPin, Plus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useTripLedger } from '@/context/TripLedgerContext';
import { formatShortDate } from '@/lib/utils';

interface TripSwitcherModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreateTrip: () => void;
  onJoinTrip: () => void;
  onManageTrips: () => void;
}

export function TripSwitcherModal({
  open,
  onOpenChange,
  onCreateTrip,
  onJoinTrip,
  onManageTrips,
}: TripSwitcherModalProps) {
  const { trips, activeTrip, setActiveTripId, getRoleForTrip } = useTripLedger();
  const visibleTrips = trips.filter((t) => !t.archived);
  const myTrips = visibleTrips.filter((t) => getRoleForTrip(t.id) === 'admin');
  const joinedTrips = visibleTrips.filter((t) => getRoleForTrip(t.id) === 'member');

  const renderTripRow = (t: (typeof visibleTrips)[number]) => {
    const isSelected = activeTrip?.id === t.id;
    const role = getRoleForTrip(t.id);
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
            ? 'border-[#111111] bg-[#F3F3F3] dark:border-white dark:bg-[#222222]'
            : 'border-[var(--border)] hover:bg-[var(--muted)]'
        }`}
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="font-display text-sm font-bold truncate">{t.name}</p>
            <Badge variant={role === 'admin' ? 'emerald' : 'info'}>
              {role === 'admin' ? 'Admin' : 'Member'}
            </Badge>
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
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#111111] text-white dark:bg-white dark:text-[#111111]">
            <Check className="h-4 w-4" />
          </div>
        )}
      </button>
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Switch Trip</DialogTitle>
          <DialogDescription>
            Switch between your own trips and shared trips you have joined.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 max-h-80 overflow-y-auto">
          {visibleTrips.length === 0 ? (
            <p className="text-sm text-[var(--muted-foreground)] py-4 text-center">
              No active trips yet.
            </p>
          ) : (
            <>
              {myTrips.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted-foreground)] px-1">
                    My Trips ({myTrips.length})
                  </p>
                  {myTrips.map(renderTripRow)}
                </div>
              )}
              {joinedTrips.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted-foreground)] px-1">
                    Joined Trips ({joinedTrips.length})
                  </p>
                  {joinedTrips.map(renderTripRow)}
                </div>
              )}
            </>
          )}
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              onOpenChange(false);
              onManageTrips();
            }}
          >
            <Briefcase className="h-4 w-4" />
            All trips
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              onOpenChange(false);
              onJoinTrip();
            }}
          >
            <Link2 className="h-4 w-4" />
            Join Trip
          </Button>
          <Button
            size="sm"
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

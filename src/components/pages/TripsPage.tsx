import { useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Calendar,
  CheckCircle2,
  Copy,
  Edit3,
  Link2,
  Lock,
  MapPin,
  Plus,
  RotateCcw,
  Share2,
  Trash2,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useTripLedger } from '@/context/TripLedgerContext';
import { formatCurrency } from '@/lib/currency';
import { formatShortDate } from '@/lib/utils';
import type { Trip } from '@/types';

interface TripsPageProps {
  onCreateTrip: () => void;
  onEditTrip: (trip: Trip) => void;
  onJoinTrip: () => void;
  onShareTrip: (trip: Trip) => void;
}

export function TripsPage({
  onCreateTrip,
  onEditTrip,
  onJoinTrip,
  onShareTrip,
}: TripsPageProps) {
  const {
    trips,
    activeTrip,
    getRoleForTrip,
    setActiveTripId,
    updateTrip,
    duplicateTrip,
    deleteTrip,
    setTripStatus,
  } = useTripLedger();

  const [showArchived, setShowArchived] = useState(false);
  const [confirmDeleteTrip, setConfirmDeleteTrip] = useState<Trip | null>(null);

  const visibleTrips = trips.filter((t) => (showArchived ? t.archived : !t.archived));
  const myTrips = visibleTrips.filter((t) => getRoleForTrip(t.id) === 'admin');
  const joinedTrips = visibleTrips.filter((t) => getRoleForTrip(t.id) === 'member');

  const renderTripCard = (trip: Trip) => {
    const isSelected = activeTrip?.id === trip.id;
    const role = getRoleForTrip(trip.id);
    const isAdmin = role === 'admin';

    return (
      <Card
        key={trip.id}
        className={
          isSelected
            ? 'border-[#111111] ring-1 ring-[#111111]/20 dark:border-white dark:ring-white/20'
            : ''
        }
      >
        {trip.coverImage && (
          <img
            src={trip.coverImage}
            alt={trip.name}
            className="h-36 w-full rounded-t-2xl object-cover"
          />
        )}
        <CardContent className="p-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display text-lg font-bold truncate">
                  {trip.name}
                </h3>
                {isSelected && <Badge variant="emerald">Active</Badge>}
                <Badge variant={isAdmin ? 'emerald' : 'info'}>
                  {isAdmin ? 'Admin' : 'Member'}
                </Badge>
                <Badge
                  variant={
                    trip.status === 'completed'
                      ? 'neutral'
                      : trip.status === 'ongoing'
                        ? 'default'
                        : 'info'
                  }
                >
                  {trip.status}
                </Badge>
                {trip.readOnly && (
                  <Badge variant="warning">
                    <Lock className="h-3 w-3" />
                    Read-only
                  </Badge>
                )}
              </div>
              <p className="mt-1 flex items-center gap-1.5 text-xs text-[var(--muted-foreground)]">
                <MapPin className="h-3.5 w-3.5 shrink-0" />
                {trip.destination}
              </p>
              <p className="mt-0.5 flex items-center gap-1.5 text-xs text-[var(--muted-foreground)]">
                <Calendar className="h-3.5 w-3.5 shrink-0" />
                {formatShortDate(trip.startDate)} – {formatShortDate(trip.endDate)}
              </p>
            </div>
          </div>

          {trip.description && (
            <p className="text-xs text-[var(--muted-foreground)] line-clamp-2">
              {trip.description}
            </p>
          )}

          <div className="grid grid-cols-2 gap-2 rounded-xl bg-[var(--muted)]/70 p-3 text-xs">
            <div>
              <span className="text-[var(--muted-foreground)]">Budget</span>
              <p className="font-bold tabular-nums mt-0.5">
                {formatCurrency(trip.estimatedBudgetMinor, trip.currency)}
              </p>
            </div>
            <div>
              <span className="text-[var(--muted-foreground)]">Per Member</span>
              <p className="font-bold tabular-nums mt-0.5">
                {formatCurrency(trip.expectedContributionMinor, trip.currency)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {!isSelected && !trip.archived && (
              <Button size="sm" onClick={() => setActiveTripId(trip.id)}>
                Open Trip
              </Button>
            )}
            {isAdmin && !trip.archived && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => onShareTrip(trip)}
              >
                <Share2 className="h-3.5 w-3.5" />
                Share
              </Button>
            )}
            {isAdmin && (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => onEditTrip(trip)}
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => duplicateTrip(trip.id)}
                >
                  <Copy className="h-3.5 w-3.5" />
                  Duplicate
                </Button>
                {!trip.readOnly ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setTripStatus(trip.id, 'completed')}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Close Trip
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setTripStatus(trip.id, 'ongoing')}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reopen Trip
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    updateTrip(trip.id, { archived: !trip.archived })
                  }
                >
                  {trip.archived ? (
                    <>
                      <ArchiveRestore className="h-3.5 w-3.5" />
                      Unarchive
                    </>
                  ) : (
                    <>
                      <Archive className="h-3.5 w-3.5" />
                      Archive
                    </>
                  )}
                </Button>
                <Button
                  size="sm"
                  variant="destructiveOutline"
                  onClick={() => setConfirmDeleteTrip(trip)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </Button>
              </>
            )}
          </div>
        </CardContent>
      </Card>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight">Trips</h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            Manage trips you created or joined via shared invite links.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowArchived((v) => !v)}
          >
            {showArchived ? 'Active Trips' : 'Archived Trips'}
          </Button>
          <Button variant="secondary" size="sm" onClick={onJoinTrip}>
            <Link2 className="h-4 w-4" />
            Join Trip
          </Button>
          <Button onClick={onCreateTrip}>
            <Plus className="h-4 w-4" />
            New Trip
          </Button>
        </div>
      </div>

      {visibleTrips.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center space-y-3">
            <p className="font-display text-lg font-bold">
              {showArchived ? 'No archived trips' : 'No active trips yet'}
            </p>
            <p className="text-sm text-[var(--muted-foreground)]">
              {showArchived
                ? 'Trips you archive will appear here.'
                : 'Create your own trip or join one with a shared invitation link or code.'}
            </p>
            {!showArchived && (
              <div className="flex flex-wrap justify-center gap-2 pt-2">
                <Button onClick={onCreateTrip}>
                  <Plus className="h-4 w-4" />
                  Create Trip
                </Button>
                <Button variant="outline" onClick={onJoinTrip}>
                  <Link2 className="h-4 w-4" />
                  Join Shared Trip
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          {myTrips.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--muted-foreground)]">
                  My Trips ({myTrips.length})
                </h2>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {myTrips.map(renderTripCard)}
              </div>
            </div>
          )}

          {joinedTrips.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--muted-foreground)]">
                  Joined Trips ({joinedTrips.length})
                </h2>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {joinedTrips.map(renderTripCard)}
              </div>
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDeleteTrip)}
        onOpenChange={(o) => !o && setConfirmDeleteTrip(null)}
        title="Delete Trip?"
        description={`This will permanently remove "${confirmDeleteTrip?.name}" along with all its members, contributions, and expenses.`}
        confirmLabel="Delete Trip"
        onConfirm={() => {
          if (confirmDeleteTrip) deleteTrip(confirmDeleteTrip.id);
        }}
      />
    </div>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Link2, RefreshCw, ShieldAlert, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useTripLedger } from '@/context/TripLedgerContext';
import { buildTripInviteUrl } from '@/lib/utils';
import type { Trip } from '@/types';

interface ShareTripModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trip: Trip | null;
}

export function ShareTripModal({ open, onOpenChange, trip }: ShareTripModalProps) {
  const {
    tripInvitations,
    getRoleForTrip,
    createOrGetTripInvitation,
    regenerateTripInvitation,
    revokeTripInvitation,
    pushToast,
  } = useTripLedger();

  const [copied, setCopied] = useState(false);

  const isAdmin = trip ? getRoleForTrip(trip.id) === 'admin' : false;

  const activeInvitation = useMemo(() => {
    if (!trip) return null;
    return (
      tripInvitations.find((inv) => inv.tripId === trip.id && inv.isActive) ?? null
    );
  }, [trip, tripInvitations]);

  useEffect(() => {
    if (!open || !trip || !isAdmin || activeInvitation) return;
    createOrGetTripInvitation(trip.id);
  }, [open, trip, isAdmin, activeInvitation, createOrGetTripInvitation]);

  const inviteUrl = useMemo(() => {
    if (!activeInvitation) return '';
    return buildTripInviteUrl(activeInvitation.inviteToken);
  }, [activeInvitation]);

  const handleCopyLink = async () => {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      pushToast({ title: 'Invitation link copied', variant: 'success' });
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      pushToast({
        title: 'Unable to copy automatically',
        description: 'Select the link and copy it manually.',
        variant: 'default',
      });
    }
  };

  if (!trip) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Share {trip.name}</DialogTitle>
        </DialogHeader>

        {!isAdmin ? (
          <div className="rounded-xl border border-[var(--border)] bg-[var(--muted)]/50 p-3.5 text-xs text-[var(--muted-foreground)] flex items-center gap-2.5">
            <ShieldAlert className="h-4 w-4 shrink-0 text-[#134E3D] dark:text-[#6EE7B7]" />
            <span>Only the trip admin can manage invitation links.</span>
          </div>
        ) : !activeInvitation ? (
          <Button
            type="button"
            onClick={() => createOrGetTripInvitation(trip.id)}
            className="w-full"
          >
            <Link2 className="h-4 w-4" />
            Generate Invitation Link
          </Button>
        ) : (
          <div className="space-y-3">
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--muted)]/40 px-3.5 py-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)] mb-1">
                Invitation Link
              </p>
              <p className="text-xs sm:text-sm font-mono break-all text-[var(--foreground)] select-all">
                {inviteUrl}
              </p>
            </div>

            <Button
              type="button"
              size="lg"
              className="w-full rounded-2xl"
              onClick={() => void handleCopyLink()}
            >
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? 'Copied Link' : 'Copy Link'}
            </Button>

            <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--border)]">
              <button
                type="button"
                onClick={() => regenerateTripInvitation(trip.id)}
                className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Reset Link
              </button>
              <button
                type="button"
                onClick={() => revokeTripInvitation(activeInvitation.id)}
                className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-medium text-red-600 hover:underline cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Revoke Link
              </button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

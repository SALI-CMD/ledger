import { useEffect, useState } from 'react';
import { Calendar, Loader2, Users, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input, Label } from '@/components/ui/input';
import { useTripLedger } from '@/context/TripLedgerContext';
import { extractInviteTokenOrCode, formatShortDate } from '@/lib/utils';
import type { InvitationPreview } from '@/types';

interface JoinTripModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onJoined?: (tripId: string) => void;
}

export function JoinTripModal({ open, onOpenChange, onJoined }: JoinTripModalProps) {
  const {
    user,
    trips,
    pendingInviteToken,
    pendingInvitePreview,
    dismissPendingInvite,
    previewTripInvitation,
    acceptTripInvitation,
    setActiveTripId,
    isOnline,
  } = useTripLedger();

  const [inputValue, setInputValue] = useState('');
  const [memberName, setMemberName] = useState('');
  const [preview, setPreview] = useState<InvitationPreview | null>(null);
  const [checking, setChecking] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isInviteLinkFlow = Boolean(pendingInviteToken);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setMemberName(user?.fullName?.trim() ?? '');

    if (pendingInviteToken) {
      setInputValue(pendingInviteToken);
      if (pendingInvitePreview) {
        setPreview(pendingInvitePreview);
        if (!pendingInvitePreview.valid) {
          setError('This invitation link is invalid or has been revoked.');
        }
      } else {
        setChecking(true);
        previewTripInvitation(pendingInviteToken)
          .then((res) => {
            setPreview(res);
            if (!res.valid) {
              setError('This invitation link is invalid or has been revoked.');
            }
          })
          .finally(() => setChecking(false));
      }
    } else {
      setInputValue('');
      setPreview(null);
    }
  }, [open, pendingInviteToken, pendingInvitePreview, previewTripInvitation, user?.fullName]);

  const alreadyJoined = Boolean(
    preview?.valid && preview.tripId && trips.some((t) => t.id === preview.tripId)
  );

  // If the user is already a trip member, open the shared dashboard directly without asking for their name
  useEffect(() => {
    if (!open || !alreadyJoined || !preview?.tripId) return;
    setActiveTripId(preview.tripId);
    if (pendingInviteToken) dismissPendingInvite();
    onOpenChange(false);
    onJoined?.(preview.tripId);
  }, [
    open,
    alreadyJoined,
    preview?.tripId,
    pendingInviteToken,
    setActiveTripId,
    dismissPendingInvite,
    onOpenChange,
    onJoined,
  ]);

  const handleClose = (nextOpen: boolean) => {
    if (!nextOpen) {
      setError(null);
      if (pendingInviteToken) {
        dismissPendingInvite();
      }
    }
    onOpenChange(nextOpen);
  };

  const handleCheck = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleaned = extractInviteTokenOrCode(inputValue);
    if (!cleaned) {
      setError('Enter a trip invitation link.');
      return;
    }
    if (!isOnline) {
      setError('Connect to the internet to verify and join a trip.');
      return;
    }
    setChecking(true);
    setError(null);
    try {
      const res = await previewTripInvitation(cleaned);
      setPreview(res);
      if (!res.valid) {
        setError('Invitation link was not found or has been revoked.');
      }
    } catch {
      setError('Unable to check invitation right now. Please try again.');
    } finally {
      setChecking(false);
    }
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = extractInviteTokenOrCode(inputValue || pendingInviteToken || '');
    const trimmedName = memberName.trim();
    if (!cleaned) return;
    if (!trimmedName) {
      setError('Please enter your name.');
      return;
    }
    if (!isOnline) {
      setError('Internet connection is required to join a shared trip.');
      return;
    }
    setJoining(true);
    setError(null);
    try {
      const res = await acceptTripInvitation(cleaned, undefined, trimmedName);
      if (!res.ok || !res.tripId) {
        setError(res.error ?? 'Could not join trip.');
        return;
      }
      setInputValue('');
      setPreview(null);
      onOpenChange(false);
      onJoined?.(res.tripId);
    } finally {
      setJoining(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Join Trip</DialogTitle>
        </DialogHeader>

        {!isOnline && (
          <div className="rounded-2xl border border-[var(--border)] bg-[#F3F3F3] px-3.5 py-2.5 text-xs font-medium text-[#111111] dark:bg-[#222222] dark:text-white flex items-center gap-2">
            <WifiOff className="h-4 w-4 shrink-0" />
            Connect to the internet to join this trip.
          </div>
        )}

        {!isInviteLinkFlow && !preview?.valid && (
          <form onSubmit={(e) => void handleCheck(e)} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="join-trip-code">Invitation Link</Label>
              <div className="flex gap-2">
                <Input
                  id="join-trip-code"
                  value={inputValue}
                  onChange={(e) => {
                    setInputValue(e.target.value);
                    setError(null);
                  }}
                  placeholder="https://tripledgerbysali.vercel.app/join/..."
                  disabled={joining}
                />
                <Button type="submit" variant="outline" disabled={checking || joining || !isOnline}>
                  {checking ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Continue'}
                </Button>
              </div>
            </div>
          </form>
        )}

        {checking && isInviteLinkFlow && (
          <div className="py-6 flex items-center justify-center gap-2 text-sm text-[var(--muted-foreground)]">
            <Loader2 className="h-4 w-4 animate-spin text-[#111111] dark:text-white" />
            <span>Loading trip details...</span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
          >
            {error}
          </div>
        )}

        {preview?.valid && preview.tripName && !alreadyJoined && (
          <form noValidate onSubmit={(e) => void handleJoinSubmit(e)} className="space-y-4">
            <div
              className="rounded-3xl px-4 py-3.5 space-y-1 text-white"
              style={{ background: 'linear-gradient(165deg, #383838 0%, #202020 45%, #0D0D0D 100%)' }}
            >
              <p className="font-display text-base font-extrabold text-white">
                {preview.tripName}
              </p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-white/70">
                {preview.startDate && preview.endDate && (
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5" />
                    {formatShortDate(preview.startDate)} – {formatShortDate(preview.endDate)}
                  </span>
                )}
                <span className="inline-flex items-center gap-1">
                  <Users className="h-3.5 w-3.5" />
                  {preview.memberCount ?? 0}{' '}
                  {(preview.memberCount ?? 0) === 1 ? 'member' : 'members'}
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="join-member-name">Your Name</Label>
              <Input
                id="join-member-name"
                autoFocus
                value={memberName}
                onChange={(e) => {
                  setMemberName(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Enter your name"
                disabled={joining}
                required
              />
            </div>

            <Button
              type="submit"
              size="lg"
              className="w-full"
              disabled={joining || !isOnline}
            >
              {joining ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Joining Trip...
                </>
              ) : (
                'Join Trip'
              )}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Link2,
  Loader2,
  MapPin,
  Users,
  WifiOff,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input, Label, Select } from '@/components/ui/input';
import { useTripLedger } from '@/context/TripLedgerContext';
import { formatShortDate } from '@/lib/utils';
import type { InvitationPreview } from '@/types';

interface JoinTripModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onJoined?: (tripId: string) => void;
}

function extractTokenOrCode(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    if (trimmed.includes('://') || trimmed.includes('?')) {
      const url = new URL(trimmed.startsWith('http') ? trimmed : `https://example.com/${trimmed.replace(/^\/+/, '')}`);
      const token = url.searchParams.get('invite') || url.searchParams.get('join');
      if (token) return token.trim();
    }
  } catch {
    // Fallback to raw input
  }
  return trimmed;
}

export function JoinTripModal({ open, onOpenChange, onJoined }: JoinTripModalProps) {
  const {
    trips,
    pendingInviteToken,
    pendingInvitePreview,
    dismissPendingInvite,
    previewTripInvitation,
    acceptTripInvitation,
    setActiveTripId,
    isOnline,
    pushToast,
  } = useTripLedger();

  const [inputValue, setInputValue] = useState('');
  const [preview, setPreview] = useState<InvitationPreview | null>(null);
  const [selectedMemberId, setSelectedMemberId] = useState('');
  const [checking, setChecking] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (pendingInviteToken) {
      setInputValue(pendingInviteToken);
      if (pendingInvitePreview) {
        setPreview(pendingInvitePreview);
        setError(pendingInvitePreview.valid ? null : 'This invitation link is invalid or disabled.');
      } else {
        setChecking(true);
        previewTripInvitation(pendingInviteToken)
          .then((res) => {
            setPreview(res);
            setError(res.valid ? null : 'This invitation link is invalid or disabled.');
          })
          .finally(() => setChecking(false));
      }
    }
  }, [open, pendingInviteToken, pendingInvitePreview, previewTripInvitation]);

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
    const cleaned = extractTokenOrCode(inputValue);
    if (!cleaned) {
      setError('Enter a Join Trip Code or invitation link.');
      return;
    }
    if (!isOnline) {
      setError('You are offline. Connect to the internet to join a shared trip.');
      return;
    }
    setChecking(true);
    setError(null);
    setSelectedMemberId('');
    try {
      const res = await previewTripInvitation(cleaned);
      setPreview(res);
      if (!res.valid) {
        setError('Invitation code or link was not found or has been disabled.');
      }
    } catch {
      setError('Unable to check invitation right now. Please try again.');
    } finally {
      setChecking(false);
    }
  };

  const handleJoin = async () => {
    const cleaned = extractTokenOrCode(inputValue);
    if (!cleaned) return;
    if (!isOnline) {
      setError('Internet connection is required to join a shared trip.');
      return;
    }
    setJoining(true);
    setError(null);
    try {
      const res = await acceptTripInvitation(cleaned, selectedMemberId || undefined);
      if (!res.ok || !res.tripId) {
        setError(res.error ?? 'Could not join trip.');
        return;
      }
      setInputValue('');
      setPreview(null);
      setSelectedMemberId('');
      onOpenChange(false);
      onJoined?.(res.tripId);
    } finally {
      setJoining(false);
    }
  };

  const unlinkedMembers = preview?.unlinkedMembers ?? [];
  const alreadyJoined = Boolean(
    preview?.tripId && trips.some((t) => t.id === preview.tripId)
  );

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Join Shared Trip</DialogTitle>
          <DialogDescription>
            Paste a trip invitation link or enter the Join Code (e.g. TL-849201) shared by the
            trip admin.
          </DialogDescription>
        </DialogHeader>

        {!isOnline && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200 flex items-center gap-2">
            <WifiOff className="h-4 w-4 shrink-0" />
            Offline mode active. Connect to the internet to verify and join a trip.
          </div>
        )}

        <form onSubmit={(e) => void handleCheck(e)} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="join-trip-code">Join Code or Invite Link</Label>
            <div className="flex gap-2">
              <Input
                id="join-trip-code"
                value={inputValue}
                onChange={(e) => {
                  setInputValue(e.target.value);
                  setError(null);
                }}
                placeholder="TL-XXXXXX or https://..."
                disabled={joining}
              />
              <Button type="submit" variant="outline" disabled={checking || joining || !isOnline}>
                {checking ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Check'}
              </Button>
            </div>
          </div>
        </form>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
          >
            {error}
          </div>
        )}

        {preview?.valid && preview.tripName && (
          <div className="rounded-2xl border border-[#134E3D]/25 bg-[#DCEFE5]/50 p-4 space-y-3.5 dark:border-[#2D8A6B]/40 dark:bg-[#193229]/60">
            <div className="flex items-start justify-between gap-2">
              <div>
                <Badge variant="default">Trip Found</Badge>
                <h3 className="font-display text-lg font-extrabold mt-1.5">
                  {preview.tripName}
                </h3>
                {preview.destination && (
                  <p className="text-xs text-[var(--muted-foreground)] flex items-center gap-1 mt-0.5">
                    <MapPin className="h-3 w-3" />
                    {preview.destination}
                  </p>
                )}
              </div>
              <div className="text-right text-xs text-[var(--muted-foreground)]">
                <span className="inline-flex items-center gap-1 font-semibold">
                  <Users className="h-3.5 w-3.5" />
                  {preview.memberCount ?? 0}
                </span>
                {preview.startDate && (
                  <p className="mt-1">
                    {formatShortDate(preview.startDate)}
                  </p>
                )}
              </div>
            </div>

            {alreadyJoined && preview.tripId ? (
              <div className="space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#134E3D] dark:text-[#6EE7B7]">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  You are already a member of this trip.
                </div>
                <Button
                  type="button"
                  className="w-full"
                  onClick={() => {
                    setActiveTripId(preview.tripId!);
                    if (pendingInviteToken) dismissPendingInvite();
                    onOpenChange(false);
                    pushToast({ title: `Opened ${preview.tripName}`, variant: 'success' });
                    onJoined?.(preview.tripId!);
                  }}
                >
                  Open Trip Dashboard
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                {unlinkedMembers.length > 0 && (
                  <div className="space-y-1.5">
                    <Label htmlFor="link-existing-member">
                      Link to an existing member (optional)
                    </Label>
                    <Select
                      id="link-existing-member"
                      value={selectedMemberId}
                      onChange={(e) => setSelectedMemberId(e.target.value)}
                      disabled={joining}
                    >
                      <option value="">Auto-match by name/email or add as new member</option>
                      {unlinkedMembers.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.fullName}
                        </option>
                      ))}
                    </Select>
                    <p className="text-[11px] text-[var(--muted-foreground)]">
                      Select your name if the admin already added you so no duplicate member is
                      created.
                    </p>
                  </div>
                )}

                <Button
                  type="button"
                  size="lg"
                  className="w-full"
                  disabled={joining || !isOnline}
                  onClick={() => void handleJoin()}
                >
                  {joining ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Joining Trip...
                    </>
                  ) : (
                    <>
                      <Link2 className="h-4 w-4" />
                      Join Trip
                    </>
                  )}
                </Button>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

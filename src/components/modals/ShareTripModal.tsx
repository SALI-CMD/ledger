import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Link2,
  MessageCircle,
  QrCode,
  RefreshCw,
  ShieldAlert,
  Trash2,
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
import { useTripLedger } from '@/context/TripLedgerContext';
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

  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [showQr, setShowQr] = useState(true);
  const [copiedType, setCopiedType] = useState<'link' | 'code' | null>(null);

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
    if (!activeInvitation || typeof window === 'undefined') return '';
    return `${window.location.origin}/?invite=${encodeURIComponent(activeInvitation.inviteToken)}`;
  }, [activeInvitation]);

  useEffect(() => {
    let cancelled = false;
    if (!inviteUrl) {
      setQrDataUrl(null);
      return;
    }
    QRCode.toDataURL(inviteUrl, {
      width: 220,
      margin: 2,
      color: { dark: '#134E3D', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [inviteUrl]);

  const handleCopy = async (value: string, type: 'link' | 'code') => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedType(type);
      pushToast({
        title: type === 'link' ? 'Invitation link copied' : 'Join code copied',
        variant: 'success',
      });
      window.setTimeout(() => setCopiedType(null), 1800);
    } catch {
      pushToast({
        title: 'Unable to copy automatically',
        description: 'Please select and copy manually.',
        variant: 'default',
      });
    }
  };

  const handleWhatsAppShare = () => {
    if (!trip || !activeInvitation || !inviteUrl) return;
    const message = [
      `Join our trip "${trip.name}" on TripLedger.`,
      '',
      `Open this link to sign in or create an account and track live expenses and settlements:`,
      inviteUrl,
      '',
      `Join Code: ${activeInvitation.joinCode}`,
    ].join('\n');
    const waUrl = `https://wa.me/?text=${encodeURIComponent(message)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  if (!trip) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <DialogTitle>Share Trip</DialogTitle>
            <Badge variant="default">Invite</Badge>
          </div>
          <DialogDescription>
            Invite members to view live expenses, add bills, and sync settlements for{' '}
            <strong className="text-[var(--foreground)]">{trip.name}</strong>.
          </DialogDescription>
        </DialogHeader>

        {!isAdmin ? (
          <div className="rounded-xl border border-[var(--border)] bg-[var(--muted)]/50 p-4 text-xs text-[var(--muted-foreground)] flex items-start gap-2.5">
            <ShieldAlert className="h-4 w-4 shrink-0 text-[#134E3D] dark:text-[#6EE7B7] mt-0.5" />
            <p>Only the trip admin can generate, regenerate, or disable invitation links.</p>
          </div>
        ) : !activeInvitation ? (
          <div className="space-y-4 py-2 text-center">
            <p className="text-sm text-[var(--muted-foreground)]">
              No active invitation link for this trip.
            </p>
            <Button
              type="button"
              onClick={() => createOrGetTripInvitation(trip.id)}
              className="w-full"
            >
              <Link2 className="h-4 w-4" />
              Generate Invitation Link
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Primary WhatsApp Share Button */}
            <Button
              type="button"
              size="lg"
              onClick={handleWhatsAppShare}
              className="w-full rounded-2xl bg-[#134E3D] text-white hover:bg-[#0F3F31] dark:bg-[#2D8A6B]"
            >
              <MessageCircle className="h-4 w-4" />
              Share via WhatsApp
            </Button>

            {/* Join Trip Code */}
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--muted)]/40 p-3.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
                  Join Trip Code
                </p>
                <p className="font-mono text-lg font-extrabold tracking-widest text-[#134E3D] dark:text-[#6EE7B7] mt-0.5">
                  {activeInvitation.joinCode}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void handleCopy(activeInvitation.joinCode, 'code')}
              >
                {copiedType === 'code' ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedType === 'code' ? 'Copied' : 'Copy Code'}
              </Button>
            </div>

            {/* Invite Link */}
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--background)] p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
                  Invitation Link
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => void handleCopy(inviteUrl, 'link')}
                >
                  {copiedType === 'link' ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedType === 'link' ? 'Copied' : 'Copy Link'}
                </Button>
              </div>
              <p className="text-xs font-mono break-all text-[var(--muted-foreground)] select-all">
                {inviteUrl}
              </p>
            </div>

            {/* QR Code */}
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--background)] p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <QrCode className="h-4 w-4 text-[#134E3D] dark:text-[#6EE7B7]" />
                  QR Code
                </div>
                <button
                  type="button"
                  onClick={() => setShowQr((s) => !s)}
                  className="text-xs font-semibold text-[#134E3D] hover:underline dark:text-[#6EE7B7] cursor-pointer"
                >
                  {showQr ? 'Hide' : 'Show'}
                </button>
              </div>
              {showQr && qrDataUrl && (
                <div className="flex flex-col items-center gap-2 pt-1">
                  <div className="rounded-2xl border border-[var(--border)] bg-white p-2.5 shadow-xs">
                    <img
                      src={qrDataUrl}
                      alt={`QR code for joining ${trip.name}`}
                      className="h-44 w-44"
                    />
                  </div>
                  <p className="text-[11px] text-[var(--muted-foreground)] text-center">
                    Members can scan this QR code or enter code {activeInvitation.joinCode} after
                    signing in.
                  </p>
                </div>
              )}
            </div>

            {/* Admin Link Management */}
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--border)]">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => regenerateTripInvitation(trip.id)}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Reset Link
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="text-red-600"
                onClick={() => revokeTripInvitation(activeInvitation.id)}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Disable Link
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

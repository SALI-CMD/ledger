import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CountryCode } from 'libphonenumber-js';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  LogOut,
  MessageCircle,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import {
  CountryPhoneInput,
  validatePhoneInput,
} from '@/components/auth/CountryPhoneInput';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { useTripLedger } from '@/context/TripLedgerContext';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';

type ActiveWhatsAppChallenge = {
  challengeId: string;
  phoneE164: string;
  commandText: string;
  waMeUrl: string;
  statusToken: string;
  expiresAt: string;
  status:
    | 'pending'
    | 'verified'
    | 'hidden_sender'
    | 'sender_mismatch'
    | 'expired'
    | 'consumed'
    | 'failed';
  statusReason?: string | null;
};

const POLL_INTERVAL_MS = 3000;

/**
 * Shown only if a pre-migration unverified session is already open in the browser
 * so the existing user links their WhatsApp number without losing their account or trips.
 */
export function WhatsAppVerifyScreen() {
  const {
    user,
    getSupabaseAccessToken,
    completeSupabaseSession,
    signOut,
    theme,
    toggleTheme,
    pendingInvitePreview,
  } = useTripLedger();

  const [countryCode, setCountryCode] = useState<CountryCode>('IN');
  const [phoneNumber, setPhoneNumber] = useState(() =>
    user?.phone ? user.phone.replace(/^\+91/, '') : ''
  );
  const [challenge, setChallenge] = useState<ActiveWhatsAppChallenge | null>(null);
  const [loading, setLoading] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [copiedCommand, setCopiedCommand] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [fallbackMode, setFallbackMode] = useState(false);
  const [smsOtpSent, setSmsOtpSent] = useState(false);
  const [smsOtpCode, setSmsOtpCode] = useState('');
  const [smsInfo, setSmsInfo] = useState<string | null>(null);

  const completedChallengeRef = useRef<string | null>(null);

  const phoneValidation = useMemo(
    () => validatePhoneInput(countryCode, phoneNumber),
    [countryCode, phoneNumber]
  );

  useEffect(() => {
    if (!challenge || challenge.status !== 'pending') return;
    const id = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(id);
  }, [challenge]);

  const finishVerifiedChallenge = useCallback(
    async (activeChallenge: ActiveWhatsAppChallenge) => {
      if (completedChallengeRef.current === activeChallenge.challengeId) return;
      completedChallengeRef.current = activeChallenge.challengeId;
      setCompleting(true);
      setError(null);

      try {
        const res = await fetch('/api/auth/whatsapp/complete', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${activeChallenge.statusToken}`,
          },
          body: JSON.stringify({
            challengeId: activeChallenge.challengeId,
            phone: activeChallenge.phoneE164,
            countryCode,
          }),
        });

        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          session?: { access_token: string; refresh_token: string };
          error?: string;
        };

        if (!res.ok || !data.session) {
          setError(data.error || 'Could not finalize account migration.');
          completedChallengeRef.current = null;
          return;
        }

        const sessionRes = await completeSupabaseSession(
          data.session.access_token,
          data.session.refresh_token
        );
        if (sessionRes.error) {
          setError(sessionRes.error);
          completedChallengeRef.current = null;
        }
      } catch {
        setError('Network error while linking your WhatsApp number. Please try again.');
        completedChallengeRef.current = null;
      } finally {
        setCompleting(false);
      }
    },
    [completeSupabaseSession, countryCode]
  );

  useEffect(() => {
    if (!challenge || challenge.status !== 'pending') return;

    const deadlineMs = new Date(challenge.expiresAt).getTime();
    let cancelled = false;

    const pollOnce = async () => {
      if (cancelled) return;
      if (Date.now() >= deadlineMs) {
        setChallenge((prev) => (prev ? { ...prev, status: 'expired' } : prev));
        return;
      }

      try {
        const res = await fetch(
          `/api/auth/whatsapp/status?challengeId=${encodeURIComponent(challenge.challengeId)}`,
          {
            method: 'GET',
            credentials: 'include',
            cache: 'no-store',
            headers: {
              Authorization: `Bearer ${challenge.statusToken}`,
            },
          }
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          status?: ActiveWhatsAppChallenge['status'];
          statusReason?: string | null;
        };
        if (cancelled || !data.status) return;

        if (data.status !== 'pending') {
          const updated: ActiveWhatsAppChallenge = {
            ...challenge,
            status: data.status,
            statusReason: data.statusReason,
          };
          setChallenge(updated);
          if (data.status === 'verified') {
            void finishVerifiedChallenge(updated);
          }
        }
      } catch {
        // Retry automatically on next 3s poll
      }
    };

    const timer = setInterval(() => {
      void pollOnce();
    }, POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [challenge, finishVerifiedChallenge]);

  const handleStartChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!phoneValidation.valid || !phoneValidation.e164) {
      setError('Enter a valid mobile number for the selected country.');
      return;
    }

    setLoading(true);
    try {
      const supabaseJwt = await getSupabaseAccessToken();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (supabaseJwt) {
        headers['x-supabase-access-token'] = supabaseJwt;
      }

      const res = await fetch('/api/auth/whatsapp/challenge', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          phone: phoneValidation.e164,
          countryCode,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as Partial<ActiveWhatsAppChallenge> & {
        error?: string;
      };

      if (!res.ok || !data.challengeId || !data.waMeUrl || !data.statusToken || !data.commandText) {
        setError(data.error || 'Could not start WhatsApp verification.');
        return;
      }

      completedChallengeRef.current = null;
      setNowMs(Date.now());
      setFallbackMode(false);
      setChallenge({
        challengeId: data.challengeId,
        phoneE164: data.phoneE164 || phoneValidation.e164,
        commandText: data.commandText,
        waMeUrl: data.waMeUrl,
        statusToken: data.statusToken,
        expiresAt: data.expiresAt || new Date(Date.now() + 600_000).toISOString(),
        status: 'pending',
      });
    } catch {
      setError('Network error starting WhatsApp verification. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleSendIndependentSmsOtp = async () => {
    setError(null);
    setSmsInfo(null);

    if (!phoneValidation.valid || !phoneValidation.e164) {
      setError('Enter a valid mobile number first.');
      return;
    }
    if (!isSupabaseConfigured || !supabase) {
      setError('Phone verification service is unavailable.');
      return;
    }

    setLoading(true);
    try {
      const { error: otpErr } = await supabase.auth.updateUser({
        phone: phoneValidation.e164,
      });
      if (otpErr) {
        setError(
          otpErr.message ||
            'Independent SMS verification is unavailable. Please turn on phone visibility in WhatsApp settings and verify via WhatsApp.'
        );
        return;
      }
      setSmsOtpSent(true);
      setSmsInfo(`Enter the 6-digit SMS code sent to ${phoneValidation.e164}.`);
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyIndependentSmsOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!phoneValidation.valid || !phoneValidation.e164) {
      setError('Invalid phone number.');
      return;
    }
    if (!/^\d{6}$/.test(smsOtpCode.trim())) {
      setError('Enter the 6-digit SMS verification code.');
      return;
    }
    if (!isSupabaseConfigured || !supabase) {
      setError('Phone verification service is unavailable.');
      return;
    }

    setLoading(true);
    try {
      const { error: verifyErr } = await supabase.auth.verifyOtp({
        phone: phoneValidation.e164,
        token: smsOtpCode.trim(),
        type: 'phone_change',
      });
      if (verifyErr) {
        setError(verifyErr.message || 'Invalid or expired SMS code.');
        return;
      }

      const supabaseJwt = await getSupabaseAccessToken();
      if (!supabaseJwt) {
        setError('Session expired. Please sign in again.');
        return;
      }

      const confirmRes = await fetch('/api/auth/whatsapp/fallback-confirm', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${supabaseJwt}`,
        },
        body: JSON.stringify({
          phone: phoneValidation.e164,
          countryCode,
        }),
      });
      const confirmData = (await confirmRes.json().catch(() => ({}))) as {
        ok?: boolean;
        session?: { access_token: string; refresh_token: string };
        error?: string;
      };
      if (!confirmRes.ok || !confirmData.session) {
        setError(confirmData.error || 'Could not save independent verification.');
        return;
      }

      await completeSupabaseSession(
        confirmData.session.access_token,
        confirmData.session.refresh_token
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCopyCommand = async () => {
    if (!challenge) return;
    try {
      await navigator.clipboard.writeText(challenge.commandText);
      setCopiedCommand(true);
      setTimeout(() => setCopiedCommand(false), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  const remainingSeconds = challenge
    ? Math.max(0, Math.floor((new Date(challenge.expiresAt).getTime() - nowMs) / 1000))
    : 0;
  const remainingMinutes = Math.floor(remainingSeconds / 60);
  const remainingRemSec = remainingSeconds % 60;

  const themeTooltip = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';

  return (
    <div className="min-h-screen bg-[var(--background)] px-4 pt-[max(2rem,env(safe-area-inset-top,0px))] pb-[max(2rem,env(safe-area-inset-bottom,0px))] flex flex-col items-center justify-center">
      <div className="fixed right-4 top-[max(1rem,env(safe-area-inset-top,0px))] flex items-center gap-2">
        <Button
          variant="outline"
          size="icon"
          onClick={toggleTheme}
          aria-label={themeTooltip}
          title={themeTooltip}
          className="rounded-full min-h-[44px] min-w-[44px]"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </Button>
        <Button
          variant="outline"
          size="icon"
          onClick={() => void signOut()}
          aria-label="Sign out"
          title="Sign out"
          className="rounded-full min-h-[44px] min-w-[44px]"
        >
          <LogOut className="h-4 w-4" />
        </Button>
      </div>

      <div className="w-full max-w-md space-y-5">
        <div className="text-center space-y-2">
          <div
            className="mx-auto flex h-14 w-14 items-center justify-center rounded-3xl text-white shadow-[0_14px_30px_rgba(0,0,0,0.22)] border border-white/10"
            style={{
              background: 'linear-gradient(165deg, #383838 0%, #202020 45%, #0D0D0D 100%)',
            }}
          >
            <ShieldCheck className="h-7 w-7" strokeWidth={1.75} />
          </div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight">
            Link WhatsApp Number
          </h1>
          <p className="text-xs text-[var(--muted-foreground)]">
            Complete one-time WhatsApp verification to preserve all existing trips, expenses, and
            memberships.
          </p>
        </div>

        {pendingInvitePreview?.valid && pendingInvitePreview.tripName && (
          <div
            className="rounded-3xl px-4 py-3 text-xs text-white flex items-center gap-2.5 border border-white/10"
            style={{
              background: 'linear-gradient(165deg, #383838 0%, #202020 45%, #0D0D0D 100%)',
            }}
          >
            <Link2 className="h-4 w-4 shrink-0 text-white/80" />
            <span className="truncate">
              Trip invite to <strong className="text-white">{pendingInvitePreview.tripName}</strong>{' '}
              will open right after verification
            </span>
          </div>
        )}

        <Card className="rounded-[32px] border-[var(--border)] shadow-[0_12px_36px_rgba(0,0,0,0.06)]">
          <CardContent className="p-6 sm:p-7 space-y-5">
            {error && (
              <div
                role="alert"
                className="rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
              >
                {error}
              </div>
            )}

            {fallbackMode ? (
              <form
                noValidate
                onSubmit={(e) => void handleVerifyIndependentSmsOtp(e)}
                className="space-y-4"
              >
                <div className="rounded-2xl border border-[var(--border)] bg-[var(--secondary)]/60 p-3.5 text-xs text-[var(--muted-foreground)] leading-relaxed">
                  <strong className="text-[var(--foreground)] block mb-1">
                    Independent Phone Verification
                  </strong>
                  TripLedger never treats a hidden WhatsApp BSUID as a verified phone number.
                  Complete an independent SMS check to verify your mobile number.
                </div>

                <CountryPhoneInput
                  countryCode={countryCode}
                  onCountryChange={setCountryCode}
                  phoneNumber={phoneNumber}
                  onPhoneChange={setPhoneNumber}
                  disabled={loading || smsOtpSent}
                />

                {smsInfo && (
                  <p className="text-xs font-medium text-[var(--foreground)]">{smsInfo}</p>
                )}

                {smsOtpSent ? (
                  <>
                    <div>
                      <Label htmlFor="sms-otp-code">6-Digit SMS Code</Label>
                      <Input
                        id="sms-otp-code"
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        placeholder="123456"
                        value={smsOtpCode}
                        onChange={(e) => setSmsOtpCode(e.target.value.replace(/\D/g, ''))}
                        className="font-mono text-center tracking-widest text-base"
                        required
                      />
                    </div>
                    <Button
                      type="submit"
                      className="w-full min-h-[48px] rounded-full font-bold"
                      disabled={loading || smsOtpCode.length !== 6}
                      style={{
                        background:
                          theme === 'dark'
                            ? undefined
                            : 'linear-gradient(165deg, #383838 0%, #202020 45%, #0D0D0D 100%)',
                      }}
                    >
                      {loading ? 'Verifying SMS...' : 'Verify Phone via SMS'}
                    </Button>
                  </>
                ) : (
                  <Button
                    type="button"
                    className="w-full min-h-[48px] rounded-full font-bold"
                    disabled={loading || !phoneValidation.valid}
                    onClick={() => void handleSendIndependentSmsOtp()}
                    style={{
                      background:
                        theme === 'dark'
                          ? undefined
                          : 'linear-gradient(165deg, #383838 0%, #202020 45%, #0D0D0D 100%)',
                    }}
                  >
                    {loading ? 'Sending SMS...' : 'Send Independent SMS Code'}
                  </Button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setFallbackMode(false);
                    setSmsOtpSent(false);
                    setError(null);
                    setSmsInfo(null);
                  }}
                  className="w-full text-center text-xs font-semibold text-[var(--foreground)] hover:underline cursor-pointer"
                >
                  Back to inbound WhatsApp verification
                </button>
              </form>
            ) : challenge ? (
              <div className="space-y-4">
                {challenge.status === 'pending' && (
                  <div className="rounded-3xl border border-[var(--border)] bg-[var(--secondary)]/60 p-4 space-y-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-[#111111] text-white dark:bg-white dark:text-[#111111]">
                          <MessageCircle className="h-4 w-4" />
                        </div>
                        <div>
                          <p className="text-sm font-bold">Send WhatsApp Message</p>
                          <p className="text-xs text-[var(--muted-foreground)]">
                            {challenge.phoneE164}
                          </p>
                        </div>
                      </div>
                      <span className="rounded-full bg-[var(--card)] px-2.5 py-1 text-[11px] font-semibold border border-[var(--border)] tabular-nums">
                        {remainingMinutes}:{String(remainingRemSec).padStart(2, '0')}
                      </span>
                    </div>

                    <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] px-3 py-2.5 flex items-center justify-between gap-2">
                      <code className="text-[11px] font-mono break-all select-all">
                        {challenge.commandText}
                      </code>
                      <button
                        type="button"
                        onClick={() => void handleCopyCommand()}
                        aria-label="Copy verification message"
                        className="shrink-0 rounded-xl px-2.5 py-1.5 text-xs font-semibold border border-[var(--border)] hover:bg-[var(--secondary)] cursor-pointer flex items-center gap-1"
                      >
                        {copiedCommand ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            Copy
                          </>
                        )}
                      </button>
                    </div>

                    <a
                      href={challenge.waMeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex w-full min-h-[48px] items-center justify-center gap-2 rounded-full text-sm font-bold text-white shadow-[0_12px_26px_rgba(0,0,0,0.18)] transition-smooth"
                      style={{
                        background:
                          'linear-gradient(165deg, #383838 0%, #202020 45%, #0D0D0D 100%)',
                      }}
                    >
                      Open WhatsApp &amp; Send
                      <ExternalLink className="h-4 w-4" />
                    </a>

                    <div className="flex items-center justify-between pt-1 text-xs text-[var(--muted-foreground)]">
                      <span className="flex items-center gap-1.5">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Checking every 3s...
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setChallenge(null);
                          setError(null);
                        }}
                        className="font-semibold text-[var(--foreground)] hover:underline cursor-pointer"
                      >
                        Change number
                      </button>
                    </div>
                  </div>
                )}

                {challenge.status === 'verified' && (
                  <div className="rounded-3xl border border-[var(--border)] bg-[var(--secondary)]/60 p-4 space-y-3 text-center">
                    <CheckCircle2 className="mx-auto h-8 w-8 text-[var(--foreground)]" />
                    <p className="text-sm font-bold">WhatsApp Verified</p>
                    <Button
                      type="button"
                      className="w-full rounded-full"
                      disabled={completing}
                      onClick={() => void finishVerifiedChallenge(challenge)}
                    >
                      {completing ? 'Linking Account...' : 'Continue'}
                    </Button>
                  </div>
                )}

                {(challenge.status === 'hidden_sender' ||
                  challenge.status === 'sender_mismatch' ||
                  challenge.status === 'expired' ||
                  challenge.status === 'failed') && (
                  <div className="rounded-3xl border border-[var(--border)] bg-[var(--secondary)]/60 p-4 space-y-3">
                    <div className="flex items-start gap-2.5">
                      <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />
                      <div className="space-y-1">
                        <p className="text-sm font-bold">
                          {challenge.status === 'hidden_sender'
                            ? 'Sender Number Hidden (BSUID Only)'
                            : challenge.status === 'sender_mismatch'
                              ? 'Different Sender Number Detected'
                              : 'Verification Timed Out'}
                        </p>
                        <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
                          {challenge.status === 'hidden_sender'
                            ? 'WhatsApp hid your phone number behind a privacy ID (BSUID), which cannot verify your phone number. Unhide your number or verify via SMS.'
                            : challenge.status === 'sender_mismatch'
                              ? 'The inbound message arrived from a different number than entered.'
                              : 'This code expired after 10 minutes. Generate a fresh code to retry.'}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        className="flex-1 rounded-full"
                        onClick={() => {
                          setChallenge(null);
                          setError(null);
                        }}
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Try Again
                      </Button>
                      {challenge.status === 'hidden_sender' && (
                        <Button
                          type="button"
                          className="flex-1 rounded-full"
                          onClick={() => {
                            setChallenge(null);
                            setFallbackMode(true);
                            setError(null);
                          }}
                        >
                          Verify via SMS
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <form noValidate onSubmit={(e) => void handleStartChallenge(e)} className="space-y-4">
                <CountryPhoneInput
                  countryCode={countryCode}
                  onCountryChange={(c) => {
                    setCountryCode(c);
                    if (error) setError(null);
                  }}
                  phoneNumber={phoneNumber}
                  onPhoneChange={(val) => {
                    setPhoneNumber(val);
                    if (error) setError(null);
                  }}
                  disabled={loading}
                />

                <Button
                  type="submit"
                  className="w-full min-h-[50px] rounded-full text-sm font-bold shadow-[0_12px_26px_rgba(0,0,0,0.18)]"
                  size="lg"
                  disabled={loading || !phoneValidation.valid}
                  style={{
                    background:
                      theme === 'dark'
                        ? undefined
                        : 'linear-gradient(165deg, #383838 0%, #202020 45%, #0D0D0D 100%)',
                  }}
                >
                  {loading ? 'Preparing WhatsApp...' : 'Continue with WhatsApp'}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

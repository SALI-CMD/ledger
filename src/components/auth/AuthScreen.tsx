import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CountryCode } from 'libphonenumber-js';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  MessageCircle,
  Moon,
  RefreshCw,
  Sun,
  Wallet,
} from 'lucide-react';
import {
  CountryPhoneInput,
  validatePhoneInput,
} from '@/components/auth/CountryPhoneInput';
import { InstallAppButton } from '@/components/pwa/InstallAppButton';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { useTripLedger } from '@/context/TripLedgerContext';
import { getRememberMePreference, isSupabaseConfigured, setRememberMePreference, supabase } from '@/lib/supabase';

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

type AuthMode = 'phone' | 'sms_fallback' | 'legacy_migration';

const POLL_INTERVAL_MS = 3000;
const LEGACY_MIGRATION_DISABLED = import.meta.env.VITE_DISABLE_LEGACY_MIGRATION === 'true';

export function AuthScreen() {
  const {
    completeSupabaseSession,
    authError,
    clearAuthError,
    theme,
    toggleTheme,
    pendingInvitePreview,
    dismissPendingInvite,
  } = useTripLedger();

  const [mode, setMode] = useState<AuthMode>('phone');
  const [countryCode, setCountryCode] = useState<CountryCode>('IN');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [rememberMe, setRememberMe] = useState(() => getRememberMePreference());

  // Legacy migration-only fields (strictly separated from normal passwordless auth)
  const [legacyEmail, setLegacyEmail] = useState('');
  const [legacyPassword, setLegacyPassword] = useState('');

  // Independent SMS fallback fields (only when WhatsApp hides sender behind BSUID)
  const [smsOtpSent, setSmsOtpSent] = useState(false);
  const [smsOtpCode, setSmsOtpCode] = useState('');
  const [smsInfo, setSmsInfo] = useState<string | null>(null);

  const [challenge, setChallenge] = useState<ActiveWhatsAppChallenge | null>(null);
  const [loading, setLoading] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [copiedCommand, setCopiedCommand] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const completedChallengeRef = useRef<string | null>(null);
  const visibleError = error || authError;

  const phoneValidation = useMemo(
    () => validatePhoneInput(countryCode, phoneNumber),
    [countryCode, phoneNumber]
  );

  const resetMessages = () => {
    setError(null);
    setSmsInfo(null);
    clearAuthError();
  };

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
        setRememberMePreference(rememberMe);

        if (mode === 'legacy_migration') {
          const migRes = await fetch('/api/auth/whatsapp/migrate-legacy', {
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
              email: legacyEmail.trim().toLowerCase(),
              password: legacyPassword,
            }),
          });
          const migData = (await migRes.json().catch(() => ({}))) as {
            ok?: boolean;
            session?: { access_token: string; refresh_token: string };
            error?: string;
          };
          if (!migRes.ok || !migData.session) {
            setError(migData.error || 'Could not migrate legacy account.');
            completedChallengeRef.current = null;
            return;
          }
          const sessionRes = await completeSupabaseSession(
            migData.session.access_token,
            migData.session.refresh_token
          );
          if (sessionRes.error) {
            setError(sessionRes.error);
            completedChallengeRef.current = null;
          }
          return;
        }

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
          setError(data.error || 'Could not complete WhatsApp sign-in.');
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
        setError('Network error while completing authentication. Please try again.');
        completedChallengeRef.current = null;
      } finally {
        setCompleting(false);
      }
    },
    [
      completeSupabaseSession,
      countryCode,
      legacyEmail,
      legacyPassword,
      mode,
      rememberMe,
    ]
  );

  // Authenticated 3-second polling bound to pending auth cookie + statusToken until verified or expired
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

  const handleStartWhatsAppChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();

    if (!phoneValidation.valid || !phoneValidation.e164) {
      setError('Enter a valid mobile number for the selected country.');
      return;
    }

    if (mode === 'legacy_migration') {
      if (!legacyEmail.trim() || !legacyPassword) {
        setError('Enter your existing account email and password to link your WhatsApp number.');
        return;
      }
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/whatsapp/challenge', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: phoneValidation.e164,
          countryCode,
        }),
      });
      const contentType = res.headers.get('content-type') || '';
      const data = contentType.includes('application/json')
        ? ((await res.json().catch(() => ({}))) as Partial<ActiveWhatsAppChallenge> & {
            error?: string;
          })
        : null;

      if (!data) {
        setError(
          `WhatsApp verification API unavailable (HTTP ${res.status}). Check local API dev server or Vercel deployment & server environment variables.`
        );
        return;
      }

      if (!res.ok || !data.challengeId || !data.waMeUrl || !data.statusToken || !data.commandText) {
        setError(data.error || `Could not start WhatsApp verification (HTTP ${res.status}).`);
        return;
      }

      completedChallengeRef.current = null;
      setNowMs(Date.now());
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
      setError('Network error while connecting to verification service. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleSendIndependentSms = async () => {
    resetMessages();
    if (!phoneValidation.valid || !phoneValidation.e164) {
      setError('Enter a valid mobile number.');
      return;
    }
    if (!isSupabaseConfigured || !supabase) {
      setError('Phone verification service is unavailable.');
      return;
    }
    setLoading(true);
    try {
      const { error: otpErr } = await supabase.auth.signInWithOtp({
        phone: phoneValidation.e164,
      });
      if (otpErr) {
        setError(
          otpErr.message ||
            'Independent SMS verification is not enabled. Please unhide your phone number in WhatsApp settings and verify via WhatsApp.'
        );
        return;
      }
      setSmsOtpSent(true);
      setSmsInfo(`Enter the 6-digit SMS code sent to ${phoneValidation.e164}.`);
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyIndependentSms = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();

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
      const { data: verifyData, error: verifyErr } = await supabase.auth.verifyOtp({
        phone: phoneValidation.e164,
        token: smsOtpCode.trim(),
        type: 'sms',
      });
      if (verifyErr || !verifyData.session?.access_token) {
        setError(verifyErr?.message || 'Invalid or expired SMS code.');
        return;
      }

      const confirmRes = await fetch('/api/auth/whatsapp/fallback-confirm', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${verifyData.session.access_token}`,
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
        setError(confirmData.error || 'Could not finalize verified SMS login.');
        return;
      }

      setRememberMePreference(rememberMe);
      const sessionRes = await completeSupabaseSession(
        confirmData.session.access_token,
        confirmData.session.refresh_token
      );
      if (sessionRes.error) {
        setError(sessionRes.error);
      }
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
      <div className="fixed right-4 top-[max(1rem,env(safe-area-inset-top,0px))]">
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
      </div>

      <div className="w-full max-w-md space-y-5">
        {/* Brand Header */}
        <div className="text-center space-y-2.5">
          <div
            className="mx-auto flex h-14 w-14 items-center justify-center rounded-3xl text-white shadow-[0_14px_30px_rgba(0,0,0,0.22)] border border-white/10"
            style={{
              background: 'linear-gradient(165deg, #383838 0%, #202020 45%, #0D0D0D 100%)',
            }}
          >
            <Wallet className="h-7 w-7" strokeWidth={1.75} />
          </div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight">
            TripLedger
          </h1>
          <p className="text-sm font-medium text-[var(--muted-foreground)]">
            Travel Together. Track Better.
          </p>
        </div>

        {pendingInvitePreview?.valid && pendingInvitePreview.tripName && (
          <div
            className="rounded-3xl p-4 text-xs text-white shadow-[0_14px_30px_rgba(0,0,0,0.16)] border border-white/10"
            style={{
              background: 'linear-gradient(165deg, #383838 0%, #202020 45%, #0D0D0D 100%)',
            }}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/15 text-white">
                  <Link2 className="h-3.5 w-3.5" />
                </div>
                <div className="space-y-0.5">
                  <p className="font-bold text-sm text-white">
                    Invited to {pendingInvitePreview.tripName}
                  </p>
                  <p className="text-white/70">
                    Continue with your WhatsApp number to join this trip automatically.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={dismissPendingInvite}
                className="shrink-0 text-[11px] font-semibold underline text-white/75 hover:text-white cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        <Card className="rounded-[32px] border-[var(--border)] shadow-[0_12px_36px_rgba(0,0,0,0.06)]">
          <CardContent className="p-6 sm:p-7 space-y-5">
            {visibleError && (
              <div
                role="alert"
                className="rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
              >
                {visibleError}
              </div>
            )}

            {mode === 'sms_fallback' ? (
              <form
                noValidate
                onSubmit={(e) => void handleVerifyIndependentSms(e)}
                className="space-y-4"
              >
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('phone');
                      setSmsOtpSent(false);
                      resetMessages();
                    }}
                    className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border)] hover:bg-[var(--secondary)] cursor-pointer"
                    aria-label="Back to WhatsApp login"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <div>
                    <h2 className="text-base font-bold">Independent SMS Verification</h2>
                    <p className="text-xs text-[var(--muted-foreground)]">
                      Required when WhatsApp hides your sender number.
                    </p>
                  </div>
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
                      className="w-full min-h-[50px] rounded-full text-sm font-bold"
                      disabled={loading || smsOtpCode.length !== 6}
                      style={{
                        background:
                          theme === 'dark'
                            ? undefined
                            : 'linear-gradient(165deg, #383838 0%, #202020 45%, #0D0D0D 100%)',
                      }}
                    >
                      {loading ? 'Verifying...' : 'Verify & Continue'}
                    </Button>
                  </>
                ) : (
                  <Button
                    type="button"
                    className="w-full min-h-[50px] rounded-full text-sm font-bold"
                    disabled={loading || !phoneValidation.valid}
                    onClick={() => void handleSendIndependentSms()}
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

                    <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
                      Tap below to open WhatsApp with your single-use code, then press{' '}
                      <strong className="text-[var(--foreground)]">Send</strong>. TripLedger never
                      sends an automatic WhatsApp reply.
                    </p>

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
                        Waiting for confirmation...
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setChallenge(null);
                          resetMessages();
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
                    <p className="text-xs text-[var(--muted-foreground)]">
                      {completing
                        ? 'Signing you in...'
                        : 'Verified! Click below if sign-in does not advance automatically.'}
                    </p>
                    <Button
                      type="button"
                      className="w-full rounded-full"
                      disabled={completing}
                      onClick={() => void finishVerifiedChallenge(challenge)}
                    >
                      {completing ? 'Signing In...' : 'Continue'}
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
                              ? 'Sender Number Mismatch'
                              : 'Verification Timed Out'}
                        </p>
                        <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
                          {challenge.status === 'hidden_sender'
                            ? 'WhatsApp hid your real phone number (BSUID privacy mode). TripLedger never allows registration or login without a verified phone number. Please make your phone number visible or verify independently via SMS.'
                            : challenge.status === 'sender_mismatch'
                              ? 'The inbound message arrived from a different WhatsApp number than entered. Send from the matching number to continue.'
                              : 'This verification code expired after 10 minutes. Request a new code to continue.'}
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
                          resetMessages();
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
                            setMode('sms_fallback');
                            resetMessages();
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
              <form
                noValidate
                onSubmit={(e) => void handleStartWhatsAppChallenge(e)}
                className="space-y-4"
              >
                {mode === 'legacy_migration' && (
                  <div className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--secondary)]/60 p-3.5">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setMode('phone');
                          resetMessages();
                        }}
                        className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--card)] cursor-pointer"
                        aria-label="Back to mobile sign-in"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" />
                      </button>
                      <div>
                        <p className="text-xs font-bold">Migrate Existing Account</p>
                        <p className="text-[11px] text-[var(--muted-foreground)]">
                          Link your WhatsApp number to keep existing trips &amp; expenses.
                        </p>
                      </div>
                    </div>

                    <div>
                      <Label htmlFor="legacy-email">Previous Account Email</Label>
                      <Input
                        id="legacy-email"
                        type="email"
                        placeholder="you@example.com"
                        value={legacyEmail}
                        onChange={(e) => setLegacyEmail(e.target.value)}
                        autoComplete="email"
                        required
                      />
                    </div>
                    <div>
                      <Label htmlFor="legacy-password">Previous Password</Label>
                      <Input
                        id="legacy-password"
                        type="password"
                        placeholder="Enter existing password"
                        value={legacyPassword}
                        onChange={(e) => setLegacyPassword(e.target.value)}
                        autoComplete="current-password"
                        required
                      />
                    </div>
                  </div>
                )}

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

                <label className="flex min-h-[36px] items-center gap-2 text-xs font-medium text-[var(--foreground)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="h-4 w-4 rounded border-[var(--border)] accent-[#111111]"
                  />
                  <span>Keep me signed in</span>
                </label>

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

                {!LEGACY_MIGRATION_DISABLED && mode === 'phone' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('legacy_migration');
                      resetMessages();
                    }}
                    className="w-full text-center text-xs font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:underline cursor-pointer"
                  >
                    Existing email user? Migrate to WhatsApp sign-in
                  </button>
                )}
              </form>
            )}

            <div className="pt-1">
              <InstallAppButton
                variant="outline"
                label="Install App"
                className="w-full rounded-full"
              />
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

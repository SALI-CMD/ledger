import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, Link2, Moon, Pencil, Sun, Wallet } from 'lucide-react';
import { InstallAppButton } from '@/components/pwa/InstallAppButton';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input, Label, Select } from '@/components/ui/input';
import { useTripLedger } from '@/context/TripLedgerContext';
import {
  COUNTRY_DIAL_OPTIONS,
  DEFAULT_COUNTRY_DIAL_CODE,
  OTP_COOLDOWN_SECONDS,
  validateAndFormatPhone,
} from '@/lib/phoneAuth';

type OtpStep = 'phone' | 'otp';

export function AuthScreen() {
  const {
    sendPhoneOtp,
    verifyPhoneOtp,
    completePhoneOnboarding,
    needsNameOnboarding,
    signOut,
    authError,
    clearAuthError,
    theme,
    toggleTheme,
  } = useTripLedger();

  const [step, setStep] = useState<OtpStep>('phone');
  const [dialCode, setDialCode] = useState(DEFAULT_COUNTRY_DIAL_CODE);
  const [phoneInput, setPhoneInput] = useState('');
  const [formattedE164, setFormattedE164] = useState('');
  const [formattedDisplay, setFormattedDisplay] = useState('');

  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [cooldownSec, setCooldownSec] = useState(0);
  const [fullName, setFullName] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const phoneInputRef = useRef<HTMLInputElement>(null);
  const otpInputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const nameInputRef = useRef<HTMLInputElement>(null);

  const visibleError = error || authError;
  const selectedCountry =
    COUNTRY_DIAL_OPTIONS.find((c) => c.dialCode === dialCode) ?? COUNTRY_DIAL_OPTIONS[0];

  // Countdown timer for Resend OTP
  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = setInterval(() => {
      setCooldownSec((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownSec]);

  // Autofocus active step input
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      if (needsNameOnboarding) {
        nameInputRef.current?.focus();
      } else if (step === 'otp') {
        otpInputRefs.current[0]?.focus();
      } else {
        phoneInputRef.current?.focus();
      }
    });
    return () => cancelAnimationFrame(id);
  }, [step, needsNameOnboarding]);

  const resetMessages = () => {
    setError(null);
    clearAuthError();
    setInfo(null);
  };

  const handleSendOtp = async (e?: React.FormEvent) => {
    e?.preventDefault();
    resetMessages();

    const parsed = validateAndFormatPhone(dialCode, phoneInput);
    if (!parsed.ok) {
      setError(parsed.error);
      phoneInputRef.current?.focus();
      return;
    }

    setLoading(true);
    try {
      const res = await sendPhoneOtp(parsed.e164);
      if (res.error) {
        setError(res.error);
        if (res.retryAfterSec) setCooldownSec(res.retryAfterSec);
        return;
      }
      setFormattedE164(parsed.e164);
      setFormattedDisplay(parsed.display);
      setOtpDigits(['', '', '', '', '', '']);
      setStep('otp');
      setCooldownSec(OTP_COOLDOWN_SECONDS);
      setInfo(`6-digit OTP sent to ${parsed.display}`);
    } finally {
      setLoading(false);
    }
  };

  const submitOtpCode = useCallback(
    async (code: string) => {
      if (loading) return;
      resetMessages();
      if (code.length !== 6) {
        setError('Enter the 6-digit OTP sent to your mobile number.');
        return;
      }

      setLoading(true);
      try {
        const res = await verifyPhoneOtp(formattedE164, code);
        if (res.error) {
          setError(res.error);
        }
      } finally {
        setLoading(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [formattedE164, loading, verifyPhoneOtp]
  );

  const handleOtpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitOtpCode(otpDigits.join(''));
  };

  const handleOtpBoxChange = (index: number, rawValue: string) => {
    const cleaned = rawValue.replace(/\D/g, '');
    if (!cleaned) {
      setOtpDigits((prev) => {
        const next = [...prev];
        next[index] = '';
        return next;
      });
      return;
    }

    // Handle SMS AutoFill or multi-digit paste into a single box
    if (cleaned.length > 1) {
      const digits = cleaned.slice(0, 6).split('');
      const next = ['', '', '', '', '', ''];
      digits.forEach((d, idx) => {
        next[idx] = d;
      });
      setOtpDigits(next);
      const focusIdx = Math.min(digits.length, 5);
      otpInputRefs.current[focusIdx]?.focus();
      if (digits.length === 6) {
        void submitOtpCode(next.join(''));
      }
      return;
    }

    const next = [...otpDigits];
    next[index] = cleaned;
    setOtpDigits(next);
    if (error) setError(null);

    if (index < 5) {
      otpInputRefs.current[index + 1]?.focus();
    } else if (next.every((d) => d.length === 1)) {
      void submitOtpCode(next.join(''));
    }
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      if (otpDigits[index]) {
        const next = [...otpDigits];
        next[index] = '';
        setOtpDigits(next);
      } else if (index > 0) {
        const next = [...otpDigits];
        next[index - 1] = '';
        setOtpDigits(next);
        otpInputRefs.current[index - 1]?.focus();
      }
      e.preventDefault();
    } else if (e.key === 'ArrowLeft' && index > 0) {
      otpInputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < 5) {
      otpInputRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    const next = ['', '', '', '', '', ''];
    pasted.split('').forEach((d, idx) => {
      next[idx] = d;
    });
    setOtpDigits(next);
    const focusIdx = Math.min(pasted.length, 5);
    otpInputRefs.current[focusIdx]?.focus();
    if (pasted.length === 6) {
      void submitOtpCode(next.join(''));
    }
  };

  const handleResendOtp = async () => {
    if (cooldownSec > 0 || loading) return;
    resetMessages();
    setLoading(true);
    try {
      const res = await sendPhoneOtp(formattedE164);
      if (res.error) {
        setError(res.error);
        if (res.retryAfterSec) setCooldownSec(res.retryAfterSec);
        return;
      }
      setOtpDigits(['', '', '', '', '', '']);
      setCooldownSec(OTP_COOLDOWN_SECONDS);
      setInfo(`New OTP sent to ${formattedDisplay}`);
      otpInputRefs.current[0]?.focus();
    } finally {
      setLoading(false);
    }
  };

  const handleEditNumber = () => {
    resetMessages();
    setOtpDigits(['', '', '', '', '', '']);
    setStep('phone');
  };

  const handleNameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    setLoading(true);
    try {
      const res = await completePhoneOnboarding(fullName);
      if (res.error) setError(res.error);
    } finally {
      setLoading(false);
    }
  };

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
        <div className="text-center space-y-2">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#134E3D] text-white shadow-sm">
            <Wallet className="h-7 w-7" />
          </div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight">
            TripLedger
          </h1>
          <p className="text-sm font-medium text-[var(--muted-foreground)]">
            Travel Together. Track Better.
          </p>
        </div>

        <Card className="border-[var(--border)] shadow-md">
          <CardContent className="p-5 sm:p-6 space-y-5">
            {visibleError && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
              >
                {visibleError}
              </div>
            )}

            {info && (
              <div className="rounded-xl border border-[#DCEFE5] bg-[#DCEFE5]/60 px-3.5 py-2.5 text-xs font-medium text-[#134E3D] dark:border-[#193229] dark:bg-[#193229] dark:text-[#BCE3D1]">
                {info}
              </div>
            )}

            {needsNameOnboarding ? (
              <form noValidate onSubmit={handleNameSubmit} className="space-y-4">
                <div className="space-y-1">
                  <h2 className="font-display text-lg font-bold">Welcome to TripLedger</h2>
                  <p className="text-xs text-[var(--muted-foreground)]">
                    Enter your full name to finish creating your account.
                  </p>
                </div>

                <div>
                  <Label htmlFor="onboard-name">Full Name</Label>
                  <Input
                    ref={nameInputRef}
                    id="onboard-name"
                    type="text"
                    placeholder="e.g., Arjun Nair"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    autoComplete="name"
                    autoFocus
                    required
                  />
                </div>

                <Button type="submit" className="w-full min-h-[48px]" size="lg" disabled={loading}>
                  {loading ? 'Saving...' : 'Continue to Dashboard'}
                  <ArrowRight className="h-4 w-4" />
                </Button>

                <button
                  type="button"
                  onClick={() => {
                    setStep('phone');
                    void signOut();
                  }}
                  className="w-full min-h-[44px] text-center text-xs font-semibold text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer"
                >
                  Use a different mobile number
                </button>
              </form>
            ) : step === 'phone' ? (
              <form noValidate onSubmit={handleSendOtp} className="space-y-4">
                <div className="space-y-1">
                  <h2 className="font-display text-lg font-bold">Mobile Number Login</h2>
                  <p className="text-xs text-[var(--muted-foreground)]">
                    Sign in or create an account with a 6-digit SMS code.
                  </p>
                </div>

                <div>
                  <Label htmlFor="auth-phone">Mobile Number</Label>
                  <div className="flex gap-2">
                    <div className="w-[120px] shrink-0">
                      <Select
                        aria-label="Country code"
                        value={dialCode}
                        onChange={(e) => {
                          setDialCode(e.target.value);
                          if (error) setError(null);
                        }}
                      >
                        {COUNTRY_DIAL_OPTIONS.map((c) => (
                          <option key={`${c.code}-${c.dialCode}`} value={c.dialCode}>
                            {c.code} ({c.dialCode})
                          </option>
                        ))}
                      </Select>
                    </div>
                    <Input
                      ref={phoneInputRef}
                      id="auth-phone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel-national"
                      placeholder={selectedCountry.placeholder}
                      value={phoneInput}
                      onChange={(e) => {
                        setPhoneInput(e.target.value);
                        if (error) setError(null);
                      }}
                      className="flex-1 tabular-nums"
                      required
                    />
                  </div>
                </div>

                <Button type="submit" className="w-full min-h-[48px]" size="lg" disabled={loading}>
                  {loading ? 'Sending OTP...' : 'Send OTP'}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </form>
            ) : (
              <form noValidate onSubmit={handleOtpSubmit} className="space-y-4">
                <div className="space-y-1">
                  <h2 className="font-display text-lg font-bold">Enter 6-digit OTP</h2>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted-foreground)]">
                    <span className="font-medium tabular-nums">{formattedDisplay}</span>
                    <button
                      type="button"
                      onClick={handleEditNumber}
                      className="inline-flex min-h-[44px] items-center gap-1 font-semibold text-[#134E3D] hover:underline dark:text-[#6EE7B7] cursor-pointer"
                    >
                      <Pencil className="h-3 w-3" />
                      Edit Mobile Number
                    </button>
                  </div>
                </div>

                <div>
                  <Label htmlFor="otp-0">Verification Code</Label>
                  <div className="grid grid-cols-6 gap-2">
                    {otpDigits.map((digit, index) => (
                      <input
                        key={index}
                        id={`otp-${index}`}
                        ref={(el) => {
                          otpInputRefs.current[index] = el;
                        }}
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={index === 0 ? 6 : 1}
                        autoComplete={index === 0 ? 'one-time-code' : 'off'}
                        aria-label={`OTP digit ${index + 1}`}
                        value={digit}
                        onChange={(e) => handleOtpBoxChange(index, e.target.value)}
                        onKeyDown={(e) => handleOtpKeyDown(index, e)}
                        onPaste={handleOtpPaste}
                        disabled={loading}
                        className="h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--card)] text-center text-lg font-bold tabular-nums text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#134E3D] disabled:opacity-50 transition-smooth"
                      />
                    ))}
                  </div>
                </div>

                <Button
                  type="submit"
                  className="w-full min-h-[48px]"
                  size="lg"
                  disabled={loading || otpDigits.join('').length !== 6}
                >
                  {loading ? 'Verifying...' : 'Verify OTP'}
                  <ArrowRight className="h-4 w-4" />
                </Button>

                <div className="flex items-center justify-center pt-1">
                  {cooldownSec > 0 ? (
                    <p className="text-xs font-medium text-[var(--muted-foreground)] tabular-nums">
                      Resend OTP in {cooldownSec}s
                    </p>
                  ) : (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => void handleResendOtp()}
                      className="min-h-[44px] px-3 text-xs font-semibold text-[#134E3D] hover:underline dark:text-[#6EE7B7] cursor-pointer disabled:opacity-50"
                    >
                      Resend OTP
                    </button>
                  )}
                </div>
              </form>
            )}

            {!needsNameOnboarding && step === 'phone' && (
              <div className="pt-1">
                <InstallAppButton
                  variant="outline"
                  label="Install App"
                  className="w-full border-[#134E3D]/35 text-[#134E3D] hover:bg-[#DCEFE5]/60 dark:border-[#2D8A6B]/50 dark:text-[#6EE7B7]"
                />
              </div>
            )}
          </CardContent>
        </Card>

        {/* Visible Read-Only Share Notice */}
        <div className="flex items-start gap-2.5 rounded-2xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 text-xs text-[var(--foreground)] shadow-xs">
          <Link2 className="mt-0.5 h-4 w-4 shrink-0 text-[#134E3D] dark:text-[#6EE7B7]" />
          <p>
            <strong>Joining a trip?</strong> Members with a shared trip report link can view expenses and settlements directly without signing in.
          </p>
        </div>
      </div>
    </div>
  );
}

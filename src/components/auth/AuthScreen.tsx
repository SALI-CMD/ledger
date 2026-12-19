import { useState } from 'react';
import {
  ArrowRight,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  Lock,
  Mail,
  Moon,
  Sun,
  Wallet,
} from 'lucide-react';
import { InstallAppButton } from '@/components/pwa/InstallAppButton';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { useTripLedger } from '@/context/TripLedgerContext';
import { getRememberMePreference } from '@/lib/supabase';

type AuthTab = 'login' | 'signup' | 'forgot';

export function AuthScreen() {
  const {
    signInWithEmail,
    signUpWithEmail,
    resendVerificationEmail,
    sendPasswordReset,
    completePasswordReset,
    cancelPasswordReset,
    isPasswordRecovery,
    authError,
    clearAuthError,
    theme,
    toggleTheme,
    pendingInvitePreview,
    dismissPendingInvite,
  } = useTripLedger();

  const [tab, setTab] = useState<AuthTab>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(() => getRememberMePreference());
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [unverifiedEmail, setUnverifiedEmail] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const visibleError = error || authError;

  const resetMessages = () => {
    setError(null);
    clearAuthError();
    setInfo(null);
    setUnverifiedEmail(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();

    if (isPasswordRecovery) {
      if (password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      setLoading(true);
      try {
        const res = await completePasswordReset(password);
        if (res.error) setError(res.error);
      } finally {
        setLoading(false);
      }
      return;
    }

    if (tab === 'signup') {
      if (password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setLoading(true);
    try {
      if (tab === 'login') {
        const res = await signInWithEmail(email, password, rememberMe);
        if (res.error) {
          setError(res.error);
          if (res.unverifiedEmail) setUnverifiedEmail(true);
        }
      } else if (tab === 'signup') {
        const res = await signUpWithEmail(email, password);
        if (res.error) {
          setError(res.error);
        } else if (res.requiresEmailVerification) {
          setPassword('');
          setConfirmPassword('');
          setTab('login');
          setInfo(
            'Account created! We sent a verification link to your email. Click the link, then sign in below.'
          );
        }
      } else {
        const res = await sendPasswordReset(email);
        if (res.error) setError(res.error);
        else {
          setInfo(
            'Password reset link sent. Open the link in your email to create a new password.'
          );
        }
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const res = await resendVerificationEmail(email);
      if (res.error) setError(res.error);
      else {
        setUnverifiedEmail(false);
        setInfo(
          'Verification email sent. Check your inbox and click the link to activate your account.'
        );
      }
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
                    Sign in or create an account to join this trip automatically.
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
            {isPasswordRecovery ? (
              <div className="space-y-1 text-center">
                <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[#F3F3F3] text-[#111111] dark:bg-[#292929] dark:text-white">
                  <KeyRound className="h-5 w-5" />
                </div>
                <h2 className="font-display text-lg font-bold">Set New Password</h2>
                <p className="text-xs text-[var(--muted-foreground)]">
                  Choose a strong new password for your TripLedger account.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 rounded-full bg-[#F3F3F3] dark:bg-[#222222] p-1">
                <button
                  type="button"
                  onClick={() => {
                    setTab('login');
                    resetMessages();
                  }}
                  className={`min-h-[42px] rounded-full py-2 text-sm font-semibold transition-smooth cursor-pointer ${
                    tab === 'login' || tab === 'forgot'
                      ? 'bg-[#111111] text-white shadow-xs dark:bg-white dark:text-[#111111]'
                      : 'text-[var(--muted-foreground)]'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTab('signup');
                    resetMessages();
                  }}
                  className={`min-h-[42px] rounded-full py-2 text-sm font-semibold transition-smooth cursor-pointer ${
                    tab === 'signup'
                      ? 'bg-[#111111] text-white shadow-xs dark:bg-white dark:text-[#111111]'
                      : 'text-[var(--muted-foreground)]'
                  }`}
                >
                  Create Account
                </button>
              </div>
            )}

            {visibleError && (
              <div
                role="alert"
                className="rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300 space-y-2"
              >
                <p>{visibleError}</p>
                {unverifiedEmail && email.trim() && (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void handleResendVerification()}
                    className="font-bold underline hover:opacity-80 cursor-pointer"
                  >
                    Resend verification email
                  </button>
                )}
              </div>
            )}

            {info && (
              <div className="rounded-2xl border border-[var(--border)] bg-[#F3F3F3] px-3.5 py-2.5 text-xs font-medium text-[#111111] dark:bg-[#222222] dark:text-white">
                {info}
              </div>
            )}

            <form noValidate onSubmit={handleSubmit} className="space-y-4">
              {!isPasswordRecovery && (
                <div>
                  <Label htmlFor="auth-email">Email Address</Label>
                  <div className="relative">
                    <Mail className="absolute left-3.5 top-3.5 h-4 w-4 text-[var(--muted-foreground)]" />
                    <Input
                      id="auth-email"
                      type="email"
                      placeholder="name@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="pl-10"
                      autoComplete="email"
                      required
                    />
                  </div>
                </div>
              )}

              {(isPasswordRecovery || tab !== 'forgot') && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <Label htmlFor="auth-password" className="mb-0">
                      {isPasswordRecovery ? 'New Password' : 'Password'}
                    </Label>
                    {!isPasswordRecovery && tab === 'login' && (
                      <button
                        type="button"
                        onClick={() => {
                          setTab('forgot');
                          resetMessages();
                        }}
                        className="text-xs font-semibold text-[#111111] hover:underline dark:text-white cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-3.5 h-4 w-4 text-[var(--muted-foreground)]" />
                    <Input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      placeholder={
                        tab === 'signup' || isPasswordRecovery
                          ? 'Minimum 6 characters'
                          : 'Enter your password'
                      }
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="pl-10 pr-11"
                      autoComplete={
                        tab === 'login' && !isPasswordRecovery
                          ? 'current-password'
                          : 'new-password'
                      }
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      title={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-1 top-0.5 flex h-10 w-10 items-center justify-center rounded-full text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              )}

              {!isPasswordRecovery && tab === 'login' && (
                <label className="flex min-h-[36px] items-center gap-2 text-xs font-medium text-[var(--foreground)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="h-4 w-4 rounded border-[var(--border)] accent-[#111111]"
                  />
                  <span>Remember me</span>
                </label>
              )}

              {(isPasswordRecovery || tab === 'signup') && (
                <div>
                  <Label htmlFor="auth-confirm-password">
                    {isPasswordRecovery ? 'Confirm New Password' : 'Confirm Password'}
                  </Label>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-3.5 h-4 w-4 text-[var(--muted-foreground)]" />
                    <Input
                      id="auth-confirm-password"
                      type={showConfirmPassword ? 'text' : 'password'}
                      placeholder="Re-enter password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="pl-10 pr-11"
                      autoComplete="new-password"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((v) => !v)}
                      aria-label={
                        showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'
                      }
                      title={
                        showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'
                      }
                      className="absolute right-1 top-0.5 flex h-10 w-10 items-center justify-center rounded-full text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer"
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              )}

              <Button
                type="submit"
                className="w-full min-h-[50px] rounded-full text-sm font-bold shadow-[0_12px_26px_rgba(0,0,0,0.18)]"
                size="lg"
                disabled={loading}
                style={{
                  background:
                    theme === 'dark'
                      ? undefined
                      : 'linear-gradient(165deg, #383838 0%, #202020 45%, #0D0D0D 100%)',
                }}
              >
                {isPasswordRecovery
                  ? loading
                    ? 'Updating...'
                    : 'Update Password'
                  : tab === 'login'
                    ? loading
                      ? 'Signing in...'
                      : 'Sign In'
                    : tab === 'signup'
                      ? loading
                        ? 'Creating account...'
                        : 'Create Account'
                      : loading
                        ? 'Sending...'
                        : 'Send Reset Link'}
                <ArrowRight className="h-4 w-4" />
              </Button>

              {!isPasswordRecovery && tab === 'login' && (
                <p className="text-center text-xs text-[var(--muted-foreground)] pt-1">
                  New to TripLedger?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setTab('signup');
                      resetMessages();
                    }}
                    className="font-semibold text-[var(--foreground)] hover:underline cursor-pointer"
                  >
                    Create Account
                  </button>
                </p>
              )}

              {!isPasswordRecovery && tab === 'signup' && (
                <p className="text-center text-xs text-[var(--muted-foreground)] pt-1">
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setTab('login');
                      resetMessages();
                    }}
                    className="font-semibold text-[var(--foreground)] hover:underline cursor-pointer"
                  >
                    Sign In
                  </button>
                </p>
              )}

              {isPasswordRecovery && (
                <button
                  type="button"
                  onClick={() => void cancelPasswordReset()}
                  className="w-full min-h-[44px] text-center text-xs font-semibold text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer"
                >
                  Cancel and return to Sign In
                </button>
              )}

              {!isPasswordRecovery && tab === 'forgot' && (
                <button
                  type="button"
                  onClick={() => {
                    setTab('login');
                    resetMessages();
                  }}
                  className="w-full min-h-[44px] text-center text-xs font-semibold text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer"
                >
                  Back to Sign In
                </button>
              )}
            </form>

            {!isPasswordRecovery && (
              <div className="pt-1">
                <InstallAppButton
                  variant="outline"
                  label="Install App"
                  className="w-full rounded-full"
                />
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

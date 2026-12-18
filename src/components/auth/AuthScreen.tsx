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
  User,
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
  const [fullName, setFullName] = useState('');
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
      if (fullName.trim().length < 2) {
        setError('Please enter your full name.');
        return;
      }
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
        const res = await signUpWithEmail(email, password, fullName);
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

      <div className="w-full max-w-md space-y-4">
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

        {pendingInvitePreview?.valid && pendingInvitePreview.tripName && (
          <div className="rounded-2xl border border-[#134E3D]/25 bg-[#DCEFE5]/80 p-3.5 text-xs text-[#134E3D] dark:border-[#2D8A6B]/40 dark:bg-[#193229] dark:text-[#BCE3D1]">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#134E3D] text-white dark:bg-[#2D8A6B]">
                  <Link2 className="h-3.5 w-3.5" />
                </div>
                <div className="space-y-0.5">
                  <p className="font-bold text-sm">
                    Invited to {pendingInvitePreview.tripName}
                  </p>
                  <p className="text-[var(--muted-foreground)] dark:text-[#BCE3D1]/80">
                    Sign in or create an account with email and password to join this shared trip.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={dismissPendingInvite}
                className="shrink-0 text-[11px] font-semibold underline opacity-75 hover:opacity-100 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        <Card className="border-[var(--border)] shadow-md">
          <CardContent className="p-5 sm:p-6 space-y-5">
            {isPasswordRecovery ? (
              <div className="space-y-1 text-center">
                <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-[#DCEFE5] text-[#134E3D]">
                  <KeyRound className="h-5 w-5" />
                </div>
                <h2 className="font-display text-lg font-bold">Set New Password</h2>
                <p className="text-xs text-[var(--muted-foreground)]">
                  Choose a strong new password for your TripLedger account.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 rounded-xl bg-[var(--muted)] p-1">
                <button
                  type="button"
                  onClick={() => {
                    setTab('login');
                    resetMessages();
                  }}
                  className={`min-h-[44px] rounded-lg py-2 text-sm font-semibold transition-smooth cursor-pointer ${
                    tab === 'login' || tab === 'forgot'
                      ? 'bg-[var(--card)] text-[var(--foreground)] shadow-xs'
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
                  className={`min-h-[44px] rounded-lg py-2 text-sm font-semibold transition-smooth cursor-pointer ${
                    tab === 'signup'
                      ? 'bg-[var(--card)] text-[var(--foreground)] shadow-xs'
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
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300 space-y-2"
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
              <div className="rounded-xl border border-[#DCEFE5] bg-[#DCEFE5]/60 px-3.5 py-2.5 text-xs font-medium text-[#134E3D] dark:border-[#193229] dark:bg-[#193229] dark:text-[#BCE3D1]">
                {info}
              </div>
            )}

            <form noValidate onSubmit={handleSubmit} className="space-y-4">
              {!isPasswordRecovery && tab === 'signup' && (
                <div>
                  <Label htmlFor="auth-name">Full Name</Label>
                  <div className="relative">
                    <User className="absolute left-3.5 top-3.5 h-4 w-4 text-[var(--muted-foreground)]" />
                    <Input
                      id="auth-name"
                      type="text"
                      placeholder="e.g., Arjun Nair"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="pl-10"
                      autoComplete="name"
                      required
                    />
                  </div>
                </div>
              )}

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
                        className="text-xs font-semibold text-[#134E3D] hover:underline dark:text-[#6EE7B7] cursor-pointer"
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
                      className="absolute right-1 top-0.5 flex h-10 w-10 items-center justify-center rounded-lg text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer"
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
                    className="h-4 w-4 rounded border-[var(--border)] accent-[#134E3D]"
                  />
                  <span>Remember me on this device</span>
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
                      className="absolute right-1 top-0.5 flex h-10 w-10 items-center justify-center rounded-lg text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer"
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

              <Button type="submit" className="w-full min-h-[48px]" size="lg" disabled={loading}>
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
            <strong>Joining a trip?</strong> Members with a shared trip report link can view expenses and settlements directly without creating an account.
          </p>
        </div>
      </div>
    </div>
  );
}

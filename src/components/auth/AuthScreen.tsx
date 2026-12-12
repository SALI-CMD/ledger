import { useState } from 'react';
import { ArrowRight, Eye, EyeOff, Link2, Lock, Mail, Moon, Play, Sun, User, Wallet } from 'lucide-react';
import { InstallAppButton } from '@/components/pwa/InstallAppButton';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { useTripLedger } from '@/context/TripLedgerContext';

type AuthTab = 'login' | 'signup' | 'forgot';

function GoogleGIcon() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

export function AuthScreen() {
  const {
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
    sendPasswordReset,
    launchDemo,
    theme,
    toggleTheme,
    authMode,
  } = useTripLedger();

  const [tab, setTab] = useState<AuthTab>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      if (tab === 'login') {
        const res = await signInWithEmail(email, password);
        if (res.error) setError(res.error);
      } else if (tab === 'signup') {
        const res = await signUpWithEmail(email, password, fullName);
        if (res.error) setError(res.error);
        else if (authMode === 'supabase') {
          setInfo('Check your inbox to confirm your email if required.');
        }
      } else {
        const res = await sendPasswordReset(email);
        if (res.error) setError(res.error);
        else setInfo('Password reset link sent. Check your inbox.');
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

        {/* Prominent Demo CTA Banner */}
        <div className="rounded-2xl border border-[#134E3D]/20 bg-[#DCEFE5]/60 p-3.5 dark:border-[#2D8A6B]/40 dark:bg-[#193229]/60">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#134E3D] dark:text-[#BCE3D1]">
                Explore Wayanad Trip sample
              </p>
              <p className="text-xs text-[#244E40] dark:text-[#A8B9B1]">
                10 members · ₹25,000 pooled · live splits
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              className="shrink-0 min-h-[44px] px-3.5"
              onClick={launchDemo}
            >
              <Play className="h-3.5 w-3.5" />
              Launch Instant Demo
            </Button>
          </div>
        </div>

        <Card className="border-[var(--border)] shadow-md">
          <CardContent className="p-5 sm:p-6 space-y-5">
            {/* Tabs */}
            <div className="grid grid-cols-2 rounded-xl bg-[var(--muted)] p-1">
              <button
                type="button"
                onClick={() => {
                  setTab('login');
                  setError(null);
                  setInfo(null);
                }}
                className={`min-h-[40px] rounded-lg py-2 text-sm font-semibold transition-smooth cursor-pointer ${
                  tab === 'login'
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
                  setError(null);
                  setInfo(null);
                }}
                className={`min-h-[40px] rounded-lg py-2 text-sm font-semibold transition-smooth cursor-pointer ${
                  tab === 'signup'
                    ? 'bg-[var(--card)] text-[var(--foreground)] shadow-xs'
                    : 'text-[var(--muted-foreground)]'
                }`}
              >
                Create Account
              </button>
            </div>

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
                {error}
              </div>
            )}
            {info && (
              <div className="rounded-xl border border-[#DCEFE5] bg-[#DCEFE5]/60 px-3.5 py-2.5 text-xs font-medium text-[#134E3D] dark:border-[#193229] dark:bg-[#193229] dark:text-[#BCE3D1]">
                {info}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {tab === 'signup' && (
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
                      required
                    />
                  </div>
                </div>
              )}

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

              {tab !== 'forgot' && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <Label htmlFor="auth-password" className="mb-0">
                      Password
                    </Label>
                    {tab === 'login' && (
                      <button
                        type="button"
                        onClick={() => {
                          setTab('forgot');
                          setError(null);
                          setInfo(null);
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
                      placeholder="Enter your password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="pl-10 pr-11"
                      autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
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

              <Button type="submit" className="w-full" size="lg" disabled={loading}>
                {tab === 'login'
                  ? 'Sign In'
                  : tab === 'signup'
                    ? 'Create Account'
                    : 'Send Reset Link'}
                <ArrowRight className="h-4 w-4" />
              </Button>

              {tab === 'forgot' && (
                <button
                  type="button"
                  onClick={() => setTab('login')}
                  className="w-full text-center text-xs font-semibold text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer"
                >
                  Back to Sign In
                </button>
              )}
            </form>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-[var(--border)]" />
              <span className="mx-3 shrink-0 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
                Or continue with
              </span>
              <div className="flex-grow border-t border-[var(--border)]" />
            </div>

            <div className="grid grid-cols-1 gap-2.5">
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={async () => {
                  setError(null);
                  setInfo(null);
                  const res = await signInWithGoogle();
                  if (res.error) setError(res.error);
                }}
              >
                <GoogleGIcon />
                Continue with Google
              </Button>
              <InstallAppButton
                variant="outline"
                label="Install App"
                className="w-full border-[#134E3D]/35 text-[#134E3D] hover:bg-[#DCEFE5]/60 dark:border-[#2D8A6B]/50 dark:text-[#6EE7B7]"
              />
            </div>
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

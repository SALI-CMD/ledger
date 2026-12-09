import { useState } from 'react';
import { ArrowRight, KeyRound, Lock, Mail, Moon, Sun, User, Wallet } from 'lucide-react';
import { InstallAppButton } from '@/components/pwa/InstallAppButton';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { useTripLedger } from '@/context/TripLedgerContext';

type AuthTab = 'login' | 'signup' | 'forgot';

export function AuthScreen() {
  const {
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
    sendPasswordReset,
    continueAsDemoOrganizer,
    theme,
    toggleTheme,
    authMode,
  } = useTripLedger();

  const [tab, setTab] = useState<AuthTab>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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

  return (
    <div className="min-h-screen bg-[var(--background)] px-4 pt-[max(2rem,env(safe-area-inset-top,0px))] pb-[max(2rem,env(safe-area-inset-bottom,0px))] flex flex-col items-center justify-center">
      <div className="fixed right-4 top-[max(1rem,env(safe-area-inset-top,0px))]">
        <Button
          variant="outline"
          size="icon"
          onClick={toggleTheme}
          aria-label="Toggle theme"
          className="rounded-full"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </Button>
      </div>

      <div className="w-full max-w-md space-y-6">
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
            {/* Tabs */}
            <div className="grid grid-cols-2 rounded-xl bg-[var(--muted)] p-1">
              <button
                type="button"
                onClick={() => {
                  setTab('login');
                  setError(null);
                  setInfo(null);
                }}
                className={`rounded-lg py-2 text-sm font-semibold transition-smooth cursor-pointer ${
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
                className={`rounded-lg py-2 text-sm font-semibold transition-smooth cursor-pointer ${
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
                      placeholder="Arjun Nair"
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
                    placeholder="organizer@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="pl-10"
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
                      type="password"
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="pl-10"
                      required
                    />
                  </div>
                </div>
              )}

              <Button type="submit" className="w-full" size="lg" disabled={loading}>
                {tab === 'login'
                  ? 'Sign In'
                  : tab === 'signup'
                    ? 'Create Organizer Account'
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
                onClick={() => void signInWithGoogle()}
              >
                <KeyRound className="h-4 w-4 text-[#134E3D] dark:text-[#6EE7B7]" />
                Continue with Google
              </Button>
              <Button
                type="button"
                variant="secondary"
                className="w-full"
                onClick={continueAsDemoOrganizer}
              >
                Launch Instant Demo (Wayanad Trip)
              </Button>
              <InstallAppButton
                variant="outline"
                label="Install App"
                className="w-full border-[#134E3D]/35 text-[#134E3D] hover:bg-[#DCEFE5]/60 dark:border-[#2D8A6B]/50 dark:text-[#6EE7B7]"
              />
            </div>
          </CardContent>
        </Card>

        <p className="text-center text-xs text-[var(--muted-foreground)]">
          Team members with a shared trip report link do not need an account.
        </p>
      </div>
    </div>
  );
}

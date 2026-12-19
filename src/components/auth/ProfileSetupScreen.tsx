import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  AtSign,
  Check,
  Link2,
  Loader2,
  LogOut,
  Moon,
  Sun,
  User,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { useTripLedger } from '@/context/TripLedgerContext';
import {
  normalizeUsernameInput,
  PROFILE_AVATARS,
  suggestUsernameFromName,
  USERNAME_REGEX,
} from '@/lib/avatars';

export function ProfileSetupScreen() {
  const {
    user,
    checkUsernameAvailable,
    completeProfileSetup,
    signOut,
    theme,
    toggleTheme,
    pendingInvitePreview,
  } = useTripLedger();

  const [selectedAvatarId, setSelectedAvatarId] = useState<'male' | 'female'>('male');
  const [fullName, setFullName] = useState(() => user?.fullName?.trim() || '');
  const [username, setUsername] = useState(() =>
    user?.username?.trim() || suggestUsernameFromName(user?.fullName?.trim() || '')
  );
  const [usernameEdited, setUsernameEdited] = useState(Boolean(user?.username));

  const [availability, setAvailability] = useState<
    'idle' | 'checking' | 'available' | 'taken' | 'invalid'
  >('idle');
  const [availabilityMsg, setAvailabilityMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const checkSeqRef = useRef(0);

  // Auto-suggest username when Full Name changes until user customizes it
  useEffect(() => {
    if (usernameEdited) return;
    setUsername(suggestUsernameFromName(fullName));
  }, [fullName, usernameEdited]);

  // Debounced live username availability check
  useEffect(() => {
    const clean = username.trim().toLowerCase();
    if (!clean) {
      setAvailability('idle');
      setAvailabilityMsg(null);
      return;
    }
    if (!USERNAME_REGEX.test(clean)) {
      setAvailability('invalid');
      setAvailabilityMsg('Use 3–24 lowercase letters, numbers, or underscores.');
      return;
    }

    const seq = ++checkSeqRef.current;
    setAvailability('checking');
    setAvailabilityMsg('Checking availability...');

    const timer = setTimeout(() => {
      void checkUsernameAvailable(clean).then((res) => {
        if (seq !== checkSeqRef.current) return;
        if (res.available) {
          setAvailability('available');
          setAvailabilityMsg('Username is available');
        } else {
          setAvailability('taken');
          setAvailabilityMsg(res.error || 'That username is already taken.');
        }
      });
    }, 320);

    return () => clearTimeout(timer);
  }, [username, checkUsernameAvailable]);

  const handleContinue = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedName = fullName.trim();
    const cleanUsername = username.trim().toLowerCase();
    const avatar = PROFILE_AVATARS.find((a) => a.id === selectedAvatarId) ?? PROFILE_AVATARS[0];

    if (trimmedName.length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (!USERNAME_REGEX.test(cleanUsername)) {
      setError('Username must be 3–24 lowercase letters, numbers, or underscores.');
      return;
    }

    setSubmitting(true);
    try {
      const check = await checkUsernameAvailable(cleanUsername);
      if (!check.available) {
        setAvailability('taken');
        setAvailabilityMsg(check.error || 'That username is already taken.');
        setError(check.error || 'That username is already taken. Please choose another.');
        return;
      }

      const res = await completeProfileSetup({
        fullName: trimmedName,
        username: cleanUsername,
        avatarUrl: avatar.url,
      });
      if (!res.ok) {
        setError(res.error || 'Could not save your profile. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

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
        <div className="text-center space-y-1.5">
          <h1 className="font-display text-2xl font-extrabold tracking-tight">
            Set up your profile
          </h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            Choose an avatar, your name, and a unique username.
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
              Joining <strong className="text-white">{pendingInvitePreview.tripName}</strong>{' '}
              right after setup
            </span>
          </div>
        )}

        <Card className="rounded-[32px] border-[var(--border)] shadow-[0_12px_36px_rgba(0,0,0,0.06)]">
          <CardContent className="p-6 sm:p-7">
            <form noValidate onSubmit={(e) => void handleContinue(e)} className="space-y-5">
              {/* Two Selectable Avatars (Male & Female) */}
              <div>
                <Label className="text-center mb-3">Choose Avatar</Label>
                <div className="grid grid-cols-2 gap-3.5">
                  {PROFILE_AVATARS.map((av) => {
                    const selected = selectedAvatarId === av.id;
                    return (
                      <button
                        key={av.id}
                        type="button"
                        onClick={() => setSelectedAvatarId(av.id)}
                        aria-pressed={selected}
                        className={`relative flex flex-col items-center gap-2 rounded-3xl border p-4 transition-smooth cursor-pointer ${
                          selected
                            ? 'border-[#111111] bg-[#F3F3F3] ring-1 ring-[#111111] dark:border-white dark:bg-[#222222] dark:ring-white'
                            : 'border-[var(--border)] bg-[var(--card)] hover:bg-[#F3F3F3]/60 dark:hover:bg-[#1E1E1E]'
                        }`}
                      >
                        <img
                          src={av.url}
                          alt={`${av.label} avatar`}
                          className="h-16 w-16 rounded-full object-cover shadow-sm"
                        />
                        <span className="text-xs font-semibold">{av.label}</span>
                        {selected && (
                          <span className="absolute right-3 top-3 flex h-5 w-5 items-center justify-center rounded-full bg-[#111111] text-white dark:bg-white dark:text-[#111111]">
                            <Check className="h-3 w-3" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
                >
                  {error}
                </div>
              )}

              {/* Full Name */}
              <div>
                <Label htmlFor="setup-fullname">Full Name</Label>
                <div className="relative">
                  <User className="absolute left-3.5 top-3.5 h-4 w-4 text-[var(--muted-foreground)]" />
                  <Input
                    id="setup-fullname"
                    type="text"
                    placeholder="e.g., Arjun Nair"
                    value={fullName}
                    onChange={(e) => {
                      setFullName(e.target.value);
                      if (error) setError(null);
                    }}
                    className="pl-10"
                    autoComplete="name"
                    autoFocus
                    required
                  />
                </div>
              </div>

              {/* Unique Username */}
              <div>
                <Label htmlFor="setup-username">Unique Username</Label>
                <div className="relative">
                  <AtSign className="absolute left-3.5 top-3.5 h-4 w-4 text-[var(--muted-foreground)]" />
                  <Input
                    id="setup-username"
                    type="text"
                    placeholder="e.g., arjun_nair"
                    value={username}
                    onChange={(e) => {
                      setUsernameEdited(true);
                      setUsername(normalizeUsernameInput(e.target.value));
                      if (error) setError(null);
                    }}
                    className="pl-10 pr-10 font-mono text-xs sm:text-sm"
                    autoComplete="username"
                    required
                  />
                  <span className="absolute right-3.5 top-3.5 flex items-center">
                    {availability === 'checking' && (
                      <Loader2 className="h-4 w-4 animate-spin text-[var(--muted-foreground)]" />
                    )}
                    {availability === 'available' && (
                      <Check className="h-4 w-4 text-[#111111] dark:text-white" />
                    )}
                    {(availability === 'taken' || availability === 'invalid') && (
                      <X className="h-4 w-4 text-red-600" />
                    )}
                  </span>
                </div>
                {availabilityMsg && (
                  <p
                    className={`mt-1.5 text-xs font-medium ${
                      availability === 'taken' || availability === 'invalid'
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-[var(--muted-foreground)]'
                    }`}
                  >
                    {availabilityMsg}
                  </p>
                )}
              </div>

              <Button
                type="submit"
                size="lg"
                disabled={
                  submitting ||
                  availability === 'checking' ||
                  availability === 'taken' ||
                  availability === 'invalid'
                }
                className="w-full min-h-[50px] rounded-full text-sm font-bold shadow-[0_12px_26px_rgba(0,0,0,0.18)]"
                style={{
                  background:
                    theme === 'dark'
                      ? undefined
                      : 'linear-gradient(165deg, #383838 0%, #202020 45%, #0D0D0D 100%)',
                }}
              >
                {submitting ? 'Saving...' : 'Continue'}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

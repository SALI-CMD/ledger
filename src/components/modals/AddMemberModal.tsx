import { useEffect, useRef, useState } from 'react';
import { Check, Loader2, Search, UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input, Label } from '@/components/ui/input';
import { useTripLedger } from '@/context/TripLedgerContext';
import { getCurrencyConfig, toMinorUnits } from '@/lib/currency';
import type { Member, RegisteredUserMatch } from '@/types';

interface AddMemberModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingMember?: Member | null;
}

export function AddMemberModal({
  open,
  onOpenChange,
  editingMember,
}: AddMemberModalProps) {
  const {
    activeTrip,
    isOnline,
    isActiveTripAdmin,
    searchRegisteredUsers,
    inviteUserToTrip,
    updateMember,
    pushToast,
  } = useTripLedger();

  // Search state (for adding registered users)
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<RegisteredUserMatch[]>([]);
  const [searching, setSearching] = useState(false);
  const [invitingUserId, setInvitingUserId] = useState<string | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);

  // Edit existing member state (Trip Lead only)
  const [name, setName] = useState('');
  const [fundDigits, setFundDigits] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const searchSeqRef = useRef(0);

  useEffect(() => {
    if (!open || !activeTrip) return;
    setSearchError(null);
    setNameError(null);

    if (editingMember) {
      const currencyCfg = getCurrencyConfig(activeTrip.currency);
      const minor = typeof editingMember.fundMinor === 'number' ? editingMember.fundMinor : 0;
      const major = Math.round(minor / Math.pow(10, currencyCfg.decimals));
      setName(editingMember.fullName);
      setFundDigits(major > 0 ? String(major) : '');
      const timer = requestAnimationFrame(() => nameInputRef.current?.focus());
      return () => cancelAnimationFrame(timer);
    } else {
      setQuery('');
      setResults([]);
      const timer = requestAnimationFrame(() => searchInputRef.current?.focus());
      return () => cancelAnimationFrame(timer);
    }
  }, [open, editingMember, activeTrip]);

  // Debounced user search
  useEffect(() => {
    if (!open || editingMember || !activeTrip) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setSearching(false);
      setSearchError(null);
      return;
    }
    if (!isOnline) {
      setSearching(false);
      setSearchError('Connect to the internet to search registered users.');
      return;
    }

    const seq = ++searchSeqRef.current;
    setSearching(true);
    setSearchError(null);

    const timer = setTimeout(() => {
      void searchRegisteredUsers(trimmed, activeTrip.id)
        .then((matches) => {
          if (seq !== searchSeqRef.current) return;
          setResults(matches);
        })
        .catch(() => {
          if (seq !== searchSeqRef.current) return;
          setSearchError('Unable to search right now. Please try again.');
        })
        .finally(() => {
          if (seq === searchSeqRef.current) setSearching(false);
        });
    }, 260);

    return () => clearTimeout(timer);
  }, [open, editingMember, activeTrip, query, isOnline, searchRegisteredUsers]);

  if (!activeTrip) return null;
  const currencyCfg = getCurrencyConfig(activeTrip.currency);
  const symbol = currencyCfg.symbol.trim();

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMember || !isActiveTripAdmin) return;
    const trimmedName = name.trim();
    if (!trimmedName) {
      setNameError('Enter a name');
      nameInputRef.current?.focus();
      return;
    }
    const fundMinor = fundDigits ? toMinorUnits(fundDigits, currencyCfg.decimals) : 0;
    updateMember(editingMember.id, {
      fullName: trimmedName,
      fundMinor,
      payMode: editingMember.payMode ?? 'cash',
    });
    pushToast({ title: 'Member updated', variant: 'success' });
    onOpenChange(false);
  };

  const handleInviteUser = async (match: RegisteredUserMatch) => {
    if (!activeTrip || match.alreadyMember || match.pendingInvite) return;
    setInvitingUserId(match.userId);
    setSearchError(null);
    try {
      const res = await inviteUserToTrip(activeTrip.id, match.userId);
      if (!res.ok) {
        setSearchError(res.error ?? 'Could not send invitation.');
        return;
      }
      setResults((prev) =>
        prev.map((item) =>
          item.userId === match.userId ? { ...item, pendingInvite: true } : item
        )
      );
    } finally {
      setInvitingUserId(null);
    }
  };

  const renderInitials = (fullName: string) =>
    fullName
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('') || 'U';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          if (editingMember) nameInputRef.current?.focus();
          else searchInputRef.current?.focus();
        }}
      >
        <DialogHeader>
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F3F3F3] text-[#111111] dark:bg-[#292929] dark:text-white">
              <UserPlus className="h-4 w-4" />
            </div>
            <DialogTitle>{editingMember ? 'Edit member' : 'Add member'}</DialogTitle>
          </div>
        </DialogHeader>

        {editingMember ? (
          <form noValidate onSubmit={handleEditSubmit} className="space-y-4">
            <div>
              <Label htmlFor="mem-name">Name</Label>
              <Input
                ref={nameInputRef}
                id="mem-name"
                type="text"
                autoFocus
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (nameError) setNameError(null);
                }}
                aria-invalid={Boolean(nameError)}
                className={nameError ? 'border-red-500 focus-visible:ring-red-500' : undefined}
              />
              {nameError && (
                <p role="alert" className="mt-1.5 text-xs font-semibold text-red-600 dark:text-red-400">
                  {nameError}
                </p>
              )}
            </div>

            <div>
              <Label htmlFor="mem-fund">Fund ({symbol})</Label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-[var(--muted-foreground)]">
                  {symbol}
                </span>
                <Input
                  id="mem-fund"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  placeholder="0"
                  value={fundDigits}
                  onChange={(e) => setFundDigits(e.target.value.replace(/\D/g, ''))}
                  className="pl-8 tabular-nums"
                />
              </div>
            </div>

            <Button type="submit" className="w-full min-h-[48px] rounded-full" size="lg">
              Save member
            </Button>
          </form>
        ) : (
          <div className="space-y-4">
            <div>
              <Label htmlFor="user-search-input">Search Users</Label>
              <div className="relative">
                <Search className="absolute left-3.5 top-3.5 h-4 w-4 text-[var(--muted-foreground)]" />
                <Input
                  ref={searchInputRef}
                  id="user-search-input"
                  type="text"
                  placeholder="Name, @username, or user ID..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="pl-10 pr-10"
                />
                {searching && (
                  <Loader2 className="absolute right-3.5 top-3.5 h-4 w-4 animate-spin text-[var(--muted-foreground)]" />
                )}
              </div>
            </div>

            {searchError && (
              <div className="rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
                {searchError}
              </div>
            )}

            <div className="max-h-72 overflow-y-auto space-y-2">
              {!query.trim() ? (
                <p className="py-6 text-center text-xs text-[var(--muted-foreground)]">
                  Search registered TripLedger users by name, @username, or ID to invite them to{' '}
                  <strong>{activeTrip.name}</strong>.
                </p>
              ) : searching && results.length === 0 ? (
                <p className="py-6 text-center text-xs text-[var(--muted-foreground)]">
                  Searching...
                </p>
              ) : results.length === 0 ? (
                <p className="py-6 text-center text-xs text-[var(--muted-foreground)]">
                  No matching registered users found.
                </p>
              ) : (
                results.map((u) => {
                  const isBusy = invitingUserId === u.userId;
                  return (
                    <div
                      key={u.userId}
                      className="flex items-center justify-between gap-3 rounded-2xl bg-[#F3F3F3] dark:bg-[#1E1E1E] px-3.5 py-2.5"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white text-xs font-bold text-[#111111] dark:bg-[#292929] dark:text-white">
                          {u.avatarUrl ? (
                            <img
                              src={u.avatarUrl}
                              alt={u.fullName}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            renderInitials(u.fullName)
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold truncate">{u.fullName}</p>
                          {u.username && (
                            <p className="text-xs text-[var(--muted-foreground)] truncate">
                              @{u.username}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="shrink-0">
                        {u.alreadyMember ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-white dark:bg-[#292929] px-3 py-1.5 text-xs font-semibold text-[var(--muted-foreground)]">
                            <Check className="h-3 w-3" />
                            Added
                          </span>
                        ) : u.pendingInvite ? (
                          <span className="inline-flex items-center rounded-full border border-[var(--border)] bg-white dark:bg-[#292929] px-3 py-1.5 text-xs font-semibold text-[var(--muted-foreground)]">
                            Invited
                          </span>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => void handleInviteUser(u)}
                            className="rounded-full min-h-[36px] px-4"
                          >
                            {isBusy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              'Add'
                            )}
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

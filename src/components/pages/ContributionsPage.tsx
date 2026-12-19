import { useEffect, useMemo, useRef, useState } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  AlertCircle,
  Check,
  MoreVertical,
  Share2,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useTripLedger } from '@/context/TripLedgerContext';
import { formatCurrency, getCurrencyConfig, toMinorUnits } from '@/lib/currency';
import type { Member, MemberPayMode } from '@/types';

interface ContributionsPageProps {
  onAddMember: () => void;
  onEditMember: (member: Member) => void;
  onShareTrip?: () => void;
}

function memberFundMajorDigits(member: Member, decimals: number): string {
  const minor = typeof member.fundMinor === 'number' ? member.fundMinor : 0;
  if (minor <= 0) return '';
  const major = Math.round(minor / Math.pow(10, decimals));
  return major > 0 ? String(major) : '';
}

export function ContributionsPage({
  onAddMember,
  onEditMember,
  onShareTrip,
}: ContributionsPageProps) {
  const {
    activeTrip,
    activeSummary,
    isActiveTripAdmin,
    tripMembers,
    tripContributions,
    updateMember,
    updateMemberFund,
    deleteMember,
    pushToast,
  } = useTripLedger();

  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deleteBlockedMsg, setDeleteBlockedMsg] = useState<string | null>(null);

  const timersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const savedBadgeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const currencyCode = activeTrip?.currency ?? 'INR';
  const currencyCfg = getCurrencyConfig(currencyCode);

  useEffect(() => {
    setConfirmDeleteId(null);
    setDeleteBlockedMsg(null);
  }, [activeTrip?.id]);

  // Sync initial / external member fund values into drafts without clobbering active typing
  useEffect(() => {
    if (!activeTrip) return;
    const legacySumByMember = new Map<string, number>();
    for (const ct of tripContributions) {
      legacySumByMember.set(
        ct.memberId,
        (legacySumByMember.get(ct.memberId) ?? 0) + ct.amountMinor
      );
    }

    setDrafts((prev) => {
      const next: Record<string, string> = {};
      for (const m of tripMembers) {
        if (timersRef.current[m.id] && prev[m.id] !== undefined) {
          next[m.id] = prev[m.id];
          continue;
        }
        const resolvedMinor =
          typeof m.fundMinor === 'number'
            ? m.fundMinor
            : (legacySumByMember.get(m.id) ?? 0);
        next[m.id] =
          resolvedMinor > 0
            ? String(Math.round(resolvedMinor / Math.pow(10, currencyCfg.decimals)))
            : '';
      }
      return next;
    });
  }, [activeTrip?.id, tripMembers, tripContributions, currencyCfg.decimals]);

  // Flush timer refs on unmount
  useEffect(() => {
    return () => {
      Object.values(timersRef.current).forEach((t) => clearTimeout(t));
      if (savedBadgeTimerRef.current) clearTimeout(savedBadgeTimerRef.current);
    };
  }, []);

  const totalFundMinor = useMemo(() => {
    return tripMembers.reduce((sum, m) => {
      const raw = drafts[m.id] ?? memberFundMajorDigits(m, currencyCfg.decimals);
      const minor = raw ? toMinorUnits(raw, currencyCfg.decimals) : 0;
      return sum + Math.max(0, minor);
    }, 0);
  }, [drafts, tripMembers, currencyCfg.decimals]);

  if (!activeTrip) {
    return (
      <Card>
        <CardContent className="p-8 text-center text-sm text-[var(--muted-foreground)]">
          Select or create a trip first to manage member contributions.
        </CardContent>
      </Card>
    );
  }

  const isReadOnly = activeTrip.readOnly || !isActiveTripAdmin;
  const symbol = currencyCfg.symbol.trim();
  const shareByMemberId = new Map(
    (activeSummary?.memberSummaries ?? []).map((ms) => [ms.memberId, ms.allocatedExpenseShareMinor])
  );

  const flashSaved = () => {
    setErrorMsg(null);
    setSaveState('saved');
    if (savedBadgeTimerRef.current) clearTimeout(savedBadgeTimerRef.current);
    savedBadgeTimerRef.current = setTimeout(() => {
      setSaveState('idle');
    }, 2000);
  };

  const commitMemberFund = (memberId: string, digits: string) => {
    try {
      const minor = digits ? toMinorUnits(digits, currencyCfg.decimals) : 0;
      updateMemberFund(memberId, minor);
      flashSaved();
    } catch {
      setSaveState('error');
      setErrorMsg('Could not save contribution. Try again.');
    }
  };

  const handleAmountChange = (memberId: string, rawValue: string) => {
    if (isReadOnly) return;
    // Numbers only: strip all non-digits
    const digits = rawValue.replace(/\D/g, '');
    setDrafts((prev) => ({ ...prev, [memberId]: digits }));
    setSaveState('saving');
    setErrorMsg(null);

    if (timersRef.current[memberId]) {
      clearTimeout(timersRef.current[memberId]);
    }
    timersRef.current[memberId] = setTimeout(() => {
      delete timersRef.current[memberId];
      commitMemberFund(memberId, digits);
    }, 500);
  };

  const handleAmountBlur = (memberId: string) => {
    if (isReadOnly) return;
    if (timersRef.current[memberId]) {
      clearTimeout(timersRef.current[memberId]);
      delete timersRef.current[memberId];
      commitMemberFund(memberId, drafts[memberId] ?? '');
    }
  };

  const handleTogglePayMode = (member: Member) => {
    if (isReadOnly) return;
    const current: MemberPayMode = member.payMode === 'gpay' ? 'gpay' : 'cash';
    const next: MemberPayMode = current === 'cash' ? 'gpay' : 'cash';
    updateMember(member.id, { payMode: next });
    flashSaved();
  };

  const handleConfirmDelete = (member: Member) => {
    if (isReadOnly) return;
    const res = deleteMember(member.id);
    setConfirmDeleteId(null);
    if (!res.ok && res.error) {
      setDeleteBlockedMsg(res.error);
      pushToast({ title: res.error, variant: 'error' });
    } else {
      setDeleteBlockedMsg(null);
    }
  };

  return (
    <div className="space-y-4 max-w-2xl">
      {/* Header + Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h1 className="font-display text-2xl font-extrabold tracking-tight">Members</h1>
          {saveState === 'saved' && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#F3F3F3] px-2.5 py-0.5 text-xs font-semibold text-[#111111] dark:bg-[#292929] dark:text-white">
              <Check className="h-3.5 w-3.5" />
              Saved
            </span>
          )}
          {saveState === 'saving' && (
            <span className="text-xs font-medium text-[var(--muted-foreground)]">
              Saving...
            </span>
          )}
          {saveState === 'error' && errorMsg && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 dark:text-red-400">
              <AlertCircle className="h-3.5 w-3.5" />
              {errorMsg}
            </span>
          )}
        </div>

        {isActiveTripAdmin && (
          <div className="flex items-center gap-2">
            {onShareTrip && (
              <Button type="button" variant="outline" size="sm" className="rounded-full" onClick={onShareTrip}>
                <Share2 className="h-3.5 w-3.5" />
                Invite
              </Button>
            )}
            {!isReadOnly && (
              <Button type="button" variant="default" size="sm" className="rounded-full" onClick={onAddMember}>
                <UserPlus className="h-3.5 w-3.5" />
                Add Member
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Total Fund & Share Summary */}
      <div
        className="rounded-[32px] p-5 sm:p-6 text-white shadow-[0_18px_40px_rgba(0,0,0,0.18)] border border-white/10"
        style={{ background: 'linear-gradient(165deg, #383838 0%, #202020 45%, #0D0D0D 100%)' }}
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-white/55">
              Money Collected
            </p>
            <p className="font-display text-3xl sm:text-4xl font-extrabold tabular-nums mt-1 bg-gradient-to-b from-white via-[#F0F0F0] to-[#9E9E9E] bg-clip-text text-transparent">
              {formatCurrency(totalFundMinor, currencyCode)}
            </p>
          </div>
          <div className="text-right text-xs text-white/75">
            <p className="font-semibold text-white">
              {tripMembers.length} {tripMembers.length === 1 ? 'member' : 'members'}
            </p>
            <p className="mt-0.5 text-white/60">
              Share {formatCurrency(activeSummary?.averageExpensePerPersonMinor ?? 0, currencyCode)}/person
            </p>
          </div>
        </div>
      </div>

      {!isActiveTripAdmin && (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--muted)]/60 px-3.5 py-2.5 text-xs font-medium text-[var(--muted-foreground)]">
          View-only access. Only the trip admin can add members or edit pooled fund contributions.
        </div>
      )}

      {deleteBlockedMsg && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
        >
          <span className="flex items-center gap-2 min-w-0">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span className="break-words">{deleteBlockedMsg}</span>
          </span>
          <button
            type="button"
            onClick={() => setDeleteBlockedMsg(null)}
            aria-label="Dismiss message"
            className="flex h-11 w-11 -my-2 -mr-2 shrink-0 items-center justify-center rounded-xl hover:bg-red-100 dark:hover:bg-red-900/40 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Member List */}
      {tripMembers.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#F3F3F3] text-[#111111] dark:bg-[#292929] dark:text-white">
              <Users className="h-6 w-6" strokeWidth={1.75} />
            </div>
            <p className="font-display text-lg font-bold">No members yet</p>
            <p className="text-sm text-[var(--muted-foreground)]">
              Add members to record how much each person put into the trip fund.
            </p>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0 divide-y divide-[var(--border)]">
            {tripMembers.map((member) => {
              const initials = member.fullName
                .split(' ')
                .filter(Boolean)
                .map((p) => p[0])
                .join('')
                .slice(0, 2)
                .toUpperCase();

              const value = drafts[member.id] ?? '';
              const payMode: MemberPayMode = member.payMode === 'gpay' ? 'gpay' : 'cash';
              const isConfirmingDelete = confirmDeleteId === member.id;

              if (isConfirmingDelete) {
                return (
                  <div
                    key={member.id}
                    className="flex flex-wrap items-center justify-between gap-2 bg-red-50/70 px-3.5 py-2.5 sm:px-4 dark:bg-red-950/25"
                  >
                    <p className="min-w-0 flex-1 text-sm font-semibold text-red-700 dark:text-red-300 truncate">
                      Delete {member.fullName}?
                    </p>
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="min-h-[44px]"
                        onClick={() => setConfirmDeleteId(null)}
                      >
                        Cancel
                      </Button>
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        className="min-h-[44px]"
                        onClick={() => handleConfirmDelete(member)}
                      >
                        Delete
                      </Button>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={member.id}
                  className="flex items-center justify-between gap-2 px-3 py-2 sm:px-4"
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <button
                      type="button"
                      disabled={isReadOnly}
                      onClick={() => onEditMember(member)}
                      aria-label={`Edit ${member.fullName}`}
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full -ml-1 hover:bg-[var(--muted)]/50 disabled:hover:bg-transparent transition-smooth cursor-pointer disabled:cursor-default"
                    >
                      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F3F3F3] text-xs font-bold text-[#111111] dark:bg-[#292929] dark:text-white">
                        {initials || 'M'}
                      </span>
                    </button>

                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <button
                          type="button"
                          disabled={isReadOnly}
                          onClick={() => onEditMember(member)}
                          className="block max-w-full truncate text-left text-sm font-semibold hover:underline disabled:hover:no-underline cursor-pointer disabled:cursor-default"
                        >
                          {member.fullName}
                        </button>
                        {(member.role === 'admin' || member.userId === activeTrip.organizerId) && (
                          <span className="shrink-0 rounded-full bg-[#111111] px-2 py-0.5 text-[10px] font-bold text-white dark:bg-white dark:text-[#111111]">
                            Admin
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted-foreground)]">
                        <span className="tabular-nums">
                          Share {formatCurrency(shareByMemberId.get(member.id) ?? 0, currencyCode)}
                        </span>
                        <span>·</span>
                        <button
                          type="button"
                          disabled={isReadOnly}
                          onClick={() => handleTogglePayMode(member)}
                          aria-label={`Payment method for ${member.fullName}: ${
                            payMode === 'gpay' ? 'GPay' : 'Cash'
                          }. Tap to switch.`}
                          className="font-semibold hover:text-[var(--foreground)] cursor-pointer disabled:cursor-default"
                        >
                          {payMode === 'gpay' ? 'GPay' : 'Cash'}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <div className="relative w-24 sm:w-32 shrink-0">
                      <span className="pointer-events-none absolute left-2.5 sm:left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-[var(--muted-foreground)]">
                        {symbol}
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        aria-label={`Fund for ${member.fullName}`}
                        placeholder="0"
                        disabled={isReadOnly}
                        value={value}
                        onChange={(e) => handleAmountChange(member.id, e.target.value)}
                        onBlur={() => handleAmountBlur(member.id)}
                        className="min-h-[44px] w-full rounded-2xl border border-[var(--border)] bg-[var(--background)] pl-6 pr-2.5 sm:pl-7 sm:pr-3 py-2 text-right text-sm font-bold tabular-nums text-[var(--foreground)] placeholder:font-normal placeholder:text-[#888888] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111] dark:focus-visible:ring-white disabled:opacity-60 transition-smooth"
                      />
                    </div>

                    {!isReadOnly && (
                      <DropdownMenu.Root>
                        <DropdownMenu.Trigger asChild>
                          <button
                            type="button"
                            aria-label={`More actions for ${member.fullName}`}
                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)] transition-smooth cursor-pointer"
                          >
                            <MoreVertical className="h-4 w-4" />
                          </button>
                        </DropdownMenu.Trigger>
                        <DropdownMenu.Portal>
                          <DropdownMenu.Content
                            align="end"
                            sideOffset={4}
                            className="z-50 min-w-[168px] rounded-2xl border border-[var(--border)] bg-[var(--card)] p-1.5 text-[var(--card-foreground)] shadow-xl"
                          >
                            <DropdownMenu.Item
                              onSelect={() => {
                                setDeleteBlockedMsg(null);
                                setConfirmDeleteId(member.id);
                              }}
                              className="flex min-h-[44px] items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-red-600 outline-none hover:bg-red-50 focus:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40 dark:focus:bg-red-950/40 cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                              <span>Delete member</span>
                            </DropdownMenu.Item>
                          </DropdownMenu.Content>
                        </DropdownMenu.Portal>
                      </DropdownMenu.Root>
                    )}
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {/* Add Member Button at Bottom */}
      {!isReadOnly && (
        <Button
          type="button"
          variant="secondary"
          size="lg"
          className="w-full rounded-full min-h-[48px]"
          onClick={onAddMember}
        >
          <UserPlus className="h-4 w-4" />
          Add member
        </Button>
      )}
    </div>
  );
}

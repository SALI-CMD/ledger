import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, AlertCircle, UserPlus, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useTripLedger } from '@/context/TripLedgerContext';
import { formatCurrency, getCurrencyConfig, toMinorUnits } from '@/lib/currency';
import type { Member } from '@/types';

interface ContributionsPageProps {
  onAddMember: () => void;
  onEditMember: (member: Member) => void;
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
}: ContributionsPageProps) {
  const {
    activeTrip,
    tripMembers,
    tripContributions,
    updateMemberFund,
  } = useTripLedger();

  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const timersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const savedBadgeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const currencyCode = activeTrip?.currency ?? 'INR';
  const currencyCfg = getCurrencyConfig(currencyCode);

  // Sync initial / external member fund values into drafts
  useEffect(() => {
    if (!activeTrip) return;
    const legacySumByMember = new Map<string, number>();
    for (const ct of tripContributions) {
      legacySumByMember.set(
        ct.memberId,
        (legacySumByMember.get(ct.memberId) ?? 0) + ct.amountMinor
      );
    }

    const next: Record<string, string> = {};
    for (const m of tripMembers) {
      const resolvedMinor =
        typeof m.fundMinor === 'number'
          ? m.fundMinor
          : (legacySumByMember.get(m.id) ?? 0);
      next[m.id] =
        resolvedMinor > 0
          ? String(Math.round(resolvedMinor / Math.pow(10, currencyCfg.decimals)))
          : '';
    }
    setDrafts(next);
  }, [activeTrip?.id, tripMembers, tripContributions, currencyCfg.decimals]);

  // Flush pending saves on unmount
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

  const isReadOnly = activeTrip.readOnly;
  const symbol = currencyCfg.symbol.trim();

  const commitMemberFund = (memberId: string, digits: string) => {
    try {
      const minor = digits ? toMinorUnits(digits, currencyCfg.decimals) : 0;
      updateMemberFund(memberId, minor);
      setErrorMsg(null);
      setSaveState('saved');
      if (savedBadgeTimerRef.current) clearTimeout(savedBadgeTimerRef.current);
      savedBadgeTimerRef.current = setTimeout(() => {
        setSaveState('idle');
      }, 2000);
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

  return (
    <div className="space-y-4 max-w-2xl">
      {/* Header + Saved Indicator */}
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-extrabold tracking-tight">
          Contributions
        </h1>

        <div className="min-h-[28px] flex items-center">
          {saveState === 'saved' && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#DCEFE5] px-2.5 py-1 text-xs font-semibold text-[#134E3D] dark:bg-[#193229] dark:text-[#BCE3D1]">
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
      </div>

      {/* Total Fund Box */}
      <Card className="border-[#134E3D]/15 bg-[#134E3D] text-white dark:bg-[#132922]">
        <CardContent className="p-4 sm:p-5 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#DCEFE5]">
              Total fund
            </p>
            <p className="font-display text-2xl sm:text-3xl font-extrabold tabular-nums mt-0.5">
              {formatCurrency(totalFundMinor, currencyCode)}
            </p>
          </div>
          <div className="text-right text-xs text-[#DCEFE5]">
            <p className="font-semibold">
              {tripMembers.length} {tripMembers.length === 1 ? 'member' : 'members'}
            </p>
            <p className="opacity-85">Auto-saves as you type</p>
          </div>
        </CardContent>
      </Card>

      {/* Member List */}
      {tripMembers.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#DCEFE5] text-[#134E3D]">
              <Users className="h-6 w-6" />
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

              return (
                <div
                  key={member.id}
                  className="flex items-center justify-between gap-2.5 px-3.5 py-2.5 sm:px-4"
                >
                  <button
                    type="button"
                    disabled={isReadOnly}
                    onClick={() => onEditMember(member)}
                    title={isReadOnly ? undefined : `Edit ${member.fullName}`}
                    className="flex min-h-[44px] flex-1 min-w-0 items-center gap-3 text-left rounded-xl px-1 -ml-1 hover:bg-[var(--muted)]/50 disabled:hover:bg-transparent transition-smooth cursor-pointer disabled:cursor-default"
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#DCEFE5] text-xs font-bold text-[#134E3D] dark:bg-[#193229] dark:text-[#BCE3D1]">
                      {initials || 'M'}
                    </div>
                    <span className="font-semibold text-sm truncate">
                      {member.fullName}
                    </span>
                  </button>

                  <div className="relative w-32 sm:w-36 shrink-0">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-[var(--muted-foreground)]">
                      {symbol}
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      aria-label={`Contribution for ${member.fullName}`}
                      placeholder="0"
                      disabled={isReadOnly}
                      value={value}
                      onChange={(e) => handleAmountChange(member.id, e.target.value)}
                      onBlur={() => handleAmountBlur(member.id)}
                      className="min-h-[44px] w-full rounded-xl border border-[var(--border)] bg-[var(--background)] pl-7 pr-3 py-2 text-right text-sm font-bold tabular-nums text-[var(--foreground)] placeholder:font-normal placeholder:text-[#7A8780] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#134E3D] disabled:opacity-60 transition-smooth"
                    />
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
          className="w-full rounded-2xl min-h-[48px]"
          onClick={onAddMember}
        >
          <UserPlus className="h-4 w-4" />
          Add member
        </Button>
      )}
    </div>
  );
}

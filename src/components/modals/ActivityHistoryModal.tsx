import { useMemo, useState } from 'react';
import { Clock, Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useTripLedger } from '@/context/TripLedgerContext';
import { formatDateTime } from '@/lib/utils';

interface ActivityHistoryModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

type EntityFilter = 'all' | 'expense' | 'member' | 'contribution' | 'settlement' | 'trip' | 'invitation';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'TM';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function ActivityHistoryModal({ open, onOpenChange }: ActivityHistoryModalProps) {
  const { activeTrip, tripActivityLogs, tripMembers, user } = useTripLedger();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<EntityFilter>('all');

  const memberNameByUserId = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of tripMembers) {
      if (m.userId) map.set(m.userId, m.fullName);
    }
    return map;
  }, [tripMembers]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...tripActivityLogs]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .filter((log) => {
        if (filter !== 'all' && log.entityType !== filter) return false;
        if (!q) return true;
        return (
          log.summary.toLowerCase().includes(q) ||
          log.action.toLowerCase().includes(q) ||
          log.actorName.toLowerCase().includes(q)
        );
      });
  }, [tripActivityLogs, filter, search]);

  const filters: { id: EntityFilter; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'expense', label: 'Expenses' },
    { id: 'member', label: 'Members' },
    { id: 'contribution', label: 'Contributions' },
    { id: 'settlement', label: 'Settlements' },
    { id: 'trip', label: 'Trip' },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Activity History</DialogTitle>
          <DialogDescription>
            Every expense, member, and settlement update in{' '}
            <strong className="text-[var(--foreground)]">{activeTrip?.name ?? 'this trip'}</strong>.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2.5">
          <div className="relative">
            <Search className="h-4 w-4 text-[var(--muted-foreground)] absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search activity..."
              className="pl-9"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {filters.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition-smooth cursor-pointer ${
                  filter === f.id
                    ? 'bg-[#111111] text-white dark:bg-white dark:text-[#111111]'
                    : 'bg-[var(--muted)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[var(--border)] pr-1 min-h-[200px]">
          {filteredLogs.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <Clock className="h-8 w-8 mx-auto text-[var(--muted-foreground)] opacity-60" />
              <p className="text-sm text-[var(--muted-foreground)]">
                No matching activity records yet.
              </p>
            </div>
          ) : (
            filteredLogs.map((log) => {
              const actorName =
                log.actorName ||
                (log.actorUserId && memberNameByUserId.get(log.actorUserId)) ||
                (log.actorUserId && user?.id === log.actorUserId
                  ? user.fullName || 'You'
                  : undefined) ||
                (log.actorUserId && activeTrip?.organizerId === log.actorUserId
                  ? 'Trip Admin'
                  : 'Member');

              return (
                <div key={log.id} className="py-3 flex items-start gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F3F3F3] text-[11px] font-bold text-[#111111] dark:bg-[#292929] dark:text-white">
                    {getInitials(String(actorName))}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[var(--foreground)]">
                        {actorName}
                      </span>
                      <span className="text-[11px] text-[var(--muted-foreground)]">
                        {formatDateTime(log.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--foreground)] leading-relaxed">
                      {log.summary}
                    </p>
                    <Badge variant="neutral" className="text-[10px] capitalize">
                      {log.entityType}
                    </Badge>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

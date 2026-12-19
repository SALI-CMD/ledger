import { useEffect, useState } from 'react';
import { Briefcase } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input, Label } from '@/components/ui/input';
import { useTripLedger } from '@/context/TripLedgerContext';
import { deriveTripStatusFromDates, todayIsoDate } from '@/lib/utils';
import type { Trip } from '@/types';

interface TripFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingTrip?: Trip | null;
}

export function TripFormModal({ open, onOpenChange, editingTrip }: TripFormModalProps) {
  const { createTrip, updateTrip, pushToast } = useTripLedger();

  const [name, setName] = useState('');
  const [startDate, setStartDate] = useState(todayIsoDate());
  const [endDate, setEndDate] = useState(todayIsoDate());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingTrip) {
      setName(editingTrip.name);
      setStartDate(editingTrip.startDate || todayIsoDate());
      setEndDate(editingTrip.endDate || todayIsoDate());
    } else {
      const today = todayIsoDate();
      setName('');
      setStartDate(today);
      setEndDate(today);
    }
  }, [open, editingTrip]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Please enter a trip name.');
      return;
    }
    if (!startDate || !endDate) {
      setError('Please select both start and end dates.');
      return;
    }
    if (endDate < startDate) {
      setError('End date cannot be earlier than start date.');
      return;
    }

    const derivedStatus = editingTrip?.readOnly
      ? 'completed'
      : deriveTripStatusFromDates(startDate, endDate);

    if (editingTrip) {
      updateTrip(editingTrip.id, {
        name: trimmedName,
        destination: trimmedName,
        startDate,
        endDate,
        currency: editingTrip.currency || 'INR',
        status: derivedStatus,
        readOnly: Boolean(editingTrip.readOnly),
      });
      pushToast({ title: 'Trip updated', variant: 'success' });
    } else {
      createTrip({
        name: trimmedName,
        destination: trimmedName,
        startDate,
        endDate,
        estimatedBudgetMinor: 0,
        expectedContributionMinor: 0,
        currency: 'INR',
        status: derivedStatus,
      });
    }
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#DCEFE5] text-[#134E3D] dark:bg-[#193229] dark:text-[#BCE3D1]">
              <Briefcase className="h-4 w-4" />
            </div>
            <DialogTitle>{editingTrip ? 'Edit Trip' : 'Create New Trip'}</DialogTitle>
          </div>
        </DialogHeader>

        <form noValidate onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
            >
              {error}
            </div>
          )}

          <div>
            <Label htmlFor="trip-name">Trip Name</Label>
            <Input
              id="trip-name"
              placeholder="e.g., Ooty or Munnar Weekend"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError(null);
              }}
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="trip-start">Start Date</Label>
              <Input
                id="trip-start"
                type="date"
                value={startDate}
                onChange={(e) => {
                  const nextStart = e.target.value;
                  setStartDate(nextStart);
                  if (error) setError(null);
                }}
                required
              />
            </div>
            <div>
              <Label htmlFor="trip-end">End Date</Label>
              <Input
                id="trip-end"
                type="date"
                min={startDate}
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  if (error) setError(null);
                }}
                required
              />
            </div>
          </div>

          <Button type="submit" className="w-full" size="lg">
            {editingTrip ? 'Save Trip Changes' : 'Create Trip'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

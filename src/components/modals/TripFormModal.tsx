import { useEffect, useState } from 'react';
import { Briefcase, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input, Label, Select, Textarea } from '@/components/ui/input';
import { useTripLedger } from '@/context/TripLedgerContext';
import { SUPPORTED_CURRENCIES } from '@/lib/constants';
import { formatMajorInput, getCurrencyConfig, toMinorUnits } from '@/lib/currency';
import { fileToDataUrl, todayIsoDate } from '@/lib/utils';
import type { Trip, TripStatus } from '@/types';

interface TripFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingTrip?: Trip | null;
}

export function TripFormModal({ open, onOpenChange, editingTrip }: TripFormModalProps) {
  const { user, createTrip, updateTrip, pushToast } = useTripLedger();

  const [name, setName] = useState('');
  const [destination, setDestination] = useState('');
  const [startDate, setStartDate] = useState(todayIsoDate());
  const [endDate, setEndDate] = useState(todayIsoDate());
  const [description, setDescription] = useState('');
  const [coverImage, setCoverImage] = useState<string | undefined>(undefined);
  const [estimatedBudget, setEstimatedBudget] = useState('');
  const [expectedContribution, setExpectedContribution] = useState('');
  const [currency, setCurrency] = useState(user?.defaultCurrency ?? 'INR');
  const [status, setStatus] = useState<TripStatus>('upcoming');

  useEffect(() => {
    if (!open) return;
    if (editingTrip) {
      setName(editingTrip.name);
      setDestination(editingTrip.destination);
      setStartDate(editingTrip.startDate);
      setEndDate(editingTrip.endDate);
      setDescription(editingTrip.description ?? '');
      setCoverImage(editingTrip.coverImage);
      setEstimatedBudget(formatMajorInput(editingTrip.estimatedBudgetMinor));
      setExpectedContribution(formatMajorInput(editingTrip.expectedContributionMinor));
      setCurrency(editingTrip.currency);
      setStatus(editingTrip.status);
    } else {
      setName('');
      setDestination('');
      setStartDate(todayIsoDate());
      setEndDate(todayIsoDate());
      setDescription('');
      setCoverImage(undefined);
      setEstimatedBudget('');
      setExpectedContribution('');
      setCurrency(user?.defaultCurrency ?? 'INR');
      setStatus('upcoming');
    }
  }, [open, editingTrip, user?.defaultCurrency]);

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = await fileToDataUrl(file);
    setCoverImage(url);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cfg = getCurrencyConfig(currency);
    const budgetMinor = toMinorUnits(estimatedBudget || '0', cfg.decimals);
    const contribMinor = toMinorUnits(expectedContribution || '0', cfg.decimals);

    if (editingTrip) {
      updateTrip(editingTrip.id, {
        name: name.trim(),
        destination: destination.trim(),
        startDate,
        endDate,
        description: description.trim() || undefined,
        coverImage,
        estimatedBudgetMinor: budgetMinor,
        expectedContributionMinor: contribMinor,
        currency,
        status,
        readOnly: status === 'completed',
      });
      pushToast({ title: 'Trip updated', variant: 'success' });
    } else {
      createTrip({
        name: name.trim(),
        destination: destination.trim(),
        startDate,
        endDate,
        description: description.trim() || undefined,
        coverImage,
        estimatedBudgetMinor: budgetMinor,
        expectedContributionMinor: contribMinor,
        currency,
        status,
      });
    }
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#DCEFE5] text-[#134E3D]">
              <Briefcase className="h-4 w-4" />
            </div>
            <DialogTitle>{editingTrip ? 'Edit Trip' : 'Create New Trip'}</DialogTitle>
          </div>
          <DialogDescription>
            Configure destination, dates, budget, and per-member expected contribution.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="trip-name">Trip Name</Label>
              <Input
                id="trip-name"
                placeholder="e.g., Munnar Weekend"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
            <div>
              <Label htmlFor="trip-dest">Destination</Label>
              <Input
                id="trip-dest"
                placeholder="e.g., Munnar, Kerala"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="trip-start">Start Date</Label>
              <Input
                id="trip-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                required
              />
            </div>
            <div>
              <Label htmlFor="trip-end">End Date</Label>
              <Input
                id="trip-end"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <Label htmlFor="trip-budget">Estimated Budget</Label>
              <Input
                id="trip-budget"
                type="number"
                step="0.01"
                min="0"
                placeholder="25000"
                value={estimatedBudget}
                onChange={(e) => setEstimatedBudget(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="trip-contrib">Contribution / Person</Label>
              <Input
                id="trip-contrib"
                type="number"
                step="0.01"
                min="0"
                placeholder="2500"
                value={expectedContribution}
                onChange={(e) => setExpectedContribution(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="trip-currency">Currency</Label>
              <Select
                id="trip-currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} ({c.symbol.trim()})
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div>
            <Label htmlFor="trip-status">Trip Status</Label>
            <Select
              id="trip-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as TripStatus)}
            >
              <option value="upcoming">Upcoming</option>
              <option value="ongoing">Ongoing</option>
              <option value="completed">Completed</option>
            </Select>
          </div>

          <div>
            <Label htmlFor="trip-desc">Description (Optional)</Label>
            <Textarea
              id="trip-desc"
              placeholder="Itinerary highlights or notes..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div>
            <Label>Cover Image (Optional)</Label>
            <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border)] px-4 py-3 text-xs font-semibold text-[var(--muted-foreground)] hover:bg-[var(--muted)] cursor-pointer transition-smooth">
              <Upload className="h-4 w-4" />
              {coverImage ? 'Change Cover Image' : 'Upload Cover Image'}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => void handleCoverUpload(e)}
              />
            </label>
          </div>

          <Button type="submit" className="w-full" size="lg">
            {editingTrip ? 'Save Trip Changes' : 'Create Trip'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

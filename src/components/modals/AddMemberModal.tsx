import { useEffect, useState } from 'react';
import { FileSpreadsheet, UserPlus, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input, Label, Textarea } from '@/components/ui/input';
import { useTripLedger } from '@/context/TripLedgerContext';
import { formatMajorInput, getCurrencyConfig, toMinorUnits } from '@/lib/currency';
import type { Member } from '@/types';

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
  const { activeTrip, addMember, addMembersBulk, updateMember, pushToast } =
    useTripLedger();

  const [mode, setMode] = useState<'single' | 'bulk' | 'csv'>('single');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [expected, setExpected] = useState('');
  const [notes, setNotes] = useState('');
  const [bulkText, setBulkText] = useState('');
  const [csvPreview, setCsvPreview] = useState<
    { fullName: string; phone?: string; expectedContributionMinor?: number; notes?: string }[]
  >([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !activeTrip) return;
    setError(null);
    if (editingMember) {
      setMode('single');
      setFullName(editingMember.fullName);
      setPhone(editingMember.phone ?? '');
      setExpected(formatMajorInput(editingMember.expectedContributionMinor));
      setNotes(editingMember.notes ?? '');
    } else {
      setMode('single');
      setFullName('');
      setPhone('');
      setExpected(formatMajorInput(activeTrip.expectedContributionMinor));
      setNotes('');
      setBulkText('');
      setCsvPreview([]);
    }
  }, [open, editingMember, activeTrip]);

  if (!activeTrip) return null;
  const currencyCfg = getCurrencyConfig(activeTrip.currency);

  const handleSingleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      setError('Full name is required.');
      return;
    }
    const expectedMinor = toMinorUnits(expected || '0', currencyCfg.decimals);

    if (editingMember) {
      updateMember(editingMember.id, {
        fullName: fullName.trim(),
        phone: phone.trim() || undefined,
        expectedContributionMinor: expectedMinor,
        notes: notes.trim() || undefined,
      });
      pushToast({ title: 'Member updated', variant: 'success' });
    } else {
      addMember(activeTrip.id, {
        fullName: fullName.trim(),
        phone: phone.trim() || undefined,
        expectedContributionMinor: expectedMinor,
        notes: notes.trim() || undefined,
      });
      pushToast({ title: `Added ${fullName.trim()}`, variant: 'success' });
    }
    onOpenChange(false);
  };

  const handleBulkSubmit = () => {
    const names = bulkText
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (names.length === 0) {
      setError('Paste at least one member name.');
      return;
    }
    const expectedMinor = toMinorUnits(expected || '0', currencyCfg.decimals);
    const added = addMembersBulk(
      activeTrip.id,
      names.map((n) => ({
        fullName: n,
        expectedContributionMinor: expectedMinor,
      }))
    );
    pushToast({ title: `Added ${added.length} members`, variant: 'success' });
    onOpenChange(false);
  };

  const handleCsvFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? '');
      const lines = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length === 0) return;

      const parsed: {
        fullName: string;
        phone?: string;
        expectedContributionMinor?: number;
        notes?: string;
      }[] = [];

      lines.forEach((line, idx) => {
        const cols = line.split(',').map((c) => c.replace(/^"|"$/g, '').trim());
        if (idx === 0 && cols[0].toLowerCase().includes('name')) return; // skip header row
        if (!cols[0]) return;
        const amt = cols[2] ? toMinorUnits(cols[2], currencyCfg.decimals) : activeTrip.expectedContributionMinor;
        parsed.push({
          fullName: cols[0],
          phone: cols[1] || undefined,
          expectedContributionMinor: amt,
          notes: cols[3] || undefined,
        });
      });
      setCsvPreview(parsed);
    };
    reader.readAsText(file);
  };

  const handleCsvSubmit = () => {
    if (csvPreview.length === 0) {
      setError('Upload a valid CSV file with member names first.');
      return;
    }
    const added = addMembersBulk(activeTrip.id, csvPreview);
    pushToast({ title: `Imported ${added.length} members from CSV`, variant: 'success' });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#DCEFE5] text-[#134E3D]">
              <UserPlus className="h-4 w-4" />
            </div>
            <DialogTitle>{editingMember ? 'Edit Member' : 'Add Trip Members'}</DialogTitle>
          </div>
          <DialogDescription>
            Add an individual member, paste a list of names, or import from CSV.
          </DialogDescription>
        </DialogHeader>

        {!editingMember && (
          <div className="grid grid-cols-3 rounded-xl bg-[var(--muted)] p-1 mb-4">
            <button
              type="button"
              onClick={() => {
                setMode('single');
                setError(null);
              }}
              className={`rounded-lg py-1.5 text-xs font-semibold transition-smooth cursor-pointer ${
                mode === 'single' ? 'bg-[var(--card)] shadow-xs' : 'text-[var(--muted-foreground)]'
              }`}
            >
              Single
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('bulk');
                setError(null);
              }}
              className={`rounded-lg py-1.5 text-xs font-semibold transition-smooth cursor-pointer ${
                mode === 'bulk' ? 'bg-[var(--card)] shadow-xs' : 'text-[var(--muted-foreground)]'
              }`}
            >
              Paste List
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('csv');
                setError(null);
              }}
              className={`rounded-lg py-1.5 text-xs font-semibold transition-smooth cursor-pointer ${
                mode === 'csv' ? 'bg-[var(--card)] shadow-xs' : 'text-[var(--muted-foreground)]'
              }`}
            >
              Import CSV
            </button>
          </div>
        )}

        {error && (
          <div className="mb-3 rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </div>
        )}

        {mode === 'single' && (
          <form onSubmit={handleSingleSubmit} className="space-y-4">
            <div>
              <Label htmlFor="mem-name">Full Name</Label>
              <Input
                id="mem-name"
                type="text"
                placeholder="Priya Menon"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="mem-phone">Phone Number (Optional)</Label>
                <Input
                  id="mem-phone"
                  type="tel"
                  placeholder="+91 98470 00000"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="mem-exp">
                  Expected Contribution ({currencyCfg.symbol.trim()})
                </Label>
                <Input
                  id="mem-exp"
                  type="number"
                  step="0.01"
                  min="0"
                  inputMode="decimal"
                  value={expected}
                  onChange={(e) => setExpected(e.target.value)}
                />
              </div>
            </div>

            <div>
              <Label htmlFor="mem-notes">Notes (Optional)</Label>
              <Input
                id="mem-notes"
                type="text"
                placeholder="Veg meal preference, pickup point, etc."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            <Button type="submit" className="w-full" size="lg">
              {editingMember ? 'Save Member' : 'Add Member'}
            </Button>
          </form>
        )}

        {mode === 'bulk' && (
          <div className="space-y-4">
            <div>
              <Label htmlFor="bulk-names">Paste Names (one per line or comma-separated)</Label>
              <Textarea
                id="bulk-names"
                rows={5}
                placeholder={'Arjun Nair\nPriya Menon\nRohan Pillai'}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="bulk-expected">
                Expected Contribution Each ({currencyCfg.symbol.trim()})
              </Label>
              <Input
                id="bulk-expected"
                type="number"
                step="0.01"
                min="0"
                value={expected}
                onChange={(e) => setExpected(e.target.value)}
              />
            </div>
            <Button type="button" className="w-full" size="lg" onClick={handleBulkSubmit}>
              <Users className="h-4 w-4" />
              Add All Members
            </Button>
          </div>
        )}

        {mode === 'csv' && (
          <div className="space-y-4">
            <div className="rounded-xl bg-[var(--muted)] p-3 text-xs text-[var(--muted-foreground)]">
              CSV columns supported: <code>Name, Phone, Expected Amount, Notes</code>
            </div>
            <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border)] px-4 py-4 text-xs font-semibold text-[var(--muted-foreground)] hover:bg-[var(--muted)] cursor-pointer transition-smooth">
              <FileSpreadsheet className="h-4 w-4" />
              Choose CSV File
              <input
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={handleCsvFile}
              />
            </label>
            {csvPreview.length > 0 && (
              <div className="max-h-36 overflow-y-auto rounded-xl border border-[var(--border)] p-3 text-xs space-y-1">
                <p className="font-semibold text-[#134E3D] dark:text-[#6EE7B7]">
                  Ready to import {csvPreview.length} members:
                </p>
                {csvPreview.map((m, idx) => (
                  <p key={idx} className="truncate">
                    {m.fullName} {m.phone ? `(${m.phone})` : ''}
                  </p>
                ))}
              </div>
            )}
            <Button type="button" className="w-full" size="lg" onClick={handleCsvSubmit}>
              Import Members
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

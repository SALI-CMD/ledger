import { useMemo, useRef, useState } from 'react';
import {
  Cloud,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  History,
  Lock,
  LogOut,
  Map,
  Moon,
  RefreshCw,
  Sun,
  Unlock,
  Upload,
} from 'lucide-react';
import { InstallAppButton } from '@/components/pwa/InstallAppButton';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useTripLedger } from '@/context/TripLedgerContext';
import { calculateTripFinancials } from '@/lib/calculations';
import {
  buildFormattedTextSummary,
  downloadCompleteReportPdf,
  downloadOnePageSummaryPdf,
  exportExpensesCsv,
  exportSettlementsCsv,
} from '@/lib/exports';
import { formatShortDate } from '@/lib/utils';

interface ProfilePageProps {
  onManageTrips?: () => void;
  onOpenActivityHistory?: () => void;
}

export function ProfilePage({
  onManageTrips,
  onOpenActivityHistory,
}: ProfilePageProps) {
  const {
    user,
    activeTrip,
    isActiveTripAdmin,
    setTripStatus,
    tripCategories,
    tripMembers,
    tripContributions,
    tripExpenses,
    tripSettlements,
    updateProfile,
    changePassword,
    signOut,
    theme,
    toggleTheme,
    isOnline,
    pendingSyncCount,
    failedSyncCount,
    lastSyncError,
    lastSyncedAt,
    isSyncing,
    syncNow,
    exportBackupJson,
    importBackupJson,
    pushToast,
  } = useTripLedger();

  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [savingProfile, setSavingProfile] = useState(false);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const tripSummary = useMemo(() => {
    if (!activeTrip) return null;
    return calculateTripFinancials({
      trip: activeTrip,
      members: tripMembers,
      contributions: tripContributions,
      expenses: tripExpenses,
      categories: tripCategories,
      settlements: tripSettlements,
    });
  }, [
    activeTrip,
    tripMembers,
    tripContributions,
    tripExpenses,
    tripCategories,
    tripSettlements,
  ]);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = fullName.trim();
    if (!trimmed) {
      pushToast({ title: 'Please enter your name', variant: 'error' });
      return;
    }
    setSavingProfile(true);
    try {
      await updateProfile({ fullName: trimmed });
      pushToast({ title: 'Profile updated', variant: 'success' });
    } catch (err) {
      pushToast({
        title: err instanceof Error ? err.message : 'Failed to update profile',
        variant: 'error',
      });
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword.length < 6) {
      pushToast({
        title: 'Password must be at least 6 characters',
        variant: 'error',
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      pushToast({ title: 'Passwords do not match', variant: 'error' });
      return;
    }
    setSavingPassword(true);
    try {
      const res = await changePassword(newPassword);
      if (res.error) {
        pushToast({ title: res.error, variant: 'error' });
      } else {
        setNewPassword('');
        setConfirmPassword('');
        pushToast({ title: 'Password updated', variant: 'success' });
      }
    } finally {
      setSavingPassword(false);
    }
  }

  function handleExportBackup() {
    const json = exportBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tripledger-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast({ title: 'Backup exported', variant: 'success' });
  }

  function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = importBackupJson(String(reader.result ?? ''));
      if (result.ok) {
        pushToast({ title: 'Backup restored', variant: 'success' });
      } else {
        pushToast({
          title: result.error || 'Invalid backup file',
          variant: 'error',
        });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="font-display text-2xl font-extrabold tracking-tight">Settings</h1>
        <p className="mt-0.5 text-sm text-[var(--muted-foreground)]">
          Manage your trip tools, reports, sync status, and account.
        </p>
      </div>

      {/* Trip Tools & Reports */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Trip Tools & Reports</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {activeTrip ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[var(--muted)]/60 px-3.5 py-2.5 text-sm">
              <div>
                <p className="font-semibold">{activeTrip.name}</p>
                <p className="text-xs text-[var(--muted-foreground)]">
                  {formatShortDate(activeTrip.startDate)} – {formatShortDate(activeTrip.endDate)}
                  {activeTrip.readOnly ? ' • Closed' : ''}
                </p>
              </div>
              {isActiveTripAdmin && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const nextReadOnly = !activeTrip.readOnly;
                    setTripStatus(activeTrip.id, nextReadOnly ? 'completed' : 'ongoing');
                    pushToast({
                      title: nextReadOnly ? 'Trip closed' : 'Trip reopened',
                      variant: 'success',
                    });
                  }}
                >
                  {activeTrip.readOnly ? (
                    <>
                      <Unlock className="h-3.5 w-3.5" />
                      Reopen Trip
                    </>
                  ) : (
                    <>
                      <Lock className="h-3.5 w-3.5" />
                      Close Trip
                    </>
                  )}
                </Button>
              )}
            </div>
          ) : (
            <p className="text-xs text-[var(--muted-foreground)]">
              No active trip selected.
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {onManageTrips && (
              <Button variant="outline" className="justify-start" onClick={onManageTrips}>
                <Map className="h-4 w-4 text-[var(--muted-foreground)]" />
                Manage Trips
              </Button>
            )}
            {onOpenActivityHistory && (
              <Button
                variant="outline"
                className="justify-start"
                onClick={onOpenActivityHistory}
              >
                <History className="h-4 w-4 text-[var(--muted-foreground)]" />
                Activity History
              </Button>
            )}
          </div>

          {activeTrip && tripSummary && (
            <div className="space-y-2 border-t border-[var(--border)] pt-3">
              <p className="text-xs font-semibold text-[var(--muted-foreground)]">
                Export Active Trip
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => downloadOnePageSummaryPdf(activeTrip, tripSummary)}
                >
                  <FileText className="h-3.5 w-3.5" />
                  1-Page PDF
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    downloadCompleteReportPdf(
                      activeTrip,
                      tripSummary,
                      tripMembers,
                      tripExpenses
                    )
                  }
                >
                  <FileText className="h-3.5 w-3.5" />
                  Full PDF
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => exportExpensesCsv(activeTrip, tripExpenses, tripMembers)}
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  Expenses CSV
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => exportSettlementsCsv(activeTrip, tripSummary)}
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  Settlement CSV
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    await navigator.clipboard.writeText(
                      buildFormattedTextSummary(activeTrip, tripSummary)
                    );
                    pushToast({ title: 'Summary copied', variant: 'success' });
                  }}
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy Summary
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Appearance & App */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">App & Appearance</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold">Theme</p>
            <p className="text-xs text-[var(--muted-foreground)]">
              Currently using {theme === 'dark' ? 'Dark' : 'Light'} mode
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={toggleTheme}>
              {theme === 'dark' ? (
                <>
                  <Sun className="h-4 w-4" />
                  Light Mode
                </>
              ) : (
                <>
                  <Moon className="h-4 w-4" />
                  Dark Mode
                </>
              )}
            </Button>
            <InstallAppButton size="sm" />
          </div>
        </CardContent>
      </Card>

      {/* Cloud Sync */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Cloud Sync</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 text-sm">
            <p className="font-semibold flex items-center gap-2">
              <Cloud className="h-4 w-4 text-[var(--foreground)]" />
              {!isOnline
                ? 'Offline — changes saved locally'
                : failedSyncCount > 0
                  ? `${failedSyncCount} sync error${failedSyncCount === 1 ? '' : 's'}`
                  : pendingSyncCount > 0
                    ? `${pendingSyncCount} pending change${pendingSyncCount === 1 ? '' : 's'}`
                    : 'All changes synced'}
            </p>
            {lastSyncedAt && (
              <p className="text-xs text-[var(--muted-foreground)]">
                Last synced {new Date(lastSyncedAt).toLocaleTimeString()}
              </p>
            )}
            {lastSyncError && (
              <p className="text-xs text-red-600">{lastSyncError}</p>
            )}
          </div>
          <Button
            size="sm"
            variant="outline"
            disabled={!isOnline || isSyncing}
            onClick={() => void syncNow()}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            {isSyncing ? 'Syncing…' : 'Sync Now'}
          </Button>
        </CardContent>
      </Card>

      {/* Account */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Account</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <form onSubmit={handleSaveProfile} className="space-y-3">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Full Name</label>
              <Input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Your name"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Unique User ID</label>
              <Input value={user?.username ? `@${user.username}` : user?.email ?? ''} disabled />
            </div>
            <Button type="submit" size="sm" disabled={savingProfile}>
              {savingProfile ? 'Saving…' : 'Save Name'}
            </Button>
          </form>

          <form
            onSubmit={handleChangePassword}
            className="space-y-3 border-t border-[var(--border)] pt-4"
          >
            <p className="text-xs font-semibold text-[var(--muted-foreground)]">
              Change Password
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <Input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password"
              />
              <Input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirm password"
              />
            </div>
            <Button type="submit" size="sm" variant="outline" disabled={savingPassword}>
              {savingPassword ? 'Updating…' : 'Update Password'}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Backup & Restore */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Backup & Restore</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2.5">
          <Button variant="outline" size="sm" onClick={handleExportBackup}>
            <Download className="h-3.5 w-3.5" />
            Export JSON Backup
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="h-3.5 w-3.5" />
            Restore Backup
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportFile}
            className="hidden"
          />
        </CardContent>
      </Card>

      {/* Sign Out */}
      <div className="pb-4">
        <Button
          variant="destructiveOutline"
          className="w-full"
          onClick={() => void signOut()}
        >
          <LogOut className="h-4 w-4" />
          Sign Out
        </Button>
      </div>
    </div>
  );
}

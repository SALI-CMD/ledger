import { useState } from 'react';
import {
  Database,
  Download,
  LogOut,
  Moon,
  RefreshCw,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Input, Label, Select } from '@/components/ui/input';
import { InstallAppButton } from '@/components/pwa/InstallAppButton';
import { useTripLedger } from '@/context/TripLedgerContext';
import { usePwaInstall } from '@/hooks/usePwaInstall';
import { SUPPORTED_CURRENCIES } from '@/lib/constants';

export function ProfilePage() {
  const { canInstall } = usePwaInstall();
  const {
    user,
    updateProfile,
    signOut,
    theme,
    toggleTheme,
    isDemoMode,
    isOnline,
    pendingSyncCount,
    isSyncing,
    syncNow,
    launchDemo,
    exitDemo,
    exportBackupJson,
    importBackupJson,
    pushToast,
  } = useTripLedger();

  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [defaultCurrency, setDefaultCurrency] = useState(user?.defaultCurrency ?? 'INR');
  const [confirmClearDemo, setConfirmClearDemo] = useState(false);

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    void updateProfile({ fullName: fullName.trim(), defaultCurrency });
  };

  const handleDownloadBackup = () => {
    const json = exportBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `triple-ledger-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast({ title: 'Backup downloaded', variant: 'success' });
  };

  const handleRestoreBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const res = importBackupJson(String(reader.result ?? ''));
      if (!res.ok) {
        pushToast({ title: 'Restore failed', description: res.error, variant: 'error' });
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-5 max-w-2xl">
      <div>
        <h1 className="font-display text-2xl font-extrabold tracking-tight">
          Settings &amp; Backup
        </h1>
        <p className="text-sm text-[var(--muted-foreground)]">
          Manage your profile, theme, offline sync, sample demo data, and JSON backups.
        </p>
      </div>

      {/* Organizer Profile */}
      <Card>
        <CardHeader>
          <CardTitle>Account Profile</CardTitle>
          <CardDescription title={user?.email}>{user?.email}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="prof-name">Display Name</Label>
                <Input
                  id="prof-name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
              </div>
              <div>
                <Label htmlFor="prof-curr">Default Currency</Label>
                <Select
                  id="prof-curr"
                  value={defaultCurrency}
                  onChange={(e) => setDefaultCurrency(e.target.value)}
                >
                  {SUPPORTED_CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} ({c.symbol.trim()}) — {c.name}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="submit">Save Profile</Button>
              <Button type="button" variant="outline" onClick={toggleTheme}>
                {theme === 'dark' ? (
                  <>
                    <Sun className="h-4 w-4" /> Switch to Light Mode
                  </>
                ) : (
                  <>
                    <Moon className="h-4 w-4" /> Switch to Dark Mode
                  </>
                )}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Offline Sync & Demo Data */}
      <Card>
        <CardHeader>
          <CardTitle>Offline Sync & Demo Dataset</CardTitle>
          <CardDescription>
            Status: {isOnline ? 'Online' : 'Offline'} · Pending offline queue: {pendingSyncCount}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2.5">
          <Button
            variant="outline"
            disabled={!isOnline || pendingSyncCount === 0 || isSyncing}
            onClick={() => void syncNow()}
          >
            <RefreshCw className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`} />
            Sync Pending ({pendingSyncCount})
          </Button>
          {!isDemoMode ? (
            <Button variant="secondary" onClick={launchDemo}>
              <Database className="h-4 w-4" />
              Launch Instant Demo
            </Button>
          ) : (
            <Button
              variant="destructiveOutline"
              onClick={() => setConfirmClearDemo(true)}
            >
              <Trash2 className="h-4 w-4" />
              Exit Demo
            </Button>
          )}
        </CardContent>
      </Card>

      {/* Data Backup & Restore */}
      <Card>
        <CardHeader>
          <CardTitle>Data Backup & Restore</CardTitle>
          <CardDescription>
            Export all trips, members, contributions, and expenses as JSON or restore from a backup.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2.5">
          <Button variant="outline" onClick={handleDownloadBackup}>
            <Download className="h-4 w-4" />
            Download JSON Backup
          </Button>
          <label className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-2 text-sm font-semibold hover:bg-[var(--muted)] cursor-pointer transition-smooth">
            <Upload className="h-4 w-4" />
            Restore from JSON
            <input
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={handleRestoreBackup}
            />
          </label>
        </CardContent>
      </Card>

      {/* Install App */}
      {canInstall && (
        <Card>
          <CardContent className="p-5 flex items-center justify-between gap-3">
            <div>
              <p className="font-semibold text-sm">Install Mobile App</p>
              <p className="text-xs text-[var(--muted-foreground)]">
                Add Ledger to your home screen for offline access and full-screen mode.
              </p>
            </div>
            <InstallAppButton variant="default" />
          </CardContent>
        </Card>
      )}

      {/* Logout */}
      <Card>
        <CardContent className="p-5 flex items-center justify-between gap-3">
          <div>
            <p className="font-semibold text-sm">Session</p>
            <p className="text-xs text-[var(--muted-foreground)]">
              Sign out of your TripLedger organizer account on this device.
            </p>
          </div>
          <Button variant="destructiveOutline" onClick={() => void signOut()}>
            <LogOut className="h-4 w-4" />
            Sign out
          </Button>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={confirmClearDemo}
        onOpenChange={setConfirmClearDemo}
        title="Exit Demo Mode?"
        description="This will close the isolated Wayanad Trip demo sandbox and return to the sign-in screen."
        confirmLabel="Exit Demo"
        onConfirm={exitDemo}
      />
    </div>
  );
}

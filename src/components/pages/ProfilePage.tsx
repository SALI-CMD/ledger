import { useState } from 'react';
import {
  Download,
  LogOut,
  Moon,
  RefreshCw,
  Sun,
  Upload,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label, Select } from '@/components/ui/input';
import { InstallAppButton } from '@/components/pwa/InstallAppButton';
import { useTripLedger } from '@/context/TripLedgerContext';
import { usePwaInstall } from '@/hooks/usePwaInstall';
import { SUPPORTED_CURRENCIES } from '@/lib/constants';
import { formatPhoneForDisplay } from '@/lib/phoneAuth';

export function ProfilePage() {
  const { canInstall } = usePwaInstall();
  const {
    user,
    updateProfile,
    signOut,
    theme,
    toggleTheme,
    isOnline,
    pendingSyncCount,
    isSyncing,
    syncNow,
    exportBackupJson,
    importBackupJson,
    pushToast,
  } = useTripLedger();

  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [defaultCurrency, setDefaultCurrency] = useState(user?.defaultCurrency ?? 'INR');
  const accountIdentifier = formatPhoneForDisplay(user?.phone) || user?.email || '';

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
          Manage your profile, theme, offline sync, and JSON backups.
        </p>
      </div>

      {/* Organizer Profile */}
      <Card>
        <CardHeader className="flex flex-row items-center gap-3 space-y-0">
          {user?.avatarUrl ? (
            <img
              src={user.avatarUrl}
              alt={user.fullName}
              referrerPolicy="no-referrer"
              className="h-11 w-11 shrink-0 rounded-full object-cover border border-[var(--border)]"
            />
          ) : (
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#134E3D] text-sm font-bold text-white">
              {user?.fullName?.slice(0, 2).toUpperCase() || 'TL'}
            </div>
          )}
          <div className="min-w-0">
            <CardTitle>Account Profile</CardTitle>
            {accountIdentifier && (
              <CardDescription title={accountIdentifier} className="truncate">
                {accountIdentifier}
              </CardDescription>
            )}
          </div>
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

      {/* Offline Sync */}
      <Card>
        <CardHeader>
          <CardTitle>Offline Sync</CardTitle>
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
        </CardContent>
      </Card>

      {/* Data Backup & Restore */}
      <Card>
        <CardHeader>
          <CardTitle>Data Backup &amp; Restore</CardTitle>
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
    </div>
  );
}

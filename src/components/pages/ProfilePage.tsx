import { useState } from 'react';
import {
  Download,
  Eye,
  EyeOff,
  KeyRound,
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

export function ProfilePage() {
  const { canInstall } = usePwaInstall();
  const {
    user,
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
  const [defaultCurrency, setDefaultCurrency] = useState(user?.defaultCurrency ?? 'INR');

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPw, setShowNewPw] = useState(false);
  const [pwLoading, setPwLoading] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSuccess, setPwSuccess] = useState<string | null>(null);

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    void updateProfile({ fullName: fullName.trim(), defaultCurrency });
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    setPwSuccess(null);

    if (newPassword.length < 6) {
      setPwError('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError('Passwords do not match.');
      return;
    }

    setPwLoading(true);
    try {
      const res = await changePassword(newPassword);
      if (res.error) {
        setPwError(res.error);
      } else {
        setNewPassword('');
        setConfirmPassword('');
        setPwSuccess('Your password has been updated.');
      }
    } finally {
      setPwLoading(false);
    }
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
          Manage your profile, password, theme, offline sync, and JSON backups.
        </p>
      </div>

      {/* Organizer Profile */}
      <Card>
        <CardHeader className="flex flex-row items-center gap-3 space-y-0">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#134E3D] text-sm font-bold text-white">
            {user?.fullName?.slice(0, 2).toUpperCase() || 'TL'}
          </div>
          <div className="min-w-0">
            <CardTitle>Account Profile</CardTitle>
            {user?.email && (
              <CardDescription title={user.email} className="truncate">
                {user.email}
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

      {/* Change Password */}
      <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-[#134E3D] dark:text-[#6EE7B7]" />
              <CardTitle>Change Password</CardTitle>
            </div>
            <CardDescription>
              Update your TripLedger account password at any time.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form noValidate onSubmit={handleChangePassword} className="space-y-4">
              {pwError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
                  {pwError}
                </div>
              )}
              {pwSuccess && (
                <div className="rounded-xl border border-[#DCEFE5] bg-[#DCEFE5]/60 px-3.5 py-2.5 text-xs font-medium text-[#134E3D] dark:border-[#193229] dark:bg-[#193229] dark:text-[#BCE3D1]">
                  {pwSuccess}
                </div>
              )}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor="prof-new-pw">New Password</Label>
                  <div className="relative">
                    <Input
                      id="prof-new-pw"
                      type={showNewPw ? 'text' : 'password'}
                      placeholder="Minimum 6 characters"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="pr-11"
                      autoComplete="new-password"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPw((v) => !v)}
                      aria-label={showNewPw ? 'Hide password' : 'Show password'}
                      className="absolute right-1 top-0.5 flex h-10 w-10 items-center justify-center rounded-lg text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer"
                    >
                      {showNewPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <Label htmlFor="prof-confirm-pw">Confirm Password</Label>
                  <Input
                    id="prof-confirm-pw"
                    type={showNewPw ? 'text' : 'password'}
                    placeholder="Re-enter new password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                  />
                </div>
              </div>
              <Button type="submit" variant="outline" disabled={pwLoading}>
                {pwLoading ? 'Updating...' : 'Update Password'}
              </Button>
            </form>
          </CardContent>
        </Card>

      {/* Offline Sync */}
      <Card>
        <CardHeader>
          <CardTitle>Offline Sync</CardTitle>
          <CardDescription>
            {!isOnline
              ? `Offline — changes saved locally (${pendingSyncCount} pending)`
              : isSyncing
                ? 'Syncing...'
                : failedSyncCount > 0
                  ? `Sync failed — retry (${failedSyncCount} failed, ${pendingSyncCount} pending)`
                  : pendingSyncCount > 0
                    ? `${pendingSyncCount} pending changes waiting to sync`
                    : 'All changes synced'}
            {lastSyncedAt && isOnline && !isSyncing && failedSyncCount === 0 && pendingSyncCount === 0
              ? ` · ${new Date(lastSyncedAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}`
              : ''}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {lastSyncError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
              Last sync issue: {lastSyncError}
            </div>
          )}
          <div className="flex flex-wrap gap-2.5">
            <Button
              variant="outline"
              disabled={!isOnline || isSyncing}
              onClick={() => void syncNow()}
            >
              <RefreshCw className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`} />
              {isSyncing
                ? 'Syncing...'
                : failedSyncCount > 0
                  ? `Sync failed — retry (${pendingSyncCount})`
                  : pendingSyncCount > 0
                    ? `Sync Pending (${pendingSyncCount})`
                    : 'Sync Now'}
            </Button>
          </div>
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

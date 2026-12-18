import React from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  BarChart3,
  ChevronDown,
  CloudOff,
  Home,
  LogOut,
  Moon,
  Plus,
  Receipt,
  RefreshCw,
  Settings,
  Sun,
  Users,
  Wallet,
} from 'lucide-react';
import { InstallAppButton } from '@/components/pwa/InstallAppButton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useTripLedger } from '@/context/TripLedgerContext';
import { cn } from '@/lib/utils';

export type NavTab =
  | 'home'
  | 'members'
  | 'expenses'
  | 'reports'
  | 'trips'
  | 'profile';

interface AppShellProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenQuickActions: () => void;
  onOpenAddExpense: () => void;
  onOpenTripSwitcher: () => void;
  children: React.ReactNode;
}

export function AppShell({
  activeTab,
  onSelectTab,
  onOpenQuickActions,
  onOpenAddExpense,
  onOpenTripSwitcher,
  children,
}: AppShellProps) {
  const {
    user,
    activeTrip,
    isOnline,
    pendingSyncCount,
    failedSyncCount,
    lastSyncError,
    isSyncing,
    syncNow,
    theme,
    toggleTheme,
    signOut,
  } = useTripLedger();

  const [avatarFailed, setAvatarFailed] = React.useState(false);

  React.useEffect(() => {
    setAvatarFailed(false);
  }, [user?.avatarUrl]);

  const themeLabel = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
  const initials = user?.fullName?.slice(0, 2).toUpperCase() || 'TL';
  const showAvatarImg = Boolean(user?.avatarUrl && !avatarFailed);
  const accountIdentifier = user?.email || '';

  // Streamlined 4-item navigation (+ Active Trip switcher = 5 sidebar controls)
  const desktopNavItems: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'home', label: 'Dashboard', icon: Home },
    { id: 'expenses', label: 'Expenses', icon: Receipt },
    { id: 'members', label: 'Contributions', icon: Users },
    { id: 'reports', label: 'Reports', icon: BarChart3 },
  ];

  const mobileNavLeft: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'members', label: 'Contributions', icon: Users },
  ];
  const mobileNavRight: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'expenses', label: 'Expenses', icon: Receipt },
    { id: 'reports', label: 'Reports', icon: BarChart3 },
  ];

  const renderAvatarMenu = (trigger: React.ReactNode, align: 'start' | 'end' = 'end') => (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align={align}
          sideOffset={8}
          className="z-50 w-60 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-1.5 text-[var(--card-foreground)] shadow-xl"
        >
          <div className="px-3 py-2 border-b border-[var(--border)] mb-1">
            <p className="text-xs font-bold truncate">{user?.fullName}</p>
            {accountIdentifier && (
              <p
                title={accountIdentifier}
                className="text-[11px] text-[var(--muted-foreground)] break-all"
              >
                {accountIdentifier}
              </p>
            )}
          </div>
          <DropdownMenu.Item
            onSelect={() => onSelectTab('profile')}
            className="flex min-h-[40px] items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold outline-none hover:bg-[var(--muted)] cursor-pointer"
          >
            <Settings className="h-4 w-4 text-[var(--muted-foreground)]" />
            <span>Settings &amp; Backup</span>
          </DropdownMenu.Item>
          <DropdownMenu.Item
            onSelect={toggleTheme}
            className="flex min-h-[40px] items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold outline-none hover:bg-[var(--muted)] cursor-pointer"
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4 text-[var(--muted-foreground)]" />
            ) : (
              <Moon className="h-4 w-4 text-[var(--muted-foreground)]" />
            )}
            <span>{themeLabel}</span>
          </DropdownMenu.Item>
          <DropdownMenu.Separator className="my-1 h-px bg-[var(--border)]" />
          <DropdownMenu.Item
            onSelect={() => void signOut()}
            className="flex min-h-[40px] items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-red-600 outline-none hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40 cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign out</span>
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-[var(--border)] bg-[var(--card)]">
        <div className="flex items-center gap-3 px-5 py-5 border-b border-[var(--border)]">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#134E3D] text-white">
            <Wallet className="h-5 w-5" />
          </div>
          <p className="font-display text-lg font-extrabold tracking-tight">
            TripLedger
          </p>
        </div>

        {/* Active Trip Switcher */}
        <div className="px-4 pt-4">
          <button
            type="button"
            onClick={onOpenTripSwitcher}
            className="w-full min-h-[44px] flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3.5 py-2.5 text-left hover:border-[#134E3D]/50 transition-smooth cursor-pointer"
          >
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
                Active Trip
              </p>
              <p className="text-sm font-bold truncate">
                {activeTrip ? activeTrip.name : 'Select or Create Trip'}
              </p>
            </div>
            <ChevronDown className="h-4 w-4 shrink-0 text-[var(--muted-foreground)]" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {desktopNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={cn(
                  'w-full min-h-[44px] flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-smooth cursor-pointer',
                  active
                    ? 'bg-[#DCEFE5] text-[#134E3D] dark:bg-[#193229] dark:text-[#BCE3D1]'
                    : 'text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)]'
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[var(--border)] space-y-3">
          {activeTrip && !activeTrip.readOnly && (
            <Button className="w-full" onClick={onOpenAddExpense}>
              <Plus className="h-4 w-4" />
              Add Expense
            </Button>
          )}
          {renderAvatarMenu(
            <button
              type="button"
              title={accountIdentifier}
              className="w-full min-h-[44px] flex items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-left hover:bg-[var(--muted)] transition-smooth cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#134E3D] text-xs font-bold text-white">
                  {showAvatarImg ? (
                    <img
                      src={user?.avatarUrl}
                      alt={user?.fullName || 'Organizer'}
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarFailed(true)}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    initials
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold truncate">{user?.fullName}</p>
                  {accountIdentifier && (
                    <p className="text-[11px] text-[var(--muted-foreground)] truncate">
                      {accountIdentifier}
                    </p>
                  )}
                </div>
              </div>
              <ChevronDown className="h-4 w-4 shrink-0 text-[var(--muted-foreground)]" />
            </button>,
            'start'
          )}
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-64">
        {/* Top Mobile/Tablet & Status Bar */}
        <header className="fixed top-0 inset-x-0 lg:sticky lg:inset-x-auto z-30 border-b border-[var(--border)] bg-[var(--card)] pt-[env(safe-area-inset-top,0px)]">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2 sm:px-6">
            <div className="flex items-center gap-2 min-w-0 lg:hidden">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#134E3D] text-white">
                <Wallet className="h-4 w-4" />
              </div>
              <button
                type="button"
                onClick={onOpenTripSwitcher}
                className="flex items-center gap-1 min-w-0 min-h-[44px] text-left cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-[var(--muted-foreground)] leading-none">
                    TripLedger
                  </p>
                  <p className="font-display text-sm font-bold truncate mt-0.5">
                    {activeTrip ? activeTrip.name : 'Create a Trip'}
                  </p>
                </div>
                <ChevronDown className="h-4 w-4 shrink-0 text-[var(--muted-foreground)]" />
              </button>
            </div>

            <div className="hidden lg:flex items-center gap-2 min-w-0">
              {activeTrip && (
                <>
                  <Badge variant={activeTrip.status === 'completed' ? 'neutral' : 'default'}>
                    {activeTrip.status.charAt(0).toUpperCase() + activeTrip.status.slice(1)}
                  </Badge>
                  {activeTrip.readOnly && (
                    <Badge variant="warning">Read-Only Completed Mode</Badge>
                  )}
                </>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <InstallAppButton
                variant="secondary"
                size="sm"
                label="Install App"
                compactOnMobile
                className="rounded-full min-h-[40px] px-2.5 sm:px-3"
              />
              {!isOnline && (
                <Badge
                  variant="danger"
                  title="Offline — changes saved locally"
                  className="gap-1"
                >
                  <CloudOff className="h-3 w-3" />
                  <span>Offline</span>
                  <span className="hidden sm:inline">— changes saved locally</span>
                </Badge>
              )}
              {isOnline && isSyncing && (
                <Badge variant="warning" className="gap-1">
                  <RefreshCw className="h-3 w-3 animate-spin" />
                  Syncing...
                </Badge>
              )}
              {isOnline && !isSyncing && failedSyncCount > 0 && (
                <button
                  type="button"
                  onClick={() => void syncNow()}
                  title={lastSyncError ?? 'Sync failed — click to retry'}
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-full bg-red-100 px-2.5 py-1 text-xs font-semibold text-red-800 dark:bg-red-950/60 dark:text-red-300 cursor-pointer"
                >
                  <RefreshCw className="h-3 w-3" />
                  Sync failed — retry
                </button>
              )}
              {isOnline && !isSyncing && failedSyncCount === 0 && pendingSyncCount > 0 && (
                <button
                  type="button"
                  onClick={() => void syncNow()}
                  title="Sync pending offline changes"
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 cursor-pointer"
                >
                  <RefreshCw className="h-3 w-3" />
                  Sync ({pendingSyncCount})
                </button>
              )}
              {isOnline && !isSyncing && failedSyncCount === 0 && pendingSyncCount === 0 && (
                <Badge variant="default" className="hidden md:inline-flex">
                  All changes synced
                </Badge>
              )}

              <div className="lg:hidden">
                {renderAvatarMenu(
                  <button
                    type="button"
                    aria-label="Account menu"
                    title={accountIdentifier}
                    className="flex h-11 w-11 items-center justify-center rounded-full cursor-pointer"
                  >
                    <span className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full bg-[#134E3D] text-xs font-bold text-white">
                      {showAvatarImg ? (
                        <img
                          src={user?.avatarUrl}
                          alt={user?.fullName || 'Organizer'}
                          referrerPolicy="no-referrer"
                          onError={() => setAvatarFailed(true)}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        initials
                      )}
                    </span>
                  </button>,
                  'end'
                )}
              </div>
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 mx-auto w-full max-w-6xl px-4 pt-[calc(4.75rem+env(safe-area-inset-top,0px))] pb-[calc(7.5rem+env(safe-area-inset-bottom,0px))] sm:px-6 lg:py-5 lg:pb-10">
          {children}
        </main>
      </div>

      {/* Mobile Floating + Button for Primary Action: Add Expense */}
      {activeTrip && !activeTrip.readOnly && (
        <button
          type="button"
          onClick={onOpenAddExpense}
          aria-label="Add Expense"
          title="Add Expense"
          className="lg:hidden fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-[#134E3D] text-white shadow-lg hover:bg-[#0F3F31] active:scale-95 transition-smooth dark:bg-[#2D8A6B] cursor-pointer"
        >
          <Plus className="h-6 w-6" />
        </button>
      )}

      {/* Mobile Fixed 5-Item Bottom Navigation */}
      <nav
        aria-label="Mobile Navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-[var(--border)] bg-[var(--card)] pb-safe"
      >
        <div className="grid grid-cols-5 items-center h-16 px-1">
          {mobileNavLeft.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={cn(
                  'min-h-[44px] flex flex-col items-center justify-center gap-1 py-1.5 text-[11px] font-semibold transition-smooth cursor-pointer',
                  active
                    ? 'text-[#134E3D] dark:text-[#6EE7B7]'
                    : 'text-[var(--muted-foreground)]'
                )}
              >
                <Icon className="h-5 w-5" />
                <span>{item.label}</span>
              </button>
            );
          })}

          {/* Center Quick Add Button */}
          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={onOpenQuickActions}
              aria-label="More Add Actions"
              title="Add Expense, Contribution, or Member"
              className="flex h-12 w-12 -mt-3 items-center justify-center rounded-2xl bg-[#DCEFE5] text-[#134E3D] border border-[#134E3D]/20 shadow-sm hover:bg-[#CBE6D8] active:scale-95 transition-smooth dark:bg-[#193229] dark:text-[#BCE3D1] cursor-pointer"
            >
              <Plus className="h-6 w-6" />
            </button>
          </div>

          {mobileNavRight.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={cn(
                  'min-h-[44px] flex flex-col items-center justify-center gap-1 py-1.5 text-[11px] font-semibold transition-smooth cursor-pointer',
                  active
                    ? 'text-[#134E3D] dark:text-[#6EE7B7]'
                    : 'text-[var(--muted-foreground)]'
                )}
              >
                <Icon className="h-5 w-5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

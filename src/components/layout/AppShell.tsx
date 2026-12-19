import React from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  Briefcase,
  ChevronDown,
  CloudOff,
  History,
  Home,
  Lock,
  LogOut,
  Moon,
  MoreVertical,
  Receipt,
  RefreshCw,
  RotateCcw,
  Settings,
  Sun,
  Users,
  Wallet,
} from 'lucide-react';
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
  onOpenTripSwitcher: () => void;
  onOpenActivityHistory: () => void;
  children: React.ReactNode;
}

export function AppShell({
  activeTab,
  onSelectTab,
  onOpenTripSwitcher,
  onOpenActivityHistory,
  children,
}: AppShellProps) {
  const {
    user,
    activeTrip,
    isActiveTripAdmin,
    setTripStatus,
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

  const themeLabel = theme === 'dark' ? 'Light mode' : 'Dark mode';
  const initials = user?.fullName?.slice(0, 2).toUpperCase() || 'TL';
  const firstName = user?.fullName?.split(' ')[0] || 'Menu';
  const showAvatarImg = Boolean(user?.avatarUrl && !avatarFailed);

  const navItems: {
    id: NavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'expenses', label: 'Expenses', icon: Receipt },
    { id: 'members', label: 'Members', icon: Users },
    { id: 'reports', label: 'Settlement', icon: Wallet },
  ];

  const renderSecondaryMenu = (trigger: React.ReactNode) => (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={8}
          className="z-50 w-56 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-1.5 text-[var(--card-foreground)] shadow-lg"
        >
          <div className="px-3 py-2 border-b border-[var(--border)] mb-1">
            <p className="text-xs font-bold truncate">{user?.fullName}</p>
            {user?.email && (
              <p className="text-[11px] text-[var(--muted-foreground)] truncate">
                {user.email}
              </p>
            )}
          </div>
          <DropdownMenu.Item
            onSelect={() => onSelectTab('trips')}
            className="flex min-h-[38px] items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold outline-none hover:bg-[var(--muted)] cursor-pointer"
          >
            <Briefcase className="h-4 w-4 text-[var(--muted-foreground)]" />
            <span>Manage Trips</span>
          </DropdownMenu.Item>
          {activeTrip && (
            <DropdownMenu.Item
              onSelect={onOpenActivityHistory}
              className="flex min-h-[38px] items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold outline-none hover:bg-[var(--muted)] cursor-pointer"
            >
              <History className="h-4 w-4 text-[var(--muted-foreground)]" />
              <span>Activity History</span>
            </DropdownMenu.Item>
          )}
          {activeTrip && isActiveTripAdmin && (
            <DropdownMenu.Item
              onSelect={() =>
                setTripStatus(activeTrip.id, activeTrip.readOnly ? 'ongoing' : 'completed')
              }
              className="flex min-h-[38px] items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold outline-none hover:bg-[var(--muted)] cursor-pointer"
            >
              {activeTrip.readOnly ? (
                <>
                  <RotateCcw className="h-4 w-4 text-[var(--muted-foreground)]" />
                  <span>Reopen Trip</span>
                </>
              ) : (
                <>
                  <Lock className="h-4 w-4 text-[var(--muted-foreground)]" />
                  <span>Close Trip</span>
                </>
              )}
            </DropdownMenu.Item>
          )}
          <DropdownMenu.Item
            onSelect={() => onSelectTab('profile')}
            className="flex min-h-[38px] items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold outline-none hover:bg-[var(--muted)] cursor-pointer"
          >
            <Settings className="h-4 w-4 text-[var(--muted-foreground)]" />
            <span>Settings &amp; Exports</span>
          </DropdownMenu.Item>
          <DropdownMenu.Item
            onSelect={toggleTheme}
            className="flex min-h-[38px] items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold outline-none hover:bg-[var(--muted)] cursor-pointer"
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
            className="flex min-h-[38px] items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-red-600 outline-none hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40 cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign out</span>
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)] flex flex-col">
      {/* Top Bar */}
      <header className="fixed top-0 inset-x-0 lg:sticky lg:inset-x-auto z-30 border-b border-[var(--border)] bg-[var(--card)]/95 backdrop-blur-sm pt-[env(safe-area-inset-top,0px)]">
        <div className="mx-auto flex h-14 lg:h-16 max-w-[1040px] items-center justify-between gap-3 px-4 sm:px-6">
          {/* Desktop Brand */}
          <button
            type="button"
            onClick={() => onSelectTab('home')}
            className="hidden lg:flex items-center gap-2.5 shrink-0 cursor-pointer"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#124D3E] text-white">
              <Wallet className="h-4 w-4" />
            </div>
            <span className="font-display text-lg font-extrabold tracking-tight">
              TripLedger
            </span>
          </button>

          {/* Mobile Brand + Trip Switcher */}
          <div className="flex items-center gap-2 min-w-0 lg:hidden">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#124D3E] text-white">
              <Wallet className="h-4 w-4" />
            </div>
            <button
              type="button"
              onClick={onOpenTripSwitcher}
              className="flex items-center gap-1 min-w-0 min-h-[44px] text-left cursor-pointer"
            >
              <span className="font-display text-sm font-bold truncate">
                {activeTrip ? activeTrip.name : 'TripLedger'}
              </span>
              <ChevronDown className="h-4 w-4 shrink-0 text-[var(--muted-foreground)]" />
            </button>
          </div>

          {/* Desktop 4-Tab Navigation */}
          <nav aria-label="Main Navigation" className="hidden lg:flex items-center gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={cn(
                    'flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition-smooth cursor-pointer',
                    active
                      ? 'bg-[#E3F1EB] text-[#124D3E] dark:bg-[#193229] dark:text-[#BCE3D1]'
                      : 'text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)]'
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right Controls: Sync alert (only when needed) + Secondary Menu */}
          <div className="flex items-center gap-2 shrink-0">
            {!isOnline && (
              <span
                title="Offline — changes saved locally"
                className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-1 text-[11px] font-semibold text-red-700 dark:bg-red-950/60 dark:text-red-300"
              >
                <CloudOff className="h-3 w-3" />
                <span>Offline</span>
              </span>
            )}
            {isOnline && isSyncing && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                <RefreshCw className="h-3 w-3 animate-spin" />
                <span className="hidden sm:inline">Syncing</span>
              </span>
            )}
            {isOnline && !isSyncing && failedSyncCount > 0 && (
              <button
                type="button"
                onClick={() => void syncNow()}
                title={lastSyncError ?? 'Sync failed — retry'}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-full bg-red-100 px-2.5 py-1 text-[11px] font-semibold text-red-700 dark:bg-red-950/60 dark:text-red-300 cursor-pointer"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Retry sync</span>
              </button>
            )}
            {isOnline && !isSyncing && failedSyncCount === 0 && pendingSyncCount > 0 && (
              <button
                type="button"
                onClick={() => void syncNow()}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 cursor-pointer"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Sync ({pendingSyncCount})</span>
              </button>
            )}

            {renderSecondaryMenu(
              <button
                type="button"
                aria-label="Settings and more options"
                className="flex items-center gap-2 rounded-xl lg:border lg:border-[var(--border)] lg:bg-[var(--background)] p-1.5 lg:px-2.5 lg:py-1.5 hover:bg-[var(--muted)] transition-smooth cursor-pointer"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#124D3E] text-[11px] font-bold text-white">
                  {showAvatarImg ? (
                    <img
                      src={user?.avatarUrl}
                      alt={user?.fullName || 'Account'}
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarFailed(true)}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    initials
                  )}
                </span>
                <span className="hidden lg:inline text-xs font-semibold max-w-[96px] truncate">
                  {firstName}
                </span>
                <MoreVertical className="h-4 w-4 text-[var(--muted-foreground)]" />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 mx-auto w-full max-w-[1040px] px-4 pt-[calc(4.5rem+env(safe-area-inset-top,0px))] pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] sm:px-6 lg:pt-6 lg:pb-12">
        {children}
      </main>

      {/* Mobile Fixed 4-Tab Bottom Navigation */}
      <nav
        aria-label="Mobile Navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-[var(--border)] bg-[var(--card)] pb-safe"
      >
        <div className="grid grid-cols-4 items-center h-16 px-1">
          {navItems.map((item) => {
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
                    ? 'text-[#124D3E] dark:text-[#6EE7B7]'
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

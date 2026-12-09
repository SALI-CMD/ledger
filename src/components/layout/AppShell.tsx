import React from 'react';
import {
  BarChart3,
  Briefcase,
  ChevronDown,
  CloudOff,
  Home,
  Moon,
  PieChart,
  Plus,
  Receipt,
  RefreshCw,
  Settings,
  Sun,
  Users,
  Wallet,
  Zap,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { InstallAppButton } from '@/components/pwa/InstallAppButton';
import { useTripLedger } from '@/context/TripLedgerContext';
import { cn } from '@/lib/utils';

export type NavTab =
  | 'home'
  | 'members'
  | 'expenses'
  | 'reports'
  | 'trips'
  | 'budgets'
  | 'profile';

interface AppShellProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenQuickActions: () => void;
  onOpenQuickExpense: () => void;
  onOpenTripSwitcher: () => void;
  children: React.ReactNode;
}

export function AppShell({
  activeTab,
  onSelectTab,
  onOpenQuickActions,
  onOpenQuickExpense,
  onOpenTripSwitcher,
  children,
}: AppShellProps) {
  const {
    user,
    activeTrip,
    isOnline,
    pendingSyncCount,
    isSyncing,
    syncNow,
    theme,
    toggleTheme,
  } = useTripLedger();

  const desktopNavItems: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'home', label: 'Dashboard', icon: Home },
    { id: 'trips', label: 'Trips', icon: Briefcase },
    { id: 'members', label: 'Members & Funds', icon: Users },
    { id: 'expenses', label: 'Expenses', icon: Receipt },
    { id: 'budgets', label: 'Budgets', icon: PieChart },
    { id: 'reports', label: 'Reports & Settle', icon: BarChart3 },
    { id: 'profile', label: 'Profile & Data', icon: Settings },
  ];

  const mobileNavLeft: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'members', label: 'Members', icon: Users },
  ];
  const mobileNavRight: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'expenses', label: 'Expenses', icon: Receipt },
    { id: 'reports', label: 'Reports', icon: BarChart3 },
  ];

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-[var(--border)] bg-[var(--card)]">
        <div className="flex items-center gap-3 px-5 py-5 border-b border-[var(--border)]">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#134E3D] text-white">
            <Wallet className="h-5 w-5" />
          </div>
          <div>
            <p className="font-display text-base font-extrabold tracking-tight leading-none">
              TripLedger
            </p>
            <p className="text-[11px] text-[var(--muted-foreground)] mt-1">
              Travel Together. Track Better.
            </p>
          </div>
        </div>

        {/* Active Trip Selector */}
        <div className="px-4 pt-4">
          <button
            type="button"
            onClick={onOpenTripSwitcher}
            className="w-full flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3.5 py-2.5 text-left hover:border-[#134E3D]/50 transition-smooth cursor-pointer"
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
                  'w-full flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-smooth cursor-pointer',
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
            <Button className="w-full" onClick={onOpenQuickExpense}>
              <Zap className="h-4 w-4" />
              Quick Expense
            </Button>
          )}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => onSelectTab('profile')}
              className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#134E3D] text-xs font-bold text-white">
                {user?.fullName?.slice(0, 2).toUpperCase() || 'TL'}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold truncate">{user?.fullName}</p>
                <p className="text-[11px] text-[var(--muted-foreground)] truncate">
                  {user?.email}
                </p>
              </div>
            </button>
            <Button
              variant="ghost"
              size="icon"
              onClick={toggleTheme}
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-64">
        {/* Top Mobile/Tablet & Status Bar */}
        <header className="fixed top-0 inset-x-0 lg:sticky lg:inset-x-auto z-30 border-b border-[var(--border)] bg-[var(--card)] pt-[env(safe-area-inset-top,0px)]">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-3 sm:px-6">
            <div className="flex items-center gap-2.5 min-w-0 lg:hidden">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#134E3D] text-white">
                <Wallet className="h-4 w-4" />
              </div>
              <button
                type="button"
                onClick={onOpenTripSwitcher}
                className="flex items-center gap-1.5 min-w-0 text-left cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[var(--muted-foreground)] leading-none">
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

            <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
              <InstallAppButton
                variant="secondary"
                size="sm"
                label="Install App"
                compactOnMobile
                className="rounded-full px-2.5 sm:px-3"
              />
              {!isOnline && (
                <Badge variant="danger" className="gap-1">
                  <CloudOff className="h-3 w-3" />
                  Offline
                </Badge>
              )}
              {pendingSyncCount > 0 && isOnline && (
                <button
                  type="button"
                  onClick={() => void syncNow()}
                  className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800 cursor-pointer"
                >
                  <RefreshCw className={cn('h-3 w-3', isSyncing && 'animate-spin')} />
                  Sync ({pendingSyncCount})
                </button>
              )}

              <Button
                variant="ghost"
                size="sm"
                onClick={() => onSelectTab('trips')}
                className="lg:hidden px-2"
                title="Manage Trips"
              >
                <Briefcase className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onSelectTab('budgets')}
                className="lg:hidden px-2"
                title="Budgets"
              >
                <PieChart className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={toggleTheme}
                aria-label="Toggle theme"
                className="lg:hidden px-2"
              >
                {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </Button>
              <button
                type="button"
                onClick={() => onSelectTab('profile')}
                aria-label="Open profile"
                className="lg:hidden flex h-8 w-8 items-center justify-center rounded-full bg-[#134E3D] text-xs font-bold text-white cursor-pointer"
              >
                {user?.fullName?.slice(0, 2).toUpperCase() || 'TL'}
              </button>
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 mx-auto w-full max-w-6xl px-4 pt-[calc(4.75rem+env(safe-area-inset-top,0px))] pb-[calc(7.5rem+env(safe-area-inset-bottom,0px))] sm:px-6 lg:py-5 lg:pb-10">
          {children}
        </main>
      </div>

      {/* Mobile Floating Quick Expense Button */}
      {activeTrip && !activeTrip.readOnly && (
        <button
          type="button"
          onClick={onOpenQuickExpense}
          aria-label="Quick Expense Entry"
          className="lg:hidden fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] right-4 z-40 flex items-center gap-1.5 rounded-full bg-[#134E3D] px-4 py-3 text-xs font-bold text-white shadow-lg hover:bg-[#0F3F31] active:scale-95 transition-smooth dark:bg-[#2D8A6B] cursor-pointer"
        >
          <Zap className="h-4 w-4" />
          Quick Expense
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
                  'flex flex-col items-center justify-center gap-1 py-1.5 text-[11px] font-semibold transition-smooth cursor-pointer',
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

          {/* Center Add Button */}
          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={onOpenQuickActions}
              aria-label="Quick Add"
              className="flex h-12 w-12 -mt-4 items-center justify-center rounded-2xl bg-[#134E3D] text-white shadow-md hover:bg-[#0F3F31] active:scale-95 transition-smooth dark:bg-[#2D8A6B] cursor-pointer"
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
                  'flex flex-col items-center justify-center gap-1 py-1.5 text-[11px] font-semibold transition-smooth cursor-pointer',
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

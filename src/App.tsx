import { useEffect, useState } from 'react';
import { AuthScreen } from '@/components/auth/AuthScreen';
import { AppShell, type NavTab } from '@/components/layout/AppShell';
import { ActivityHistoryModal } from '@/components/modals/ActivityHistoryModal';
import { AddExpenseModal } from '@/components/modals/AddExpenseModal';
import { AddMemberModal } from '@/components/modals/AddMemberModal';
import { JoinTripModal } from '@/components/modals/JoinTripModal';
import { QuickActionsModal } from '@/components/modals/QuickActionsModal';
import { ShareTripModal } from '@/components/modals/ShareTripModal';
import { TripFormModal } from '@/components/modals/TripFormModal';
import { TripSwitcherModal } from '@/components/modals/TripSwitcherModal';
import { ContributionsPage } from '@/components/pages/ContributionsPage';
import { DashboardPage } from '@/components/pages/DashboardPage';
import { ExpensesPage } from '@/components/pages/ExpensesPage';
import { ProfilePage } from '@/components/pages/ProfilePage';
import { ReportsPage } from '@/components/pages/ReportsPage';
import { SharedReportView } from '@/components/pages/SharedReportView';
import { TripsPage } from '@/components/pages/TripsPage';
import { Toaster } from '@/components/ui/toaster';
import { TripLedgerProvider, useTripLedger } from '@/context/TripLedgerContext';
import type { Expense, Member, Trip } from '@/types';

function MainApp() {
  const {
    isReady,
    isCloudSynced,
    user,
    isPasswordRecovery,
    activeTrip,
    trips,
    setActiveTripId,
    pendingInviteToken,
    pendingInvitePreview,
    dismissPendingInvite,
    pushToast,
  } = useTripLedger();

  const [shareToken, setShareToken] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('share');
  });

  const [activeTab, setActiveTab] = useState<NavTab>('home');

  // Modals
  const [quickActionsOpen, setQuickActionsOpen] = useState(false);
  const [tripSwitcherOpen, setTripSwitcherOpen] = useState(false);
  const [joinTripOpen, setJoinTripOpen] = useState(false);
  const [shareTripTarget, setShareTripTarget] = useState<Trip | null>(null);
  const [activityModalOpen, setActivityModalOpen] = useState(false);

  const [tripFormOpen, setTripFormOpen] = useState(false);
  const [editingTrip, setEditingTrip] = useState<Trip | null>(null);

  const [memberModalOpen, setMemberModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<Member | null>(null);

  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);

  useEffect(() => {
    if (!user || isPasswordRecovery || !pendingInviteToken) return;
    const previewTripId = pendingInvitePreview?.valid ? pendingInvitePreview.tripId : undefined;
    const alreadyMember = Boolean(previewTripId && trips.some((t) => t.id === previewTripId));

    if (alreadyMember && previewTripId) {
      setJoinTripOpen(false);
      setActiveTripId(previewTripId);
      setActiveTab('home');
      dismissPendingInvite();
      pushToast({
        title: `Opened ${pendingInvitePreview?.tripName ?? 'shared trip'}`,
        variant: 'success',
      });
      return;
    }

    // If cloud sync is settled (or preview resolved and user isn't a member yet), open the join prompt directly
    if (isCloudSynced || (pendingInvitePreview && !pendingInvitePreview.valid)) {
      setJoinTripOpen(true);
    }
  }, [
    user,
    isPasswordRecovery,
    isCloudSynced,
    pendingInviteToken,
    pendingInvitePreview,
    trips,
    setActiveTripId,
    dismissPendingInvite,
    pushToast,
  ]);

  useEffect(() => {
    const handlePop = () => {
      const params = new URLSearchParams(window.location.search);
      setShareToken(params.get('share'));
    };
    window.addEventListener('popstate', handlePop);
    return () => window.removeEventListener('popstate', handlePop);
  }, []);

  if (!isReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--background)]">
        <div className="text-center space-y-2">
          <div className="mx-auto h-10 w-10 animate-pulse rounded-2xl bg-[#134E3D]" />
          <p className="text-sm font-medium text-[var(--muted-foreground)]">
            Loading TripLedger...
          </p>
        </div>
      </div>
    );
  }

  // Public Read-Only Shared Report View (no authentication required)
  if (shareToken) {
    return (
      <>
        <SharedReportView
          token={shareToken}
          onExitShareView={() => {
            window.history.pushState({}, '', '/');
            setShareToken(null);
          }}
        />
        <Toaster />
      </>
    );
  }

  if (!user || isPasswordRecovery) {
    return (
      <>
        <AuthScreen />
        <Toaster />
      </>
    );
  }

  const openAddMember = () => {
    setEditingMember(null);
    setMemberModalOpen(true);
  };

  const openEditMember = (m: Member) => {
    setEditingMember(m);
    setMemberModalOpen(true);
  };

  const openAddExpense = () => {
    setEditingExpense(null);
    setExpenseModalOpen(true);
  };

  const openEditExpense = (exp: Expense) => {
    setEditingExpense(exp);
    setExpenseModalOpen(true);
  };

  const openCreateTrip = () => {
    setEditingTrip(null);
    setTripFormOpen(true);
  };

  const openEditTrip = (trip: Trip) => {
    setEditingTrip(trip);
    setTripFormOpen(true);
  };

  return (
    <>
      <AppShell
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenQuickActions={() => setQuickActionsOpen(true)}
        onOpenAddExpense={openAddExpense}
        onOpenTripSwitcher={() => setTripSwitcherOpen(true)}
        onOpenActivityHistory={() => setActivityModalOpen(true)}
      >
        {activeTab === 'home' && (
          <DashboardPage
            onOpenContributions={() => setActiveTab('members')}
            onAddExpense={openAddExpense}
            onEditExpense={openEditExpense}
            onAddMember={openAddMember}
            onViewReport={() => setActiveTab('reports')}
            onCreateTrip={openCreateTrip}
            onJoinTrip={() => setJoinTripOpen(true)}
            onShareTrip={() => {
              if (activeTrip) setShareTripTarget(activeTrip);
            }}
            onOpenTripSwitcher={() => setTripSwitcherOpen(true)}
            onOpenExpenses={() => setActiveTab('expenses')}
          />
        )}
        {activeTab === 'trips' && (
          <TripsPage
            onCreateTrip={openCreateTrip}
            onEditTrip={openEditTrip}
            onJoinTrip={() => setJoinTripOpen(true)}
            onShareTrip={(t) => setShareTripTarget(t)}
          />
        )}
        {activeTab === 'members' && (
          <ContributionsPage
            onAddMember={openAddMember}
            onEditMember={openEditMember}
          />
        )}
        {activeTab === 'expenses' && (
          <ExpensesPage
            onAddExpense={openAddExpense}
            onEditExpense={openEditExpense}
          />
        )}
        {activeTab === 'reports' && <ReportsPage />}
        {activeTab === 'profile' && <ProfilePage />}
      </AppShell>

      {/* Global Modals */}
      <QuickActionsModal
        open={quickActionsOpen}
        onOpenChange={setQuickActionsOpen}
        onOpenContributions={() => setActiveTab('members')}
        onAddExpense={openAddExpense}
        onAddMember={openAddMember}
      />
      <TripSwitcherModal
        open={tripSwitcherOpen}
        onOpenChange={setTripSwitcherOpen}
        onCreateTrip={openCreateTrip}
        onJoinTrip={() => setJoinTripOpen(true)}
        onManageTrips={() => setActiveTab('trips')}
      />
      <ShareTripModal
        open={Boolean(shareTripTarget)}
        onOpenChange={(open) => {
          if (!open) setShareTripTarget(null);
        }}
        trip={shareTripTarget}
      />
      <JoinTripModal
        open={joinTripOpen}
        onOpenChange={setJoinTripOpen}
        onJoined={() => setActiveTab('home')}
      />
      <ActivityHistoryModal
        open={activityModalOpen}
        onOpenChange={setActivityModalOpen}
      />
      <TripFormModal
        open={tripFormOpen}
        onOpenChange={setTripFormOpen}
        editingTrip={editingTrip}
      />
      <AddMemberModal
        open={memberModalOpen}
        onOpenChange={setMemberModalOpen}
        editingMember={editingMember}
      />
      <AddExpenseModal
        open={expenseModalOpen}
        onOpenChange={setExpenseModalOpen}
        editingExpense={editingExpense}
      />
      <Toaster />
    </>
  );
}

export default function App() {
  return (
    <TripLedgerProvider>
      <MainApp />
    </TripLedgerProvider>
  );
}

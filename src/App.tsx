import { useEffect, useState } from 'react';
import { AuthScreen } from '@/components/auth/AuthScreen';
import { AppShell, type NavTab } from '@/components/layout/AppShell';
import { AddExpenseModal } from '@/components/modals/AddExpenseModal';
import { AddFundModal } from '@/components/modals/AddFundModal';
import { AddMemberModal } from '@/components/modals/AddMemberModal';
import { QuickActionsModal } from '@/components/modals/QuickActionsModal';
import { QuickExpenseModal } from '@/components/modals/QuickExpenseModal';
import { TripFormModal } from '@/components/modals/TripFormModal';
import { TripSwitcherModal } from '@/components/modals/TripSwitcherModal';
import { BudgetsPage } from '@/components/pages/BudgetsPage';
import { DashboardPage } from '@/components/pages/DashboardPage';
import { ExpensesPage } from '@/components/pages/ExpensesPage';
import { MembersPage } from '@/components/pages/MembersPage';
import { ProfilePage } from '@/components/pages/ProfilePage';
import { ReportsPage } from '@/components/pages/ReportsPage';
import { SharedReportView } from '@/components/pages/SharedReportView';
import { TripsPage } from '@/components/pages/TripsPage';
import { Toaster } from '@/components/ui/toaster';
import { TripLedgerProvider, useTripLedger } from '@/context/TripLedgerContext';
import type { Contribution, Expense, Member, Trip } from '@/types';

function MainApp() {
  const { isReady, user } = useTripLedger();

  const [shareToken, setShareToken] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('share');
  });

  const [activeTab, setActiveTab] = useState<NavTab>('home');

  // Modals
  const [quickActionsOpen, setQuickActionsOpen] = useState(false);
  const [quickExpenseOpen, setQuickExpenseOpen] = useState(false);
  const [tripSwitcherOpen, setTripSwitcherOpen] = useState(false);

  const [tripFormOpen, setTripFormOpen] = useState(false);
  const [editingTrip, setEditingTrip] = useState<Trip | null>(null);

  const [fundModalOpen, setFundModalOpen] = useState(false);
  const [editingContribution, setEditingContribution] = useState<Contribution | null>(null);
  const [defaultFundMemberId, setDefaultFundMemberId] = useState<string | undefined>(undefined);

  const [memberModalOpen, setMemberModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<Member | null>(null);

  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);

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

  if (!user) {
    return (
      <>
        <AuthScreen />
        <Toaster />
      </>
    );
  }

  const openAddFund = (memberId?: string) => {
    setEditingContribution(null);
    setDefaultFundMemberId(memberId);
    setFundModalOpen(true);
  };

  const openEditContribution = (ct: Contribution) => {
    setEditingContribution(ct);
    setDefaultFundMemberId(undefined);
    setFundModalOpen(true);
  };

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
        onOpenQuickExpense={() => setQuickExpenseOpen(true)}
        onOpenTripSwitcher={() => setTripSwitcherOpen(true)}
      >
        {activeTab === 'home' && (
          <DashboardPage
            onAddFund={() => openAddFund()}
            onAddExpense={openAddExpense}
            onAddMember={openAddMember}
            onViewReport={() => setActiveTab('reports')}
            onCreateTrip={openCreateTrip}
            onOpenExpenses={() => setActiveTab('expenses')}
          />
        )}
        {activeTab === 'trips' && (
          <TripsPage onCreateTrip={openCreateTrip} onEditTrip={openEditTrip} />
        )}
        {activeTab === 'members' && (
          <MembersPage
            onAddMember={openAddMember}
            onEditMember={openEditMember}
            onCollectFund={(memberId) => openAddFund(memberId)}
            onEditContribution={openEditContribution}
          />
        )}
        {activeTab === 'expenses' && (
          <ExpensesPage
            onAddExpense={openAddExpense}
            onEditExpense={openEditExpense}
          />
        )}
        {activeTab === 'budgets' && <BudgetsPage />}
        {activeTab === 'reports' && <ReportsPage />}
        {activeTab === 'profile' && <ProfilePage />}
      </AppShell>

      {/* Global Modals */}
      <QuickActionsModal
        open={quickActionsOpen}
        onOpenChange={setQuickActionsOpen}
        onAddFund={() => openAddFund()}
        onAddExpense={openAddExpense}
        onQuickExpense={() => setQuickExpenseOpen(true)}
        onAddMember={openAddMember}
      />
      <QuickExpenseModal
        open={quickExpenseOpen}
        onOpenChange={setQuickExpenseOpen}
      />
      <TripSwitcherModal
        open={tripSwitcherOpen}
        onOpenChange={setTripSwitcherOpen}
        onCreateTrip={openCreateTrip}
      />
      <TripFormModal
        open={tripFormOpen}
        onOpenChange={setTripFormOpen}
        editingTrip={editingTrip}
      />
      <AddFundModal
        open={fundModalOpen}
        onOpenChange={setFundModalOpen}
        editingContribution={editingContribution}
        defaultMemberId={defaultFundMemberId}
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

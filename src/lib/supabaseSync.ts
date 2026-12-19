import { isSupabaseConfigured, supabase } from './supabase';
import { createEmptyUserData, sanitizeUserScopedData, type UserScopedData } from './offlineDb';
import type {
  ActivityLog,
  Category,
  Contribution,
  Expense,
  Member,
  SettlementRecord,
  SharedReport,
  Trip,
  TripInvitation,
} from '@/types';

export interface FetchUserDataResult {
  data: UserScopedData | null;
  error: string | null;
}

export async function fetchUserDataWithStatus(userId: string): Promise<FetchUserDataResult> {
  if (!isSupabaseConfigured || !supabase || !userId) {
    return { data: null, error: 'Supabase is not configured.' };
  }

  // RLS returns both trips organized by the user and trips joined via invitation
  const { data: tripRows, error: tripsErr } = await supabase
    .from('trips')
    .select('*')
    .order('created_at', { ascending: false });

  if (tripsErr) {
    return { data: null, error: tripsErr.message };
  }
  if (!tripRows || tripRows.length === 0) {
    return { data: createEmptyUserData(), error: null };
  }

  const trips: Trip[] = tripRows.map((t) => ({
    id: String(t.id),
    organizerId: String(t.organizer_id),
    name: String(t.name),
    destination: String(t.destination),
    startDate: String(t.start_date),
    endDate: String(t.end_date),
    description: t.description ? String(t.description) : undefined,
    coverImage: t.cover_image ? String(t.cover_image) : undefined,
    estimatedBudgetMinor: Number(t.estimated_budget_minor ?? 0),
    expectedContributionMinor: Number(t.expected_contribution_minor ?? 0),
    currency: String(t.currency ?? 'INR'),
    status: t.status as Trip['status'],
    archived: Boolean(t.archived),
    readOnly: Boolean(t.read_only),
    createdAt: String(t.created_at),
    updatedAt: String(t.updated_at),
  }));

  const tripIds = trips.map((t) => t.id);

  const [
    catRes,
    memRes,
    contribRes,
    expRes,
    stlRes,
    shareRes,
    invRes,
    logRes,
  ] = await Promise.all([
    supabase.from('categories').select('*').in('trip_id', tripIds),
    supabase.from('members').select('*').in('trip_id', tripIds),
    supabase.from('contributions').select('*').in('trip_id', tripIds),
    supabase.from('expenses').select('*, expense_splits(*)').in('trip_id', tripIds),
    supabase.from('settlements').select('*').in('trip_id', tripIds),
    supabase.from('shared_reports').select('*').in('trip_id', tripIds),
    supabase.from('trip_invitations').select('*').in('trip_id', tripIds),
    supabase.from('activity_logs').select('*').in('trip_id', tripIds),
  ]);

  const childErr =
    catRes.error ||
    memRes.error ||
    contribRes.error ||
    expRes.error ||
    stlRes.error ||
    shareRes.error ||
    invRes.error ||
    logRes.error;
  if (childErr) {
    return { data: null, error: childErr.message };
  }

  const categories: Category[] = (catRes.data ?? []).map((c) => ({
    id: String(c.id),
    tripId: String(c.trip_id),
    name: String(c.name),
    budgetMinor: Number(c.budget_minor ?? 0),
    isCustom: Boolean(c.is_custom),
    color: String(c.color ?? '#134E3D'),
  }));

  const members: Member[] = (memRes.data ?? []).map((m) => {
    const rawPayMode = typeof m.pay_mode === 'string' ? m.pay_mode.toLowerCase() : '';
    const payMode: Member['payMode'] =
      rawPayMode === 'gpay' || rawPayMode === 'upi'
        ? 'gpay'
        : rawPayMode === 'cash'
          ? 'cash'
          : undefined;
    return {
      id: String(m.id),
      tripId: String(m.trip_id),
      userId: m.user_id ? String(m.user_id) : undefined,
      role: m.role === 'admin' ? 'admin' : 'member',
      email: m.email ? String(m.email) : undefined,
      fullName: String(m.full_name),
      username: m.username ? String(m.username) : undefined,
      avatarUrl: m.avatar_url ? String(m.avatar_url) : undefined,
      phone: m.phone ? String(m.phone) : undefined,
      expectedContributionMinor: Number(m.expected_contribution_minor ?? 0),
      fundMinor: m.fund_minor != null ? Number(m.fund_minor) : undefined,
      payMode,
      notes: m.notes ? String(m.notes) : undefined,
      createdAt: String(m.created_at),
    };
  });

  const contributions: Contribution[] = (contribRes.data ?? []).map((c) => ({
    id: String(c.id),
    tripId: String(c.trip_id),
    memberId: String(c.member_id),
    amountMinor: Number(c.amount_minor ?? 0),
    paymentDate: String(c.payment_date),
    paymentMethod: c.payment_method as Contribution['paymentMethod'],
    transactionRef: c.transaction_ref ? String(c.transaction_ref) : undefined,
    notes: c.notes ? String(c.notes) : undefined,
    screenshotUrl: c.screenshot_url ? String(c.screenshot_url) : undefined,
    createdAt: String(c.created_at),
    syncStatus: 'synced',
  }));

  const expenses: Expense[] = (expRes.data ?? []).map((e) => ({
    id: String(e.id),
    tripId: String(e.trip_id),
    title: String(e.title),
    amountMinor: Number(e.amount_minor ?? 0),
    categoryId: String(e.category_id ?? ''),
    categoryName: String(e.category_name),
    dateTime: String(e.date_time),
    paymentMethod: e.payment_method as Expense['paymentMethod'],
    paymentSource: e.payment_source as Expense['paymentSource'],
    paidByMemberId: e.paid_by_member_id ? String(e.paid_by_member_id) : undefined,
    notes: e.notes ? String(e.notes) : undefined,
    receiptUrl: e.receipt_url ? String(e.receipt_url) : undefined,
    splitType: e.split_type as Expense['splitType'],
    splits: Array.isArray(e.expense_splits)
      ? e.expense_splits.map((s: Record<string, unknown>) => ({
          id: String(s.id),
          expenseId: String(s.expense_id),
          memberId: String(s.member_id),
          amountMinor: Number(s.amount_minor ?? 0),
          percentage: s.percentage != null ? Number(s.percentage) : undefined,
        }))
      : [],
    createdByUserId: e.created_by_user_id ? String(e.created_by_user_id) : undefined,
    createdByName: e.created_by_name ? String(e.created_by_name) : undefined,
    createdAt: String(e.created_at),
    updatedAt: String(e.updated_at),
    syncStatus: 'synced',
  }));

  const settlements: SettlementRecord[] = (stlRes.data ?? []).map((s) => ({
    id: String(s.id),
    tripId: String(s.trip_id),
    memberId: String(s.member_id),
    kind: s.kind as SettlementRecord['kind'],
    amountMinor: Number(s.amount_minor ?? 0),
    status: s.status as SettlementRecord['status'],
    completedAt: s.completed_at ? String(s.completed_at) : undefined,
    notes: s.notes ? String(s.notes) : undefined,
    createdAt: String(s.created_at),
  }));

  const sharedReports: SharedReport[] = (shareRes.data ?? []).map((r) => ({
    id: String(r.id),
    tripId: String(r.trip_id),
    shareToken: String(r.share_token),
    passwordHash: r.password_hash ? String(r.password_hash) : undefined,
    isRevoked: Boolean(r.is_revoked),
    includePhoneNumbers: Boolean(r.include_phone_numbers),
    includeScreenshots: Boolean(r.include_screenshots),
    createdAt: String(r.created_at),
    expiresAt: r.expires_at ? String(r.expires_at) : undefined,
  }));

  const tripInvitations: TripInvitation[] = (invRes.data ?? []).map((inv) => ({
    id: String(inv.id),
    tripId: String(inv.trip_id),
    inviteToken: String(inv.invite_token),
    joinCode: String(inv.join_code),
    createdBy: String(inv.created_by),
    isActive: Boolean(inv.is_active),
    expiresAt: inv.expires_at ? String(inv.expires_at) : undefined,
    createdAt: String(inv.created_at),
  }));

  const activityLogs: ActivityLog[] = (logRes.data ?? []).map((l) => ({
    id: String(l.id),
    tripId: String(l.trip_id),
    actorUserId: l.actor_user_id ? String(l.actor_user_id) : undefined,
    actorName: String(l.actor_name),
    action: String(l.action),
    entityType: l.entity_type as ActivityLog['entityType'],
    summary: String(l.summary),
    createdAt: String(l.created_at),
  }));

  return {
    data: sanitizeUserScopedData(
      {
        trips,
        categories,
        members,
        contributions,
        expenses,
        settlements,
        sharedReports,
        tripInvitations,
        activityLogs,
        activeTripId: trips.find((t) => !t.archived)?.id ?? trips[0]?.id ?? null,
        lastUpdatedAt: new Date().toISOString(),
      },
      userId
    ),
    error: null,
  };
}

export async function fetchUserDataFromSupabase(userId: string): Promise<UserScopedData | null> {
  const res = await fetchUserDataWithStatus(userId);
  return res.data;
}

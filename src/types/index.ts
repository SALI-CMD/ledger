export type TripStatus = 'upcoming' | 'ongoing' | 'completed';

export type PaymentMethod = 'Cash' | 'UPI' | 'Bank Transfer' | 'Card' | 'Others';

export type PaymentStatus = 'Fully Paid' | 'Partially Paid' | 'Pending' | 'Overpaid';

export type PaymentSource = 'pooled_fund' | 'personal';

export type MemberPayMode = 'cash' | 'gpay';

export type SplitType = 'equal_all' | 'selected' | 'custom_amount' | 'custom_percentage';

export type SettlementStatus = 'settled' | 'refund_pending' | 'payment_due' | 'reimbursement_pending';

export type TripRole = 'admin' | 'member';

export interface TripInvitation {
  id: string;
  tripId: string;
  inviteToken: string;
  joinCode: string;
  createdBy: string;
  isActive: boolean;
  expiresAt?: string;
  createdAt: string;
}

export interface InvitationPreview {
  valid: boolean;
  error?: string;
  tripId?: string;
  tripName?: string;
  destination?: string;
  startDate?: string;
  endDate?: string;
  status?: TripStatus;
  memberCount?: number;
  unlinkedMembers?: { id: string; fullName: string }[];
}

export interface UserProfile {
  id: string;
  email: string;
  phone?: string;
  phoneVerified?: boolean;
  phoneVerificationMethod?: string | null;
  fullName: string;
  username?: string;
  avatarUrl?: string;
  defaultCurrency: string;
  profileCompleted?: boolean;
  createdAt: string;
}

export interface Trip {
  id: string;
  organizerId: string;
  name: string;
  destination: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  description?: string;
  coverImage?: string;
  estimatedBudgetMinor: number; // stored in minor units (e.g., paise)
  expectedContributionMinor: number;
  currency: string; // default 'INR'
  status: TripStatus;
  archived: boolean;
  readOnly: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  id: string;
  tripId: string;
  name: string;
  budgetMinor: number; // 0 means no specific category limit
  isCustom: boolean;
  color: string;
}

export interface Member {
  id: string;
  tripId: string;
  userId?: string;
  role?: TripRole;
  email?: string;
  fullName: string;
  username?: string;
  avatarUrl?: string;
  phone?: string;
  expectedContributionMinor: number;
  fundMinor?: number; // total amount contributed by this member (in minor units, e.g. paise)
  payMode?: MemberPayMode;
  notes?: string;
  createdAt: string;
}

export interface RegisteredUserMatch {
  userId: string;
  fullName: string;
  username?: string;
  avatarUrl?: string;
  alreadyMember: boolean;
  pendingInvite: boolean;
}

export interface PendingTripInvite {
  requestId: string;
  tripId: string;
  tripName: string;
  startDate: string;
  endDate: string;
  invitedByName: string;
  createdAt: string;
}

export interface Contribution {
  id: string;
  tripId: string;
  memberId: string;
  amountMinor: number;
  paymentDate: string; // YYYY-MM-DD
  paymentMethod: PaymentMethod;
  transactionRef?: string;
  notes?: string;
  screenshotUrl?: string;
  createdAt: string;
  syncStatus?: 'synced' | 'pending' | 'failed';
}

export interface ExpenseSplit {
  id: string;
  expenseId: string;
  memberId: string;
  amountMinor: number;
  percentage?: number;
}

export interface Expense {
  id: string;
  tripId: string;
  title: string;
  amountMinor: number;
  categoryId: string;
  categoryName: string;
  dateTime: string; // ISO string
  paymentMethod: PaymentMethod;
  paymentSource: PaymentSource;
  paidByMemberId?: string; // required when paymentSource === 'personal', optional label for pooled_fund
  notes?: string;
  receiptUrl?: string;
  splitType: SplitType;
  splits: ExpenseSplit[];
  createdByUserId?: string;
  createdByName?: string;
  createdAt: string;
  updatedAt: string;
  syncStatus?: 'synced' | 'pending' | 'failed';
}

export interface SettlementRecord {
  id: string;
  tripId: string;
  memberId: string;
  kind: 'refund' | 'reimbursement' | 'due_collection';
  amountMinor: number;
  status: 'pending' | 'completed';
  completedAt?: string;
  notes?: string;
  createdAt: string;
}

export interface SharedReport {
  id: string;
  tripId: string;
  shareToken: string;
  passwordHash?: string;
  isRevoked: boolean;
  includePhoneNumbers: boolean;
  includeScreenshots: boolean;
  createdAt: string;
  expiresAt?: string;
}

export interface ActivityLog {
  id: string;
  tripId: string;
  actorUserId?: string;
  actorName: string;
  action: string;
  entityType: 'trip' | 'member' | 'contribution' | 'expense' | 'budget' | 'settlement' | 'share' | 'invitation';
  summary: string;
  createdAt: string;
}

export interface MemberFinancialSummary {
  memberId: string;
  fullName: string;
  phone?: string;
  expectedContributionMinor: number;
  totalContributedMinor: number;
  remainingContributionDueMinor: number; // > 0 if under-contributed vs expected
  overpaidContributionMinor: number; // > 0 if contributed > expected
  paymentStatus: PaymentStatus;
  allocatedExpenseShareMinor: number;
  personallyPaidMinor: number;
  reimbursementsReceivedMinor: number;
  refundsReceivedMinor: number;
  dueCollectionsReceivedMinor: number;
  /**
   * Net balance for the member after accounting for contributions, personal payments,
   * expense share, and settlements already executed:
   * netBalanceMinor = (totalContributedMinor + personallyPaidMinor + dueCollectionsReceivedMinor)
   *                 - (allocatedExpenseShareMinor + refundsReceivedMinor + reimbursementsReceivedMinor)
   * Wait: let's verify! If someone paid due_collection later, that adds to what they put in!
   * Positive => member is owed money (refund or reimbursement).
   * Negative => member owes additional money.
   * Zero => settled.
   */
  netBalanceMinor: number;
  refundAmountMinor: number; // max(0, netBalanceMinor)
  additionalPayableMinor: number; // max(0, -netBalanceMinor)
  settlementStatus: 'Settled' | 'Refund Due' | 'Payment Due' | 'Reimbursement Due';
}

export interface TripFinancialSummary {
  totalMembers: number;
  totalExpectedFundMinor: number;
  totalCollectedFundMinor: number;
  pendingContributionsMinor: number;
  totalExpensesMinor: number;
  pooledExpensesMinor: number;
  personalExpensesMinor: number;
  reimbursementsIssuedMinor: number;
  refundsIssuedMinor: number;
  dueCollectionsReceivedMinor: number;
  availablePooledBalanceMinor: number;
  pendingReimbursementsMinor: number;
  averageExpensePerPersonMinor: number;
  budgetUtilizationPercent: number;
  isOverBudget: boolean;
  memberSummaries: MemberFinancialSummary[];
  categoryBreakdown: {
    categoryId: string;
    categoryName: string;
    color: string;
    plannedMinor: number;
    actualMinor: number;
    remainingMinor: number;
    utilizationPercent: number;
    isOverBudget: boolean;
  }[];
  dailyBreakdown: {
    date: string;
    totalMinor: number;
    pooledMinor: number;
    personalMinor: number;
    count: number;
  }[];
}

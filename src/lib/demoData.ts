import { DEFAULT_CATEGORIES } from './constants';
import { buildEqualSplits } from './calculations';
import { toMinorUnits } from './currency';
import { generateId } from './utils';
import type {
  ActivityLog,
  Category,
  Contribution,
  Expense,
  Member,
  SettlementRecord,
  SharedReport,
  Trip,
} from '@/types';

export interface DemoDataset {
  trip: Trip;
  categories: Category[];
  members: Member[];
  contributions: Contribution[];
  expenses: Expense[];
  settlements: SettlementRecord[];
  sharedReports: SharedReport[];
  activityLogs: ActivityLog[];
}

export function createDemoDataset(organizerId: string): DemoDataset {
  const tripId = 'demo-wayanad-trip';
  const now = new Date().toISOString();

  const trip: Trip = {
    id: tripId,
    organizerId,
    name: 'Wayanad Trip',
    destination: 'Wayanad, Kerala',
    startDate: '2026-12-10',
    endDate: '2026-12-13',
    description:
      '4-day group getaway to Wayanad covering Chembra Peak, Banasura Sagar Dam, Edakkal Caves, and Soochipara Falls.',
    estimatedBudgetMinor: toMinorUnits(25000),
    expectedContributionMinor: toMinorUnits(2500),
    currency: 'INR',
    status: 'ongoing',
    archived: false,
    readOnly: false,
    createdAt: now,
    updatedAt: now,
  };

  const categoryBudgets: Record<string, number> = {
    'Vehicle Rental': 6000,
    'Petrol / Diesel': 2500,
    Food: 3500,
    Accommodation: 4000,
    Others: 2000,
  };

  const categories: Category[] = DEFAULT_CATEGORIES.map((c, idx) => ({
    id: `demo-cat-${idx + 1}`,
    tripId,
    name: c.name,
    budgetMinor: toMinorUnits(categoryBudgets[c.name] ?? 0),
    isCustom: false,
    color: c.color,
  }));

  const findCat = (name: string) =>
    categories.find((c) => c.name === name) ?? categories[0];

  const memberNames = [
    { name: 'Arjun Nair', phone: '+91 98470 11201' },
    { name: 'Priya Menon', phone: '+91 98470 11202' },
    { name: 'Rohan Pillai', phone: '+91 98470 11203' },
    { name: 'Sneha Krishnan', phone: '+91 98470 11204' },
    { name: 'Vikram Iyer', phone: '+91 98470 11205' },
    { name: 'Ananya Das', phone: '+91 98470 11206' },
    { name: 'Karthik Raj', phone: '+91 98470 11207' },
    { name: 'Meera Kurian', phone: '+91 98470 11208' },
    { name: 'Siddharth Varma', phone: '+91 98470 11209' },
    { name: 'Nithya George', phone: '+91 98470 11210' },
  ];

  const members: Member[] = memberNames.map((m, idx) => ({
    id: `demo-member-${idx + 1}`,
    tripId,
    fullName: m.name,
    phone: m.phone,
    expectedContributionMinor: toMinorUnits(2500),
    fundMinor: toMinorUnits(2500),
    payMode: idx % 3 === 0 ? 'cash' : 'gpay',
    notes: idx === 0 ? 'Trip Organizer' : undefined,
    createdAt: now,
  }));

  const contributions: Contribution[] = members.map((m, idx) => ({
    id: `demo-contrib-${idx + 1}`,
    tripId,
    memberId: m.id,
    amountMinor: toMinorUnits(2500),
    paymentDate: idx < 5 ? '2026-12-06' : '2026-12-08',
    paymentMethod: idx % 3 === 0 ? 'Cash' : 'UPI',
    transactionRef: `UPI-WYN-${1040 + idx}`,
    notes: 'Initial trip pool contribution',
    createdAt: now,
    syncStatus: 'synced',
  }));

  const memberIds = members.map((m) => m.id);

  const rawExpenses = [
    {
      id: 'demo-exp-1',
      title: '14-Seater Tempo Traveller Rental',
      amount: 5000,
      catName: 'Vehicle Rental',
      dateTime: '2026-12-10T07:30:00',
      method: 'UPI' as const,
      paidByMemberId: 'demo-member-1',
      notes: '3-day base rental advance paid at pickup',
    },
    {
      id: 'demo-exp-2',
      title: 'Diesel Full Tank Refill',
      amount: 2000,
      catName: 'Petrol / Diesel',
      dateTime: '2026-12-10T11:15:00',
      method: 'Cash' as const,
      paidByMemberId: 'demo-member-1',
      notes: 'Kalpetta highway fuel station',
    },
    {
      id: 'demo-exp-3',
      title: 'Misty Hills Homestay Booking',
      amount: 3000,
      catName: 'Accommodation',
      dateTime: '2026-12-10T19:00:00',
      method: 'Bank Transfer' as const,
      paidByMemberId: 'demo-member-2',
      notes: 'Group cottages check-in settlement',
    },
    {
      id: 'demo-exp-4',
      title: 'Malabar Group Lunch & Dinner',
      amount: 1550,
      catName: 'Food',
      dateTime: '2026-12-11T14:20:00',
      method: 'UPI' as const,
      paidByMemberId: 'demo-member-1',
      notes: 'Traditional sadhya & evening meals for 10',
    },
    {
      id: 'demo-exp-5',
      title: 'Forest Entry, Parking & Misc',
      amount: 1000,
      catName: 'Others',
      dateTime: '2026-12-12T10:00:00',
      method: 'Cash' as const,
      paidByMemberId: 'demo-member-3',
      notes: 'Combined park permits and local snacks',
    },
  ];

  const expenses: Expense[] = rawExpenses.map((e) => {
    const cat = findCat(e.catName);
    const amountMinor = toMinorUnits(e.amount);
    return {
      id: e.id,
      tripId,
      title: e.title,
      amountMinor,
      categoryId: cat.id,
      categoryName: cat.name,
      dateTime: e.dateTime,
      paymentMethod: e.method,
      paymentSource: 'pooled_fund',
      paidByMemberId: e.paidByMemberId,
      notes: e.notes,
      splitType: 'equal_all',
      splits: buildEqualSplits(e.id, amountMinor, memberIds),
      createdAt: e.dateTime,
      updatedAt: e.dateTime,
      syncStatus: 'synced',
    };
  });

  const sharedReports: SharedReport[] = [
    {
      id: 'demo-share-1',
      tripId,
      shareToken: 'wayanad-demo-report',
      isRevoked: false,
      includePhoneNumbers: false,
      includeScreenshots: false,
      createdAt: now,
    },
  ];

  const activityLogs: ActivityLog[] = [
    {
      id: generateId('act'),
      tripId,
      actorName: 'Arjun Nair',
      action: 'created_trip',
      entityType: 'trip',
      summary: 'Created Wayanad Trip with ₹25,000 budget (10 members)',
      createdAt: now,
    },
    {
      id: generateId('act'),
      tripId,
      actorName: 'Arjun Nair',
      action: 'collected_funds',
      entityType: 'contribution',
      summary: 'Collected ₹25,000 across 10 members (₹2,500 each)',
      createdAt: now,
    },
    {
      id: generateId('act'),
      tripId,
      actorName: 'Arjun Nair',
      action: 'recorded_expenses',
      entityType: 'expense',
      summary: 'Recorded 5 trip expenses totaling ₹12,550',
      createdAt: now,
    },
  ];

  return {
    trip,
    categories,
    members,
    contributions,
    expenses,
    settlements: [],
    sharedReports,
    activityLogs,
  };
}

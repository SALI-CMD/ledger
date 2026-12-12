import type { PaymentMethod } from '@/types';

export interface CategoryMeta {
  name: string;
  color: string;
  iconKey:
    | 'car'
    | 'fuel'
    | 'utensils'
    | 'bed'
    | 'coffee'
    | 'route'
    | 'parking'
    | 'ticket'
    | 'shopping'
    | 'compass'
    | 'shield'
    | 'more';
}

// Distinct, color-blind-friendly palette across categories
export const DEFAULT_CATEGORIES: CategoryMeta[] = [
  { name: 'Vehicle Rental', color: '#134E3D', iconKey: 'car' },
  { name: 'Petrol / Diesel', color: '#D97706', iconKey: 'fuel' },
  { name: 'Food', color: '#2563EB', iconKey: 'utensils' },
  { name: 'Accommodation', color: '#7C3AED', iconKey: 'bed' },
  { name: 'Tea and Snacks', color: '#0891B2', iconKey: 'coffee' },
  { name: 'Toll Charges', color: '#EA580C', iconKey: 'route' },
  { name: 'Parking', color: '#4F46E5', iconKey: 'parking' },
  { name: 'Entry Tickets', color: '#DB2777', iconKey: 'ticket' },
  { name: 'Shopping', color: '#65A30D', iconKey: 'shopping' },
  { name: 'Activities', color: '#0D9488', iconKey: 'compass' },
  { name: 'Emergency', color: '#DC2626', iconKey: 'shield' },
  { name: 'Others', color: '#64748B', iconKey: 'more' },
];

export function getCategoryMeta(categoryName: string, fallbackColor?: string): CategoryMeta {
  const found = DEFAULT_CATEGORIES.find(
    (c) => c.name.toLowerCase() === categoryName.toLowerCase()
  );
  if (found) return found;
  return {
    name: categoryName,
    color: fallbackColor || '#64748B',
    iconKey: 'more',
  };
}

export const PAYMENT_METHODS: PaymentMethod[] = [
  'UPI',
  'Cash',
  'Bank Transfer',
  'Card',
  'Others',
];

export interface CurrencyConfig {
  code: string;
  symbol: string;
  name: string;
  locale: string;
  decimals: number;
}

export const SUPPORTED_CURRENCIES: CurrencyConfig[] = [
  { code: 'INR', symbol: '₹', name: 'Indian Rupee', locale: 'en-IN', decimals: 2 },
  { code: 'USD', symbol: '$', name: 'US Dollar', locale: 'en-US', decimals: 2 },
  { code: 'EUR', symbol: '€', name: 'Euro', locale: 'en-IE', decimals: 2 },
  { code: 'GBP', symbol: '£', name: 'British Pound', locale: 'en-GB', decimals: 2 },
  { code: 'AED', symbol: 'AED ', name: 'UAE Dirham', locale: 'en-AE', decimals: 2 },
  { code: 'THB', symbol: '฿', name: 'Thai Baht', locale: 'en-TH', decimals: 2 },
  { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar', locale: 'en-SG', decimals: 2 },
];

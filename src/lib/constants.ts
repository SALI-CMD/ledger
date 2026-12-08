import type { PaymentMethod } from '@/types';

export const DEFAULT_CATEGORIES: { name: string; color: string }[] = [
  { name: 'Vehicle Rental', color: '#134E3D' },
  { name: 'Petrol / Diesel', color: '#1F6F58' },
  { name: 'Food', color: '#2D8A6B' },
  { name: 'Accommodation', color: '#3E9E7D' },
  { name: 'Tea and Snacks', color: '#58B494' },
  { name: 'Toll Charges', color: '#78C7AB' },
  { name: 'Parking', color: '#4B6B61' },
  { name: 'Entry Tickets', color: '#245948' },
  { name: 'Shopping', color: '#6E8F84' },
  { name: 'Activities', color: '#1B7A62' },
  { name: 'Emergency', color: '#DC2626' },
  { name: 'Others', color: '#8A9A93' },
];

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

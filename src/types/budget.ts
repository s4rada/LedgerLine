import type { Timestamp } from 'firebase/firestore';

export const CURRENCIES = [
  'USD',
  'EUR',
  'GBP',
  'CAD',
  'AUD',
  'JPY',
  'PHP',
  'SGD',
  'INR',
  'CHF',
] as const;
export type CurrencyCode = (typeof CURRENCIES)[number];

export const ACCOUNT_TYPES = [
  'checking',
  'savings',
  'credit',
  'investment',
  'cash',
  'other',
] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const THRESHOLD_MODES = ['loss', 'spend'] as const;
export type ThresholdMode = (typeof THRESHOLD_MODES)[number];

export const ENTRY_KINDS = ['purchase', 'income', 'adjustment'] as const;
export type EntryKind = (typeof ENTRY_KINDS)[number];

export const ACCOUNT_PALETTE = [
  '#FF5500',
  '#0F172A',
  '#15803D',
  '#1D4ED8',
  '#0F766E',
  '#B45309',
  '#6D28D9',
  '#BE123C',
] as const;

export const PURCHASE_CATEGORIES = [
  'Groceries',
  'Dining',
  'Bills & Utilities',
  'Housing',
  'Transport',
  'Shopping',
  'Health',
  'Entertainment',
  'Subscriptions',
  'Travel',
  'Other',
] as const;

export const INCOME_CATEGORIES = [
  'Salary',
  'Freelance',
  'Transfer In',
  'Refund',
  'Dividends',
  'Other',
] as const;

export const VALIDATION_LIMITS = {
  ID_MAX: 128,
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  NAME_MIN: 1,
  NAME_MAX: 60,
  INSTITUTION_MAX: 60,
  CATEGORY_MIN: 1,
  CATEGORY_MAX: 40,
  NOTE_MAX: 160,
  COLOR_PATTERN: /^#[0-9A-Fa-f]{6}$/,
  ISO_DATE_PATTERN: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  MIN_AMOUNT: -1_000_000_000,
  MAX_AMOUNT: 1_000_000_000,
  MIN_THRESHOLD: 0,
  MAX_THRESHOLD: 100,
} as const;

export interface BudgetBehaviorSettings {
  incomeRestoresBudget: boolean;
  adjustmentsAffectBudget: boolean;
}

export const DEFAULT_BUDGET_BEHAVIOR: BudgetBehaviorSettings = {
  incomeRestoresBudget: true,
  adjustmentsAffectBudget: false,
};

export interface UserPreferences {
  userId: string;
  currency: CurrencyCode;
  seededDemo: boolean;
  incomeRestoresBudget?: boolean;
  adjustmentsAffectBudget?: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface Account {
  id: string;
  userId: string;
  name: string;
  institution: string;
  type: AccountType;
  startingBalance: number;
  currentBalance: number;
  trackStartingTotal?: boolean;
  thresholdPercent: number;
  thresholdMode: ThresholdMode;
  goalTarget?: number | null;
  color: string;
  includeInTotal?: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface LedgerEntry {
  id: string;
  userId: string;
  accountId: string;
  kind: EntryKind;
  amount: number;
  previousBalance: number;
  resultingBalance: number;
  category: string;
  note: string;
  entryDate: string;
  affectsBudget?: boolean;
  createdAt: Timestamp;
}

export interface AccountMetrics {
  deltaAmount: number;
  deltaPercent: number;
  thresholdBudget: number;
  floorBalance: number;
  usedAmount: number;
  usedPercentOfThreshold: number;
  remainingBuffer: number;
  totalSpent: number;
  totalIncome: number;
  status: 'safe' | 'warning' | 'exceeded' | 'unconfigured';
  goalTarget: number | null;
  goalPercent: number;
  goalRemaining: number;
  goalReached: boolean;
}

export const BUDGET_STATUSES = ['active', 'archived'] as const;
export type BudgetStatus = (typeof BUDGET_STATUSES)[number];

export interface TimeBudget {
  id: string;
  userId: string;
  name: string;
  amount: number;
  startDate: string; // ISO YYYY-MM-DD
  endDate: string; // ISO YYYY-MM-DD (>= startDate)
  accountId: string; // 'all' or specific Account ID
  status: BudgetStatus;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export type BudgetComputedState = 'active' | 'upcoming' | 'ended' | 'over' | 'archived';

export interface BudgetProgress {
  spent: number;
  remaining: number;
  pctUsed: number;
  daysLeft: number; // inclusive days left through endDate (0 if ended)
  totalDays: number; // inclusive days in [startDate, endDate]
  entryCount: number;
  state: BudgetComputedState;
  stateLabel: string;
}

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  checking: 'Checking',
  savings: 'Savings',
  credit: 'Credit',
  investment: 'Investment',
  cash: 'Cash',
  other: 'Other',
};

export const THRESHOLD_MODE_LABELS: Record<ThresholdMode, string> = {
  loss: 'Net drop limit',
  spend: 'Total spend limit',
};

export const ENTRY_KIND_LABELS: Record<EntryKind, string> = {
  purchase: 'Purchase',
  income: 'Income',
  adjustment: 'Balance adjustment',
};

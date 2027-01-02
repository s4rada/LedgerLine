import {
  DEFAULT_BUDGET_BEHAVIOR,
  INCOME_CATEGORIES,
  PURCHASE_CATEGORIES,
  type BudgetBehaviorSettings,
  type CurrencyCode,
  type LedgerEntry,
} from '../types/budget';
import { roundMoney } from './format';

const LAST_ACCOUNT_KEY = 'ledgerline_last_account_id';
const HIDE_TOTAL_KEY = 'ledgerline_hide_total';
const BUDGET_BEHAVIOR_KEY = 'ledgerline_budget_behavior';
const SUMMARY_CACHE_PREFIX = 'ledgerline_cover_cache_';

export function getBudgetBehaviorSettings(): BudgetBehaviorSettings {
  try {
    const raw = window.localStorage.getItem(BUDGET_BEHAVIOR_KEY);
    if (!raw) return DEFAULT_BUDGET_BEHAVIOR;
    const parsed = JSON.parse(raw) as Partial<BudgetBehaviorSettings>;
    return {
      incomeRestoresBudget:
        typeof parsed.incomeRestoresBudget === 'boolean'
          ? parsed.incomeRestoresBudget
          : DEFAULT_BUDGET_BEHAVIOR.incomeRestoresBudget,
      adjustmentsAffectBudget:
        typeof parsed.adjustmentsAffectBudget === 'boolean'
          ? parsed.adjustmentsAffectBudget
          : DEFAULT_BUDGET_BEHAVIOR.adjustmentsAffectBudget,
    };
  } catch {
    return DEFAULT_BUDGET_BEHAVIOR;
  }
}

export function setBudgetBehaviorSettings(next: BudgetBehaviorSettings): void {
  try {
    window.localStorage.setItem(BUDGET_BEHAVIOR_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors.
  }
}

export function getHideTotal(): boolean {
  try {
    return window.localStorage.getItem(HIDE_TOTAL_KEY) === '1';
  } catch {
    return false;
  }
}

export function setHideTotal(hide: boolean): void {
  try {
    window.localStorage.setItem(HIDE_TOTAL_KEY, hide ? '1' : '0');
  } catch {
    // Ignore storage errors.
  }
}

export type ThemeMode = 'light' | 'dark' | 'amoled';
const THEME_MODE_KEY = 'ledgerline_theme_mode';

export function getThemeMode(): ThemeMode {
  try {
    const raw = window.localStorage.getItem(THEME_MODE_KEY);
    if (raw === 'dark' || raw === 'amoled' || raw === 'light') return raw;
    return 'dark';
  } catch {
    return 'dark';
  }
}

export function applyThemeMode(mode: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.toggle('dark', mode === 'dark' || mode === 'amoled');
  root.classList.toggle('amoled', mode === 'amoled');
  root.dataset.theme = mode;
  const themeColor = mode === 'amoled' ? '#000000' : mode === 'dark' ? '#10120F' : '#F1F2E9';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', themeColor);
  }
  const appleMeta = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
  if (appleMeta) {
    appleMeta.setAttribute('content', mode === 'light' ? 'default' : 'black-translucent');
  }
}

let themeSwitchTimer: number | null = null;

export function setThemeMode(mode: ThemeMode): void {
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.classList.add('ll-theme-switching');
    if (themeSwitchTimer !== null) window.clearTimeout(themeSwitchTimer);
    themeSwitchTimer = window.setTimeout(() => {
      root.classList.remove('ll-theme-switching');
      themeSwitchTimer = null;
    }, 240);
  }
  applyThemeMode(mode);
  try {
    window.localStorage.setItem(THEME_MODE_KEY, mode);
  } catch {
    // Ignore storage errors.
  }
}

export interface CachedActiveBudget {
  id: string;
  name: string;
  amount: number;
  spent: number;
  remaining: number;
  pctUsed: number;
  startDate: string;
  endDate: string;
  stateLabel: string;
}

export interface CachedCoverSummary {
  currency: CurrencyCode;
  totalCurrent: number;
  totalStarting: number;
  totalDelta: number;
  totalDeltaPct: number;
  totalThresholdBudget: number;
  totalUsedAgainstThreshold: number;
  totalThresholdPct: number;
  totalSafeRemaining: number;
  includedCount: number;
  totalCount: number;
  activeBudget?: CachedActiveBudget | null;
}

export function loadSummaryCache(uid: string): CachedCoverSummary | null {
  try {
    const raw = window.localStorage.getItem(`${SUMMARY_CACHE_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedCoverSummary;
    if (typeof parsed.totalCurrent !== 'number' || typeof parsed.totalCount !== 'number') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveSummaryCache(uid: string, summary: CachedCoverSummary): void {
  try {
    window.localStorage.setItem(`${SUMMARY_CACHE_PREFIX}${uid}`, JSON.stringify(summary));
  } catch {
    // Ignore storage errors.
  }
}

export function clearSummaryCache(uid: string): void {
  try {
    window.localStorage.removeItem(`${SUMMARY_CACHE_PREFIX}${uid}`);
  } catch {
    // Ignore storage errors.
  }
}

export function getLastUsedAccountId(): string | null {
  try {
    return window.localStorage.getItem(LAST_ACCOUNT_KEY);
  } catch {
    return null;
  }
}

export function setLastUsedAccountId(accountId: string): void {
  try {
    window.localStorage.setItem(LAST_ACCOUNT_KEY, accountId);
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

export function clearLastUsedAccountId(): void {
  try {
    window.localStorage.removeItem(LAST_ACCOUNT_KEY);
  } catch {
    // Ignore storage errors.
  }
}

const currencySymbolCache = new Map<CurrencyCode, string>();

export function getCurrencySymbol(currency: CurrencyCode): string {
  const cached = currencySymbolCache.get(currency);
  if (cached) return cached;
  try {
    const parts = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      currencyDisplay: 'narrowSymbol',
    }).formatToParts(0);
    const symbol = parts.find((p) => p.type === 'currency')?.value ?? currency;
    currencySymbolCache.set(currency, symbol);
    return symbol;
  } catch {
    return '$';
  }
}

export function getQuickAmounts(currency: CurrencyCode, kind: 'purchase' | 'income'): number[] {
  if (kind === 'income') {
    switch (currency) {
      case 'JPY':
        return [5000, 10000, 25000, 50000];
      case 'PHP':
        return [500, 1000, 2500, 5000];
      case 'INR':
        return [1000, 2500, 5000, 10000];
      default:
        return [100, 250, 500, 1000];
    }
  }

  switch (currency) {
    case 'JPY':
      return [500, 1000, 2000, 5000];
    case 'PHP':
      return [50, 100, 200, 500];
    case 'INR':
      return [100, 200, 500, 1000];
    default:
      return [5, 10, 20, 50];
  }
}

export function shiftIsoDate(baseIso: string, deltaDays: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + deltaDays);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

const PURCHASE_KEYWORDS: Array<{ category: (typeof PURCHASE_CATEGORIES)[number]; words: string[] }> = [
  {
    category: 'Dining',
    words: [
      'coffee',
      'cafe',
      'starbucks',
      'lunch',
      'dinner',
      'breakfast',
      'brunch',
      'food',
      'restaurant',
      'mcdonald',
      'jollibee',
      'kfc',
      'burger',
      'pizza',
      'sushi',
      'ramen',
      'boba',
      'tea',
      'snack',
      'bar',
      'drink',
      'doordash',
      'ubereats',
      'grabfood',
    ],
  },
  {
    category: 'Groceries',
    words: [
      'grocery',
      'groceries',
      'market',
      'supermarket',
      'trader joe',
      'whole foods',
      'walmart',
      'costco',
      'aldi',
      'safeway',
      'kroger',
      'sm ',
      'snr',
      's&r',
      'puregold',
      'produce',
    ],
  },
  {
    category: 'Transport',
    words: [
      'uber',
      'lyft',
      'grab',
      'taxi',
      'cab',
      'gas',
      'fuel',
      'shell',
      'chevron',
      'petron',
      'parking',
      'toll',
      'bus',
      'train',
      'subway',
      'metro',
      'mrt',
      'lrt',
      'commute',
      'transit',
    ],
  },
  {
    category: 'Subscriptions',
    words: [
      'netflix',
      'spotify',
      'hulu',
      'disney',
      'apple music',
      'icloud',
      'youtube',
      'chatgpt',
      'subscription',
      'membership',
      'gym',
      'prime',
      'hbo',
    ],
  },
  {
    category: 'Bills & Utilities',
    words: [
      'electric',
      'electricity',
      'water',
      'utility',
      'utilities',
      'internet',
      'wifi',
      'broadband',
      'phone',
      'mobile',
      'bill',
      'pldt',
      'globe',
      'meralco',
      'comcast',
      'verizon',
      'att',
    ],
  },
  {
    category: 'Housing',
    words: ['rent', 'mortgage', 'landlord', 'hoa', 'apartment', 'lease', 'condo'],
  },
  {
    category: 'Shopping',
    words: [
      'amazon',
      'target',
      'shopee',
      'lazada',
      'uniqlo',
      'zara',
      'nike',
      'ikea',
      'mall',
      'clothes',
      'shoes',
      'shirt',
      'gadget',
    ],
  },
  {
    category: 'Health',
    words: [
      'pharmacy',
      'cvs',
      'walgreens',
      'mercury',
      'medicine',
      'meds',
      'doctor',
      'clinic',
      'hospital',
      'dentist',
      'dental',
      'health',
      'vitamins',
      'therapy',
    ],
  },
  {
    category: 'Entertainment',
    words: ['movie', 'cinema', 'concert', 'ticket', 'game', 'steam', 'playstation', 'xbox', 'nintendo', 'party'],
  },
  {
    category: 'Travel',
    words: ['flight', 'airline', 'hotel', 'airbnb', 'hostel', 'booking', 'trip', 'vacation', 'airport', 'luggage'],
  },
];

const INCOME_KEYWORDS: Array<{ category: (typeof INCOME_CATEGORIES)[number]; words: string[] }> = [
  { category: 'Salary', words: ['salary', 'paycheck', 'payroll', 'wage', 'bonus', 'stipend'] },
  { category: 'Freelance', words: ['freelance', 'client', 'invoice', 'commission', 'gig', 'side hustle', 'project'] },
  { category: 'Refund', words: ['refund', 'cashback', 'reimburse', 'reimbursement', 'return', 'rebate'] },
  { category: 'Transfer In', words: ['transfer', 'venmo', 'zelle', 'gcash', 'paypal', 'allowance', 'gift'] },
  { category: 'Dividends', words: ['dividend', 'interest', 'yield', 'distribution', 'staking'] },
];

export function guessCategory(
  note: string,
  kind: 'purchase' | 'income',
  entries: LedgerEntry[],
): string | null {
  const q = note.trim().toLowerCase();
  if (q.length < 2) return null;

  const validCats: readonly string[] =
    kind === 'purchase' ? PURCHASE_CATEGORIES : INCOME_CATEGORIES;

  // 1. Check user's own past entries first so repeat merchants always match.
  for (const e of entries) {
    if (e.kind !== kind || !e.note) continue;
    if (!validCats.includes(e.category)) continue;
    const pastNote = e.note.trim().toLowerCase();
    if (pastNote === q || (q.length >= 3 && (pastNote.includes(q) || q.includes(pastNote)))) {
      return e.category;
    }
  }

  // 2. Fallback to everyday merchant/expense keywords.
  const table = kind === 'purchase' ? PURCHASE_KEYWORDS : INCOME_KEYWORDS;
  for (const row of table) {
    if (row.words.some((w) => q.includes(w))) {
      return row.category;
    }
  }

  return null;
}

export function getSortedCategories(
  kind: 'purchase' | 'income',
  entries: LedgerEntry[],
): string[] {
  const base: readonly string[] = kind === 'purchase' ? PURCHASE_CATEGORIES : INCOME_CATEGORIES;
  const counts = new Map<string, number>();
  for (const e of entries) {
    if (e.kind !== kind) continue;
    counts.set(e.category, (counts.get(e.category) ?? 0) + 1);
  }
  return [...base].sort((a, b) => {
    const diff = (counts.get(b) ?? 0) - (counts.get(a) ?? 0);
    if (diff !== 0) return diff;
    return base.indexOf(a) - base.indexOf(b);
  });
}

export interface RecentPreset {
  key: string;
  label: string;
  amount: number;
  category: string;
  note: string;
  accountId: string;
}

export function getRecentPresets(
  entries: LedgerEntry[],
  kind: 'purchase' | 'income',
  validAccountIds: Set<string>,
  limit = 4,
): RecentPreset[] {
  const seen = new Set<string>();
  const out: RecentPreset[] = [];
  for (const e of entries) {
    if (e.kind !== kind) continue;
    if (!validAccountIds.has(e.accountId)) continue;
    const absAmount = roundMoney(Math.abs(e.amount));
    if (absAmount <= 0) continue;
    const cleanNote = e.note.trim();
    const key = `${e.category.toLowerCase()}|${cleanNote.toLowerCase()}|${absAmount}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      key,
      label: cleanNote || e.category,
      amount: absAmount,
      category: e.category,
      note: cleanNote,
      accountId: e.accountId,
    });
    if (out.length >= limit) break;
  }
  return out;
}

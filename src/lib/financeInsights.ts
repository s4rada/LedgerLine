import {
  type Account,
  type BudgetProgress,
  type CurrencyCode,
  type LedgerEntry,
  type TimeBudget,
} from '../types/budget';
import { isAccountIncluded, roundMoney, todayIsoDate } from './format';

export type CashflowRange = '7d' | '30d' | '90d' | 'month' | 'all';
export type InsightsPeriod = 'week' | 'month' | 'year' | 'custom';

export interface InsightsDateRange {
  startIso: string;
  endIso: string;
  label: string;
  daysCovered: number;
}

export function resolveInsightsDateRange(
  period: InsightsPeriod,
  customStart?: string,
  customEnd?: string,
  todayIso = todayIsoDate(),
): InsightsDateRange {
  if (period === 'week') {
    const startIso = addDaysIso(todayIso, -6);
    return {
      startIso,
      endIso: todayIso,
      label: 'Last 7 days',
      daysCovered: 7,
    };
  }
  if (period === 'month') {
    const startIso = `${todayIso.slice(0, 7)}-01`;
    const daysCovered = Math.max(1, diffDaysIso(startIso, todayIso) + 1);
    return {
      startIso,
      endIso: todayIso,
      label: 'This month',
      daysCovered,
    };
  }
  if (period === 'year') {
    const startIso = `${todayIso.slice(0, 4)}-01-01`;
    const daysCovered = Math.max(1, diffDaysIso(startIso, todayIso) + 1);
    return {
      startIso,
      endIso: todayIso,
      label: todayIso.slice(0, 4),
      daysCovered,
    };
  }
  const safeStart = customStart && /^\d{4}-\d{2}-\d{2}$/.test(customStart) ? customStart : addDaysIso(todayIso, -29);
  const safeEnd = customEnd && /^\d{4}-\d{2}-\d{2}$/.test(customEnd) ? customEnd : todayIso;
  const startIso = safeStart <= safeEnd ? safeStart : safeEnd;
  const endIso = safeStart <= safeEnd ? safeEnd : safeStart;
  return {
    startIso,
    endIso,
    label: `${startIso} to ${endIso}`,
    daysCovered: Math.max(1, diffDaysIso(startIso, endIso) + 1),
  };
}

export function getPreviousInsightsDateRange(range: InsightsDateRange): InsightsDateRange {
  const days = Math.max(1, range.daysCovered);
  const prevEndIso = addDaysIso(range.startIso, -1);
  const prevStartIso = addDaysIso(prevEndIso, -(days - 1));
  return {
    startIso: prevStartIso,
    endIso: prevEndIso,
    label: `Previous ${days}d`,
    daysCovered: days,
  };
}

export function isTransferEntry(entry: Pick<LedgerEntry, 'category' | 'kind'>): boolean {
  const cat = entry.category.trim().toLowerCase();
  return cat === 'transfer out' || cat === 'transfer in';
}

function parseIsoLocal(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function toIsoLocal(dt: Date): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysIso(isoDate: string, days: number): string {
  const dt = parseIsoLocal(isoDate);
  dt.setDate(dt.getDate() + days);
  return toIsoLocal(dt);
}

export function diffDaysIso(startIso: string, endIso: string): number {
  const [y1, m1, d1] = startIso.split('-').map(Number);
  const [y2, m2, d2] = endIso.split('-').map(Number);
  const a = Date.UTC(y1, (m1 || 1) - 1, d1 || 1);
  const b = Date.UTC(y2, (m2 || 1) - 1, d2 || 1);
  return Math.round((b - a) / 86_400_000);
}

export function getRangeStartIso(range: CashflowRange, todayIso = todayIsoDate()): string | null {
  if (range === 'all') return null;
  if (range === '7d') return addDaysIso(todayIso, -6);
  if (range === '30d') return addDaysIso(todayIso, -29);
  if (range === '90d') return addDaysIso(todayIso, -89);
  // 'month': first day of current calendar month
  return `${todayIso.slice(0, 7)}-01`;
}

export interface CategorySlice {
  category: string;
  amount: number;
  count: number;
  share: number;
}

export interface CashflowSummary {
  range: CashflowRange;
  spent: number;
  income: number;
  net: number;
  savingsRate: number | null; // null when income === 0
  avgDailySpend: number;
  txCount: number;
  daysCovered: number;
  topCategories: CategorySlice[];
  largestPurchase: LedgerEntry | null;
}

export function computeCashflowSummary(
  entries: LedgerEntry[],
  accounts: Account[],
  selectedAccountId: string | 'all',
  range: CashflowRange,
  todayIso = todayIsoDate(),
): CashflowSummary {
  const includedIds = new Set(
    (selectedAccountId === 'all' ? accounts.filter(isAccountIncluded) : accounts.filter((a) => a.id === selectedAccountId)).map(
      (a) => a.id,
    ),
  );
  if (selectedAccountId === 'all' && includedIds.size === 0) {
    for (const a of accounts) includedIds.add(a.id);
  }

  const startIso = getRangeStartIso(range, todayIso);
  let spent = 0;
  let income = 0;
  let txCount = 0;
  let largestPurchase: LedgerEntry | null = null;
  let earliestDate = todayIso;
  const catMap = new Map<string, { amount: number; count: number }>();

  for (const e of entries) {
    if (!includedIds.has(e.accountId)) continue;
    if (isTransferEntry(e)) continue;
    if (startIso && e.entryDate < startIso) continue;
    if (e.entryDate > todayIso) continue;

    if (e.entryDate < earliestDate) earliestDate = e.entryDate;

    if (e.kind === 'purchase') {
      const amt = Math.abs(e.amount);
      spent += amt;
      txCount += 1;
      const cur = catMap.get(e.category) ?? { amount: 0, count: 0 };
      cur.amount += amt;
      cur.count += 1;
      catMap.set(e.category, cur);
      if (!largestPurchase || amt > Math.abs(largestPurchase.amount)) {
        largestPurchase = e;
      }
    } else if (e.kind === 'income') {
      income += Math.abs(e.amount);
      txCount += 1;
    }
  }

  spent = roundMoney(spent);
  income = roundMoney(income);
  const net = roundMoney(income - spent);
  const savingsRate = income > 0.004 ? ((income - spent) / income) * 100 : null;

  const daysCovered =
    range === '7d'
      ? 7
      : range === '30d'
        ? 30
        : range === '90d'
          ? 90
          : range === 'month'
            ? Math.max(1, Number(todayIso.slice(8, 10)) || 1)
            : Math.max(1, diffDaysIso(earliestDate, todayIso) + 1);

  const avgDailySpend = roundMoney(spent / daysCovered);

  const topCategories: CategorySlice[] = Array.from(catMap.entries())
    .map(([category, { amount, count }]) => {
      const rounded = roundMoney(amount);
      return {
        category,
        amount: rounded,
        count,
        share: spent > 0 ? (rounded / spent) * 100 : 0,
      };
    })
    .sort((a, b) => b.amount - a.amount);

  return {
    range,
    spent,
    income,
    net,
    savingsRate,
    avgDailySpend,
    txCount,
    daysCovered,
    topCategories,
    largestPurchase,
  };
}

export interface MonthlyCashflowBucket {
  monthKey: string; // YYYY-MM
  label: string; // e.g. Dec
  income: number;
  spent: number;
  net: number;
}

export function buildMonthlyCashflow(
  entries: LedgerEntry[],
  accounts: Account[],
  selectedAccountId: string | 'all',
  monthsCount = 6,
  todayIso = todayIsoDate(),
): MonthlyCashflowBucket[] {
  const includedIds = new Set(
    (selectedAccountId === 'all' ? accounts.filter(isAccountIncluded) : accounts.filter((a) => a.id === selectedAccountId)).map(
      (a) => a.id,
    ),
  );
  if (selectedAccountId === 'all' && includedIds.size === 0) {
    for (const a of accounts) includedIds.add(a.id);
  }

  const [ty, tm] = todayIso.split('-').map(Number);
  const buckets = new Map<string, MonthlyCashflowBucket>();
  const formatter = new Intl.DateTimeFormat('en-US', { month: 'short' });

  for (let i = monthsCount - 1; i >= 0; i -= 1) {
    const dt = new Date(ty, (tm || 1) - 1 - i, 1);
    const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
    buckets.set(key, {
      monthKey: key,
      label: formatter.format(dt),
      income: 0,
      spent: 0,
      net: 0,
    });
  }

  for (const e of entries) {
    if (!includedIds.has(e.accountId)) continue;
    if (isTransferEntry(e)) continue;
    const key = e.entryDate.slice(0, 7);
    const bucket = buckets.get(key);
    if (!bucket) continue;
    if (e.kind === 'purchase') {
      bucket.spent += Math.abs(e.amount);
    } else if (e.kind === 'income') {
      bucket.income += Math.abs(e.amount);
    }
  }

  const list = Array.from(buckets.values());
  for (const b of list) {
    b.income = roundMoney(b.income);
    b.spent = roundMoney(b.spent);
    b.net = roundMoney(b.income - b.spent);
  }
  return list;
}

export interface SpendingTrendPoint {
  dateKey: string;
  label: string;
  spent: number;
  income: number;
  net: number;
  cumulativeSpent: number;
  cumulativeNet: number;
}

export interface CategoryComparisonSlice extends CategorySlice {
  prevAmount: number;
  deltaAmount: number;
  deltaPct: number | null; // null when previous period was 0
}

export function computeCategoryComparisons(
  current: CategorySlice[],
  previous: CategorySlice[],
): CategoryComparisonSlice[] {
  const prevMap = new Map<string, number>();
  for (const c of previous) prevMap.set(c.category, c.amount);

  return current.map((slice) => {
    const prevAmount = roundMoney(prevMap.get(slice.category) ?? 0);
    const deltaAmount = roundMoney(slice.amount - prevAmount);
    const deltaPct = prevAmount > 0.004 ? ((slice.amount - prevAmount) / prevAmount) * 100 : null;
    return {
      ...slice,
      prevAmount,
      deltaAmount,
      deltaPct,
    };
  });
}

export function computePeriodCashflowSummary(
  entries: LedgerEntry[],
  accounts: Account[],
  selectedAccountId: string | 'all',
  dateRange: InsightsDateRange,
): Omit<CashflowSummary, 'range'> & { rangeLabel: string } {
  const includedIds = new Set(
    (selectedAccountId === 'all' ? accounts.filter(isAccountIncluded) : accounts.filter((a) => a.id === selectedAccountId)).map(
      (a) => a.id,
    ),
  );
  if (selectedAccountId === 'all' && includedIds.size === 0) {
    for (const a of accounts) includedIds.add(a.id);
  }

  let spent = 0;
  let income = 0;
  let txCount = 0;
  let largestPurchase: LedgerEntry | null = null;
  const catMap = new Map<string, { amount: number; count: number }>();

  for (const e of entries) {
    if (!includedIds.has(e.accountId)) continue;
    if (isTransferEntry(e)) continue;
    if (e.entryDate < dateRange.startIso || e.entryDate > dateRange.endIso) continue;

    if (e.kind === 'purchase') {
      const amt = Math.abs(e.amount);
      spent += amt;
      txCount += 1;
      const cur = catMap.get(e.category) ?? { amount: 0, count: 0 };
      cur.amount += amt;
      cur.count += 1;
      catMap.set(e.category, cur);
      if (!largestPurchase || amt > Math.abs(largestPurchase.amount)) {
        largestPurchase = e;
      }
    } else if (e.kind === 'income') {
      income += Math.abs(e.amount);
      txCount += 1;
    }
  }

  spent = roundMoney(spent);
  income = roundMoney(income);
  const net = roundMoney(income - spent);
  const savingsRate = income > 0.004 ? ((income - spent) / income) * 100 : null;
  const avgDailySpend = roundMoney(spent / Math.max(1, dateRange.daysCovered));

  const topCategories: CategorySlice[] = Array.from(catMap.entries())
    .map(([category, { amount, count }]) => {
      const rounded = roundMoney(amount);
      return {
        category,
        amount: rounded,
        count,
        share: spent > 0 ? (rounded / spent) * 100 : 0,
      };
    })
    .sort((a, b) => b.amount - a.amount);

  return {
    rangeLabel: dateRange.label,
    spent,
    income,
    net,
    savingsRate,
    avgDailySpend,
    txCount,
    daysCovered: dateRange.daysCovered,
    topCategories,
    largestPurchase,
  };
}

export function buildSpendingTrendSeries(
  entries: LedgerEntry[],
  accounts: Account[],
  selectedAccountId: string | 'all',
  dateRange: InsightsDateRange,
): SpendingTrendPoint[] {
  const includedIds = new Set(
    (selectedAccountId === 'all' ? accounts.filter(isAccountIncluded) : accounts.filter((a) => a.id === selectedAccountId)).map(
      (a) => a.id,
    ),
  );
  if (selectedAccountId === 'all' && includedIds.size === 0) {
    for (const a of accounts) includedIds.add(a.id);
  }

  const useMonthly = dateRange.daysCovered > 95;
  const buckets = new Map<string, { label: string; spent: number; income: number }>();

  if (useMonthly) {
    const startDt = parseIsoLocal(dateRange.startIso);
    const endDt = parseIsoLocal(dateRange.endIso);
    const cur = new Date(startDt.getFullYear(), startDt.getMonth(), 1);
    const fmt = new Intl.DateTimeFormat('en-US', { month: 'short' });
    let guard = 0;
    while (cur <= endDt && guard < 36) {
      const key = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, '0')}`;
      buckets.set(key, { label: fmt.format(cur), spent: 0, income: 0 });
      cur.setMonth(cur.getMonth() + 1);
      guard += 1;
    }
  } else {
    const step = dateRange.daysCovered > 45 ? Math.ceil(dateRange.daysCovered / 30) : 1;
    const fmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
    let idx = 0;
    while (idx < dateRange.daysCovered) {
      const iso = addDaysIso(dateRange.startIso, idx);
      if (iso > dateRange.endIso) break;
      const dt = parseIsoLocal(iso);
      buckets.set(iso, { label: fmt.format(dt), spent: 0, income: 0 });
      idx += step;
    }
    if (!buckets.has(dateRange.endIso)) {
      const dt = parseIsoLocal(dateRange.endIso);
      buckets.set(dateRange.endIso, { label: fmt.format(dt), spent: 0, income: 0 });
    }
  }

  const bucketKeys = Array.from(buckets.keys()).sort();
  if (bucketKeys.length === 0) return [];

  const findBucketKey = (iso: string): string => {
    if (useMonthly) return iso.slice(0, 7);
    if (buckets.has(iso)) return iso;
    let match = bucketKeys[0];
    for (const k of bucketKeys) {
      if (k <= iso) match = k;
      else break;
    }
    return match;
  };

  for (const e of entries) {
    if (!includedIds.has(e.accountId)) continue;
    if (isTransferEntry(e)) continue;
    if (e.entryDate < dateRange.startIso || e.entryDate > dateRange.endIso) continue;
    const key = findBucketKey(e.entryDate);
    const b = buckets.get(key);
    if (!b) continue;
    if (e.kind === 'purchase') b.spent += Math.abs(e.amount);
    else if (e.kind === 'income') b.income += Math.abs(e.amount);
  }

  let runningSpent = 0;
  let runningNet = 0;
  return bucketKeys.map((key) => {
    const b = buckets.get(key)!;
    const spent = roundMoney(b.spent);
    const income = roundMoney(b.income);
    const net = roundMoney(income - spent);
    runningSpent = roundMoney(runningSpent + spent);
    runningNet = roundMoney(runningNet + net);
    return {
      dateKey: key,
      label: b.label,
      spent,
      income,
      net,
      cumulativeSpent: runningSpent,
      cumulativeNet: runningNet,
    };
  });
}

export interface RecurringExpense {
  key: string;
  label: string;
  category: string;
  accountId: string;
  avgAmount: number;
  count: number;
  avgIntervalDays: number;
  cadenceLabel: 'Weekly' | 'Biweekly' | 'Monthly' | 'Periodic';
  monthlyEstimate: number;
  lastDate: string;
  nextExpectedDate: string;
  isDueSoon: boolean;
}

export function detectRecurringExpenses(
  entries: LedgerEntry[],
  accounts: Account[],
  selectedAccountId: string | 'all',
  todayIso = todayIsoDate(),
): RecurringExpense[] {
  const includedIds = new Set(
    (selectedAccountId === 'all' ? accounts.filter(isAccountIncluded) : accounts.filter((a) => a.id === selectedAccountId)).map(
      (a) => a.id,
    ),
  );
  if (selectedAccountId === 'all' && includedIds.size === 0) {
    for (const a of accounts) includedIds.add(a.id);
  }

  const groups = new Map<string, LedgerEntry[]>();
  for (const e of entries) {
    if (e.kind !== 'purchase') continue;
    if (!includedIds.has(e.accountId)) continue;
    if (isTransferEntry(e)) continue;
    const noteClean = e.note.trim().toLowerCase().replace(/\s+/g, ' ');
    const key =
      noteClean.length >= 3
        ? `n:${noteClean}`
        : `c:${e.category.toLowerCase()}:${Math.round(Math.abs(e.amount))}`;
    const list = groups.get(key);
    if (list) list.push(e);
    else groups.set(key, [e]);
  }

  const out: RecurringExpense[] = [];
  for (const [key, list] of groups.entries()) {
    if (list.length < 2) continue;
    const sorted = list.slice().sort((a, b) => a.entryDate.localeCompare(b.entryDate));
    const uniqueDates = Array.from(new Set(sorted.map((e) => e.entryDate)));
    if (uniqueDates.length < 2) continue;

    let intervalSum = 0;
    for (let i = 1; i < uniqueDates.length; i += 1) {
      intervalSum += diffDaysIso(uniqueDates[i - 1], uniqueDates[i]);
    }
    const avgInterval = Math.max(1, Math.round(intervalSum / (uniqueDates.length - 1)));
    const amounts = sorted.map((e) => Math.abs(e.amount));
    const avgAmount = roundMoney(amounts.reduce((s, v) => s + v, 0) / amounts.length);

    let cadenceLabel: RecurringExpense['cadenceLabel'] = 'Periodic';
    let monthlyFactor = 30 / avgInterval;
    if (avgInterval >= 5 && avgInterval <= 9) {
      cadenceLabel = 'Weekly';
      monthlyFactor = 4.33;
    } else if (avgInterval >= 12 && avgInterval <= 18) {
      cadenceLabel = 'Biweekly';
      monthlyFactor = 2.17;
    } else if (avgInterval >= 25 && avgInterval <= 36) {
      cadenceLabel = 'Monthly';
      monthlyFactor = 1;
    }

    const latest = sorted[sorted.length - 1];
    const nextExpectedDate = addDaysIso(latest.entryDate, avgInterval);
    const daysUntil = diffDaysIso(todayIso, nextExpectedDate);

    out.push({
      key,
      label: latest.note.trim() || latest.category,
      category: latest.category,
      accountId: latest.accountId,
      avgAmount,
      count: sorted.length,
      avgIntervalDays: avgInterval,
      cadenceLabel,
      monthlyEstimate: roundMoney(avgAmount * monthlyFactor),
      lastDate: latest.entryDate,
      nextExpectedDate,
      isDueSoon: daysUntil >= -2 && daysUntil <= 7,
    });
  }

  out.sort((a, b) => {
    if (a.isDueSoon !== b.isDueSoon) return a.isDueSoon ? -1 : 1;
    return b.monthlyEstimate - a.monthlyEstimate;
  });

  return out.slice(0, 8);
}

export interface BudgetPace {
  elapsedPct: number; // 0-100
  paceDeltaPct: number; // pctUsed - elapsedPct (positive = spending faster than time)
  status: 'on-track' | 'fast' | 'over' | 'under' | 'upcoming' | 'done';
  dailyAllowance: number;
  label: string;
}

export function computeBudgetPace(
  budget: TimeBudget,
  progress: BudgetProgress,
  todayIso = todayIsoDate(),
): BudgetPace {
  if (budget.status === 'archived' || todayIso > budget.endDate) {
    return {
      elapsedPct: 100,
      paceDeltaPct: 0,
      status: 'done',
      dailyAllowance: 0,
      label: progress.remaining < -0.004 ? 'Finished over budget' : 'Finished within budget',
    };
  }
  if (todayIso < budget.startDate) {
    return {
      elapsedPct: 0,
      paceDeltaPct: 0,
      status: 'upcoming',
      dailyAllowance: roundMoney(budget.amount / Math.max(1, progress.totalDays)),
      label: `Starts in ${diffDaysIso(todayIso, budget.startDate)}d`,
    };
  }

  const daysElapsed = Math.min(
    progress.totalDays,
    Math.max(1, diffDaysIso(budget.startDate, todayIso) + 1),
  );
  const elapsedPct = Math.min(100, (daysElapsed / Math.max(1, progress.totalDays)) * 100);
  const paceDeltaPct = progress.pctUsed - elapsedPct;
  const dailyAllowance =
    progress.remaining > 0
      ? roundMoney(progress.remaining / Math.max(1, progress.daysLeft))
      : 0;

  if (progress.remaining < -0.004) {
    return {
      elapsedPct,
      paceDeltaPct,
      status: 'over',
      dailyAllowance: 0,
      label: `Over limit by ${Math.round(progress.pctUsed - 100)}%`,
    };
  }
  if (paceDeltaPct > 12) {
    return {
      elapsedPct,
      paceDeltaPct,
      status: 'fast',
      dailyAllowance,
      label: `${Math.round(paceDeltaPct)}% ahead of pace`,
    };
  }
  if (paceDeltaPct < -12) {
    return {
      elapsedPct,
      paceDeltaPct,
      status: 'under',
      dailyAllowance,
      label: `${Math.round(Math.abs(paceDeltaPct))}% under pace`,
    };
  }
  return {
    elapsedPct,
    paceDeltaPct,
    status: 'on-track',
    dailyAllowance,
    label: 'On pace',
  };
}

export interface NetWorthSummary {
  assets: number;
  liabilities: number; // positive magnitude of credit/negative balances
  netWorth: number;
  includedTotal: number;
  excludedTotal: number;
  goalTotalTarget: number;
  goalTotalCurrent: number;
}

export function computeNetWorthSummary(accounts: Account[]): NetWorthSummary {
  let assets = 0;
  let liabilities = 0;
  let includedTotal = 0;
  let excludedTotal = 0;
  let goalTotalTarget = 0;
  let goalTotalCurrent = 0;

  for (const a of accounts) {
    const bal = a.currentBalance;
    if (a.type === 'credit' || bal < 0) {
      liabilities += Math.abs(bal);
    } else {
      assets += bal;
    }
    if (isAccountIncluded(a)) includedTotal += bal;
    else excludedTotal += bal;

    if (typeof a.goalTarget === 'number' && a.goalTarget > 0) {
      goalTotalTarget += a.goalTarget;
      goalTotalCurrent += Math.min(a.goalTarget, Math.max(0, bal));
    }
  }

  return {
    assets: roundMoney(assets),
    liabilities: roundMoney(liabilities),
    netWorth: roundMoney(assets - liabilities),
    includedTotal: roundMoney(includedTotal),
    excludedTotal: roundMoney(excludedTotal),
    goalTotalTarget: roundMoney(goalTotalTarget),
    goalTotalCurrent: roundMoney(goalTotalCurrent),
  };
}

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  // Neutralize spreadsheet formula injection characters
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function triggerDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportEntriesToCsv(
  entries: LedgerEntry[],
  accounts: Account[],
  currency: CurrencyCode,
  filenameSuffix = 'activity',
): void {
  const accountMap = new Map<string, Account>();
  for (const a of accounts) accountMap.set(a.id, a);

  const header = [
    'Date',
    'Account',
    'Type',
    'Category',
    'Note',
    `Amount (${currency})`,
    `Previous Balance (${currency})`,
    `Resulting Balance (${currency})`,
    'Affects Budget',
  ];

  const rows = entries.map((e) => {
    const acc = accountMap.get(e.accountId);
    return [
      escapeCsvCell(e.entryDate),
      escapeCsvCell(acc?.name ?? 'Removed Account'),
      escapeCsvCell(e.kind),
      escapeCsvCell(e.category),
      escapeCsvCell(e.note),
      escapeCsvCell(e.amount.toFixed(2)),
      escapeCsvCell(e.previousBalance.toFixed(2)),
      escapeCsvCell(e.resultingBalance.toFixed(2)),
      escapeCsvCell(e.affectsBudget === undefined ? 'default' : e.affectsBudget ? 'yes' : 'no'),
    ].join(',');
  });

  const csv = [header.join(','), ...rows].join('\r\n');
  triggerDownload(`margin-${filenameSuffix}-${todayIsoDate()}.csv`, csv, 'text/csv;charset=utf-8');
}

export function exportBackupJson(
  accounts: Account[],
  entries: LedgerEntry[],
  budgets: TimeBudget[],
  currency: CurrencyCode,
): void {
  const serializeTime = (ts: { toDate?: () => Date } | null | undefined) =>
    ts && typeof ts.toDate === 'function' ? ts.toDate().toISOString() : null;

  const payload = {
    app: 'MARGIN',
    exportedAt: new Date().toISOString(),
    currency,
    counts: {
      accounts: accounts.length,
      entries: entries.length,
      budgets: budgets.length,
    },
    accounts: accounts.map((a) => ({
      ...a,
      createdAt: serializeTime(a.createdAt),
      updatedAt: serializeTime(a.updatedAt),
    })),
    entries: entries.map((e) => ({
      ...e,
      createdAt: serializeTime(e.createdAt),
    })),
    budgets: budgets.map((b) => ({
      ...b,
      createdAt: serializeTime(b.createdAt),
      updatedAt: serializeTime(b.updatedAt),
    })),
  };

  triggerDownload(
    `margin-backup-${todayIsoDate()}.json`,
    JSON.stringify(payload, null, 2),
    'application/json;charset=utf-8',
  );
}

import {
  DEFAULT_BUDGET_BEHAVIOR,
  type Account,
  type AccountMetrics,
  type BudgetBehaviorSettings,
  type BudgetProgress,
  type CurrencyCode,
  type LedgerEntry,
  type TimeBudget,
} from '../types/budget';

const moneyFormatterCache = new Map<string, Intl.NumberFormat>();

function getMoneyFormatter(currency: CurrencyCode, compact: boolean): Intl.NumberFormat {
  const key = `${currency}-${compact ? 1 : 0}`;
  let formatter = moneyFormatterCache.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      notation: compact ? 'compact' : 'standard',
      minimumFractionDigits: currency === 'JPY' ? 0 : compact ? 1 : 2,
      maximumFractionDigits: currency === 'JPY' ? 0 : compact ? 1 : 2,
    });
    moneyFormatterCache.set(key, formatter);
  }
  return formatter;
}

export function formatMoney(
  value: number,
  currency: CurrencyCode,
  options?: { signed?: boolean; compact?: boolean },
): string {
  const safe = Number.isFinite(value) ? value : 0;
  const formatter = getMoneyFormatter(currency, Boolean(options?.compact));
  if (options?.signed) {
    const abs = Math.abs(safe);
    const formatted = formatter.format(abs);
    if (safe > 0.004) return `+${formatted}`;
    if (safe < -0.004) return `-${formatted}`;
    return formatted;
  }
  return formatter.format(safe);
}

export function formatPercent(value: number, signed = false): string {
  const safe = Number.isFinite(value) ? value : 0;
  const abs = Math.abs(safe).toFixed(1);
  if (signed) {
    if (safe > 0.04) return `+${abs}%`;
    if (safe < -0.04) return `-${abs}%`;
    return '0.0%';
  }
  return `${safe.toFixed(1)}%`;
}

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const shortDateFormatter = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
const shortDateCache = new Map<string, string>();

export function formatShortDate(isoDate: string): string {
  const cached = shortDateCache.get(isoDate);
  if (cached !== undefined) return cached;
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const date = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (Number.isNaN(date.getTime())) return isoDate;
  const formatted = shortDateFormatter.format(date);
  if (shortDateCache.size > 1500) shortDateCache.clear();
  shortDateCache.set(isoDate, formatted);
  return formatted;
}

export function computeAccountMetrics(
  account: Account,
  entriesForAccount: LedgerEntry[],
): AccountMetrics {
  const trackStart = account.trackStartingTotal !== false;
  const starting = trackStart ? account.startingBalance : account.currentBalance;
  const current = account.currentBalance;
  const deltaAmount = trackStart ? roundMoney(current - starting) : 0;
  const deltaPercent = trackStart && starting !== 0 ? (deltaAmount / Math.abs(starting)) * 100 : 0;

  let totalSpent = 0;
  let totalIncome = 0;
  for (const e of entriesForAccount) {
    if (e.kind === 'purchase') {
      totalSpent += Math.abs(e.amount);
    } else if (e.kind === 'income') {
      totalIncome += e.amount;
    } else if (e.kind === 'adjustment' && e.amount < 0) {
      totalSpent += Math.abs(e.amount);
    } else if (e.kind === 'adjustment' && e.amount > 0) {
      totalIncome += e.amount;
    }
  }
  totalSpent = roundMoney(totalSpent);
  totalIncome = roundMoney(totalIncome);

  const baseMagnitude = Math.abs(starting);
  const thresholdBudget = roundMoney((baseMagnitude * account.thresholdPercent) / 100);
  const floorBalance = roundMoney(starting - thresholdBudget);

  // In 'loss' mode, usage is how far current balance has dropped below startingBalance (never negative).
  // When starting total tracking is disabled, there is no starting drop baseline.
  // In 'spend' mode, usage is cumulative outflows (purchases + negative adjustments).
  const usedAmount =
    account.thresholdMode === 'loss'
      ? trackStart
        ? roundMoney(Math.max(0, starting - current))
        : 0
      : totalSpent;

  const rawGoal = account.goalTarget;
  const goalTarget =
    typeof rawGoal === 'number' && Number.isFinite(rawGoal) && rawGoal > 0
      ? roundMoney(rawGoal)
      : null;
  const goalPercent =
    goalTarget && goalTarget > 0 ? Math.max(0, (current / goalTarget) * 100) : 0;
  const goalRemaining = goalTarget ? roundMoney(goalTarget - current) : 0;
  const goalReached = Boolean(goalTarget && current >= goalTarget - 0.004);

  if (thresholdBudget <= 0 || account.thresholdPercent <= 0) {
    return {
      deltaAmount,
      deltaPercent,
      thresholdBudget,
      floorBalance,
      usedAmount,
      usedPercentOfThreshold: 0,
      remainingBuffer: 0,
      totalSpent,
      totalIncome,
      status: 'unconfigured',
      goalTarget,
      goalPercent,
      goalRemaining,
      goalReached,
    };
  }

  const usedPercentOfThreshold = (usedAmount / thresholdBudget) * 100;
  const remainingBuffer = roundMoney(thresholdBudget - usedAmount);

  let status: AccountMetrics['status'] = 'safe';
  if (usedPercentOfThreshold >= 100) {
    status = 'exceeded';
  } else if (usedPercentOfThreshold >= 75) {
    status = 'warning';
  }

  return {
    deltaAmount,
    deltaPercent,
    thresholdBudget,
    floorBalance,
    usedAmount,
    usedPercentOfThreshold,
    remainingBuffer,
    totalSpent,
    totalIncome,
    status,
    goalTarget,
    goalPercent,
    goalRemaining,
    goalReached,
  };
}

export interface TimelinePoint {
  label: string;
  isoDate: string;
  balance: number;
  baseline: number;
  floor: number;
  note?: string;
}

export function buildBalanceTimeline(
  accounts: Account[],
  entries: LedgerEntry[],
  selectedAccountId: string | 'all',
): TimelinePoint[] {
  const scopedAccounts =
    selectedAccountId === 'all'
      ? accounts
      : accounts.filter((a) => a.id === selectedAccountId);

  if (scopedAccounts.length === 0) return [];

  const totalBaseline = roundMoney(
    scopedAccounts.reduce((sum, a) => sum + a.startingBalance, 0),
  );
  const totalThresholdBudget = roundMoney(
    scopedAccounts.reduce(
      (sum, a) => sum + (Math.abs(a.startingBalance) * a.thresholdPercent) / 100,
      0,
    ),
  );
  const totalFloor = roundMoney(totalBaseline - totalThresholdBudget);
  const currentTotal = roundMoney(
    scopedAccounts.reduce((sum, a) => sum + a.currentBalance, 0),
  );

  const scopedIds = new Set(scopedAccounts.map((a) => a.id));
  const scopedEntries = entries
    .filter((e) => scopedIds.has(e.accountId))
    .slice()
    .sort((a, b) => {
      const dateCmp = a.entryDate.localeCompare(b.entryDate);
      if (dateCmp !== 0) return dateCmp;
      const tA = a.createdAt?.toMillis?.() ?? 0;
      const tB = b.createdAt?.toMillis?.() ?? 0;
      return tA - tB;
    });

  if (scopedEntries.length === 0) {
    return [
      {
        label: 'Start',
        isoDate: '',
        balance: totalBaseline,
        baseline: totalBaseline,
        floor: totalFloor,
        note: 'Starting baseline',
      },
      {
        label: 'Current',
        isoDate: todayIsoDate(),
        balance: currentTotal,
        baseline: totalBaseline,
        floor: totalFloor,
        note: 'Current total',
      },
    ];
  }

  // Reconstruct daily end-of-day balance backwards from currentTotal so even
  // edits to startingBalance remain consistent with live totals.
  const totalEntryDeltas = roundMoney(scopedEntries.reduce((s, e) => s + e.amount, 0));
  let running = roundMoney(currentTotal - totalEntryDeltas);

  const points: TimelinePoint[] = [
    {
      label: 'Baseline',
      isoDate: '',
      balance: running,
      baseline: totalBaseline,
      floor: totalFloor,
      note: 'Opening total before logged entries',
    },
  ];

  // Group by date to avoid overcrowded x-axis labels while keeping exact end-of-day balances
  const byDate = new Map<string, { delta: number; lastNote: string; count: number }>();
  for (const e of scopedEntries) {
    const existing = byDate.get(e.entryDate);
    if (existing) {
      existing.delta += e.amount;
      existing.lastNote = e.note || e.category;
      existing.count += 1;
    } else {
      byDate.set(e.entryDate, {
        delta: e.amount,
        lastNote: e.note || e.category,
        count: 1,
      });
    }
  }

  const sortedDates = Array.from(byDate.keys()).sort();
  for (const isoDate of sortedDates) {
    const bucket = byDate.get(isoDate)!;
    running = roundMoney(running + bucket.delta);
    points.push({
      label: formatShortDate(isoDate),
      isoDate,
      balance: running,
      baseline: totalBaseline,
      floor: totalFloor,
      note: bucket.count > 1 ? `${bucket.count} entries (${bucket.lastNote})` : bucket.lastNote,
    });
  }

  return points;
}

export interface WeeklyChangeBucket {
  weekStartIso: string;
  label: string;
  rangeLabel: string;
  gained: number;
  dropped: number;
  net: number;
  entryCount: number;
}

const mondayIsoCache = new Map<string, string>();

function getMondayIso(isoDate: string): string {
  const cached = mondayIsoCache.get(isoDate);
  if (cached !== undefined) return cached;
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const dt = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (Number.isNaN(dt.getTime())) return isoDate;
  const day = dt.getDay(); // 0 = Sun, 1 = Mon, ...
  const diff = day === 0 ? -6 : 1 - day;
  dt.setDate(dt.getDate() + diff);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  const result = `${y}-${m}-${d}`;
  if (mondayIsoCache.size > 1500) mondayIsoCache.clear();
  mondayIsoCache.set(isoDate, result);
  return result;
}

function addDaysIso(isoDate: string, days: number): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const dt = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (Number.isNaN(dt.getTime())) return isoDate;
  dt.setDate(dt.getDate() + days);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isAccountIncluded(account: Account): boolean {
  return account.includeInTotal !== false;
}

export function buildWeeklyAnalytics(
  scopedAccounts: Account[],
  entries: LedgerEntry[],
  weekCount = 8,
): WeeklyChangeBucket[] {
  const scopedIds = new Set(scopedAccounts.map((a) => a.id));
  const currentWeekStart = getMondayIso(todayIsoDate());

  const buckets = new Map<string, WeeklyChangeBucket>();
  for (let i = weekCount - 1; i >= 0; i -= 1) {
    const startIso = addDaysIso(currentWeekStart, -i * 7);
    const endIso = addDaysIso(startIso, 6);
    const startShort = formatShortDate(startIso);
    const endShort = formatShortDate(endIso);
    buckets.set(startIso, {
      weekStartIso: startIso,
      label: i === 0 ? 'This wk' : startShort,
      rangeLabel: `${startShort} – ${endShort}`,
      gained: 0,
      dropped: 0,
      net: 0,
      entryCount: 0,
    });
  }

  for (const e of entries) {
    if (!scopedIds.has(e.accountId)) continue;
    const wk = getMondayIso(e.entryDate);
    let bucket = buckets.get(wk);
    if (!bucket) {
      // Only fold weeks older than the rolling window if they fall within 12 weeks;
      // otherwise skip so the chart stays compact and scannable.
      continue;
    }
    if (e.amount > 0) {
      bucket.gained += e.amount;
    } else if (e.amount < 0) {
      bucket.dropped += Math.abs(e.amount);
    }
    bucket.net += e.amount;
    bucket.entryCount += 1;
  }

  // Round accumulated bucket totals once after iteration
  const list = Array.from(buckets.values());
  for (const b of list) {
    if (b.entryCount > 0) {
      b.gained = roundMoney(b.gained);
      b.dropped = roundMoney(b.dropped);
      b.net = roundMoney(b.net);
    }
  }
  const firstActiveIdx = list.findIndex((b) => b.entryCount > 0);
  if (firstActiveIdx === -1) {
    return list.slice(-4);
  }
  const keepFrom = Math.min(firstActiveIdx, Math.max(0, list.length - 4));
  return list.slice(keepFrom);
}

function diffIsoDays(startIso: string, endIso: string): number {
  const [y1, m1, d1] = startIso.split('-').map(Number);
  const [y2, m2, d2] = endIso.split('-').map(Number);
  const a = Date.UTC(y1, m1 - 1, d1);
  const b = Date.UTC(y2, m2 - 1, d2);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86_400_000);
}

export function formatDateRangeShort(startIso: string, endIso: string): string {
  if (startIso === endIso) return formatShortDate(startIso);
  return `${formatShortDate(startIso)} – ${formatShortDate(endIso)}`;
}

export function doesEntryAffectBudget(
  entry: Pick<LedgerEntry, 'kind' | 'affectsBudget'>,
  behaviorSettings: BudgetBehaviorSettings = DEFAULT_BUDGET_BEHAVIOR,
): boolean {
  if (typeof entry.affectsBudget === 'boolean') return entry.affectsBudget;
  if (entry.kind === 'purchase') return true;
  if (entry.kind === 'income') return behaviorSettings.incomeRestoresBudget;
  return behaviorSettings.adjustmentsAffectBudget;
}

export function computeBudgetProgress(
  budget: TimeBudget,
  accounts: Account[],
  entries: LedgerEntry[],
  todayIso = todayIsoDate(),
  behaviorSettings: BudgetBehaviorSettings = DEFAULT_BUDGET_BEHAVIOR,
): BudgetProgress {
  const includedIds = new Set(accounts.filter(isAccountIncluded).map((a) => a.id));
  let netSpent = 0;
  let entryCount = 0;

  for (const e of entries) {
    if (e.entryDate < budget.startDate || e.entryDate > budget.endDate) continue;
    if (budget.accountId === 'all') {
      if (includedIds.size > 0 && !includedIds.has(e.accountId)) continue;
    } else if (e.accountId !== budget.accountId) {
      continue;
    }
    if (!doesEntryAffectBudget(e, behaviorSettings)) continue;
    // Purchases/negative adjustments increase spent; income/positive adjustments restore spent back to 0.
    netSpent += -e.amount;
    entryCount += 1;
  }

  const spent = Math.max(0, roundMoney(netSpent));
  const remaining = roundMoney(budget.amount - spent);
  const pctUsed = budget.amount > 0 ? (spent / budget.amount) * 100 : 0;
  const totalDays = Math.max(1, diffIsoDays(budget.startDate, budget.endDate) + 1);

  const isEnded = todayIso > budget.endDate;
  const isUpcoming = todayIso < budget.startDate;
  const daysLeft = isEnded
    ? 0
    : isUpcoming
      ? totalDays
      : Math.max(1, diffIsoDays(todayIso, budget.endDate) + 1);

  let state: BudgetProgress['state'] = 'active';
  let stateLabel = 'Active';
  if (budget.status === 'archived') {
    state = 'archived';
    stateLabel = 'Archived';
  } else if (isUpcoming) {
    state = 'upcoming';
    stateLabel = 'Upcoming';
  } else if (remaining < -0.004) {
    state = 'over';
    stateLabel = isEnded ? 'Ended over' : 'Over budget';
  } else if (isEnded) {
    state = 'ended';
    stateLabel = 'Completed';
  } else {
    state = 'active';
    stateLabel = daysLeft === 1 ? 'Ends today' : `${daysLeft}d left`;
  }

  return {
    spent,
    remaining,
    pctUsed,
    daysLeft,
    totalDays,
    entryCount,
    state,
    stateLabel,
  };
}

export function pickActiveBudget(
  budgets: TimeBudget[],
  todayIso = todayIsoDate(),
): TimeBudget | null {
  const activeNow = budgets.filter(
    (b) => b.status === 'active' && b.startDate <= todayIso && b.endDate >= todayIso,
  );
  if (activeNow.length === 0) return null;
  // Prefer the most recently updated/created active budget (already sorted, tie-break by closest endDate)
  activeNow.sort((a, b) => {
    const endCmp = a.endDate.localeCompare(b.endDate);
    if (endCmp !== 0) return endCmp;
    const tA = a.updatedAt?.toMillis?.() ?? 0;
    const tB = b.updatedAt?.toMillis?.() ?? 0;
    return tB - tA;
  });
  return activeNow[0];
}



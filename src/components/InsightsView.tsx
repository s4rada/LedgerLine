import { memo, useMemo, useState, type ReactNode } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  CalendarClock,
  ChevronDown,
  Repeat,
  Sparkles,
} from 'lucide-react';
import type {
  Account,
  BudgetProgress,
  CurrencyCode,
  LedgerEntry,
  TimeBudget,
} from '../types/budget';
import {
  buildBalanceTimeline,
  buildWeeklyAnalytics,
  computeAccountMetrics,
  formatDateRangeShort,
  formatMoney,
  formatPercent,
  formatShortDate,
  isAccountIncluded,
  todayIsoDate,
} from '../lib/format';
import {
  addDaysIso,
  buildMonthlyCashflow,
  buildSpendingTrendSeries,
  computeCategoryComparisons,
  computePeriodCashflowSummary,
  detectRecurringExpenses,
  getPreviousInsightsDateRange,
  resolveInsightsDateRange,
  type InsightsPeriod,
} from '../lib/financeInsights';
import { extractSwatchColor, resolveBankCardTheme } from '../lib/bankCardThemes';

interface InsightsViewProps {
  accounts: Account[];
  entries: LedgerEntry[];
  currency: CurrencyCode;
  selectedAccountId: string | 'all';
  onSelectAccount: (id: string | 'all') => void;
  activeBudget: TimeBudget | null;
  activeBudgetProgress: BudgetProgress | null;
  onOpenForecast: () => void;
  onOpenBudgets: () => void;
}

type PrimaryChartMode = 'flow' | 'net' | 'balance';

type SectionId =
  | 'income-spending'
  | 'categories'
  | 'distribution'
  | 'weekly'
  | 'trajectory'
  | 'comparisons'
  | 'recurring';

const PERIODS: Array<{ id: InsightsPeriod; label: string }> = [
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
  { id: 'year', label: 'Year' },
  { id: 'custom', label: 'Custom' },
];

const CHART_MODES: Array<{ id: PrimaryChartMode; label: string }> = [
  { id: 'flow', label: 'In vs Out' },
  { id: 'net', label: 'Net' },
  { id: 'balance', label: 'Balance' },
];

const CATEGORY_SWATCHES = [
  '#C8F169',
  '#27C879',
  '#7DD3FC',
  '#E2BE45',
  '#A78BFA',
  '#F27468',
  '#38BDF8',
  '#999E91',
];

function formatCompactTick(val: number, currency: CurrencyCode): string {
  const sym = currency === 'PHP' ? '₱' : currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : currency === 'JPY' ? '¥' : '$';
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}${sym}${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}${sym}${(abs / 1_000).toFixed(abs >= 10_000 ? 0 : 1)}k`;
  return `${sign}${sym}${Math.round(abs)}`;
}

interface CollapsibleSectionProps {
  id: SectionId;
  index: string;
  title: string;
  summary: string;
  open: boolean;
  onToggle: (id: SectionId) => void;
  children: ReactNode;
}

function CollapsibleSection({
  id,
  index,
  title,
  summary,
  open,
  onToggle,
  children,
}: CollapsibleSectionProps) {
  return (
    <div className="border-t border-[var(--ll-border-soft)] last:border-b">
      <button
        type="button"
        onClick={() => onToggle(id)}
        aria-expanded={open}
        className="ll-press w-full py-5 flex items-center justify-between gap-4 text-left cursor-pointer group"
      >
        <div className="flex items-baseline gap-3.5 min-w-0 flex-1">
          <span className="font-mono text-[11px] text-[var(--ll-text-faint)] tabular-nums shrink-0">
            {index}
          </span>
          <div className="min-w-0">
            <h3 className="text-[16px] sm:text-[17px] font-semibold tracking-[-0.015em] text-[var(--ll-text)] group-hover:text-[var(--ll-accent)] transition-colors">
              {title}
            </h3>
            <p className="text-[12.5px] font-mono tabular-nums text-[var(--ll-text-muted)] truncate mt-0.5">
              {summary}
            </p>
          </div>
        </div>
        <span
          className={`w-8 h-8 rounded-full border border-[var(--ll-border-soft)] bg-[var(--ll-surface)] inline-flex items-center justify-center text-[var(--ll-text-secondary)] shrink-0 transition-transform duration-200 ${
            open ? 'rotate-180 bg-[var(--ll-surface-alt)]' : ''
          }`}
          aria-hidden="true"
        >
          <ChevronDown className="w-4 h-4" />
        </span>
      </button>

      {open && <div className="ll-view pb-7 pt-1 space-y-5">{children}</div>}
    </div>
  );
}

export const InsightsView = memo(function InsightsView({
  accounts,
  entries,
  currency,
  selectedAccountId,
  onSelectAccount,
  activeBudget,
  activeBudgetProgress,
  onOpenForecast,
  onOpenBudgets,
}: InsightsViewProps) {
  const todayIso = todayIsoDate();
  const [period, setPeriod] = useState<InsightsPeriod>('month');
  const [customStart, setCustomStart] = useState(() => addDaysIso(todayIso, -29));
  const [customEnd, setCustomEnd] = useState(() => todayIso);
  const [chartMode, setChartMode] = useState<PrimaryChartMode>('flow');

  // All 7 analytical detail sections collapsed by default
  const [openSections, setOpenSections] = useState<Record<SectionId, boolean>>({
    'income-spending': false,
    categories: false,
    distribution: false,
    weekly: false,
    trajectory: false,
    comparisons: false,
    recurring: false,
  });

  const toggleSection = (id: SectionId) => {
    setOpenSections((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const range = useMemo(
    () => resolveInsightsDateRange(period, customStart, customEnd, todayIso),
    [period, customStart, customEnd, todayIso],
  );
  const prevRange = useMemo(() => getPreviousInsightsDateRange(range), [range]);

  const scopedAccounts = useMemo(
    () =>
      selectedAccountId === 'all'
        ? accounts.filter(isAccountIncluded)
        : accounts.filter((a) => a.id === selectedAccountId),
    [accounts, selectedAccountId],
  );

  const scopedIds = useMemo(() => new Set(scopedAccounts.map((a) => a.id)), [scopedAccounts]);

  const scopedEntries = useMemo(
    () => entries.filter((e) => scopedIds.has(e.accountId)),
    [entries, scopedIds],
  );

  const summary = useMemo(
    () => computePeriodCashflowSummary(entries, accounts, selectedAccountId, range),
    [entries, accounts, selectedAccountId, range],
  );

  const prevSummary = useMemo(
    () => computePeriodCashflowSummary(entries, accounts, selectedAccountId, prevRange),
    [entries, accounts, selectedAccountId, prevRange],
  );

  const trendSeries = useMemo(
    () => buildSpendingTrendSeries(entries, accounts, selectedAccountId, range),
    [entries, accounts, selectedAccountId, range],
  );

  const monthlyCashflow = useMemo(
    () => buildMonthlyCashflow(entries, accounts, selectedAccountId, 6, todayIso),
    [entries, accounts, selectedAccountId, todayIso],
  );

  const categoryComparisons = useMemo(
    () => computeCategoryComparisons(summary.topCategories, prevSummary.topCategories),
    [summary.topCategories, prevSummary.topCategories],
  );

  const weekly = useMemo(
    () => buildWeeklyAnalytics(scopedAccounts, scopedEntries, 6),
    [scopedAccounts, scopedEntries],
  );

  const balanceTimeline = useMemo(
    () => buildBalanceTimeline(scopedAccounts, scopedEntries, selectedAccountId),
    [scopedAccounts, scopedEntries, selectedAccountId],
  );

  const recurring = useMemo(
    () => detectRecurringExpenses(entries, accounts, selectedAccountId, todayIso),
    [entries, accounts, selectedAccountId, todayIso],
  );

  const accountMetricsList = useMemo(() => {
    const entriesByAcc = new Map<string, LedgerEntry[]>();
    for (const e of entries) {
      const list = entriesByAcc.get(e.accountId);
      if (list) list.push(e);
      else entriesByAcc.set(e.accountId, [e]);
    }
    const list = accounts.filter(isAccountIncluded).map((acc) => {
      const m = computeAccountMetrics(acc, entriesByAcc.get(acc.id) ?? []);
      const theme = resolveBankCardTheme(acc.institution, acc.name, acc.color, acc.id);
      return {
        acc,
        metrics: m,
        swatch: extractSwatchColor(theme.background, acc.color),
      };
    });
    const positiveTotal = list.reduce((s, x) => s + Math.max(0, x.acc.currentBalance), 0);
    const maxAbs = Math.max(1, ...list.map((x) => Math.abs(x.acc.currentBalance)));
    return {
      items: list.sort((a, b) => b.acc.currentBalance - a.acc.currentBalance),
      positiveTotal,
      maxAbs,
    };
  }, [accounts, entries]);

  const floorTotal = useMemo(
    () =>
      scopedAccounts.reduce((sum, acc) => {
        if (acc.thresholdMode === 'loss') {
          const base = acc.trackStartingTotal === false ? acc.currentBalance : acc.startingBalance;
          return sum + (base - (base * Math.max(0, acc.thresholdPercent)) / 100);
        }
        return sum;
      }, 0),
    [scopedAccounts],
  );

  const startingTotal = useMemo(
    () =>
      scopedAccounts.reduce(
        (sum, acc) => sum + (acc.trackStartingTotal === false ? acc.currentBalance : acc.startingBalance),
        0,
      ),
    [scopedAccounts],
  );

  const activeMonthlyRecurringTotal = useMemo(
    () => recurring.reduce((s, r) => s + r.avgAmount, 0),
    [recurring],
  );

  const primaryNetDelta = summary.net;
  const maxCategoryAmt = Math.max(1, ...categoryComparisons.map((c) => c.amount));

  return (
    <div className="ll-view max-w-5xl mx-auto px-5 sm:px-8 pt-6 sm:pt-10 pb-14 space-y-8">
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[var(--ll-text-muted)]">
            Insights
          </p>
          <h1 className="margin-headline text-[34px] sm:text-[44px] font-medium leading-[1.03] text-[var(--ll-text)]">
            Financial pulse.
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenBudgets}
            className="ll-press inline-flex items-center gap-1.5 px-4 h-10 rounded-full border border-[var(--ll-border)] bg-[var(--ll-surface)] text-[13px] font-medium text-[var(--ll-text)] hover:bg-[var(--ll-surface-alt)] cursor-pointer"
          >
            <CalendarClock className="w-4 h-4 text-[var(--ll-text-muted)]" />
            Budgets
          </button>

          <button
            type="button"
            onClick={onOpenForecast}
            className="ll-press margin-btn-lime inline-flex items-center gap-1.5 px-4.5 h-10 rounded-full text-[13px] font-bold cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            Forecast
          </button>
        </div>
      </header>

      {/* Period & Account Scope Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Timeframe"
          className="inline-flex items-center p-1 rounded-full bg-[var(--ll-surface-alt)] border border-[var(--ll-border-soft)]"
        >
          {PERIODS.map((item) => {
            const active = period === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setPeriod(item.id)}
                className={`ll-press px-3.5 h-8 rounded-full text-[12.5px] font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--ll-surface)] text-[var(--ll-text)] shadow-sm'
                    : 'text-[var(--ll-text-muted)] hover:text-[var(--ll-text)]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <select
          value={selectedAccountId}
          onChange={(e) => onSelectAccount(e.target.value as string | 'all')}
          aria-label="Filter by account"
          className="h-10 px-4 rounded-full border border-[var(--ll-border)] bg-[var(--ll-surface)] text-[13px] font-medium text-[var(--ll-text)] cursor-pointer max-w-[200px]"
        >
          <option value="all">All included accounts</option>
          {accounts.map((acc) => (
            <option key={acc.id} value={acc.id}>
              {acc.name}
            </option>
          ))}
        </select>
      </div>

      {period === 'custom' && (
        <div className="flex flex-wrap items-center gap-3 p-3.5 rounded-2xl bg-[var(--ll-surface)] border border-[var(--ll-border-soft)]">
          <label className="text-[12px] text-[var(--ll-text-muted)] flex items-center gap-2">
            From
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="h-9 px-3 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-bg)] text-[12.5px] font-mono text-[var(--ll-text)]"
            />
          </label>
          <label className="text-[12px] text-[var(--ll-text-muted)] flex items-center gap-2">
            To
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="h-9 px-3 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-bg)] text-[12.5px] font-mono text-[var(--ll-text)]"
            />
          </label>
        </div>
      )}

      {/* DOMINANT PRIMARY INTERACTIVE VISUALIZATION */}
      <section
        aria-label="Primary financial visualization"
        className="rounded-[28px] bg-[var(--ll-surface)] border border-[var(--ll-border-soft)] p-5 sm:p-7 space-y-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-[12px] font-medium text-[var(--ll-text-muted)]">
              {range.label} · {chartMode === 'balance' ? 'Balance movement' : chartMode === 'net' ? 'Net cashflow' : 'Income vs spending'}
            </p>
            <p
              className={`margin-num text-[40px] sm:text-[52px] font-medium leading-[0.98] tabular-nums ${
                chartMode !== 'balance' && primaryNetDelta > 0.004
                  ? 'text-[var(--ll-positive)]'
                  : chartMode !== 'balance' && primaryNetDelta < -0.004
                    ? 'text-[var(--ll-negative)]'
                    : 'text-[var(--ll-text)]'
              }`}
            >
              {chartMode === 'balance'
                ? formatMoney(
                    balanceTimeline.length > 0
                      ? balanceTimeline[balanceTimeline.length - 1].balance
                      : 0,
                    currency,
                  )
                : formatMoney(primaryNetDelta, currency, { signed: true })}
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] font-mono tabular-nums pt-0.5">
              <span className="text-[var(--ll-positive)]">
                +{formatMoney(summary.income, currency)} in
              </span>
              <span className="text-[var(--ll-accent)]">
                −{formatMoney(summary.spent, currency)} out
              </span>
              {activeBudget && activeBudgetProgress && (
                <button
                  type="button"
                  onClick={onOpenBudgets}
                  className="inline-flex items-center gap-1 text-[var(--ll-text-muted)] hover:text-[var(--ll-text)] cursor-pointer font-sans"
                >
                  {activeBudget.name}: {Math.round(activeBudgetProgress.pctUsed)}% used
                  <ArrowRight className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          <div className="inline-flex items-center p-1 rounded-full bg-[var(--ll-surface-alt)] border border-[var(--ll-border-soft)]">
            {CHART_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setChartMode(m.id)}
                className={`ll-press px-3 h-8 rounded-full text-[12px] font-semibold cursor-pointer transition-colors ${
                  chartMode === m.id
                    ? 'bg-[#C8F169] text-[#10120F]'
                    : 'text-[var(--ll-text-muted)] hover:text-[var(--ll-text)]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {/* Hero Chart Canvas */}
        <div className="h-[290px] sm:h-[340px] w-full">
          {chartMode === 'balance' ? (
            balanceTimeline.length < 2 ? (
              <div className="h-full flex items-center justify-center text-[14px] text-[var(--ll-text-muted)]">
                Add at least two entries to visualize your balance curve.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={balanceTimeline} margin={{ top: 12, right: 12, left: 0, bottom: 4 }}>
                  <defs>
                    <linearGradient id="marginBalanceFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--ll-accent)" stopOpacity={0.28} />
                      <stop offset="100%" stopColor="var(--ll-accent)" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--ll-border-soft)" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: 'var(--ll-text-faint)', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    minTickGap={24}
                  />
                  <YAxis
                    tickFormatter={(v) => formatCompactTick(Number(v), currency)}
                    tick={{ fill: 'var(--ll-text-faint)', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={54}
                  />
                  <Tooltip
                    formatter={(val: unknown) => [formatMoney(Number(val ?? 0), currency), 'Balance']}
                    contentStyle={{
                      backgroundColor: 'var(--ll-surface)',
                      border: '1px solid var(--ll-border)',
                      borderRadius: 14,
                      fontSize: 12,
                      color: 'var(--ll-text)',
                    }}
                  />
                  <ReferenceLine y={startingTotal} stroke="var(--ll-text-faint)" strokeDasharray="4 4" />
                  <Area
                    type="monotone"
                    dataKey="balance"
                    stroke="var(--ll-accent)"
                    strokeWidth={2.5}
                    fill="url(#marginBalanceFill)"
                    dot={false}
                    activeDot={{ r: 5, fill: 'var(--ll-accent)', strokeWidth: 0 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )
          ) : trendSeries.length === 0 ? (
            <div className="h-full flex items-center justify-center text-[14px] text-[var(--ll-text-muted)]">
              No transactions in this period yet.
            </div>
          ) : chartMode === 'net' ? (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trendSeries} margin={{ top: 12, right: 12, left: 0, bottom: 4 }}>
                <defs>
                  <linearGradient id="marginNetFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--ll-positive)" stopOpacity={0.28} />
                    <stop offset="100%" stopColor="var(--ll-positive)" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--ll-border-soft)" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: 'var(--ll-text-faint)', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  minTickGap={24}
                />
                <YAxis
                  tickFormatter={(v) => formatCompactTick(Number(v), currency)}
                  tick={{ fill: 'var(--ll-text-faint)', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={54}
                />
                <ReferenceLine y={0} stroke="var(--ll-border)" />
                <Tooltip
                  formatter={(val: unknown) => [formatMoney(Number(val ?? 0), currency, { signed: true }), 'Cumulative net']}
                  contentStyle={{
                    backgroundColor: 'var(--ll-surface)',
                    border: '1px solid var(--ll-border)',
                    borderRadius: 14,
                    fontSize: 12,
                    color: 'var(--ll-text)',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="cumulativeNet"
                  stroke="var(--ll-positive)"
                  strokeWidth={2.5}
                  fill="url(#marginNetFill)"
                  dot={false}
                  activeDot={{ r: 5, fill: 'var(--ll-positive)', strokeWidth: 0 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={trendSeries} margin={{ top: 12, right: 12, left: 0, bottom: 4 }}>
                <defs>
                  <linearGradient id="marginIncomeFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--ll-positive)" stopOpacity={0.22} />
                    <stop offset="100%" stopColor="var(--ll-positive)" stopOpacity={0.01} />
                  </linearGradient>
                  <linearGradient id="marginSpendFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--ll-accent)" stopOpacity={0.26} />
                    <stop offset="100%" stopColor="var(--ll-accent)" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--ll-border-soft)" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: 'var(--ll-text-faint)', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  minTickGap={24}
                />
                <YAxis
                  tickFormatter={(v) => formatCompactTick(Number(v), currency)}
                  tick={{ fill: 'var(--ll-text-faint)', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={54}
                />
                <Tooltip
                  formatter={(val: unknown, name: unknown) => [
                    formatMoney(Number(val ?? 0), currency),
                    name === 'income' ? 'Income' : 'Spending',
                  ]}
                  contentStyle={{
                    backgroundColor: 'var(--ll-surface)',
                    border: '1px solid var(--ll-border)',
                    borderRadius: 14,
                    fontSize: 12,
                    color: 'var(--ll-text)',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="income"
                  stroke="var(--ll-positive)"
                  strokeWidth={2.2}
                  fill="url(#marginIncomeFill)"
                  dot={false}
                />
                <Area
                  type="monotone"
                  dataKey="spent"
                  stroke="var(--ll-accent)"
                  strokeWidth={2.4}
                  fill="url(#marginSpendFill)"
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="net"
                  stroke="var(--ll-text-muted)"
                  strokeWidth={1.25}
                  strokeDasharray="3 3"
                  dot={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </div>
      </section>

      {/* 7 COLLAPSIBLE ANALYTICAL SECTIONS (ALL COLLAPSED BY DEFAULT) */}
      <section aria-label="Detailed analytics" className="pt-2">
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <h2 className="font-editorial text-[22px] sm:text-[24px] font-medium tracking-[-0.02em] text-[var(--ll-text)]">
            Deep dives
          </h2>
          <span className="text-[12px] text-[var(--ll-text-faint)]">Tap any section to expand</span>
        </div>

        {/* 1. Income vs spending */}
        <CollapsibleSection
          id="income-spending"
          index="01"
          title="Income vs spending"
          summary={`${formatMoney(summary.income, currency, { signed: true })} in · ${formatMoney(summary.spent, currency)} out`}
          open={openSections['income-spending']}
          onToggle={toggleSection}
        >
          <div className="grid grid-cols-3 gap-4 pb-3">
            <div>
              <p className="text-[11.5px] text-[var(--ll-text-muted)]">Income</p>
              <p className="font-mono text-[15px] font-semibold text-[var(--ll-positive)] tabular-nums mt-0.5">
                {formatMoney(summary.income, currency, { signed: true })}
              </p>
            </div>
            <div>
              <p className="text-[11.5px] text-[var(--ll-text-muted)]">Spending</p>
              <p className="font-mono text-[15px] font-semibold text-[var(--ll-text)] tabular-nums mt-0.5">
                {formatMoney(summary.spent, currency)}
              </p>
            </div>
            <div>
              <p className="text-[11.5px] text-[var(--ll-text-muted)]">Savings rate</p>
              <p className="font-mono text-[15px] font-semibold text-[var(--ll-text)] tabular-nums mt-0.5">
                {summary.savingsRate !== null ? `${Math.round(summary.savingsRate)}%` : '—'}
              </p>
            </div>
          </div>
          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyCashflow} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--ll-border-soft)" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: 'var(--ll-text-faint)', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={(v) => formatCompactTick(Number(v), currency)} tick={{ fill: 'var(--ll-text-faint)', fontSize: 11 }} axisLine={false} tickLine={false} width={52} />
                <Tooltip
                  formatter={(v: unknown, n: unknown) => [formatMoney(Number(v ?? 0), currency), n === 'income' ? 'Income' : 'Spending']}
                  contentStyle={{ backgroundColor: 'var(--ll-surface)', border: '1px solid var(--ll-border)', borderRadius: 12, fontSize: 12 }}
                />
                <Bar dataKey="income" fill="var(--ll-positive)" radius={[6, 6, 0, 0]} maxBarSize={24} />
                <Bar dataKey="spent" fill="var(--ll-accent)" radius={[6, 6, 0, 0]} maxBarSize={24} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CollapsibleSection>

        {/* 2. Spending by category */}
        <CollapsibleSection
          id="categories"
          index="02"
          title="Spending by category"
          summary={
            categoryComparisons.length > 0
              ? `${categoryComparisons.length} categories · top: ${categoryComparisons[0].category}`
              : 'No spending categories recorded'
          }
          open={openSections.categories}
          onToggle={toggleSection}
        >
          {categoryComparisons.length === 0 ? (
            <p className="text-[14px] text-[var(--ll-text-muted)]">No expenses logged in this period.</p>
          ) : (
            <div className="space-y-4">
              {categoryComparisons.slice(0, 8).map((cat, idx) => {
                const widthPct = Math.max(4, Math.round((cat.amount / maxCategoryAmt) * 100));
                const color = CATEGORY_SWATCHES[idx % CATEGORY_SWATCHES.length];
                return (
                  <div key={cat.category} className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-[14px] font-medium text-[var(--ll-text)] truncate">
                        {cat.category}
                      </span>
                      <div className="flex items-baseline gap-2.5 shrink-0 font-mono tabular-nums">
                        {cat.deltaPct !== null && (
                          <span
                            className={`text-[11px] ${
                              cat.deltaPct > 5
                                ? 'text-[var(--ll-negative)]'
                                : cat.deltaPct < -5
                                  ? 'text-[var(--ll-positive)]'
                                  : 'text-[var(--ll-text-faint)]'
                            }`}
                          >
                            {cat.deltaPct > 0 ? `+${Math.round(cat.deltaPct)}%` : `${Math.round(cat.deltaPct)}%`}
                          </span>
                        )}
                        <span className="text-[13.5px] font-semibold text-[var(--ll-text)]">
                          {formatMoney(cat.amount, currency)}
                        </span>
                      </div>
                    </div>
                    <div className="h-[6px] w-full rounded-full bg-[var(--ll-muted-bg)] overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${widthPct}%`, backgroundColor: color }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CollapsibleSection>

        {/* 3. Account distribution */}
        <CollapsibleSection
          id="distribution"
          index="03"
          title="Account distribution"
          summary={`${accountMetricsList.items.length} included · ${formatMoney(accountMetricsList.positiveTotal, currency)} total`}
          open={openSections.distribution}
          onToggle={toggleSection}
        >
          {accountMetricsList.items.length === 0 ? (
            <p className="text-[14px] text-[var(--ll-text-muted)]">No included accounts yet.</p>
          ) : (
            <div className="space-y-5">
              <div className="h-4 w-full rounded-full overflow-hidden flex gap-0.5 bg-[var(--ll-muted-bg)]">
                {accountMetricsList.items
                  .filter((x) => x.acc.currentBalance > 0)
                  .map(({ acc, swatch }) => {
                    const share =
                      accountMetricsList.positiveTotal > 0
                        ? (acc.currentBalance / accountMetricsList.positiveTotal) * 100
                        : 0;
                    return (
                      <div
                        key={acc.id}
                        style={{ width: `${Math.max(2, share)}%`, backgroundColor: swatch }}
                        title={`${acc.name}: ${Math.round(share)}%`}
                      />
                    );
                  })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {accountMetricsList.items.map(({ acc, swatch }) => {
                  const share =
                    accountMetricsList.positiveTotal > 0 && acc.currentBalance > 0
                      ? (acc.currentBalance / accountMetricsList.positiveTotal) * 100
                      : 0;
                  return (
                    <div key={acc.id} className="flex items-center justify-between gap-3 py-1">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: swatch }} />
                        <span className="text-[13.5px] font-medium text-[var(--ll-text)] truncate">{acc.name}</span>
                      </div>
                      <div className="text-right font-mono tabular-nums shrink-0">
                        <span className="text-[13px] font-semibold text-[var(--ll-text)]">
                          {formatMoney(acc.currentBalance, currency)}
                        </span>
                        <span className="text-[11px] text-[var(--ll-text-faint)] ml-2">
                          {Math.round(share)}%
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </CollapsibleSection>

        {/* 4. Weekly changes */}
        <CollapsibleSection
          id="weekly"
          index="04"
          title="Weekly changes"
          summary={
            weekly.length > 0
              ? `Last 6 weeks · latest net ${formatMoney(weekly[weekly.length - 1].net, currency, { signed: true })}`
              : 'Not enough weekly history'
          }
          open={openSections.weekly}
          onToggle={toggleSection}
        >
          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weekly} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--ll-border-soft)" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: 'var(--ll-text-faint)', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={(v) => formatCompactTick(Number(v), currency)} tick={{ fill: 'var(--ll-text-faint)', fontSize: 11 }} axisLine={false} tickLine={false} width={52} />
                <ReferenceLine y={0} stroke="var(--ll-border)" />
                <Tooltip
                  formatter={(v: unknown) => [formatMoney(Number(v ?? 0), currency, { signed: true }), 'Weekly net']}
                  contentStyle={{ backgroundColor: 'var(--ll-surface)', border: '1px solid var(--ll-border)', borderRadius: 12, fontSize: 12 }}
                />
                <Bar dataKey="net" radius={[6, 6, 6, 6]} maxBarSize={32}>
                  {weekly.map((w) => (
                    <Cell
                      key={w.weekStartIso}
                      fill={w.net >= 0 ? 'var(--ll-positive)' : 'var(--ll-accent)'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CollapsibleSection>

        {/* 5. Balance trajectory */}
        <CollapsibleSection
          id="trajectory"
          index="05"
          title="Balance trajectory"
          summary={`Start ${formatMoney(startingTotal, currency)} · Floor ${formatMoney(floorTotal, currency)}`}
          open={openSections.trajectory}
          onToggle={toggleSection}
        >
          {balanceTimeline.length < 2 ? (
            <p className="text-[14px] text-[var(--ll-text-muted)]">Add more entries to plot balance trajectory.</p>
          ) : (
            <div className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={balanceTimeline} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="marginTrajFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--ll-accent)" stopOpacity={0.22} />
                      <stop offset="100%" stopColor="var(--ll-accent)" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--ll-border-soft)" vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: 'var(--ll-text-faint)', fontSize: 11 }} axisLine={false} tickLine={false} minTickGap={24} />
                  <YAxis tickFormatter={(v) => formatCompactTick(Number(v), currency)} tick={{ fill: 'var(--ll-text-faint)', fontSize: 11 }} axisLine={false} tickLine={false} width={52} />
                  <ReferenceLine y={startingTotal} stroke="var(--ll-text-faint)" strokeDasharray="4 4" />
                  <ReferenceLine y={floorTotal} stroke="var(--ll-negative-bar)" strokeDasharray="3 3" />
                  <Tooltip
                    formatter={(v: unknown) => [formatMoney(Number(v ?? 0), currency), 'Balance']}
                    contentStyle={{ backgroundColor: 'var(--ll-surface)', border: '1px solid var(--ll-border)', borderRadius: 12, fontSize: 12 }}
                  />
                  <Area type="monotone" dataKey="balance" stroke="var(--ll-accent)" strokeWidth={2.2} fill="url(#marginTrajFill)" dot={false} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </CollapsibleSection>

        {/* 6. Account comparisons */}
        <CollapsibleSection
          id="comparisons"
          index="06"
          title="Account comparisons"
          summary={`Side-by-side balance & threshold usage across ${accountMetricsList.items.length} accounts`}
          open={openSections.comparisons}
          onToggle={toggleSection}
        >
          <div className="space-y-4">
            {accountMetricsList.items.map(({ acc, metrics, swatch }) => {
              const widthPct = Math.max(3, Math.round((Math.abs(acc.currentBalance) / accountMetricsList.maxAbs) * 100));
              return (
                <div key={acc.id} className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-[14px] font-medium text-[var(--ll-text)] truncate">{acc.name}</span>
                    <div className="font-mono tabular-nums text-[12.5px] shrink-0">
                      <span className="font-semibold text-[var(--ll-text)]">
                        {formatMoney(acc.currentBalance, currency)}
                      </span>
                      <span className="text-[var(--ll-text-faint)] ml-2">
                        {formatPercent(metrics.usedPercentOfThreshold, false)} limit
                      </span>
                    </div>
                  </div>
                  <div className="h-[6px] w-full rounded-full bg-[var(--ll-muted-bg)] overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${widthPct}%`, backgroundColor: swatch }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </CollapsibleSection>

        {/* 7. Recurring payments */}
        <CollapsibleSection
          id="recurring"
          index="07"
          title="Recurring payments"
          summary={
            recurring.length > 0
              ? `${recurring.length} detected · ~${formatMoney(activeMonthlyRecurringTotal, currency)}/cycle`
              : 'No repeating charges detected yet'
          }
          open={openSections.recurring}
          onToggle={toggleSection}
        >
          {recurring.length === 0 ? (
            <p className="text-[14px] text-[var(--ll-text-muted)]">
              Log repeating subscriptions or bills across a couple of cycles and MARGIN will surface them here automatically.
            </p>
          ) : (
            <div className="divide-y divide-[var(--ll-border-soft)]">
              {recurring.map((item) => (
                <div key={item.key} className="py-3.5 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-8 h-8 rounded-full bg-[var(--ll-surface-alt)] text-[var(--ll-text-secondary)] inline-flex items-center justify-center shrink-0">
                      <Repeat className="w-3.5 h-3.5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[14px] font-medium text-[var(--ll-text)] truncate">{item.label}</p>
                      <p className="text-[12px] text-[var(--ll-text-muted)] truncate">
                        {item.cadenceLabel} · next ~{formatShortDate(item.nextExpectedDate)}
                      </p>
                    </div>
                  </div>
                  <p className="font-mono text-[14px] font-semibold tabular-nums text-[var(--ll-text)] shrink-0">
                    {formatMoney(item.avgAmount, currency)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </CollapsibleSection>
      </section>

      {activeBudget && activeBudgetProgress && (
        <div className="text-[12px] text-[var(--ll-text-faint)] font-mono">
          Active budget period: {formatDateRangeShort(activeBudget.startDate, activeBudget.endDate)}
        </div>
      )}
    </div>
  );
});

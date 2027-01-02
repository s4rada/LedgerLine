import { memo, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CalendarClock, ChevronRight, Gauge, Repeat, TrendingDown, TrendingUp } from 'lucide-react';
import type {
  Account,
  BudgetProgress,
  CurrencyCode,
  LedgerEntry,
  TimeBudget,
} from '../types/budget';
import { formatMoney, todayIsoDate } from '../lib/format';
import {
  buildMonthlyCashflow,
  computeBudgetPace,
  computeCashflowSummary,
  detectRecurringExpenses,
  type CashflowRange,
} from '../lib/financeInsights';

interface CashflowInsightsCardProps {
  accounts: Account[];
  entries: LedgerEntry[];
  currency: CurrencyCode;
  selectedAccountId: string | 'all';
  activeBudget?: TimeBudget | null;
  activeBudgetProgress?: BudgetProgress | null;
}

const RANGE_OPTIONS: { id: CashflowRange; label: string }[] = [
  { id: '7d', label: '7D' },
  { id: 'month', label: 'Month' },
  { id: '30d', label: '30D' },
  { id: '90d', label: '90D' },
  { id: 'all', label: 'All' },
];

export const CashflowInsightsCard = memo(function CashflowInsightsCard({
  accounts,
  entries,
  currency,
  selectedAccountId,
  activeBudget,
  activeBudgetProgress,
}: CashflowInsightsCardProps) {
  const [range, setRange] = useState<CashflowRange>('month');
  const [monthlyCollapsed, setMonthlyCollapsed] = useState(true);
  const [recurringCollapsed, setRecurringCollapsed] = useState(true);
  const todayIso = todayIsoDate();

  const summary = useMemo(
    () => computeCashflowSummary(entries, accounts, selectedAccountId, range, todayIso),
    [entries, accounts, selectedAccountId, range, todayIso],
  );

  const monthlyBuckets = useMemo(
    () => (monthlyCollapsed ? [] : buildMonthlyCashflow(entries, accounts, selectedAccountId, 6, todayIso)),
    [monthlyCollapsed, entries, accounts, selectedAccountId, todayIso],
  );

  const recurring = useMemo(
    () => detectRecurringExpenses(entries, accounts, selectedAccountId, todayIso),
    [entries, accounts, selectedAccountId, todayIso],
  );

  const totalMonthlyRecurring = useMemo(
    () => recurring.reduce((sum, item) => sum + item.monthlyEstimate, 0),
    [recurring],
  );

  const hasMonthlyActivity = useMemo(
    () => !monthlyCollapsed && monthlyBuckets.some((b) => b.income > 0 || b.spent > 0),
    [monthlyCollapsed, monthlyBuckets],
  );

  const pace = useMemo(
    () =>
      activeBudget && activeBudgetProgress
        ? computeBudgetPace(activeBudget, activeBudgetProgress, todayIso)
        : null,
    [activeBudget, activeBudgetProgress, todayIso],
  );

  const scopeLabel = useMemo(() => {
    if (selectedAccountId === 'all') return 'Included accounts';
    return accounts.find((a) => a.id === selectedAccountId)?.name ?? 'Account';
  }, [accounts, selectedAccountId]);

  const paceTone =
    pace?.status === 'over'
      ? { text: 'text-red-700', bar: '#DC2626' }
      : pace?.status === 'fast'
        ? { text: 'text-amber-700', bar: '#D97706' }
        : pace?.status === 'under'
          ? { text: 'text-emerald-700', bar: '#16A34A' }
          : { text: 'text-[#C2410C]', bar: '#FF5500' };

  return (
    <div className="space-y-6">
      {/* Editorial Open-Canvas Cashflow Hero */}
      <section className="ll-open-canvas py-5 border-y border-slate-200/80 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">
              Net cashflow · {scopeLabel} · {summary.txCount}{' '}
              {summary.txCount === 1 ? 'entry' : 'entries'}
            </p>
            <p
              className={`ll-editorial-num text-[38px] sm:text-[48px] font-semibold leading-[1.05] mt-1 inline-flex items-baseline gap-2 ${
                summary.net > 0.004
                  ? 'text-emerald-700'
                  : summary.net < -0.004
                    ? 'text-red-700'
                    : 'text-slate-900'
              }`}
            >
              <span>
                {formatMoney(summary.net, currency, {
                  signed: true,
                  compact: Math.abs(summary.net) >= 1_000_000,
                })}
              </span>
              {summary.net > 0.004 ? (
                <TrendingUp className="w-5 h-5 shrink-0 self-center" />
              ) : summary.net < -0.004 ? (
                <TrendingDown className="w-5 h-5 shrink-0 self-center" />
              ) : null}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {summary.savingsRate !== null
                ? `${Math.round(summary.savingsRate)}% savings rate · excludes transfers`
                : 'Log income to calculate savings rate · excludes transfers'}
            </p>
          </div>

          <div className="flex items-center gap-0.5 p-1 bg-slate-200/70 rounded-full self-start sm:self-auto shrink-0">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRange(opt.id)}
                className={`ll-press px-3 h-7.5 text-[11px] font-medium rounded-full transition-colors cursor-pointer ${
                  range === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Supporting 3-Metric Editorial Hairline Strip */}
        <div className="grid grid-cols-3 gap-4 pt-4 border-t border-slate-200/60">
          <div className="min-w-0">
            <p className="text-xs text-slate-500 mb-0.5">Spent</p>
            <p className="font-mono text-base sm:text-lg font-semibold text-slate-900 tabular-nums truncate">
              {formatMoney(summary.spent, currency, {
                compact: summary.spent >= 100_000,
              })}
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5 truncate">
              {summary.largestPurchase
                ? `Top ${formatMoney(Math.abs(summary.largestPurchase.amount), currency, {
                    compact: Math.abs(summary.largestPurchase.amount) >= 100_000,
                  })}`
                : 'No purchases'}
            </p>
          </div>

          <div className="min-w-0 border-l border-slate-200/60 pl-4">
            <p className="text-xs text-slate-500 mb-0.5">Income</p>
            <p className="font-mono text-base sm:text-lg font-semibold text-emerald-700 tabular-nums truncate">
              {formatMoney(summary.income, currency, {
                compact: summary.income >= 100_000,
              })}
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5 truncate">
              {summary.daysCovered}d window
            </p>
          </div>

          <div className="min-w-0 border-l border-slate-200/60 pl-4">
            <p className="text-xs text-slate-500 mb-0.5">Avg / day</p>
            <p className="font-mono text-base sm:text-lg font-semibold text-slate-900 tabular-nums truncate">
              {formatMoney(summary.avgDailySpend, currency, {
                compact: summary.avgDailySpend >= 100_000,
              })}
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5 truncate">
              {pace && pace.dailyAllowance > 0
                ? `Safe ${formatMoney(pace.dailyAllowance, currency)}/d`
                : 'Daily spend pace'}
            </p>
          </div>
        </div>

        {/* Active Budget Burn-Rate Pace Bar */}
        {activeBudget && activeBudgetProgress && pace && (
          <div className="pt-3 border-t border-slate-100 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-900 min-w-0">
                <Gauge className="w-3.5 h-3.5 text-[#FF5500] shrink-0" />
                <span className="truncate">{activeBudget.name}</span>
                <span className="text-slate-300" aria-hidden="true">·</span>
                <span className={`font-medium whitespace-nowrap ${paceTone.text}`}>
                  {pace.label}
                </span>
              </span>
              <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0">
                {Math.round(activeBudgetProgress.pctUsed)}% spent · {Math.round(pace.elapsedPct)}% time
              </span>
            </div>
            <div className="relative w-full h-2 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full rounded-full transition-[width] duration-300"
                style={{
                  width: `${Math.min(100, Math.max(0, activeBudgetProgress.pctUsed))}%`,
                  backgroundColor: paceTone.bar,
                }}
              />
              {pace.elapsedPct > 1 && pace.elapsedPct < 99 && (
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-slate-900/70 pointer-events-none"
                  style={{ left: `${pace.elapsedPct}%` }}
                  title={`Time elapsed: ${Math.round(pace.elapsedPct)}%`}
                  aria-hidden="true"
                />
              )}
            </div>
          </div>
        )}

        {/* Top Categories Share Bars */}
        {summary.topCategories.length > 0 && (
          <div className="pt-3 border-t border-slate-100 space-y-2">
            <p className="text-[11px] font-medium text-slate-500">Top spending categories</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-2">
              {summary.topCategories.slice(0, 6).map((cat) => (
                <div key={cat.category} className="space-y-1 min-w-0">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-slate-700 font-medium truncate">
                      {cat.category}
                      <span className="text-slate-400 font-normal"> · {cat.count}</span>
                    </span>
                    <span className="font-mono tabular-nums text-slate-900 font-semibold shrink-0">
                      {formatMoney(cat.amount, currency, {
                        compact: cat.amount >= 100_000,
                      })}
                      <span className="text-slate-400 font-normal ml-1">
                        {cat.share.toFixed(0)}%
                      </span>
                    </span>
                  </div>
                  <div className="w-full h-[3px] bg-slate-200/70 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#FF5500]"
                      style={{ width: `${Math.min(100, Math.max(2, cat.share))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Monthly Income vs. Spending & Recurring Bills Pair (Collapsed by default) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-start">
        <section className="bg-white border border-slate-200/80 rounded-2xl p-4 sm:p-5 flex flex-col">
          <div className={`flex items-center justify-between gap-2 ${monthlyCollapsed ? '' : 'pb-2.5 border-b border-slate-100'}`}>
            <button
              type="button"
              onClick={() => setMonthlyCollapsed((prev) => !prev)}
              aria-expanded={!monthlyCollapsed}
              aria-label={monthlyCollapsed ? 'Expand monthly income vs. spend' : 'Collapse monthly income vs. spend'}
              className="flex items-center gap-1.5 min-w-0 text-left group cursor-pointer"
            >
              <ChevronRight
                className={`w-4 h-4 text-[#FF5500] shrink-0 transition-transform duration-200 ${
                  monthlyCollapsed ? '' : 'rotate-90'
                }`}
              />
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-slate-900">Monthly Income vs. Spend</h2>
                <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                  Last 6 months · Transfers excluded
                </p>
              </div>
            </button>
            {monthlyCollapsed && (
              <span className="text-[11px] text-slate-400 whitespace-nowrap shrink-0">
                Tap to expand
              </span>
            )}
          </div>

          {!monthlyCollapsed && (
            !hasMonthlyActivity ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-8 px-4">
                <p className="text-xs font-medium text-slate-700">No cashflow data yet</p>
                <p className="text-[11px] text-slate-500 mt-1 max-w-xs">
                  Log purchases or income to compare monthly inflows and outflows.
                </p>
              </div>
            ) : (
              <>
                <div className="h-48 sm:h-52 w-full mt-3 flex-1">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={monthlyBuckets}
                      margin={{ top: 8, right: 8, left: 0, bottom: 4 }}
                      barGap={3}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 11, fill: '#64748B' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fontSize: 11, fill: '#64748B' }}
                        axisLine={false}
                        tickLine={false}
                        width={58}
                        tickFormatter={(v) => formatMoney(Number(v), currency, { compact: true })}
                      />
                      <Tooltip
                        cursor={{ fill: 'rgba(148, 163, 184, 0.15)' }}
                        content={({ active, payload }) => {
                          if (!active || !payload?.length) return null;
                          const row = payload[0].payload as (typeof monthlyBuckets)[number];
                          return (
                            <div className="bg-white border border-slate-200 rounded-lg px-3.5 py-2.5 shadow-sm text-xs">
                              <p className="font-semibold text-slate-900 mb-1.5">{row.monthKey}</p>
                              <div className="space-y-1 font-mono tabular-nums">
                                <div className="flex justify-between gap-6">
                                  <span className="font-sans text-slate-500">Income</span>
                                  <span className="text-emerald-700 font-medium">
                                    +{formatMoney(row.income, currency)}
                                  </span>
                                </div>
                                <div className="flex justify-between gap-6">
                                  <span className="font-sans text-slate-500">Spent</span>
                                  <span className="text-[#C2410C] font-medium">
                                    -{formatMoney(row.spent, currency)}
                                  </span>
                                </div>
                                <div className="flex justify-between gap-6 pt-1 border-t border-slate-100">
                                  <span className="font-sans text-slate-700 font-medium">Net</span>
                                  <span
                                    className={`font-semibold ${
                                      row.net >= 0 ? 'text-emerald-700' : 'text-red-700'
                                    }`}
                                  >
                                    {formatMoney(row.net, currency, { signed: true })}
                                  </span>
                                </div>
                              </div>
                            </div>
                          );
                        }}
                      />
                      <Bar dataKey="income" name="Income" fill="#16A34A" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="spent" name="Spent" fill="#FF5500" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex items-center gap-4 text-[11px] text-slate-500">
                  <div className="flex items-center gap-1.5">
                    <span className="inline-block w-2.5 h-2.5 rounded-xs bg-emerald-600" />
                    <span>Income</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="inline-block w-2.5 h-2.5 rounded-xs bg-[#FF5500]" />
                    <span>Spent</span>
                  </div>
                </div>
              </>
            )
          )}
        </section>

        {/* Detected Recurring Bills / Subscriptions */}
        <section className="bg-white border border-slate-200/80 rounded-2xl p-4 sm:p-5 flex flex-col">
          <div className={`flex items-center justify-between gap-3 ${recurringCollapsed ? '' : 'pb-2.5 border-b border-slate-100'}`}>
            <button
              type="button"
              onClick={() => setRecurringCollapsed((prev) => !prev)}
              aria-expanded={!recurringCollapsed}
              aria-label={recurringCollapsed ? 'Expand recurring subscriptions' : 'Collapse recurring subscriptions'}
              className="flex items-center gap-1.5 min-w-0 text-left group cursor-pointer"
            >
              <ChevronRight
                className={`w-4 h-4 text-[#FF5500] shrink-0 transition-transform duration-200 ${
                  recurringCollapsed ? '' : 'rotate-90'
                }`}
              />
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-slate-900">Recurring & Subscriptions</h2>
                <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                  {recurring.length > 0
                    ? `${recurring.length} recurring ${recurring.length === 1 ? 'pattern' : 'patterns'}`
                    : 'Auto-detected from repeat purchases'}
                </p>
              </div>
            </button>
            {recurring.length > 0 ? (
              <div className="text-right shrink-0">
                <p className="font-mono text-xs sm:text-sm font-semibold text-slate-900 tabular-nums">
                  {formatMoney(totalMonthlyRecurring, currency, {
                    compact: totalMonthlyRecurring >= 100_000,
                  })}
                  <span className="text-[10px] text-slate-400 font-sans font-normal">/mo</span>
                </p>
                <p className="text-[10px] text-slate-400">est. total</p>
              </div>
            ) : recurringCollapsed ? (
              <span className="text-[11px] text-slate-400 whitespace-nowrap shrink-0">
                Tap to expand
              </span>
            ) : null}
          </div>

          {!recurringCollapsed && (
            recurring.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-8 px-4">
                <Repeat className="w-5 h-5 text-slate-300 mb-2" />
                <p className="text-xs font-medium text-slate-700">No recurring patterns yet</p>
                <p className="text-[11px] text-slate-500 mt-1 max-w-xs">
                  Use consistent notes for rent, bills, or subscriptions to surface them automatically.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 mt-1 flex-1">
                {recurring.map((item) => (
                  <div
                    key={item.key}
                    className="py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <p className="text-xs font-semibold text-slate-900 truncate">{item.label}</p>
                        {item.isDueSoon && (
                          <span className="text-[10px] font-semibold text-[#C2410C] whitespace-nowrap">
                            · Due soon
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5 truncate">
                        <span>{item.cadenceLabel}</span>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          <CalendarClock className="w-3 h-3 text-slate-400 shrink-0" />
                          {item.nextExpectedDate}
                        </span>
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                        {formatMoney(item.avgAmount, currency)}
                      </p>
                      <p className="font-mono text-[10px] text-slate-400 tabular-nums">
                        {item.count}× logged
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )
          )}
        </section>
      </div>
    </div>
  );
});

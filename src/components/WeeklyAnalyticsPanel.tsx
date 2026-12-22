import { memo, useState, useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowDownRight, ArrowUpRight, ChevronRight } from 'lucide-react';
import type { Account, CurrencyCode, LedgerEntry } from '../types/budget';
import { buildWeeklyAnalytics, formatMoney } from '../lib/format';

interface WeeklyAnalyticsPanelProps {
  scopedAccounts: Account[];
  entries: LedgerEntry[];
  currency: CurrencyCode;
  scopeLabel: string;
}

export const WeeklyAnalyticsPanel = memo(function WeeklyAnalyticsPanel({
  scopedAccounts,
  entries,
  currency,
  scopeLabel,
}: WeeklyAnalyticsPanelProps) {
  const [collapsed, setCollapsed] = useState(true);

  const weeks = useMemo(
    () => (collapsed ? [] : buildWeeklyAnalytics(scopedAccounts, entries, 8)),
    [collapsed, scopedAccounts, entries],
  );

  const thisWeek = weeks[weeks.length - 1] ?? {
    weekStartIso: '',
    label: 'This wk',
    rangeLabel: 'Current week',
    gained: 0,
    dropped: 0,
    net: 0,
    entryCount: 0,
  };

  const recentWeeksReversed = useMemo(() => weeks.slice().reverse().slice(0, 6), [weeks]);

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setCollapsed(!collapsed)}
          aria-expanded={!collapsed}
          aria-label={collapsed ? 'Expand weekly change section' : 'Collapse weekly change section'}
          className="flex items-center gap-1.5 min-w-0 text-left group cursor-pointer"
        >
          <ChevronRight
            className={`w-4 h-4 text-[#FF5500] transition-transform duration-200 ${
              collapsed ? '' : 'rotate-90'
            }`}
          />
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Weekly Change</h2>
            <p className="text-[11px] text-slate-500">
              Weekly gains & drops · {scopeLabel}
            </p>
          </div>
        </button>
        <span className="text-[11px] text-slate-500 whitespace-nowrap">
          {collapsed ? 'Tap to expand' : thisWeek.rangeLabel}
        </span>
      </div>

      {!collapsed && (
        <>
          {/* This week 3-stat strip */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="min-w-0">
          <p className="text-[10px] sm:text-[11px] text-slate-500 mb-0.5 truncate">This wk net</p>
          <p
            className={`font-mono text-sm sm:text-lg font-semibold tabular-nums truncate ${
              thisWeek.net > 0.004
                ? 'text-emerald-700'
                : thisWeek.net < -0.004
                  ? 'text-red-700'
                  : 'text-slate-900'
            }`}
          >
            {formatMoney(thisWeek.net, currency, { signed: true, compact: thisWeek.net > 99999 || thisWeek.net < -99999 })}
          </p>
        </div>

        <div className="min-w-0">
          <p className="text-[10px] sm:text-[11px] text-slate-500 mb-0.5 truncate">Gone up</p>
          <p className="font-mono text-sm sm:text-lg font-semibold text-emerald-700 tabular-nums inline-flex items-center gap-0.5 truncate">
            <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{formatMoney(thisWeek.gained, currency)}</span>
          </p>
        </div>

        <div className="min-w-0">
          <p className="text-[10px] sm:text-[11px] text-slate-500 mb-0.5 truncate">Gone down</p>
          <p className="font-mono text-sm sm:text-lg font-semibold text-red-700 tabular-nums inline-flex items-center gap-0.5 truncate">
            <ArrowDownRight className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{formatMoney(thisWeek.dropped, currency)}</span>
          </p>
        </div>
      </div>

      {/* Weekly Net Bar Chart */}
      <div className="h-40 sm:h-48 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={weeks} margin={{ top: 8, right: 6, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 10, fill: '#64748B' }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              tick={{ fontSize: 10, fill: '#64748B' }}
              axisLine={false}
              tickLine={false}
              width={50}
              tickFormatter={(v) => formatMoney(Number(v), currency, { compact: true })}
            />
            <ReferenceLine y={0} stroke="#94A3B8" strokeWidth={1} />
            <Tooltip
              cursor={{ fill: 'rgba(148, 163, 184, 0.15)' }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const row = payload[0].payload as (typeof weeks)[number];
                return (
                  <div className="bg-white border border-slate-200 rounded-lg px-3 py-2 shadow-sm text-xs">
                    <p className="font-semibold text-slate-900 mb-1">{row.rangeLabel}</p>
                    <div className="space-y-0.5 font-mono tabular-nums">
                      <div className="flex justify-between gap-5">
                        <span className="font-sans text-slate-500">Gone up</span>
                        <span className="text-emerald-700 font-medium">
                          +{formatMoney(row.gained, currency)}
                        </span>
                      </div>
                      <div className="flex justify-between gap-5">
                        <span className="font-sans text-slate-500">Gone down</span>
                        <span className="text-red-700 font-medium">
                          -{formatMoney(row.dropped, currency)}
                        </span>
                      </div>
                      <div className="flex justify-between gap-5 pt-1 border-t border-slate-100">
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
            <Bar dataKey="net" radius={[4, 4, 4, 4]} maxBarSize={36}>
              {weeks.map((wk) => (
                <Cell
                  key={wk.weekStartIso}
                  fill={wk.net > 0 ? '#16A34A' : wk.net < 0 ? '#DC2626' : '#CBD5E1'}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Week-by-week compact breakdown */}
      <div className="border-t border-slate-100 pt-2 overflow-x-auto">
        <table className="w-full text-left border-collapse text-[11px]">
          <thead>
            <tr className="text-slate-500 font-medium">
              <th className="py-1 pr-2 whitespace-nowrap">Week</th>
              <th className="py-1 px-2 text-right whitespace-nowrap">Up</th>
              <th className="py-1 px-2 text-right whitespace-nowrap">Down</th>
              <th className="py-1 pl-2 text-right whitespace-nowrap">Net</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {recentWeeksReversed.map((wk) => (
              <tr key={wk.weekStartIso}>
                <td className="py-1 pr-2 text-slate-700 whitespace-nowrap">
                  <span className="font-medium text-slate-900">{wk.label}</span>
                  <span className="hidden sm:inline text-slate-400"> · {wk.rangeLabel}</span>
                </td>
                <td className="py-1 px-2 text-right font-mono text-emerald-700 tabular-nums whitespace-nowrap">
                  {wk.gained > 0 ? `+${formatMoney(wk.gained, currency)}` : '—'}
                </td>
                <td className="py-1 px-2 text-right font-mono text-red-700 tabular-nums whitespace-nowrap">
                  {wk.dropped > 0 ? `-${formatMoney(wk.dropped, currency)}` : '—'}
                </td>
                <td
                  className={`py-1 pl-2 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                    wk.net > 0.004
                      ? 'text-emerald-700'
                      : wk.net < -0.004
                        ? 'text-red-700'
                        : 'text-slate-500'
                  }`}
                >
                  {wk.entryCount > 0 ? formatMoney(wk.net, currency, { signed: true }) : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
        </>
      )}
    </section>
  );
});

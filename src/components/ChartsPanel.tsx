import { memo, useState, useMemo } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChevronRight } from 'lucide-react';
import type { Account, CurrencyCode, LedgerEntry } from '../types/budget';
import {
  buildBalanceTimeline,
  computeAccountMetrics,
  formatMoney,
  isAccountIncluded,
  roundMoney,
} from '../lib/format';

interface ChartsPanelProps {
  accounts: Account[];
  entries: LedgerEntry[];
  currency: CurrencyCode;
  selectedAccountId: string | 'all';
  onSelectAccount: (id: string | 'all') => void;
}

const CATEGORY_COLORS = [
  '#0F172A',
  '#334155',
  '#15803D',
  '#1D4ED8',
  '#0F766E',
  '#B45309',
  '#6D28D9',
  '#BE123C',
];

export const ChartsPanel = memo(function ChartsPanel({
  accounts,
  entries,
  currency,
  selectedAccountId,
  onSelectAccount,
}: ChartsPanelProps) {
  const includedAccounts = useMemo(() => {
    const inc = accounts.filter(isAccountIncluded);
    return inc.length > 0 ? inc : accounts;
  }, [accounts]);

  const timeline = useMemo(
    () =>
      buildBalanceTimeline(
        selectedAccountId === 'all' ? includedAccounts : accounts,
        entries,
        selectedAccountId,
      ),
    [accounts, includedAccounts, entries, selectedAccountId],
  );

  const selectedAccount = useMemo(
    () => (selectedAccountId === 'all' ? null : accounts.find((a) => a.id === selectedAccountId) ?? null),
    [accounts, selectedAccountId],
  );

  const baselineValue = timeline[0]?.baseline ?? 0;
  const floorValue = timeline[0]?.floor ?? 0;

  const yDomain = useMemo<[number, number]>(() => {
    if (timeline.length === 0) return [0, 100];
    const values = timeline.flatMap((pt) => [pt.balance, pt.baseline, pt.floor]);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min;
    const pad = span > 0 ? span * 0.14 : Math.max(Math.abs(max) * 0.1, 100);
    return [Math.floor(min - pad), Math.ceil(max + pad)];
  }, [timeline]);

  const accountBarData = useMemo(() => {
    const byAcc = new Map<string, LedgerEntry[]>();
    for (const e of entries) {
      const bucket = byAcc.get(e.accountId);
      if (bucket) bucket.push(e);
      else byAcc.set(e.accountId, [e]);
    }
    return accounts.map((acc) => {
      const metrics = computeAccountMetrics(acc, byAcc.get(acc.id) ?? []);
      return {
        id: acc.id,
        name: acc.name.length > 16 ? `${acc.name.slice(0, 15)}…` : acc.name,
        fullName: acc.name,
        starting: roundMoney(acc.startingBalance),
        current: roundMoney(acc.currentBalance),
        floor: roundMoney(metrics.floorBalance),
      };
    });
  }, [accounts, entries]);

  const categoryData = useMemo(() => {
    const scopedIds =
      selectedAccountId === 'all'
        ? new Set(includedAccounts.map((a) => a.id))
        : new Set([selectedAccountId]);

    const map = new Map<string, number>();
    let total = 0;
    for (const e of entries) {
      if (!scopedIds.has(e.accountId)) continue;
      if (e.kind !== 'purchase') continue;
      const amt = Math.abs(e.amount);
      map.set(e.category, roundMoney((map.get(e.category) ?? 0) + amt));
      total = roundMoney(total + amt);
    }

    return Array.from(map.entries())
      .map(([category, amount]) => ({
        category,
        amount,
        share: total > 0 ? (amount / total) * 100 : 0,
      }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 7);
  }, [includedAccounts, entries, selectedAccountId]);

  const totalPurchasesInScope = useMemo(
    () => roundMoney(categoryData.reduce((sum, c) => sum + c.amount, 0)),
    [categoryData],
  );

  const { accountPieData, totalPositiveBalance, excludedNonPositiveCount } = useMemo(() => {
    const positive = accounts.filter((a) => a.currentBalance > 0.004);
    const total = roundMoney(positive.reduce((sum, a) => sum + a.currentBalance, 0));
    const slices = positive
      .map((acc) => ({
        id: acc.id,
        name: acc.name,
        institution: acc.institution,
        value: roundMoney(acc.currentBalance),
        share: total > 0 ? (acc.currentBalance / total) * 100 : 0,
        color: acc.color || '#FF5500',
        included: isAccountIncluded(acc),
      }))
      .sort((a, b) => b.value - a.value);
    return {
      accountPieData: slices,
      totalPositiveBalance: total,
      excludedNonPositiveCount: accounts.length - positive.length,
    };
  }, [accounts]);

  const [trajectoryCollapsed, setTrajectoryCollapsed] = useState(true);
  const [accountsPieCollapsed, setAccountsPieCollapsed] = useState(true);
  const [accountTotalsCollapsed, setAccountTotalsCollapsed] = useState(true);
  const [categoryCollapsed, setCategoryCollapsed] = useState(true);

  const strokeColor = selectedAccount?.color ?? '#FF5500';

  return (
    <div className="space-y-3.5">
      {/* Primary Trend Chart: Balance vs. Baseline & Threshold Floor */}
      <section className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={() => setTrajectoryCollapsed(!trajectoryCollapsed)}
              aria-expanded={!trajectoryCollapsed}
              aria-label={trajectoryCollapsed ? 'Expand trajectory section' : 'Collapse trajectory section'}
              className="flex items-center gap-1.5 min-w-0 text-left group cursor-pointer"
            >
              <ChevronRight
                className={`w-4 h-4 text-[#FF5500] transition-transform duration-200 ${
                  trajectoryCollapsed ? '' : 'rotate-90'
                }`}
              />
              <h2 className="text-sm font-semibold text-slate-900">
                Balance & Threshold Trajectory
              </h2>
            </button>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <label htmlFor="chart-account-filter" className="text-[11px] text-slate-500 whitespace-nowrap">
              Scope
            </label>
            <select
              id="chart-account-filter"
              value={selectedAccountId}
              onChange={(e) => onSelectAccount(e.target.value)}
              className="px-2.5 h-8 text-[11px] font-medium text-slate-800 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF5500]/20 focus:border-[#FF5500]"
            >
              <option value="all">Included accounts</option>
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {!trajectoryCollapsed && (
          <>
            <p className="text-[11px] text-slate-500 mt-2 mb-2">
              {selectedAccount
                ? `${selectedAccount.name} · ${selectedAccount.thresholdPercent}% ${
                    selectedAccount.thresholdMode === 'loss' ? 'net drop limit' : 'spend limit'
                  } · Floor ${formatMoney(floorValue, currency)}`
                : `Included (${includedAccounts.length}/${accounts.length}) · Base ${formatMoney(baselineValue, currency)} · Floor ${formatMoney(floorValue, currency)}`}
            </p>
            <div className="h-52 sm:h-60 w-full mt-3">
              <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={timeline} margin={{ top: 14, right: 18, left: 4, bottom: 4 }}>
              <defs>
                <linearGradient id="balanceGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={strokeColor} stopOpacity={0.14} />
                  <stop offset="95%" stopColor={strokeColor} stopOpacity={0.01} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: '#64748B' }}
                axisLine={false}
                tickLine={false}
                minTickGap={24}
              />
              <YAxis
                domain={yDomain}
                tick={{ fontSize: 11, fill: '#64748B' }}
                axisLine={false}
                tickLine={false}
                width={68}
                tickFormatter={(v) => formatMoney(Number(v), currency, { compact: true })}
              />
              <Tooltip
                cursor={{ fill: 'rgba(148, 163, 184, 0.15)' }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const pt = payload[0].payload as (typeof timeline)[number];
                  const delta = pt.balance - pt.baseline;
                  return (
                    <div className="bg-white border border-slate-200 rounded-lg px-3.5 py-2.5 shadow-sm text-xs">
                      <p className="font-semibold text-slate-900 mb-1">
                        {pt.isoDate ? `${pt.label} (${pt.isoDate})` : pt.label}
                      </p>
                      <div className="space-y-1 font-mono tabular-nums">
                        <div className="flex items-center justify-between gap-6">
                          <span className="font-sans text-slate-500">Balance</span>
                          <span className="font-semibold text-slate-900">
                            {formatMoney(pt.balance, currency)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-6">
                          <span className="font-sans text-slate-500">Vs. baseline</span>
                          <span
                            className={`font-medium ${
                              delta >= 0 ? 'text-emerald-700' : 'text-red-700'
                            }`}
                          >
                            {formatMoney(delta, currency, { signed: true })}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-6">
                          <span className="font-sans text-slate-500">Threshold floor</span>
                          <span className="text-red-700">{formatMoney(pt.floor, currency)}</span>
                        </div>
                      </div>
                      {pt.note && (
                        <p className="mt-1.5 pt-1.5 border-t border-slate-100 text-[11px] text-slate-500 max-w-[220px] truncate">
                          {pt.note}
                        </p>
                      )}
                    </div>
                  );
                }}
              />
              <ReferenceLine
                y={baselineValue}
                stroke="#64748B"
                strokeDasharray="4 4"
                label={{
                  value: 'Baseline',
                  position: 'insideTopRight',
                  fontSize: 10,
                  fill: '#475569',
                }}
              />
              {floorValue < baselineValue && (
                <ReferenceLine
                  y={floorValue}
                  stroke="#DC2626"
                  strokeDasharray="4 4"
                  label={{
                    value: 'Threshold floor',
                    position: 'insideBottomRight',
                    fontSize: 10,
                    fill: '#DC2626',
                  }}
                />
              )}
              <Area
                type="monotone"
                dataKey="balance"
                stroke={strokeColor}
                strokeWidth={2}
                fill="url(#balanceGradient)"
                dot={{ r: 3, fill: strokeColor, strokeWidth: 0 }}
                activeDot={{ r: 5, fill: strokeColor, stroke: '#ffffff', strokeWidth: 2 }}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>

          <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex flex-wrap items-center gap-4 text-[11px] text-slate-500">
            <div className="flex items-center gap-1.5">
              <span className="inline-block w-3 h-0.5" style={{ backgroundColor: strokeColor }} />
              <span>Balance</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="inline-block w-3 border-t border-dashed border-slate-500" />
              <span>Baseline</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="inline-block w-3 border-t border-dashed border-red-600" />
              <span>Floor</span>
            </div>
          </div>
          </>
        )}
      </section>

      {/* Collapsible Accounts Breakdown Pie Chart */}
      <section className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4">
        <div className="flex items-center justify-between gap-3 pb-2.5 border-b border-slate-100">
          <button
            type="button"
            onClick={() => setAccountsPieCollapsed(!accountsPieCollapsed)}
            aria-expanded={!accountsPieCollapsed}
            aria-label={accountsPieCollapsed ? 'Expand accounts pie chart' : 'Collapse accounts pie chart'}
            className="flex items-center gap-1.5 min-w-0 text-left group cursor-pointer"
          >
            <ChevronRight
              className={`w-4 h-4 text-[#FF5500] transition-transform duration-200 ${
                accountsPieCollapsed ? '' : 'rotate-90'
              }`}
            />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Accounts Distribution</h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Current balance share across your accounts.
              </p>
            </div>
          </button>
          <span className="font-mono text-xs sm:text-sm font-semibold text-slate-900 tabular-nums shrink-0">
            {formatMoney(totalPositiveBalance, currency)}
          </span>
        </div>

        {!accountsPieCollapsed && (
          <>
            {accountPieData.length === 0 ? (
              <div className="py-8 text-center">
                <p className="text-xs font-medium text-slate-700">No positive account balances yet</p>
                <p className="text-[11px] text-slate-500 mt-1">
                  Add balance to an account to see its share of your total.
                </p>
              </div>
            ) : (
              <div className="mt-3.5 grid grid-cols-1 sm:grid-cols-[minmax(0,220px)_1fr] gap-4 items-center">
                <div className="relative h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={accountPieData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius="56%"
                        outerRadius="84%"
                        paddingAngle={accountPieData.length > 1 ? 2 : 0}
                        stroke="none"
                        onClick={(_data, index) => {
                          const target = accountPieData[index];
                          if (!target) return;
                          onSelectAccount(selectedAccountId === target.id ? 'all' : target.id);
                        }}
                      >
                        {accountPieData.map((entry) => {
                          const isDimmed =
                            selectedAccountId !== 'all' && selectedAccountId !== entry.id;
                          return (
                            <Cell
                              key={entry.id}
                              fill={entry.color}
                              fillOpacity={isDimmed ? 0.35 : 1}
                              className="cursor-pointer outline-none"
                            />
                          );
                        })}
                      </Pie>
                      <Tooltip
                        cursor={{ fill: 'rgba(148, 163, 184, 0.15)' }}
                        content={({ active, payload }) => {
                          if (!active || !payload?.length) return null;
                          const row = payload[0].payload as (typeof accountPieData)[number];
                          return (
                            <div className="bg-white border border-slate-200 rounded-lg px-3.5 py-2.5 shadow-sm text-xs">
                              <p className="font-semibold text-slate-900 mb-1 flex items-center gap-1.5">
                                <span
                                  className="inline-block w-2 h-2 rounded-full"
                                  style={{ backgroundColor: row.color }}
                                />
                                {row.name}
                              </p>
                              <p className="font-mono tabular-nums text-slate-800">
                                {formatMoney(row.value, currency)} ({row.share.toFixed(1)}%)
                              </p>
                            </div>
                          );
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-4">
                    <span className="text-[10px] uppercase tracking-wider text-slate-400 font-medium">
                      Total
                    </span>
                    <span className="font-mono text-xs sm:text-sm font-bold text-slate-900 tabular-nums mt-0.5 truncate max-w-full">
                      {formatMoney(totalPositiveBalance, currency, {
                        compact: totalPositiveBalance >= 100000,
                      })}
                    </span>
                  </div>
                </div>

                <ul className="space-y-1.5 min-w-0">
                  {accountPieData.map((row) => {
                    const isActive = selectedAccountId === row.id;
                    return (
                      <li key={row.id}>
                        <button
                          type="button"
                          onClick={() => onSelectAccount(isActive ? 'all' : row.id)}
                          className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                            isActive
                              ? 'border-[#FF5500] bg-[#FFF2EB]'
                              : 'border-slate-100 hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="inline-block w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: row.color }}
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-900 truncate">
                                {row.name}
                              </p>
                              {row.institution && (
                                <p className="text-[10px] text-slate-500 truncate">
                                  {row.institution}
                                </p>
                              )}
                            </div>
                          </div>
                          <div className="text-right shrink-0 font-mono tabular-nums">
                            <p className="text-xs font-semibold text-slate-900">
                              {formatMoney(row.value, currency, { compact: row.value >= 100000 })}
                            </p>
                            <p className="text-[10px] text-slate-500">{row.share.toFixed(1)}%</p>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                  {excludedNonPositiveCount > 0 && (
                    <li className="text-[11px] text-slate-500 pt-1 px-1">
                      {excludedNonPositiveCount}{' '}
                      {excludedNonPositiveCount === 1 ? 'account' : 'accounts'} with zero or negative balance omitted from chart.
                    </li>
                  )}
                </ul>
              </div>
            )}
          </>
        )}
      </section>

      {/* Secondary Chart Pair: Account Comparison & Category Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-stretch">
        <section className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 flex flex-col">
          <div className="pb-2.5 border-b border-slate-100 flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={() => setAccountTotalsCollapsed(!accountTotalsCollapsed)}
              aria-expanded={!accountTotalsCollapsed}
              aria-label={accountTotalsCollapsed ? 'Expand account totals section' : 'Collapse account totals section'}
              className="flex items-center gap-1.5 min-w-0 text-left group cursor-pointer"
            >
              <ChevronRight
                className={`w-4 h-4 text-[#FF5500] transition-transform duration-200 ${
                  accountTotalsCollapsed ? '' : 'rotate-90'
                }`}
              />
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Account Totals vs. Floor</h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Starting, current, and threshold floor.
                </p>
              </div>
            </button>
          </div>

          {!accountTotalsCollapsed && (
            <>
          <div className="h-48 sm:h-52 w-full mt-3 flex-1">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={accountBarData}
                margin={{ top: 8, right: 8, left: 0, bottom: 4 }}
                barGap={4}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                  width={62}
                  tickFormatter={(v) => formatMoney(Number(v), currency, { compact: true })}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(148, 163, 184, 0.15)' }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const row = payload[0].payload as (typeof accountBarData)[number];
                    return (
                      <div className="bg-white border border-slate-200 rounded-lg px-3.5 py-2.5 shadow-sm text-xs">
                        <p className="font-semibold text-slate-900 mb-1.5">{row.fullName}</p>
                        <div className="space-y-1 font-mono tabular-nums">
                          <div className="flex justify-between gap-6">
                            <span className="font-sans text-slate-500">Starting</span>
                            <span className="text-slate-700">
                              {formatMoney(row.starting, currency)}
                            </span>
                          </div>
                          <div className="flex justify-between gap-6">
                            <span className="font-sans text-slate-500">Current</span>
                            <span className="font-semibold text-slate-900">
                              {formatMoney(row.current, currency)}
                            </span>
                          </div>
                          <div className="flex justify-between gap-6">
                            <span className="font-sans text-slate-500">Floor</span>
                            <span className="text-red-700">{formatMoney(row.floor, currency)}</span>
                          </div>
                        </div>
                      </div>
                    );
                  }}
                />
                <Bar dataKey="starting" name="Starting" fill="#CBD5E1" radius={[4, 4, 0, 0]} />
                <Bar dataKey="current" name="Current" fill="#FF5500" radius={[4, 4, 0, 0]} />
                <Bar dataKey="floor" name="Floor" fill="#FCA5A5" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex items-center gap-4 text-[11px] text-slate-500">
            <div className="flex items-center gap-1.5">
              <span className="inline-block w-2.5 h-2.5 rounded-xs bg-slate-300" />
              <span>Starting</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="inline-block w-2.5 h-2.5 rounded-xs bg-[#FF5500]" />
              <span>Current</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="inline-block w-2.5 h-2.5 rounded-xs bg-red-300" />
              <span>Floor</span>
            </div>
          </div>
            </>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 flex flex-col">
          <div className="flex items-center justify-between gap-3 pb-2.5 border-b border-slate-100">
            <button
              type="button"
              onClick={() => setCategoryCollapsed(!categoryCollapsed)}
              aria-expanded={!categoryCollapsed}
              aria-label={categoryCollapsed ? 'Expand category spending section' : 'Collapse category spending section'}
              className="flex items-center gap-1.5 min-w-0 text-left group cursor-pointer"
            >
              <ChevronRight
                className={`w-4 h-4 text-[#FF5500] transition-transform duration-200 ${
                  categoryCollapsed ? '' : 'rotate-90'
                }`}
              />
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Spending by Category</h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Purchases {selectedAccount ? `in ${selectedAccount.name}` : 'across scope'}.
                </p>
              </div>
            </button>
            <span className="font-mono text-xs sm:text-sm font-semibold text-slate-900 tabular-nums shrink-0">
              {formatMoney(totalPurchasesInScope, currency)}
            </span>
          </div>

          {!categoryCollapsed && (
            <>
          {categoryData.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8 px-4">
              <p className="text-xs font-medium text-slate-700">No logged purchases yet</p>
              <p className="text-[11px] text-slate-500 mt-1 max-w-xs">
                Log a purchase to see category shares here.
              </p>
            </div>
          ) : (
            <div className="h-48 sm:h-52 w-full mt-3 flex-1">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={categoryData}
                  layout="vertical"
                  margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                  <XAxis
                    type="number"
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => formatMoney(Number(v), currency, { compact: true })}
                  />
                  <YAxis
                    type="category"
                    dataKey="category"
                    tick={{ fontSize: 11, fill: '#334155' }}
                    axisLine={false}
                    tickLine={false}
                    width={106}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(148, 163, 184, 0.15)' }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const row = payload[0].payload as (typeof categoryData)[number];
                      return (
                        <div className="bg-white border border-slate-200 rounded-lg px-3.5 py-2.5 shadow-sm text-xs">
                          <p className="font-semibold text-slate-900 mb-1">{row.category}</p>
                          <p className="font-mono tabular-nums text-slate-800">
                            {formatMoney(row.amount, currency)} ({row.share.toFixed(1)}%)
                          </p>
                        </div>
                      );
                    }}
                  />
                  <Bar dataKey="amount" radius={[0, 4, 4, 0]} barSize={20}>
                    {categoryData.map((entry, idx) => (
                      <Cell
                        key={entry.category}
                        fill={CATEGORY_COLORS[idx % CATEGORY_COLORS.length]}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
            </>
          )}
        </section>
      </div>
    </div>
  );
});

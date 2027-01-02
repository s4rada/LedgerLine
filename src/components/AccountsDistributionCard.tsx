import { memo, useMemo, useState } from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { ChevronRight } from 'lucide-react';
import type { Account, CurrencyCode } from '../types/budget';
import { formatMoney, isAccountIncluded, roundMoney } from '../lib/format';

interface AccountsDistributionCardProps {
  accounts: Account[];
  currency: CurrencyCode;
  selectedAccountId: string | 'all';
  onSelectAccount: (id: string | 'all') => void;
}

// Cohesive shades of orange ordered for strong contrast between adjacent slices
const ORANGE_SHADES = [
  '#FF5500', // signature neon orange
  '#FF8A3D', // vibrant tangerine
  '#D94100', // deep ember orange
  '#FFB074', // warm apricot
  '#B83200', // burnt sienna orange
  '#FFCE9F', // soft peach
  '#8C2400', // rich rust orange
  '#FFE2C6', // pale sunlit orange
] as const;

export const AccountsDistributionCard = memo(function AccountsDistributionCard({
  accounts,
  currency,
  selectedAccountId,
  onSelectAccount,
}: AccountsDistributionCardProps) {
  const [collapsed, setCollapsed] = useState(true);

  const totalPositiveBalance = useMemo(() => {
    let sum = 0;
    for (const a of accounts) {
      if (a.currentBalance > 0.004) sum += a.currentBalance;
    }
    return roundMoney(sum);
  }, [accounts]);

  const { slices, excludedNonPositiveCount } = useMemo(() => {
    if (collapsed) {
      return { slices: [], excludedNonPositiveCount: 0 };
    }
    const positive = accounts
      .filter((a) => a.currentBalance > 0.004)
      .sort((a, b) => b.currentBalance - a.currentBalance);
    const total = totalPositiveBalance;

    const items = positive.map((acc, index) => ({
      id: acc.id,
      name: acc.name,
      institution: acc.institution,
      value: roundMoney(acc.currentBalance),
      share: total > 0 ? (acc.currentBalance / total) * 100 : 0,
      color: ORANGE_SHADES[index % ORANGE_SHADES.length],
      included: isAccountIncluded(acc),
    }));

    return {
      slices: items,
      excludedNonPositiveCount: accounts.length - positive.length,
    };
  }, [accounts, collapsed, totalPositiveBalance]);

  return (
    <section className="bg-white border border-slate-200/80 rounded-2xl p-4 sm:p-5">
      <div className={`flex items-center justify-between gap-3 ${collapsed ? '' : 'pb-3 border-b border-slate-100'}`}>
        <button
          type="button"
          onClick={() => setCollapsed((prev) => !prev)}
          aria-expanded={!collapsed}
          aria-label={collapsed ? 'Expand accounts distribution' : 'Collapse accounts distribution'}
          className="flex items-center gap-1.5 min-w-0 text-left group cursor-pointer"
        >
          <ChevronRight
            className={`w-4 h-4 text-[#FF5500] shrink-0 transition-transform duration-200 ${
              collapsed ? '' : 'rotate-90'
            }`}
          />
          <div className="min-w-0">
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

      {!collapsed && (
        <>
          {slices.length === 0 ? (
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
                      data={slices}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius="56%"
                      outerRadius="84%"
                      paddingAngle={slices.length > 1 ? 2 : 0}
                      stroke="none"
                      onClick={(_data, index) => {
                        const target = slices[index];
                        if (!target) return;
                        onSelectAccount(selectedAccountId === target.id ? 'all' : target.id);
                      }}
                    >
                      {slices.map((entry) => {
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
                        const row = payload[0].payload as (typeof slices)[number];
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

              <ul className="space-y-1 min-w-0">
                {slices.map((row) => {
                  const isActive = selectedAccountId === row.id;
                  return (
                    <li key={row.id}>
                      <button
                        type="button"
                        onClick={() => onSelectAccount(isActive ? 'all' : row.id)}
                        className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                          isActive
                            ? 'border-[#FFD0B8] bg-[#FFF2EB]'
                            : 'border-transparent hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="inline-block w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: row.color }}
                          />
                          <div className="min-w-0">
                            <p className="text-[13px] font-semibold text-slate-900 truncate">
                              {row.name}
                            </p>
                            {row.institution && (
                              <p className="text-[11px] text-slate-500 truncate">
                                {row.institution}
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="text-right shrink-0 font-mono tabular-nums">
                          <p className="text-[13px] font-semibold text-slate-900">
                            {formatMoney(row.value, currency, { compact: row.value >= 100000 })}
                          </p>
                          <p className="text-[11px] text-slate-500">{row.share.toFixed(1)}%</p>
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
  );
});

import { memo, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronRight,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Target,
  Trash2,
} from 'lucide-react';
import {
  ACCOUNT_TYPE_LABELS,
  THRESHOLD_MODE_LABELS,
  type Account,
  type CurrencyCode,
  type LedgerEntry,
} from '../types/budget';
import { computeAccountMetrics, formatMoney, formatPercent, isAccountIncluded } from '../lib/format';
import { AccountDebitDetail } from './AccountDebitDetail';
import { runNovaCircleReveal } from '../lib/novaReveal';

interface ThresholdOverviewProps {
  accounts: Account[];
  entries: LedgerEntry[];
  currency: CurrencyCode;
  selectedAccountId: string | 'all';
  onSelectAccount: (id: string | 'all') => void;
  onToggleInclude: (accountId: string, nextValue: boolean) => Promise<void>;
  onLogPurchase: (accountId: string) => void;
  onAdjustBalance: (account: Account) => void;
  onEditAccount: (account: Account) => void;
  onDeleteAccount: (accountId: string) => Promise<void>;
  onDeleteEntry?: (entry: LedgerEntry) => Promise<void>;
}

export const ThresholdOverview = memo(function ThresholdOverview({
  accounts,
  entries,
  currency,
  selectedAccountId,
  onSelectAccount,
  onToggleInclude,
  onLogPurchase,
  onAdjustBalance,
  onEditAccount,
  onDeleteAccount,
  onDeleteEntry,
}: ThresholdOverviewProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [detailAccountId, setDetailAccountId] = useState<string | null>(null);

  const detailAccount = useMemo(
    () => (detailAccountId ? accounts.find((a) => a.id === detailAccountId) ?? null : null),
    [accounts, detailAccountId],
  );

  const entriesByAccount = useMemo(() => {
    const map = new Map<string, LedgerEntry[]>();
    for (const e of entries) {
      const bucket = map.get(e.accountId);
      if (bucket) bucket.push(e);
      else map.set(e.accountId, [e]);
    }
    return map;
  }, [entries]);

  const filteredAccounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return accounts;
    return accounts.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.institution.toLowerCase().includes(q) ||
        ACCOUNT_TYPE_LABELS[a.type].toLowerCase().includes(q),
    );
  }, [accounts, search]);

  const handleToggle = async (acc: Account) => {
    setTogglingId(acc.id);
    try {
      await onToggleInclude(acc.id, !isAccountIncluded(acc));
    } finally {
      setTogglingId(null);
    }
  };

  const handleConfirmDelete = async (accountId: string) => {
    setDeletingId(accountId);
    try {
      await onDeleteAccount(accountId);
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  };

  if (detailAccount) {
    return (
      <AccountDebitDetail
        account={detailAccount}
        entries={entries}
        currency={currency}
        onBack={(originEl) => {
          runNovaCircleReveal(originEl, () => {
            setDetailAccountId(null);
            window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
          });
        }}
        onToggleInclude={onToggleInclude}
        onLogPurchase={onLogPurchase}
        onAdjustBalance={onAdjustBalance}
        onEditAccount={onEditAccount}
        onDeleteAccount={onDeleteAccount}
        onDeleteEntry={onDeleteEntry}
      />
    );
  }

  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-3.5 sm:px-4 py-2.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-[#FF5500]">
            Accounts & Goals
          </h2>
          <p className="text-[11px] text-slate-500">
            Tap an account to view its card & activity, or tap total to adjust.
          </p>
        </div>
        <span className="text-[11px] text-slate-500 tabular-nums font-mono">
          {accounts.length} {accounts.length === 1 ? 'account' : 'accounts'}
        </span>
      </div>

      {accounts.length > 4 && (
        <div className="px-3 pt-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter accounts..."
              className="w-full pl-8 pr-3 h-8 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF5500]/20 focus:border-[#FF5500]"
            />
          </div>
        </div>
      )}

      <div className="p-2.5 sm:p-3 space-y-2.5">
        {filteredAccounts.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">
            No accounts match &ldquo;{search}&rdquo;.
          </p>
        ) : (
          filteredAccounts.map((acc) => {
            const accEntries = entriesByAccount.get(acc.id) ?? [];
            const m = computeAccountMetrics(acc, accEntries);
            const isSelected = selectedAccountId === acc.id;
            const clampedBar = Math.min(100, Math.max(0, m.usedPercentOfThreshold));
            const clampedGoal = Math.min(100, Math.max(0, m.goalPercent));

            const statusMeta =
              m.status === 'exceeded'
                ? {
                    label: 'Exceeded',
                    textClass: 'text-red-700',
                    barColor: '#DC2626',
                    Icon: ShieldAlert,
                  }
                : m.status === 'warning'
                  ? {
                      label: 'Near limit',
                      textClass: 'text-amber-700',
                      barColor: '#D97706',
                      Icon: AlertTriangle,
                    }
                  : m.status === 'safe'
                    ? {
                        label: 'Within limit',
                        textClass: 'text-emerald-700',
                        barColor: '#16A34A',
                        Icon: CheckCircle2,
                      }
                    : {
                        label: 'No limit',
                        textClass: 'text-slate-500',
                        barColor: '#94A3B8',
                        Icon: CheckCircle2,
                      };

            const StatusIcon = statusMeta.Icon;

            return (
              <article
                key={acc.id}
                className={`rounded-xl border overflow-hidden transition-colors ${
                  isSelected ? 'border-[#FF5500] ring-1 ring-[#FF5500]/30' : 'border-slate-200'
                }`}
              >
                {/* Compact neon orange header bar with white account name */}
                <div className="px-3 py-2 bg-[#FF5500] flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      const origin = e.currentTarget;
                      runNovaCircleReveal(origin, () => {
                        setDetailAccountId(acc.id);
                        window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
                      });
                    }}
                    className="min-w-0 flex-1 text-left group cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5">
                      <span
                        className="inline-block w-2 h-2 rounded-full shrink-0 ring-1 ring-white/80"
                        style={{ backgroundColor: acc.color }}
                        aria-hidden="true"
                      />
                      <h3 className="text-xs sm:text-sm font-bold text-white group-hover:underline truncate">
                        {acc.name}
                      </h3>
                      <ChevronRight className="w-3.5 h-3.5 text-white/80 shrink-0 transition-transform group-hover:translate-x-0.5" />
                    </div>
                    <p className="text-[10px] text-white/85 pl-3.5 truncate">
                      {ACCOUNT_TYPE_LABELS[acc.type]}
                      {acc.institution ? ` · ${acc.institution}` : ''}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => onAdjustBalance(acc)}
                    title="Click to update this account total directly"
                    className="group text-right shrink-0 cursor-pointer"
                  >
                    <p className="font-mono text-sm sm:text-base font-bold text-white tabular-nums group-hover:underline leading-tight">
                      {formatMoney(acc.currentBalance, currency)}
                    </p>
                    <p className="inline-flex items-center gap-0.5 text-[10px] font-mono font-medium text-white/90 tabular-nums">
                      {m.deltaAmount > 0.004 ? (
                        <ArrowUpRight className="w-3 h-3" />
                      ) : m.deltaAmount < -0.004 ? (
                        <ArrowDownRight className="w-3 h-3" />
                      ) : null}
                      {formatMoney(m.deltaAmount, currency, { signed: true, compact: Math.abs(m.deltaAmount) >= 10000 })} (
                      {formatPercent(m.deltaPercent, true)})
                    </p>
                  </button>
                </div>

                <div className="px-3 py-2 bg-white space-y-2">
                  {/* Compact Threshold Progress */}
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] mb-1">
                      <span className={`inline-flex items-center gap-1 font-medium ${statusMeta.textClass}`}>
                        <StatusIcon className="w-3 h-3 shrink-0" />
                        {statusMeta.label}
                        <span className="text-slate-400 font-normal">
                          · {acc.thresholdPercent}% {THRESHOLD_MODE_LABELS[acc.thresholdMode].toLowerCase()}
                        </span>
                      </span>
                      {m.status !== 'unconfigured' && (
                        <span className="font-mono tabular-nums text-[11px] text-slate-600">
                          <span className="font-semibold text-slate-900">
                            {formatMoney(m.usedAmount, currency, { compact: m.usedAmount >= 10000 })}
                          </span>
                          /{formatMoney(m.thresholdBudget, currency, { compact: m.thresholdBudget >= 10000 })}
                          {' · '}
                          <span className={m.remainingBuffer >= 0 ? 'text-slate-700' : 'text-red-700 font-semibold'}>
                            {m.remainingBuffer >= 0
                              ? `${formatMoney(m.remainingBuffer, currency, { compact: m.remainingBuffer >= 10000 })} left`
                              : `${formatMoney(Math.abs(m.remainingBuffer), currency, { compact: Math.abs(m.remainingBuffer) >= 10000 })} over`}
                          </span>
                        </span>
                      )}
                    </div>

                    <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                        style={{ width: `${clampedBar}%`, backgroundColor: statusMeta.barColor }}
                      />
                    </div>
                  </div>

                  {/* Compact Goal Target Progress (when set) */}
                  {m.goalTarget !== null && (
                    <div>
                      <div className="flex items-center justify-between gap-2 text-[11px] mb-1">
                        <span className="inline-flex items-center gap-1 font-medium text-[#C2410C]">
                          <Target className="w-3 h-3 shrink-0" />
                          Goal {formatMoney(m.goalTarget, currency, { compact: m.goalTarget >= 10000 })}
                        </span>
                        <span className="font-mono tabular-nums text-[11px]">
                          {m.goalReached ? (
                            <span className="font-semibold text-emerald-700">
                              Reached ({m.goalPercent.toFixed(0)}%)
                            </span>
                          ) : (
                            <span className="text-slate-600">
                              <span className="font-semibold text-slate-900">
                                {m.goalPercent.toFixed(0)}%
                              </span>
                              {' · '}
                              {formatMoney(Math.max(0, m.goalRemaining), currency, {
                                compact: m.goalRemaining >= 10000,
                              })}{' '}
                              to go
                            </span>
                          )}
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                          style={{
                            width: `${clampedGoal}%`,
                            backgroundColor: m.goalReached ? '#16A34A' : '#FF5500',
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Compact Quick actions */}
                  <div className="pt-0.5 flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={togglingId === acc.id}
                        onClick={() => handleToggle(acc)}
                        aria-pressed={isAccountIncluded(acc)}
                        className={`inline-flex items-center gap-1 px-2 h-7 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                          isAccountIncluded(acc)
                            ? 'text-[#C2410C] bg-[#FFF2EB] border-[#FFD0B8]'
                            : 'text-slate-500 bg-white border-slate-200 border-dashed hover:bg-slate-50'
                        }`}
                      >
                        <Check
                          className={`w-3 h-3 ${
                            isAccountIncluded(acc) ? 'text-[#FF5500]' : 'text-slate-300'
                          }`}
                        />
                        {isAccountIncluded(acc) ? 'In total' : 'Excluded'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onLogPurchase(acc.id)}
                        className="inline-flex items-center gap-1 px-2 h-7 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        Log
                      </button>
                      <button
                        type="button"
                        onClick={() => onAdjustBalance(acc)}
                        className="inline-flex items-center gap-1 px-2 h-7 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Balance
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditAccount(acc)}
                        className="inline-flex items-center gap-1 px-2 h-7 text-[11px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                        Edit
                      </button>
                    </div>

                    {confirmDeleteId === acc.id ? (
                      <div className="flex items-center gap-1.5 text-[11px]">
                        <button
                          type="button"
                          disabled={deletingId === acc.id}
                          onClick={() => handleConfirmDelete(acc.id)}
                          className="px-2 h-7 text-[11px] font-medium text-white bg-red-700 rounded-md hover:bg-red-800 disabled:opacity-60 cursor-pointer"
                        >
                          {deletingId === acc.id ? '...' : 'Delete'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 h-7 text-[11px] font-medium text-slate-600 hover:bg-slate-100 rounded-md cursor-pointer"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(acc.id)}
                        aria-label={`Delete ${acc.name}`}
                        className="inline-flex items-center justify-center w-7 h-7 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })
        )}
      </div>
    </section>
  );
});

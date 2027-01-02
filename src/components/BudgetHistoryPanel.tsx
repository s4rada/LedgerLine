import { useMemo, useState } from 'react';
import { Archive, CalendarClock, Copy, Pencil, Plus, RotateCcw, Sparkles, Trash2 } from 'lucide-react';
import {
  DEFAULT_BUDGET_BEHAVIOR,
  type Account,
  type BudgetBehaviorSettings,
  type CurrencyCode,
  type LedgerEntry,
  type TimeBudget,
} from '../types/budget';
import { computeBudgetProgress, formatDateRangeShort, formatMoney, todayIsoDate } from '../lib/format';
import { computeBudgetPace } from '../lib/financeInsights';

interface BudgetHistoryPanelProps {
  budgets: TimeBudget[];
  accounts: Account[];
  entries: LedgerEntry[];
  currency: CurrencyCode;
  budgetBehavior?: BudgetBehaviorSettings;
  onAddBudget: () => void;
  onEditBudget: (budget: TimeBudget) => void;
  onDuplicateBudget?: (budget: TimeBudget) => void;
  onForecast?: (budget: TimeBudget) => void;
  onSetStatus: (budgetId: string, status: 'active' | 'archived') => Promise<void>;
  onDeleteBudget: (budgetId: string) => Promise<void>;
}

type HistoryFilter = 'all' | 'active' | 'past';

export function BudgetHistoryPanel({
  budgets,
  accounts,
  entries,
  currency,
  budgetBehavior = DEFAULT_BUDGET_BEHAVIOR,
  onAddBudget,
  onEditBudget,
  onDuplicateBudget,
  onForecast,
  onSetStatus,
  onDeleteBudget,
}: BudgetHistoryPanelProps) {
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const todayIso = todayIsoDate();

  const accountMap = useMemo(() => {
    const map = new Map<string, Account>();
    for (const a of accounts) map.set(a.id, a);
    return map;
  }, [accounts]);

  const enriched = useMemo(
    () =>
      budgets.map((budget) => {
        const progress = computeBudgetProgress(budget, accounts, entries, todayIso, budgetBehavior);
        return {
          budget,
          progress,
          pace: computeBudgetPace(budget, progress, todayIso),
        };
      }),
    [budgets, accounts, entries, todayIso, budgetBehavior],
  );

  const filtered = useMemo(() => {
    if (filter === 'all') return enriched;
    if (filter === 'active') {
      return enriched.filter(
        ({ budget, progress }) =>
          budget.status === 'active' &&
          (progress.state === 'active' || progress.state === 'upcoming' || (progress.state === 'over' && todayIso <= budget.endDate)),
      );
    }
    return enriched.filter(
      ({ budget, progress }) =>
        budget.status === 'archived' || progress.state === 'ended' || todayIso > budget.endDate,
    );
  }, [enriched, filter, todayIso]);

  const handleToggleStatus = async (budget: TimeBudget) => {
    setBusyId(budget.id);
    try {
      await onSetStatus(budget.id, budget.status === 'archived' ? 'active' : 'archived');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (budgetId: string) => {
    setBusyId(budgetId);
    try {
      await onDeleteBudget(budgetId);
      setConfirmId(null);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden">
      <div className="px-4 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-editorial text-[20px] font-semibold text-slate-900 tracking-[-0.02em]">Budget History</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Active, completed, and archived budgets.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-0.5 p-1 bg-slate-100 rounded-full">
            {(
              [
                ['all', 'All'],
                ['active', 'Active'],
                ['past', 'Past'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setFilter(val)}
                className={`ll-press px-3 h-7 text-[11px] font-medium rounded-full transition-colors cursor-pointer ${
                  filter === val
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onAddBudget}
            className="inline-flex items-center gap-1 px-2.5 h-7 text-[11px] font-semibold text-white bg-[#FF5500] hover:bg-[#E64D00] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            New
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="px-4 py-8 text-center">
          <CalendarClock className="w-6 h-6 text-slate-300 mx-auto mb-2" />
          <p className="text-xs font-medium text-slate-700">
            {budgets.length === 0 ? 'No time budgets logged yet' : 'No matching budget periods'}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 mb-3 max-w-sm mx-auto">
            {budgets.length === 0
              ? 'Set a spending limit with a start and end date.'
              : 'Try switching the filter or create a new budget.'}
          </p>
          <button
            type="button"
            onClick={onAddBudget}
            className="inline-flex items-center gap-1 px-3 h-8 text-xs font-semibold text-white bg-[#FF5500] hover:bg-[#E64D00] rounded-lg transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Set time budget
          </button>
        </div>
      ) : (
        <div className="divide-y divide-slate-100">
          {filtered.map(({ budget, progress, pace }) => {
            const scopeName =
              budget.accountId === 'all'
                ? 'All included'
                : accountMap.get(budget.accountId)?.name ?? 'Removed';
            const over = progress.remaining < -0.004;
            const barColor =
              progress.state === 'archived'
                ? '#94A3B8'
                : over || progress.pctUsed >= 100
                  ? '#DC2626'
                  : progress.pctUsed >= 80
                    ? '#D97706'
                    : '#FF5500';
            const statusTextClass =
              progress.state === 'over'
                ? 'text-red-700'
                : progress.state === 'ended'
                  ? 'text-emerald-700'
                  : progress.state === 'upcoming' || progress.state === 'archived'
                    ? 'text-slate-500'
                    : 'text-[#C2410C]';

            return (
              <div
                key={budget.id}
                className="px-4 py-3.5 hover:bg-slate-50/60 transition-colors"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center flex-wrap gap-x-1.5 gap-y-0.5">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {budget.name}
                      </p>
                      <span className="text-slate-300 text-xs" aria-hidden="true">·</span>
                      <span className={`text-xs font-medium whitespace-nowrap ${statusTextClass}`}>
                        {progress.stateLabel}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                      <span className="font-mono tabular-nums">
                        {formatDateRangeShort(budget.startDate, budget.endDate)}
                      </span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span className="truncate">{scopeName}</span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span>
                        {progress.entryCount} {progress.entryCount === 1 ? 'tx' : 'txs'}
                      </span>
                    </p>
                  </div>

                  <div className="text-right shrink-0">
                    <p
                      className={`font-mono text-sm font-semibold tabular-nums ${
                        over ? 'text-red-700' : 'text-emerald-700'
                      }`}
                    >
                      {over
                        ? `${formatMoney(Math.abs(progress.remaining), currency)} over`
                        : `${formatMoney(progress.remaining, currency)} left`}
                    </p>
                    <p className="font-mono text-[10px] text-slate-500 tabular-nums">
                      {formatMoney(progress.spent, currency)} / {formatMoney(budget.amount, currency)}
                    </p>
                  </div>
                </div>

                <div className="mt-1.5 flex items-center justify-between gap-2">
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="relative flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-[width,background-color] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)]"
                          style={{
                            width: `${Math.min(100, Math.max(0, progress.pctUsed))}%`,
                            backgroundColor: barColor,
                          }}
                        />
                        {pace.status !== 'done' &&
                          pace.status !== 'upcoming' &&
                          pace.elapsedPct > 1 &&
                          pace.elapsedPct < 99 && (
                            <div
                              className="absolute top-0 bottom-0 w-0.5 bg-slate-900/65 pointer-events-none"
                              style={{ left: `${pace.elapsedPct}%` }}
                              title={`Elapsed: ${Math.round(pace.elapsedPct)}%`}
                              aria-hidden="true"
                            />
                          )}
                      </div>
                      <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0">
                        {progress.pctUsed.toFixed(0)}%
                      </span>
                    </div>
                    {(pace.status === 'on-track' || pace.status === 'fast' || pace.status === 'under' || pace.status === 'over') && (
                      <p className="text-[10px] text-slate-500 flex flex-wrap items-center gap-x-1.5">
                        <span
                          className={
                            pace.status === 'over'
                              ? 'text-red-700 font-medium'
                              : pace.status === 'fast'
                                ? 'text-amber-700 font-medium'
                                : pace.status === 'under'
                                  ? 'text-emerald-700 font-medium'
                                  : 'text-slate-600 font-medium'
                          }
                        >
                          {pace.label}
                        </span>
                        {pace.dailyAllowance > 0 && (
                          <>
                            <span className="text-slate-300" aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {formatMoney(pace.dailyAllowance, currency)}/day safe
                            </span>
                          </>
                        )}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {onForecast && (
                      <button
                        type="button"
                        onClick={() => onForecast(budget)}
                        aria-label={`Forecast ${budget.name}`}
                        title="Forecast daily spend"
                        className="p-1.5 text-[#FF5500] hover:bg-[#FFF2EB] rounded-md transition-colors cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {onDuplicateBudget && (
                      <button
                        type="button"
                        onClick={() => onDuplicateBudget(budget)}
                        aria-label={`Roll over ${budget.name}`}
                        title="Roll over to next period"
                        className="p-1.5 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onEditBudget(budget)}
                      aria-label={`Edit ${budget.name}`}
                      title="Edit budget"
                      className="p-1.5 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={busyId === budget.id}
                      onClick={() => void handleToggleStatus(budget)}
                      aria-label={budget.status === 'archived' ? `Restore ${budget.name}` : `Archive ${budget.name}`}
                      title={budget.status === 'archived' ? 'Restore' : 'Archive'}
                      className="p-1.5 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      {budget.status === 'archived' ? (
                        <RotateCcw className="w-3.5 h-3.5" />
                      ) : (
                        <Archive className="w-3.5 h-3.5" />
                      )}
                    </button>
                    {confirmId === budget.id ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          disabled={busyId === budget.id}
                          onClick={() => void handleDelete(budget.id)}
                          className="px-2 py-1 text-[11px] font-semibold text-white bg-red-700 hover:bg-red-800 rounded disabled:opacity-60 cursor-pointer"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmId(null)}
                          className="px-1.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 rounded cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmId(budget.id)}
                        aria-label={`Delete ${budget.name}`}
                        title="Delete budget"
                        className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

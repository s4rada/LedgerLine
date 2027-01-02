import { memo, useMemo, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  Copy,
  Pencil,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_BUDGET_BEHAVIOR,
  type Account,
  type BudgetBehaviorSettings,
  type BudgetProgress,
  type CurrencyCode,
  type LedgerEntry,
  type TimeBudget,
} from '../types/budget';
import {
  computeBudgetProgress,
  formatDateRangeShort,
  formatMoney,
  todayIsoDate,
} from '../lib/format';
import { computeBudgetPace, type BudgetPace } from '../lib/financeInsights';

interface BudgetsTimelineViewProps {
  budgets: TimeBudget[];
  accounts: Account[];
  entries: LedgerEntry[];
  currency: CurrencyCode;
  budgetBehavior?: BudgetBehaviorSettings;
  hideTotal?: boolean;
  onBack: () => void;
  onAddBudget: () => void;
  onEditBudget: (budget: TimeBudget) => void;
  onDuplicateBudget: (budget: TimeBudget) => void;
  onForecast: (budget: TimeBudget) => void;
  onSetStatus: (budgetId: string, status: 'active' | 'archived') => Promise<void>;
  onDeleteBudget: (budgetId: string) => Promise<void>;
}

interface EnrichedBudget {
  budget: TimeBudget;
  progress: BudgetProgress;
  pace: BudgetPace;
}

export const BudgetsTimelineView = memo(function BudgetsTimelineView({
  budgets,
  accounts,
  entries,
  currency,
  budgetBehavior = DEFAULT_BUDGET_BEHAVIOR,
  hideTotal = false,
  onBack,
  onAddBudget,
  onEditBudget,
  onDuplicateBudget,
  onForecast,
  onSetStatus,
  onDeleteBudget,
}: BudgetsTimelineViewProps) {
  const todayIso = todayIsoDate();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  const accountMap = useMemo(() => {
    const map = new Map<string, Account>();
    for (const a of accounts) map.set(a.id, a);
    return map;
  }, [accounts]);

  const groups = useMemo(() => {
    const enriched: EnrichedBudget[] = budgets.map((budget) => {
      const progress = computeBudgetProgress(budget, accounts, entries, todayIso, budgetBehavior);
      return {
        budget,
        progress,
        pace: computeBudgetPace(budget, progress, todayIso),
      };
    });

    const over: EnrichedBudget[] = [];
    const active: EnrichedBudget[] = [];
    const upcoming: EnrichedBudget[] = [];
    const past: EnrichedBudget[] = [];

    for (const item of enriched) {
      const { budget, progress } = item;
      if (budget.status === 'archived' || todayIso > budget.endDate || progress.state === 'ended') {
        past.push(item);
      } else if (progress.state === 'upcoming' || todayIso < budget.startDate) {
        upcoming.push(item);
      } else if (progress.state === 'over' || progress.remaining < -0.004) {
        over.push(item);
      } else {
        active.push(item);
      }
    }

    return { enriched, over, active, upcoming, past };
  }, [budgets, accounts, entries, todayIso, budgetBehavior]);

  const selectedItem = useMemo(
    () => (selectedId ? groups.enriched.find((g) => g.budget.id === selectedId) ?? null : null),
    [groups.enriched, selectedId],
  );

  const handleToggleStatus = async (budget: TimeBudget) => {
    setBusy(true);
    try {
      await onSetStatus(budget.id, budget.status === 'archived' ? 'active' : 'archived');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (budgetId: string) => {
    setBusy(true);
    try {
      await onDeleteBudget(budgetId);
      setConfirmDelete(false);
      setSelectedId(null);
    } finally {
      setBusy(false);
    }
  };

  const renderGroup = (title: string, subtitle: string, items: EnrichedBudget[]) => {
    if (items.length === 0) return null;
    return (
      <section className="space-y-4">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-editorial text-[22px] font-medium tracking-[-0.02em] text-[var(--ll-text)]">
            {title}
          </h2>
          <p className="text-[12px] text-[var(--ll-text-muted)]">
            {subtitle}
          </p>
        </div>

        <div className="border-t border-[var(--ll-border-soft)] divide-y divide-[var(--ll-border-soft)]">
          {items.map(({ budget, progress, pace }) => {
            const isOver = progress.remaining < -0.004;
            const scopeLabel =
              budget.accountId === 'all'
                ? 'All included'
                : accountMap.get(budget.accountId)?.name ?? 'Account';
            const barColor = isOver
              ? 'var(--ll-negative-bar)'
              : progress.pctUsed >= 85
                ? 'var(--ll-warning-bar)'
                : budget.status === 'archived'
                  ? 'var(--ll-text-faint)'
                  : 'var(--ll-accent)';

            return (
              <button
                key={budget.id}
                type="button"
                onClick={() => {
                  setSelectedId(budget.id);
                  setConfirmDelete(false);
                }}
                className="ll-press w-full py-5 text-left space-y-3 hover:opacity-85 transition-opacity cursor-pointer"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-[16px] font-semibold text-[var(--ll-text)] truncate">
                      {budget.name}
                    </p>
                    <p className="text-[12.5px] text-[var(--ll-text-muted)] truncate">
                      {formatDateRangeShort(budget.startDate, budget.endDate)}
                      <span aria-hidden="true"> · </span>
                      <span>{scopeLabel}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{progress.stateLabel}</span>
                    </p>
                  </div>

                  <div className="text-right shrink-0">
                    <p
                      className={`font-mono text-[17px] font-semibold tabular-nums whitespace-nowrap ${
                        !hideTotal && isOver ? 'text-[var(--ll-negative)]' : 'text-[var(--ll-text)]'
                      }`}
                    >
                      {hideTotal
                        ? '••••'
                        : isOver
                          ? `−${formatMoney(Math.abs(progress.remaining), currency)}`
                          : formatMoney(progress.remaining, currency)}
                    </p>
                    <p className="text-[11.5px] text-[var(--ll-text-muted)] mt-0.5">
                      {isOver ? 'over budget' : 'remaining'}
                    </p>
                  </div>
                </div>

                {/* Open timeline bar with pace tick */}
                <div className="space-y-1.5">
                  <div className="relative h-[4px] w-full rounded-full bg-[var(--ll-muted-bg)]">
                    <div
                      className="h-full rounded-full transition-[width] duration-300"
                      style={{
                        width: `${hideTotal ? 0 : Math.min(100, Math.max(0, progress.pctUsed))}%`,
                        backgroundColor: barColor,
                      }}
                    />
                    {pace.elapsedPct > 1 && pace.elapsedPct < 99 && (
                      <span
                        aria-hidden="true"
                        className="absolute -top-1.5 -bottom-1.5 w-[2px] -translate-x-1/2 bg-[var(--ll-text)] rounded-full"
                        style={{ left: `${pace.elapsedPct}%` }}
                      />
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11.5px] tabular-nums text-[var(--ll-text-muted)]">
                    <span>
                      {hideTotal
                        ? '•••• / ••••'
                        : `${formatMoney(progress.spent, currency)} spent of ${formatMoney(budget.amount, currency)}`}
                    </span>
                    <span className="font-sans text-[12px] text-[var(--ll-text-secondary)]">
                      {pace.label}
                      {pace.dailyAllowance > 0 && !hideTotal && budget.status === 'active'
                        ? ` · ${formatMoney(pace.dailyAllowance, currency)}/day safe`
                        : ''}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    );
  };

  return (
    <div className="ll-view max-w-4xl mx-auto px-5 sm:px-8 pt-5 sm:pt-9 pb-12 space-y-10">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="ll-press inline-flex items-center gap-2 text-[13.5px] font-medium text-[var(--ll-text-secondary)] hover:text-[var(--ll-text)] cursor-pointer min-h-[44px]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>

        <button
          type="button"
          onClick={onAddBudget}
          className="ll-press inline-flex items-center gap-1.5 px-5 h-10 rounded-full bg-[var(--ll-accent)] hover:bg-[var(--ll-accent-hover)] text-white text-[13px] font-semibold cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" strokeWidth={2.5} />
          New budget
        </button>
      </div>

      <header className="space-y-2">
        <p className="text-[12.5px] text-[var(--ll-text-muted)]">
          {groups.active.length + groups.over.length} running
          <span aria-hidden="true"> · </span>
          {groups.upcoming.length} upcoming
          <span aria-hidden="true"> · </span>
          {groups.past.length} completed or archived
        </p>
        <h1 className="margin-headline text-[36px] sm:text-[48px] font-medium leading-[1.04] text-[var(--ll-text)]">
          Budgets
        </h1>
        <p className="text-[15px] text-[var(--ll-text-secondary)] max-w-xl">
          Time-bound spending windows measured against calendar pace. The vertical mark shows how far through the period you are.
        </p>
      </header>

      {budgets.length === 0 ? (
        <div className="py-10 border-t border-b border-[var(--ll-border-soft)] space-y-4">
          <p className="font-editorial text-[24px] text-[var(--ll-text)]">No budgets yet</p>
          <p className="text-[14px] text-[var(--ll-text-secondary)] max-w-md">
            Create a weekly, monthly, or trip spending window to monitor your daily safe allowance and pace.
          </p>
          <button
            type="button"
            onClick={onAddBudget}
            className="ll-press inline-flex items-center gap-2 px-5 h-11 rounded-full bg-[var(--ll-accent)] text-white text-[13.5px] font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Create your first budget
          </button>
        </div>
      ) : (
        <div className="space-y-12">
          {renderGroup('Over budget', `${groups.over.length} requiring attention`, groups.over)}
          {renderGroup('Active', `${groups.active.length} in progress`, groups.active)}
          {renderGroup('Upcoming', `${groups.upcoming.length} scheduled`, groups.upcoming)}
          {renderGroup('Completed & archived', `${groups.past.length} historical`, groups.past)}
        </div>
      )}

      {/* Budget Detail Drawer / Modal */}
      {selectedItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="budget-detail-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedId(null);
          }}
          className="ll-backdrop fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 sm:p-4"
        >
          <div className="ll-sheet w-full sm:max-w-lg rounded-t-[28px] sm:rounded-[28px] bg-[var(--ll-surface)] border border-[var(--ll-border-soft)] shadow-2xl overflow-hidden max-h-[88dvh] flex flex-col">
            <div className="px-6 pt-5 pb-4 border-b border-[var(--ll-border-soft)] flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[12px] text-[var(--ll-text-muted)]">
                  {formatDateRangeShort(selectedItem.budget.startDate, selectedItem.budget.endDate)}
                  <span aria-hidden="true"> · </span>
                  {selectedItem.progress.stateLabel}
                </p>
                <h2
                  id="budget-detail-title"
                  className="font-editorial text-[26px] font-medium text-[var(--ll-text)] leading-tight mt-0.5 truncate"
                >
                  {selectedItem.budget.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                aria-label="Close budget details"
                className="ll-press w-10 h-10 rounded-full inline-flex items-center justify-center text-[var(--ll-text-muted)] hover:bg-[var(--ll-surface-alt)] shrink-0 cursor-pointer"
              >
                <X className="w-4.5 h-4.5" />
              </button>
            </div>

            <div className="overflow-y-auto px-6 py-6 space-y-6">
              <div>
                <p className="text-[12px] text-[var(--ll-text-muted)]">
                  {selectedItem.progress.remaining < -0.004 ? 'Exceeded by' : 'Remaining'}
                </p>
                <p
                  className={`margin-num text-[44px] font-medium leading-none mt-1 tabular-nums ${
                    selectedItem.progress.remaining < -0.004
                      ? 'text-[var(--ll-negative)]'
                      : 'text-[var(--ll-text)]'
                  }`}
                >
                  {hideTotal
                    ? '••••••'
                    : formatMoney(Math.abs(selectedItem.progress.remaining), currency)}
                </p>
              </div>

              {/* Pacing visualization */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-[12px] text-[var(--ll-text-muted)]">
                  <span>Spending pace</span>
                  <span className="font-medium text-[var(--ll-text)]">{selectedItem.pace.label}</span>
                </div>
                <div className="relative h-2.5 w-full rounded-full bg-[var(--ll-muted-bg)]">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.min(100, Math.max(0, selectedItem.progress.pctUsed))}%`,
                      backgroundColor:
                        selectedItem.progress.remaining < -0.004
                          ? 'var(--ll-negative-bar)'
                          : selectedItem.progress.pctUsed >= 85
                            ? 'var(--ll-warning-bar)'
                            : 'var(--ll-accent)',
                    }}
                  />
                  {selectedItem.pace.elapsedPct > 0 && selectedItem.pace.elapsedPct < 100 && (
                    <span
                      aria-hidden="true"
                      className="absolute -top-1.5 -bottom-1.5 w-[2px] -translate-x-1/2 bg-[var(--ll-text)] rounded-full"
                      style={{ left: `${selectedItem.pace.elapsedPct}%` }}
                    />
                  )}
                </div>
                <div className="flex items-center justify-between font-mono text-[11.5px] tabular-nums text-[var(--ll-text-muted)]">
                  <span>{Math.round(selectedItem.progress.pctUsed)}% spent</span>
                  <span>{Math.round(selectedItem.pace.elapsedPct)}% elapsed</span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4 py-4 border-t border-b border-[var(--ll-border-soft)] font-mono tabular-nums">
                <div>
                  <p className="font-sans text-[11.5px] text-[var(--ll-text-muted)]">Spent</p>
                  <p className="text-[14px] font-medium text-[var(--ll-text)] mt-0.5">
                    {hideTotal ? '••••' : formatMoney(selectedItem.progress.spent, currency)}
                  </p>
                </div>
                <div>
                  <p className="font-sans text-[11.5px] text-[var(--ll-text-muted)]">Limit</p>
                  <p className="text-[14px] font-medium text-[var(--ll-text)] mt-0.5">
                    {hideTotal ? '••••' : formatMoney(selectedItem.budget.amount, currency)}
                  </p>
                </div>
                <div>
                  <p className="font-sans text-[11.5px] text-[var(--ll-text-muted)]">Daily safe</p>
                  <p className="text-[14px] font-medium text-[var(--ll-text)] mt-0.5">
                    {hideTotal ? '••••' : formatMoney(selectedItem.pace.dailyAllowance, currency)}
                  </p>
                </div>
              </div>

              {/* Action controls */}
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      const b = selectedItem.budget;
                      setSelectedId(null);
                      onForecast(b);
                    }}
                    className="ll-press inline-flex items-center justify-center gap-1.5 h-11 rounded-full bg-[var(--ll-accent)] text-white text-[13px] font-semibold cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                    Forecast
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const b = selectedItem.budget;
                      setSelectedId(null);
                      onEditBudget(b);
                    }}
                    className="ll-press inline-flex items-center justify-center gap-1.5 h-11 rounded-full border border-[var(--ll-border)] text-[var(--ll-text)] text-[13px] font-medium hover:bg-[var(--ll-surface-alt)] cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Edit
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      onDuplicateBudget(selectedItem.budget);
                      setSelectedId(null);
                    }}
                    className="ll-press inline-flex items-center justify-center gap-1.5 h-10 rounded-full bg-[var(--ll-surface-alt)] text-[var(--ll-text)] text-[12.5px] font-medium cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Roll over / copy
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleToggleStatus(selectedItem.budget)}
                    className="ll-press inline-flex items-center justify-center gap-1.5 h-10 rounded-full bg-[var(--ll-surface-alt)] text-[var(--ll-text)] text-[12.5px] font-medium cursor-pointer disabled:opacity-60"
                  >
                    {selectedItem.budget.status === 'archived' ? (
                      <>
                        <RotateCcw className="w-3.5 h-3.5" />
                        Restore
                      </>
                    ) : (
                      <>
                        <Archive className="w-3.5 h-3.5" />
                        Archive
                      </>
                    )}
                  </button>
                </div>

                {!confirmDelete ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="w-full h-10 rounded-full text-[12.5px] font-medium text-[var(--ll-negative)] hover:bg-[var(--ll-negative-soft)] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete budget
                  </button>
                ) : (
                  <div className="pt-2 border-t border-[var(--ll-border-soft)] flex items-center justify-between gap-3">
                    <span className="text-[12.5px] text-[var(--ll-negative)] font-medium">
                      Permanently delete?
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="px-3.5 h-9 rounded-full bg-[var(--ll-surface-alt)] text-[12px] font-medium text-[var(--ll-text)] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDelete(selectedItem.budget.id)}
                        className="px-3.5 h-9 rounded-full bg-[var(--ll-negative-bar)] text-white text-[12px] font-semibold cursor-pointer disabled:opacity-60"
                      >
                        {busy ? 'Deleting...' : 'Delete'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});

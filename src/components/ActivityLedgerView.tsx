import { memo, useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Download,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type { Account, CurrencyCode, EntryKind, LedgerEntry } from '../types/budget';
import { formatMoney, formatShortDate, roundMoney, todayIsoDate } from '../lib/format';
import {
  exportEntriesToCsv,
  getRangeStartIso,
  isTransferEntry,
  type CashflowRange,
} from '../lib/financeInsights';
import { shiftIsoDate } from '../lib/quickLog';

interface ActivityLedgerViewProps {
  accounts: Account[];
  entries: LedgerEntry[];
  currency: CurrencyCode;
  selectedAccountId: string | 'all';
  hideTotal?: boolean;
  onSelectAccount: (id: string | 'all') => void;
  onEditEntry: (entry: LedgerEntry) => void;
  onDeleteEntry: (entry: LedgerEntry) => Promise<void>;
  onOpenBudgets: () => void;
}

const PAGE_SIZE = 80;

function formatDayHeading(isoDate: string, todayIso: string, yesterdayIso: string): string {
  if (isoDate === todayIso) return 'Today';
  if (isoDate === yesterdayIso) return 'Yesterday';
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  if (Number.isNaN(dt.getTime())) return formatShortDate(isoDate);
  const sameYear = dt.getFullYear() === Number(todayIso.slice(0, 4));
  return dt.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}

export const ActivityLedgerView = memo(function ActivityLedgerView({
  accounts,
  entries,
  currency,
  selectedAccountId,
  hideTotal = false,
  onSelectAccount,
  onEditEntry,
  onDeleteEntry,
  onOpenBudgets,
}: ActivityLedgerViewProps) {
  const todayIso = todayIsoDate();
  const yesterdayIso = useMemo(() => shiftIsoDate(todayIso, -1), [todayIso]);

  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [rangeFilter, setRangeFilter] = useState<CashflowRange>('all');
  const [kindFilter, setKindFilter] = useState<'all' | EntryKind | 'transfer'>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [showFilters, setShowFilters] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [selectedAccountId, rangeFilter, kindFilter, categoryFilter, deferredSearch]);

  const accountMap = useMemo(() => {
    const map = new Map<string, Account>();
    for (const a of accounts) map.set(a.id, a);
    return map;
  }, [accounts]);

  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    for (const e of entries) {
      if (selectedAccountId !== 'all' && e.accountId !== selectedAccountId) continue;
      if (e.category) set.add(e.category);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [entries, selectedAccountId]);

  const monthPrefix = todayIso.slice(0, 7);
  const monthSummary = useMemo(() => {
    let spent = 0;
    let income = 0;
    for (const e of entries) {
      if (!e.entryDate.startsWith(monthPrefix)) continue;
      if (selectedAccountId !== 'all' && e.accountId !== selectedAccountId) continue;
      if (isTransferEntry(e)) continue;
      if (e.kind === 'purchase') spent += Math.abs(e.amount);
      else if (e.kind === 'income') income += Math.abs(e.amount);
    }
    return {
      spent: roundMoney(spent),
      income: roundMoney(income),
      net: roundMoney(income - spent),
    };
  }, [entries, monthPrefix, selectedAccountId]);

  const filtered = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    const startIso = getRangeStartIso(rangeFilter, todayIso);

    return entries.filter((e) => {
      if (selectedAccountId !== 'all' && e.accountId !== selectedAccountId) return false;
      if (startIso && e.entryDate < startIso) return false;
      const transfer = isTransferEntry(e);
      if (kindFilter === 'transfer' && !transfer) return false;
      if (kindFilter !== 'all' && kindFilter !== 'transfer') {
        if (transfer || e.kind !== kindFilter) return false;
      }
      if (categoryFilter !== 'all' && e.category !== categoryFilter) return false;
      if (q) {
        const accName = accountMap.get(e.accountId)?.name ?? '';
        const haystack = `${e.note} ${e.category} ${accName} ${e.entryDate}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [entries, selectedAccountId, rangeFilter, kindFilter, categoryFilter, deferredSearch, todayIso, accountMap]);

  const visibleEntries = useMemo(() => filtered.slice(0, visibleCount), [filtered, visibleCount]);

  const groupedByDate = useMemo(() => {
    const map = new Map<string, { items: LedgerEntry[]; net: number }>();
    for (const e of visibleEntries) {
      const bucket = map.get(e.entryDate);
      if (bucket) {
        bucket.items.push(e);
        if (!isTransferEntry(e)) bucket.net = roundMoney(bucket.net + e.amount);
      } else {
        map.set(e.entryDate, {
          items: [e],
          net: isTransferEntry(e) ? 0 : roundMoney(e.amount),
        });
      }
    }
    return Array.from(map.entries()).map(([isoDate, data]) => ({
      isoDate,
      label: formatDayHeading(isoDate, todayIso, yesterdayIso),
      items: data.items,
      net: data.net,
    }));
  }, [visibleEntries, todayIso, yesterdayIso]);

  const activeFilterCount =
    (rangeFilter !== 'all' ? 1 : 0) +
    (kindFilter !== 'all' ? 1 : 0) +
    (categoryFilter !== 'all' ? 1 : 0) +
    (selectedAccountId !== 'all' ? 1 : 0);

  const handleConfirmDelete = async (entry: LedgerEntry) => {
    setDeletingId(entry.id);
    try {
      await onDeleteEntry(entry);
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  };

  const monthLabel = useMemo(
    () => new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
    [],
  );

  return (
    <div className="ll-view max-w-4xl mx-auto px-5 sm:px-8 pt-6 sm:pt-10 pb-12 space-y-8">
      {/* Editorial Statement Header */}
      <header className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-[12.5px] text-[var(--ll-text-muted)]">
              {monthLabel}
              <span aria-hidden="true"> · </span>
              {filtered.length} {filtered.length === 1 ? 'entry' : 'entries'}
            </p>
            <h1 className="margin-headline text-[36px] sm:text-[48px] font-medium leading-[1.04] text-[var(--ll-text)]">
              Activity
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenBudgets}
              className="ll-press px-4 h-9.5 rounded-full border border-[var(--ll-border)] text-[12.5px] font-medium text-[var(--ll-text)] hover:bg-[var(--ll-surface-alt)] cursor-pointer whitespace-nowrap"
            >
              Budgets
            </button>
            <button
              type="button"
              disabled={filtered.length === 0}
              onClick={() => exportEntriesToCsv(filtered, accounts, currency, 'activity')}
              className="ll-press inline-flex items-center gap-1.5 px-4 h-9.5 rounded-full bg-[var(--ll-surface-alt)] text-[12.5px] font-medium text-[var(--ll-text)] hover:opacity-85 disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>
        </div>

        {/* Monthly Spending & Cashflow Summary Inline */}
        <div className="grid grid-cols-3 gap-4 py-4 border-t border-b border-[var(--ll-border-soft)]">
          <div>
            <p className="text-[12px] text-[var(--ll-text-muted)]">Spent this month</p>
            <p className="margin-num text-[24px] sm:text-[28px] font-medium text-[var(--ll-text)] tabular-nums mt-0.5 truncate">
              {hideTotal ? '••••' : formatMoney(monthSummary.spent, currency)}
            </p>
          </div>
          <div>
            <p className="text-[12px] text-[var(--ll-text-muted)]">Income</p>
            <p className="margin-num text-[24px] sm:text-[28px] font-medium text-[var(--ll-positive)] tabular-nums mt-0.5 truncate">
              {hideTotal ? '••••' : formatMoney(monthSummary.income, currency, { signed: true })}
            </p>
          </div>
          <div>
            <p className="text-[12px] text-[var(--ll-text-muted)]">Net</p>
            <p
              className={`margin-num text-[24px] sm:text-[28px] font-medium tabular-nums mt-0.5 truncate ${
                hideTotal
                  ? 'text-[var(--ll-text)]'
                  : monthSummary.net > 0.004
                    ? 'text-[var(--ll-positive)]'
                    : monthSummary.net < -0.004
                      ? 'text-[var(--ll-negative)]'
                      : 'text-[var(--ll-text)]'
              }`}
            >
              {hideTotal ? '••••' : formatMoney(monthSummary.net, currency, { signed: true })}
            </p>
          </div>
        </div>

        {/* Compact Search + Filter Bar */}
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-[var(--ll-text-faint)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search merchant, category, account..."
                aria-label="Search transactions"
                className="w-full h-11 pl-10 pr-9 rounded-full bg-[var(--ll-surface)] border border-[var(--ll-border-soft)] text-[14px] text-[var(--ll-text)] placeholder:text-[var(--ll-text-faint)] focus:outline-none focus:border-[var(--ll-accent)]"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                  className="w-8 h-8 rounded-full inline-flex items-center justify-center absolute right-1.5 top-1/2 -translate-y-1/2 text-[var(--ll-text-muted)] hover:text-[var(--ll-text)] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowFilters((p) => !p)}
              aria-expanded={showFilters}
              className={`ll-press inline-flex items-center gap-1.5 px-4 h-11 rounded-full border text-[13px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                showFilters || activeFilterCount > 0
                  ? 'border-[var(--ll-accent)] bg-[var(--ll-accent-soft)] text-[var(--ll-accent-text)]'
                  : 'border-[var(--ll-border)] bg-transparent text-[var(--ll-text-secondary)] hover:bg-[var(--ll-surface-alt)]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Filter</span>
              {activeFilterCount > 0 && (
                <span className="font-mono text-[11px] tabular-nums">({activeFilterCount})</span>
              )}
            </button>
          </div>

          {showFilters && (
            <div className="pt-2 pb-3 border-b border-[var(--ll-border-soft)] space-y-3">
              {/* Type filter */}
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ['all', 'All types'],
                    ['purchase', 'Purchases'],
                    ['income', 'Income'],
                    ['transfer', 'Transfers'],
                    ['adjustment', 'Adjustments'],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setKindFilter(val)}
                    className={`px-3 h-8 rounded-full text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      kindFilter === val
                        ? 'bg-[var(--ll-text)] text-[var(--ll-bg)]'
                        : 'bg-[var(--ll-surface-alt)] text-[var(--ll-text-secondary)] hover:text-[var(--ll-text)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Date range + selects */}
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filter by date range"
                  value={rangeFilter}
                  onChange={(e) => setRangeFilter(e.target.value as CashflowRange)}
                  className="h-9 px-3 rounded-full bg-[var(--ll-surface)] border border-[var(--ll-border)] text-[12.5px] text-[var(--ll-text)] cursor-pointer"
                >
                  <option value="all">All time</option>
                  <option value="7d">Last 7 days</option>
                  <option value="month">This month</option>
                  <option value="30d">Last 30 days</option>
                  <option value="90d">Last 90 days</option>
                </select>

                <select
                  aria-label="Filter by account"
                  value={selectedAccountId}
                  onChange={(e) => onSelectAccount(e.target.value)}
                  className="h-9 px-3 rounded-full bg-[var(--ll-surface)] border border-[var(--ll-border)] text-[12.5px] text-[var(--ll-text)] cursor-pointer max-w-[180px]"
                >
                  <option value="all">All accounts</option>
                  {accounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))}
                </select>

                {availableCategories.length > 0 && (
                  <select
                    aria-label="Filter by category"
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    className="h-9 px-3 rounded-full bg-[var(--ll-surface)] border border-[var(--ll-border)] text-[12.5px] text-[var(--ll-text)] cursor-pointer max-w-[170px]"
                  >
                    <option value="all">All categories</option>
                    {availableCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                )}

                {activeFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setRangeFilter('all');
                      setKindFilter('all');
                      setCategoryFilter('all');
                      onSelectAccount('all');
                    }}
                    className="px-2.5 h-9 text-[12px] font-medium text-[var(--ll-accent-text)] hover:underline cursor-pointer"
                  >
                    Clear all
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Open Hairline-Divided Chronological Ledger */}
      {groupedByDate.length === 0 ? (
        <div className="py-12 border-t border-[var(--ll-border-soft)] text-center space-y-1.5">
          <p className="font-editorial text-[22px] text-[var(--ll-text)]">No matching entries</p>
          <p className="text-[13.5px] text-[var(--ll-text-muted)]">
            Try adjusting your search or filter settings.
          </p>
        </div>
      ) : (
        <div className="space-y-8">
          {groupedByDate.map((group) => (
            <section key={group.isoDate} className="space-y-1">
              <div className="flex items-baseline justify-between gap-3 pb-2 border-b border-[var(--ll-border)]">
                <h2 className="text-[13px] font-semibold text-[var(--ll-text)]">
                  {group.label}
                </h2>
                <span
                  className={`font-mono text-[12px] tabular-nums ${
                    hideTotal
                      ? 'text-[var(--ll-text-muted)]'
                      : group.net > 0.004
                        ? 'text-[var(--ll-positive)]'
                        : group.net < -0.004
                          ? 'text-[var(--ll-text-secondary)]'
                          : 'text-[var(--ll-text-faint)]'
                  }`}
                >
                  {hideTotal ? '•••' : formatMoney(group.net, currency, { signed: true })}
                </span>
              </div>

              <div className="divide-y divide-[var(--ll-border-soft)]">
                {group.items.map((entry) => {
                  const acc = accountMap.get(entry.accountId);
                  const transfer = isTransferEntry(entry);
                  const isAdjustment = entry.kind === 'adjustment';
                  const isPositive = entry.amount > 0;
                  const confirming = confirmDeleteId === entry.id;

                  return (
                    <div key={entry.id} className="ll-row-cv py-3.5 flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => onEditEntry(entry)}
                        className="ll-press flex-1 min-w-0 flex items-center gap-3.5 text-left cursor-pointer hover:opacity-80 transition-opacity"
                      >
                        <span
                          className={`w-8 h-8 rounded-full inline-flex items-center justify-center shrink-0 ${
                            transfer || isAdjustment
                              ? 'bg-[var(--ll-surface-alt)] text-[var(--ll-text-secondary)]'
                              : isPositive
                                ? 'bg-[var(--ll-positive-soft)] text-[var(--ll-positive)]'
                                : 'bg-[var(--ll-accent-soft)] text-[var(--ll-accent)]'
                          }`}
                          aria-hidden="true"
                        >
                          {transfer ? (
                            <ArrowLeftRight className="w-3.5 h-3.5" />
                          ) : isAdjustment ? (
                            <RefreshCw className="w-3.5 h-3.5" />
                          ) : isPositive ? (
                            <ArrowDownLeft className="w-4 h-4" />
                          ) : (
                            <ArrowUpRight className="w-4 h-4" />
                          )}
                        </span>

                        <div className="min-w-0 flex-1">
                          <p className="text-[14.5px] font-medium text-[var(--ll-text)] truncate">
                            {entry.note.trim() || entry.category}
                          </p>
                          <p className="text-[12px] text-[var(--ll-text-muted)] truncate mt-0.5">
                            <span>{entry.category}</span>
                            <span aria-hidden="true"> · </span>
                            <span>{acc?.name ?? 'Removed account'}</span>
                          </p>
                        </div>
                      </button>

                      {confirming ? (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2.5 h-8 rounded-full bg-[var(--ll-surface-alt)] text-[11.5px] font-medium text-[var(--ll-text)] cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={deletingId === entry.id}
                            onClick={() => void handleConfirmDelete(entry)}
                            className="px-2.5 h-8 rounded-full bg-[var(--ll-negative-bar)] text-white text-[11.5px] font-semibold cursor-pointer disabled:opacity-60"
                          >
                            {deletingId === entry.id ? '...' : 'Delete'}
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 shrink-0">
                          <p
                            className={`font-mono text-[14.5px] font-medium tabular-nums whitespace-nowrap ${
                              transfer
                                ? 'text-[var(--ll-text-secondary)]'
                                : isPositive
                                  ? 'text-[var(--ll-positive)]'
                                  : 'text-[var(--ll-text)]'
                            }`}
                          >
                            {hideTotal ? '••••' : formatMoney(entry.amount, currency, { signed: true })}
                          </p>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(entry.id)}
                            aria-label={`Delete ${entry.note.trim() || entry.category}`}
                            className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[var(--ll-text-faint)] hover:text-[var(--ll-negative)] hover:bg-[var(--ll-negative-soft)] transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}

          {filtered.length > visibleEntries.length && (
            <div className="pt-2 text-center">
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                className="ll-press px-6 h-10 rounded-full border border-[var(--ll-border)] text-[13px] font-medium text-[var(--ll-text)] hover:bg-[var(--ll-surface-alt)] cursor-pointer"
              >
                Show more ({filtered.length - visibleEntries.length} remaining)
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
});

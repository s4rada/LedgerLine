import { memo, useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  ChevronRight,
  Download,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  ENTRY_KIND_LABELS,
  type Account,
  type CurrencyCode,
  type EntryKind,
  type LedgerEntry,
} from '../types/budget';
import { formatMoney, formatShortDate, roundMoney, todayIsoDate } from '../lib/format';
import {
  exportEntriesToCsv,
  getRangeStartIso,
  isTransferEntry,
  type CashflowRange,
} from '../lib/financeInsights';
import { shiftIsoDate } from '../lib/quickLog';

interface LedgerTableProps {
  accounts: Account[];
  entries: LedgerEntry[];
  currency: CurrencyCode;
  selectedAccountId: string | 'all';
  onEditEntry?: (entry: LedgerEntry) => void;
  onDeleteEntry: (entry: LedgerEntry) => Promise<void>;
  onClearAccountFilter?: () => void;
  maxEntries?: number;
  onViewAll?: () => void;
}

type SortOrder = 'newest' | 'oldest' | 'largest' | 'smallest';

const PAGE_SIZE = 60;

function formatGroupDateLabel(isoDate: string, todayIso: string, yesterdayIso: string): string {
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

export const LedgerTable = memo(function LedgerTable({
  accounts,
  entries,
  currency,
  selectedAccountId,
  onEditEntry,
  onDeleteEntry,
  onClearAccountFilter,
  maxEntries,
  onViewAll,
}: LedgerTableProps) {
  const isCompact = typeof maxEntries === 'number' && maxEntries > 0;
  const [kindFilter, setKindFilter] = useState<'all' | EntryKind | 'transfer'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [rangeFilter, setRangeFilter] = useState<CashflowRange>('all');
  const [sortOrder, setSortOrder] = useState<SortOrder>('newest');
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [visibleCount, setVisibleCount] = useState(isCompact ? maxEntries : PAGE_SIZE);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const todayIso = todayIsoDate();
  const yesterdayIso = useMemo(() => shiftIsoDate(todayIso, -1), [todayIso]);

  useEffect(() => {
    setVisibleCount(isCompact ? maxEntries : PAGE_SIZE);
  }, [
    selectedAccountId,
    kindFilter,
    categoryFilter,
    rangeFilter,
    sortOrder,
    deferredSearch,
    isCompact,
    maxEntries,
  ]);

  const accountMap = useMemo(() => {
    const map = new Map<string, Account>();
    for (const a of accounts) map.set(a.id, a);
    return map;
  }, [accounts]);

  const availableCategories = useMemo(() => {
    if (isCompact) return [];
    const set = new Set<string>();
    for (const e of entries) {
      if (selectedAccountId !== 'all' && e.accountId !== selectedAccountId) continue;
      if (e.category) set.add(e.category);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [entries, selectedAccountId, isCompact]);

  const filtered = useMemo(() => {
    const q = isCompact ? '' : deferredSearch.trim().toLowerCase();
    const startIso = isCompact ? null : getRangeStartIso(rangeFilter, todayIso);

    const out = entries.filter((e) => {
      if (selectedAccountId !== 'all' && e.accountId !== selectedAccountId) return false;
      if (!isCompact) {
        if (startIso && e.entryDate < startIso) return false;
        if (kindFilter === 'transfer') {
          if (!isTransferEntry(e)) return false;
        } else if (kindFilter !== 'all' && e.kind !== kindFilter) {
          return false;
        }
        if (categoryFilter !== 'all' && e.category !== categoryFilter) return false;
      }
      if (q) {
        if (e.note.toLowerCase().includes(q)) return true;
        if (e.category.toLowerCase().includes(q)) return true;
        const accName = accountMap.get(e.accountId)?.name;
        if (accName && accName.toLowerCase().includes(q)) return true;
        return ENTRY_KIND_LABELS[e.kind].toLowerCase().includes(q);
      }
      return true;
    });

    if (!isCompact && sortOrder !== 'newest') {
      return out.slice().sort((a, b) => {
        if (sortOrder === 'oldest') {
          const cmp = a.entryDate.localeCompare(b.entryDate);
          if (cmp !== 0) return cmp;
          return (a.createdAt?.toMillis?.() ?? 0) - (b.createdAt?.toMillis?.() ?? 0);
        }
        if (sortOrder === 'largest') {
          return Math.abs(b.amount) - Math.abs(a.amount);
        }
        return Math.abs(a.amount) - Math.abs(b.amount);
      });
    }

    return out;
  }, [
    entries,
    selectedAccountId,
    kindFilter,
    categoryFilter,
    rangeFilter,
    sortOrder,
    deferredSearch,
    accountMap,
    isCompact,
    todayIso,
  ]);

  const filteredSummary = useMemo(() => {
    if (isCompact) return { spent: 0, income: 0, net: 0 };
    let spent = 0;
    let income = 0;
    for (const e of filtered) {
      if (isTransferEntry(e)) continue;
      if (e.kind === 'purchase') spent += Math.abs(e.amount);
      else if (e.kind === 'income') income += Math.abs(e.amount);
    }
    return {
      spent: roundMoney(spent),
      income: roundMoney(income),
      net: roundMoney(income - spent),
    };
  }, [filtered, isCompact]);

  const hasActiveFilters =
    !isCompact &&
    (kindFilter !== 'all' ||
      categoryFilter !== 'all' ||
      rangeFilter !== 'all' ||
      sortOrder !== 'newest' ||
      search.trim().length > 0);

  const resetFilters = () => {
    setKindFilter('all');
    setCategoryFilter('all');
    setRangeFilter('all');
    setSortOrder('newest');
    setSearch('');
  };

  const cap = isCompact ? maxEntries : visibleCount;
  const visibleEntries = useMemo(
    () => (filtered.length > cap ? filtered.slice(0, cap) : filtered),
    [filtered, cap],
  );
  const remainingCount = filtered.length - visibleEntries.length;

  const groupedByDate = useMemo(() => {
    if (isCompact || sortOrder === 'largest' || sortOrder === 'smallest') {
      return null;
    }
    const groups: Array<{ isoDate: string; entries: LedgerEntry[]; dayNet: number }> = [];
    for (const entry of visibleEntries) {
      const last = groups[groups.length - 1];
      const netDelta = isTransferEntry(entry) ? 0 : entry.amount;
      if (last && last.isoDate === entry.entryDate) {
        last.entries.push(entry);
        last.dayNet = roundMoney(last.dayNet + netDelta);
      } else {
        groups.push({ isoDate: entry.entryDate, entries: [entry], dayNet: roundMoney(netDelta) });
      }
    }
    return groups;
  }, [visibleEntries, isCompact, sortOrder]);

  const handleConfirmDelete = async (entry: LedgerEntry) => {
    setDeletingId(entry.id);
    try {
      await onDeleteEntry(entry);
      setConfirmId(null);
    } finally {
      setDeletingId(null);
    }
  };

  const renderKindIcon = (entry: LedgerEntry) => {
    if (isTransferEntry(entry)) {
      return (
        <span
          className="w-9 h-9 rounded-full bg-slate-100 text-slate-700 inline-flex items-center justify-center shrink-0"
          aria-hidden="true"
        >
          <ArrowLeftRight className="w-4 h-4" />
        </span>
      );
    }
    if (entry.kind === 'adjustment') {
      return (
        <span
          className="w-9 h-9 rounded-full bg-slate-100 text-slate-600 inline-flex items-center justify-center shrink-0"
          aria-hidden="true"
        >
          <RefreshCw className="w-4 h-4" />
        </span>
      );
    }
    if (entry.amount > 0) {
      return (
        <span
          className="w-9 h-9 rounded-full bg-emerald-50 text-emerald-700 inline-flex items-center justify-center shrink-0"
          aria-hidden="true"
        >
          <ArrowDownLeft className="w-4 h-4" />
        </span>
      );
    }
    return (
      <span
        className="w-9 h-9 rounded-full bg-[#FFF2EB] text-[#C2410C] inline-flex items-center justify-center shrink-0"
        aria-hidden="true"
      >
        <ArrowUpRight className="w-4 h-4" />
      </span>
    );
  };

  const renderFullRow = (entry: LedgerEntry) => {
    const acc = accountMap.get(entry.accountId);
    const positive = entry.amount > 0;
    const isTransfer = isTransferEntry(entry);

    return (
      <div
        key={entry.id}
        className="ll-row-cv px-3.5 py-3 flex items-center justify-between gap-2.5 hover:bg-slate-50/70 transition-colors"
      >
        {onEditEntry ? (
          <button
            type="button"
            onClick={() => onEditEntry(entry)}
            className="flex-1 min-w-0 flex items-center justify-between gap-3 text-left cursor-pointer group"
            aria-label={`Edit ${entry.note || entry.category}`}
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              {renderKindIcon(entry)}
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-medium text-slate-900 group-hover:text-[#FF5500] transition-colors truncate leading-snug">
                  {entry.note || entry.category}
                </p>
                <p className="text-xs text-slate-500 truncate mt-0.5">
                  <span className="font-mono tabular-nums">{formatShortDate(entry.entryDate)}</span>
                  <span aria-hidden="true"> · </span>
                  <span>{acc?.name ?? 'Removed'}</span>
                  <span aria-hidden="true"> · </span>
                  <span>{entry.category}</span>
                </p>
              </div>
            </div>

            <div className="text-right shrink-0">
              <p
                className={`font-mono text-[14px] font-semibold tabular-nums whitespace-nowrap ${
                  isTransfer
                    ? 'text-slate-600'
                    : positive
                      ? 'text-emerald-700'
                      : 'text-slate-900'
                }`}
              >
                {formatMoney(entry.amount, currency, { signed: true })}
              </p>
              <p className="font-mono text-[11px] text-slate-400 tabular-nums whitespace-nowrap">
                Bal{' '}
                {formatMoney(entry.resultingBalance, currency, {
                  compact: Math.abs(entry.resultingBalance) >= 10000,
                })}
              </p>
            </div>
          </button>
        ) : (
          <div className="flex-1 min-w-0 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              {renderKindIcon(entry)}
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-medium text-slate-900 truncate leading-snug">
                  {entry.note || entry.category}
                </p>
                <p className="text-xs text-slate-500 truncate mt-0.5">
                  <span className="font-mono tabular-nums">{formatShortDate(entry.entryDate)}</span>
                  <span aria-hidden="true"> · </span>
                  <span>{acc?.name ?? 'Removed'}</span>
                  <span aria-hidden="true"> · </span>
                  <span>{entry.category}</span>
                </p>
              </div>
            </div>

            <div className="text-right shrink-0">
              <p
                className={`font-mono text-[14px] font-semibold tabular-nums whitespace-nowrap ${
                  isTransfer
                    ? 'text-slate-600'
                    : positive
                      ? 'text-emerald-700'
                      : 'text-slate-900'
                }`}
              >
                {formatMoney(entry.amount, currency, { signed: true })}
              </p>
              <p className="font-mono text-[11px] text-slate-400 tabular-nums whitespace-nowrap">
                Bal{' '}
                {formatMoney(entry.resultingBalance, currency, {
                  compact: Math.abs(entry.resultingBalance) >= 10000,
                })}
              </p>
            </div>
          </div>
        )}

        <div className="flex items-center gap-0.5 shrink-0">
          {confirmId === entry.id ? (
            <div className="inline-flex items-center gap-1 shrink-0">
              <button
                type="button"
                disabled={deletingId === entry.id}
                onClick={() => handleConfirmDelete(entry)}
                className="px-2.5 h-8 text-xs font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-60 cursor-pointer"
              >
                {deletingId === entry.id ? '...' : 'Revert'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmId(null)}
                className="px-2 h-8 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                No
              </button>
            </div>
          ) : (
            <>
              {onEditEntry && (
                <button
                  type="button"
                  onClick={() => onEditEntry(entry)}
                  aria-label={`Edit ${entry.note || entry.category}`}
                  title="Edit entry"
                  className="w-9 h-9 inline-flex items-center justify-center text-slate-400 hover:text-[#FF5500] hover:bg-[#FFF2EB] rounded-lg transition-colors cursor-pointer shrink-0"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setConfirmId(entry.id)}
                aria-label="Delete entry and revert balance"
                title="Delete entry and revert balance"
                className="w-9 h-9 inline-flex items-center justify-center text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors cursor-pointer shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </div>
    );
  };

  return (
    <section
      onContextMenu={isCompact ? (e) => e.preventDefault() : undefined}
      className={
        isCompact
          ? 'space-y-2 select-none [-webkit-user-select:none] [-webkit-touch-callout:none] [-webkit-tap-highlight-color:transparent]'
          : 'space-y-2.5'
      }
    >
      {/* Section Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div className="flex items-baseline gap-2.5 min-w-0">
          <h2 className="font-editorial text-[20px] font-semibold text-slate-900 tracking-[-0.02em]">Activity</h2>
          {selectedAccountId !== 'all' && (
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 min-w-0">
              <span className="truncate font-medium text-slate-600">
                {accountMap.get(selectedAccountId)?.name ?? 'Filtered'}
              </span>
              {onClearAccountFilter && (
                <button
                  type="button"
                  onClick={onClearAccountFilter}
                  className="text-[#C2410C] font-semibold hover:underline shrink-0 cursor-pointer"
                >
                  Clear
                </button>
              )}
            </span>
          )}
        </div>

        {isCompact && onViewAll && filtered.length > 0 ? (
          <button
            type="button"
            onClick={onViewAll}
            className="text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors tabular-nums cursor-pointer select-none outline-none focus:outline-none focus-visible:outline-none [-webkit-touch-callout:none] [-webkit-tap-highlight-color:transparent]"
          >
            {remainingCount > 0
              ? `See all (${filtered.length})`
              : `${filtered.length} ${filtered.length === 1 ? 'entry' : 'entries'}`}
          </button>
        ) : (
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs text-slate-500 tabular-nums font-mono">
              {selectedAccountId !== 'all' && filtered.length !== entries.length
                ? `${filtered.length} of ${entries.length}`
                : `${filtered.length} ${filtered.length === 1 ? 'entry' : 'entries'}`}
            </span>
            {!isCompact && filtered.length > 0 && (
              <button
                type="button"
                onClick={() => exportEntriesToCsv(filtered, accounts, currency, 'activity')}
                className="inline-flex items-center gap-1 px-2.5 h-8 text-xs font-medium text-slate-700 bg-white border border-slate-200/80 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
                title="Export filtered entries as CSV"
              >
                <Download className="w-3.5 h-3.5" />
                CSV
              </button>
            )}
          </div>
        )}
      </div>

      {/* iOS Inset-Grouped List Card */}
      <div className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden">
        {!isCompact && (
          <div className="px-3.5 py-3 border-b border-slate-100 space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search notes, categories, accounts..."
                  className="w-full pl-8.5 pr-8 h-9 text-xs bg-slate-50 border border-slate-200/80 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FF5500]/20 focus:border-[#FF5500]"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-full cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-5 gap-0.5 p-1 bg-slate-100 rounded-xl shrink-0 sm:flex">
                {(
                  [
                    ['all', 'All'],
                    ['purchase', 'Spent'],
                    ['income', 'In'],
                    ['transfer', 'Transfer'],
                    ['adjustment', 'Set'],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setKindFilter(val)}
                    className={`px-2.5 h-7.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                      kindFilter === val
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  aria-label="Filter by date range"
                  value={rangeFilter}
                  onChange={(e) => setRangeFilter(e.target.value as CashflowRange)}
                  className="px-2.5 h-8 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200/80 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF5500]/20 focus:border-[#FF5500]"
                >
                  <option value="all">All time</option>
                  <option value="7d">Last 7 days</option>
                  <option value="month">This month</option>
                  <option value="30d">Last 30 days</option>
                  <option value="90d">Last 90 days</option>
                </select>

                <select
                  aria-label="Filter by category"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="px-2.5 h-8 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200/80 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF5500]/20 focus:border-[#FF5500] max-w-[160px]"
                >
                  <option value="all">All categories</option>
                  {availableCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Sort entries"
                  value={sortOrder}
                  onChange={(e) => setSortOrder(e.target.value as SortOrder)}
                  className="px-2.5 h-8 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200/80 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF5500]/20 focus:border-[#FF5500]"
                >
                  <option value="newest">Newest</option>
                  <option value="oldest">Oldest</option>
                  <option value="largest">Largest</option>
                  <option value="smallest">Smallest</option>
                </select>

                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="px-2 h-8 text-xs font-semibold text-[#C2410C] hover:underline cursor-pointer whitespace-nowrap"
                  >
                    Reset
                  </button>
                )}
              </div>

              {filtered.length > 0 && (
                <div className="flex items-center gap-2.5 text-[11px] font-mono tabular-nums">
                  {filteredSummary.spent > 0 && (
                    <span className="text-red-700">
                      −{formatMoney(filteredSummary.spent, currency, { compact: filteredSummary.spent >= 100000 })}
                    </span>
                  )}
                  {filteredSummary.income > 0 && (
                    <span className="text-emerald-700">
                      +{formatMoney(filteredSummary.income, currency, { compact: filteredSummary.income >= 100000 })}
                    </span>
                  )}
                  <span
                    className={`font-semibold ${
                      filteredSummary.net > 0.004
                        ? 'text-emerald-700'
                        : filteredSummary.net < -0.004
                          ? 'text-red-700'
                          : 'text-slate-500'
                    }`}
                  >
                    Net {formatMoney(filteredSummary.net, currency, { signed: true, compact: Math.abs(filteredSummary.net) >= 100000 })}
                  </span>
                </div>
              )}
            </div>
          </div>
        )}

        {filtered.length === 0 ? (
          <div className={`px-4 text-center ${isCompact ? 'py-7' : 'py-10'}`}>
            <p className="text-[13px] font-medium text-slate-800">
              {selectedAccountId !== 'all' && entries.length > 0
                ? `No entries for ${accountMap.get(selectedAccountId)?.name ?? 'this account'}`
                : 'No activity yet'}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {entries.length === 0
                ? 'Tap + to log your first expense or income.'
                : hasActiveFilters
                  ? 'Try clearing your search or changing the filters.'
                  : `${entries.length} ${entries.length === 1 ? 'entry exists' : 'entries exist'} in other accounts.`}
            </p>
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={resetFilters}
                className="mt-3 inline-flex items-center px-3.5 h-9 text-xs font-semibold text-[#C2410C] bg-[#FFF2EB] rounded-full hover:bg-[#FFE6D8] cursor-pointer"
              >
                Reset filters
              </button>
            ) : (
              selectedAccountId !== 'all' &&
              entries.length > 0 &&
              onClearAccountFilter && (
                <button
                  type="button"
                  onClick={onClearAccountFilter}
                  className="mt-3 inline-flex items-center px-3.5 h-9 text-xs font-semibold text-[#C2410C] bg-[#FFF2EB] rounded-full hover:bg-[#FFE6D8] cursor-pointer"
                >
                  Show all {entries.length} {entries.length === 1 ? 'entry' : 'entries'}
                </button>
              )
            )}
          </div>
        ) : isCompact ? (
          <div className="divide-y divide-slate-100">
            {visibleEntries.map((entry) => {
              const acc = accountMap.get(entry.accountId);
              const positive = entry.amount > 0;
              const isTransfer = isTransferEntry(entry);

              const rowContent = (
                <>
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {renderKindIcon(entry)}
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-medium text-slate-900 truncate leading-snug">
                        {entry.note || entry.category}
                      </p>
                      <p className="text-xs text-slate-500 truncate mt-0.5">
                        {formatShortDate(entry.entryDate)}
                        <span aria-hidden="true"> · </span>
                        {acc?.name ?? 'Removed'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <div className="text-right">
                      <p
                        className={`font-mono text-[14px] font-semibold tabular-nums whitespace-nowrap ${
                          isTransfer
                            ? 'text-slate-600'
                            : positive
                              ? 'text-emerald-700'
                              : 'text-slate-900'
                        }`}
                      >
                        {formatMoney(entry.amount, currency, { signed: true })}
                      </p>
                      <p className="font-mono text-[11px] text-slate-400 tabular-nums whitespace-nowrap">
                        {formatMoney(entry.resultingBalance, currency, {
                          compact: Math.abs(entry.resultingBalance) >= 10000,
                        })}
                      </p>
                    </div>
                    {onEditEntry && (
                      <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" aria-hidden="true" />
                    )}
                  </div>
                </>
              );

              return onEditEntry ? (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => onEditEntry(entry)}
                  aria-label={`Edit ${entry.note || entry.category}`}
                  className="ll-row-cv w-full min-h-[60px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer select-none [-webkit-user-select:none] [-webkit-touch-callout:none] [-webkit-tap-highlight-color:transparent] outline-none focus:outline-none focus-visible:outline-none"
                >
                  {rowContent}
                </button>
              ) : (
                <div
                  key={entry.id}
                  className="ll-row-cv w-full min-h-[60px] px-3.5 py-2.5 flex items-center justify-between gap-3 select-none [-webkit-user-select:none] [-webkit-touch-callout:none]"
                >
                  {rowContent}
                </div>
              );
            })}

            {remainingCount > 0 && onViewAll && (
              <button
                type="button"
                onClick={onViewAll}
                className="w-full h-11 flex items-center justify-center gap-1 text-[13px] font-semibold text-[#C2410C] cursor-pointer select-none [-webkit-user-select:none] [-webkit-touch-callout:none] [-webkit-tap-highlight-color:transparent] outline-none focus:outline-none focus-visible:outline-none"
              >
                View all activity ({filtered.length})
                <ChevronRight className="w-4 h-4" />
              </button>
            )}
          </div>
        ) : groupedByDate ? (
          <div>
            {groupedByDate.map((group) => (
              <div key={group.isoDate} className="border-b border-slate-100 last:border-b-0">
                <div className="px-3.5 py-2 bg-slate-50/70 border-b border-slate-100 flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold text-slate-600">
                    {formatGroupDateLabel(group.isoDate, todayIso, yesterdayIso)}
                  </span>
                  {Math.abs(group.dayNet) >= 0.005 && (
                    <span
                      className={`font-mono font-semibold tabular-nums ${
                        group.dayNet > 0 ? 'text-emerald-700' : 'text-slate-600'
                      }`}
                    >
                      {formatMoney(group.dayNet, currency, { signed: true })}
                    </span>
                  )}
                </div>
                <div className="divide-y divide-slate-100">
                  {group.entries.map((entry) => renderFullRow(entry))}
                </div>
              </div>
            ))}

            {remainingCount > 0 && (
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                className="w-full h-11 flex items-center justify-center text-[13px] font-semibold text-[#C2410C] border-t border-slate-100 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                Show more ({remainingCount} remaining)
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {visibleEntries.map((entry) => renderFullRow(entry))}
            {remainingCount > 0 && (
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                className="w-full h-11 flex items-center justify-center text-[13px] font-semibold text-[#C2410C] hover:bg-slate-50 transition-colors cursor-pointer"
              >
                Show more ({remainingCount} remaining)
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
});

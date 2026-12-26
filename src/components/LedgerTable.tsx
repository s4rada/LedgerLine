import { memo, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Pencil, Search, Trash2 } from 'lucide-react';
import {
  ENTRY_KIND_LABELS,
  type Account,
  type CurrencyCode,
  type EntryKind,
  type LedgerEntry,
} from '../types/budget';
import { formatMoney, formatShortDate } from '../lib/format';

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

const PAGE_SIZE = 60;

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
  const [kindFilter, setKindFilter] = useState<'all' | EntryKind>('all');
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [visibleCount, setVisibleCount] = useState(isCompact ? maxEntries : PAGE_SIZE);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    setVisibleCount(isCompact ? maxEntries : PAGE_SIZE);
  }, [selectedAccountId, kindFilter, deferredSearch, isCompact, maxEntries]);

  const accountMap = useMemo(() => {
    const map = new Map<string, Account>();
    for (const a of accounts) map.set(a.id, a);
    return map;
  }, [accounts]);

  const filtered = useMemo(() => {
    const q = isCompact ? '' : deferredSearch.trim().toLowerCase();
    return entries.filter((e) => {
      if (selectedAccountId !== 'all' && e.accountId !== selectedAccountId) return false;
      if (!isCompact && kindFilter !== 'all' && e.kind !== kindFilter) return false;
      if (q) {
        if (e.note.toLowerCase().includes(q)) return true;
        if (e.category.toLowerCase().includes(q)) return true;
        const accName = accountMap.get(e.accountId)?.name;
        if (accName && accName.toLowerCase().includes(q)) return true;
        return ENTRY_KIND_LABELS[e.kind].toLowerCase().includes(q);
      }
      return true;
    });
  }, [entries, selectedAccountId, kindFilter, deferredSearch, accountMap, isCompact]);

  const cap = isCompact ? maxEntries : visibleCount;
  const visibleEntries = useMemo(
    () => (filtered.length > cap ? filtered.slice(0, cap) : filtered),
    [filtered, cap],
  );
  const remainingCount = filtered.length - visibleEntries.length;

  const handleConfirmDelete = async (entry: LedgerEntry) => {
    setDeletingId(entry.id);
    try {
      await onDeleteEntry(entry);
      setConfirmId(null);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden">
      <div
        className={`px-4 border-b border-slate-100 flex flex-col ${
          isCompact ? 'py-2.5 gap-0' : 'py-3.5 gap-3'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="text-[15px] font-semibold text-slate-900 tracking-tight">Activity</h2>
            {selectedAccountId !== 'all' && (
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 min-w-0">
                <span aria-hidden="true">·</span>
                <span className="truncate font-medium text-slate-700">
                  {accountMap.get(selectedAccountId)?.name ?? 'Filtered'}
                </span>
                {onClearAccountFilter && (
                  <button
                    type="button"
                    onClick={onClearAccountFilter}
                    className="text-[#C2410C] font-semibold hover:underline shrink-0 cursor-pointer"
                  >
                    Show all
                  </button>
                )}
              </span>
            )}
          </div>
          {isCompact && onViewAll && filtered.length > 0 ? (
            <button
              type="button"
              onClick={onViewAll}
              className="text-xs font-semibold text-[#C2410C] hover:underline tabular-nums cursor-pointer"
            >
              {remainingCount > 0 ? `View all (${filtered.length})` : `${filtered.length} ${filtered.length === 1 ? 'entry' : 'entries'}`}
            </button>
          ) : (
            <span className="text-xs text-slate-500 tabular-nums font-mono">
              {selectedAccountId !== 'all' && filtered.length !== entries.length
                ? `${filtered.length} of ${entries.length}`
                : `${filtered.length} ${filtered.length === 1 ? 'entry' : 'entries'}`}
            </span>
          )}
        </div>

        {!isCompact && (
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search notes, categories, accounts..."
                className="w-full pl-8.5 pr-3 h-9 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FF5500]/20 focus:border-[#FF5500]"
              />
            </div>

            <div className="grid grid-cols-4 gap-0.5 p-1 bg-slate-100 rounded-xl shrink-0 sm:flex">
              {(
                [
                  ['all', 'All'],
                  ['purchase', 'Spent'],
                  ['income', 'In'],
                  ['adjustment', 'Set'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setKindFilter(val)}
                  className={`px-3 h-7 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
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
        )}
      </div>

      {filtered.length === 0 ? (
        <div className={`px-4 text-center ${isCompact ? 'py-6' : 'py-8'}`}>
          <p className="text-xs font-medium text-slate-700">
            {selectedAccountId !== 'all' && entries.length > 0
              ? `No entries for ${accountMap.get(selectedAccountId)?.name ?? 'this account'}`
              : 'No matching entries'}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {entries.length === 0
              ? 'Log a purchase or balance update to start building history.'
              : selectedAccountId !== 'all'
                ? `${entries.length} ${entries.length === 1 ? 'entry exists' : 'entries exist'} in other accounts.`
                : 'Try clearing your search or changing the filter.'}
          </p>
          {selectedAccountId !== 'all' && entries.length > 0 && onClearAccountFilter && (
            <button
              type="button"
              onClick={onClearAccountFilter}
              className="mt-3 inline-flex items-center px-3 h-7.5 text-[11px] font-semibold text-[#C2410C] bg-[#FFF2EB] border border-[#FFD0B8] rounded-lg hover:bg-[#FFE6D8] cursor-pointer"
            >
              Show all {entries.length} {entries.length === 1 ? 'entry' : 'entries'}
            </button>
          )}
        </div>
      ) : (
        <div className="divide-y divide-slate-100">
          {visibleEntries.map((entry) => {
            const acc = accountMap.get(entry.accountId);
            const positive = entry.amount > 0;
            return (
              <div
                key={entry.id}
                className={`ll-row-cv px-4 ${isCompact ? 'py-2.5' : 'py-3'} flex items-center justify-between gap-2.5 hover:bg-slate-50/70 transition-colors`}
              >
                {onEditEntry ? (
                  <button
                    type="button"
                    onClick={() => onEditEntry(entry)}
                    className="flex-1 min-w-0 flex items-center justify-between gap-3 text-left cursor-pointer group"
                    aria-label={`Edit ${entry.note || entry.category}`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-medium text-slate-900 group-hover:text-[#FF5500] transition-colors truncate leading-snug">
                        {entry.note || entry.category}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">
                        <span className="font-mono tabular-nums">{formatShortDate(entry.entryDate)}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{acc?.name ?? 'Removed'}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{entry.category}</span>
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      <p
                        className={`font-mono text-[13px] font-semibold tabular-nums whitespace-nowrap ${
                          positive ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {formatMoney(entry.amount, currency, { signed: true })}
                      </p>
                      <p className="font-mono text-[11px] text-slate-400 tabular-nums whitespace-nowrap">
                        Bal {formatMoney(entry.resultingBalance, currency, { compact: Math.abs(entry.resultingBalance) >= 10000 })}
                      </p>
                    </div>
                  </button>
                ) : (
                  <div className="flex-1 min-w-0 flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-medium text-slate-900 truncate leading-snug">
                        {entry.note || entry.category}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">
                        <span className="font-mono tabular-nums">{formatShortDate(entry.entryDate)}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{acc?.name ?? 'Removed'}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{entry.category}</span>
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      <p
                        className={`font-mono text-[13px] font-semibold tabular-nums whitespace-nowrap ${
                          positive ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {formatMoney(entry.amount, currency, { signed: true })}
                      </p>
                      <p className="font-mono text-[11px] text-slate-400 tabular-nums whitespace-nowrap">
                        Bal {formatMoney(entry.resultingBalance, currency, { compact: Math.abs(entry.resultingBalance) >= 10000 })}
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
                        className="px-2.5 h-8 text-xs font-semibold text-white bg-red-700 rounded-lg hover:bg-red-800 disabled:opacity-60 cursor-pointer"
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
                          className="w-8 h-8 inline-flex items-center justify-center text-slate-400 hover:text-[#FF5500] hover:bg-[#FFF2EB] rounded-lg transition-colors cursor-pointer shrink-0"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setConfirmId(entry.id)}
                        aria-label="Delete entry and revert balance"
                        title="Delete entry and revert balance"
                        className="w-8 h-8 inline-flex items-center justify-center text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
          {remainingCount > 0 && (
            <div className="px-3.5 py-2 text-center bg-slate-50/60">
              {isCompact && onViewAll ? (
                <button
                  type="button"
                  onClick={onViewAll}
                  className="inline-flex items-center justify-center px-3 h-7 text-[11px] font-semibold text-[#C2410C] bg-[#FFF2EB] border border-[#FFD0B8] rounded-lg hover:bg-[#FFE6D8] transition-colors cursor-pointer"
                >
                  View all activity ({filtered.length})
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                  className="inline-flex items-center justify-center px-3 h-7.5 text-[11px] font-semibold text-[#C2410C] bg-[#FFF2EB] border border-[#FFD0B8] rounded-lg hover:bg-[#FFE6D8] transition-colors cursor-pointer"
                >
                  Show more ({remainingCount} remaining)
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
});

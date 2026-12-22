import { memo, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Search, Trash2 } from 'lucide-react';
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
  onDeleteEntry: (entry: LedgerEntry) => Promise<void>;
  onClearAccountFilter?: () => void;
}

const PAGE_SIZE = 60;

export const LedgerTable = memo(function LedgerTable({
  accounts,
  entries,
  currency,
  selectedAccountId,
  onDeleteEntry,
  onClearAccountFilter,
}: LedgerTableProps) {
  const [kindFilter, setKindFilter] = useState<'all' | EntryKind>('all');
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [selectedAccountId, kindFilter, deferredSearch]);

  const accountMap = useMemo(() => {
    const map = new Map<string, Account>();
    for (const a of accounts) map.set(a.id, a);
    return map;
  }, [accounts]);

  const filtered = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return entries.filter((e) => {
      if (selectedAccountId !== 'all' && e.accountId !== selectedAccountId) return false;
      if (kindFilter !== 'all' && e.kind !== kindFilter) return false;
      if (q) {
        if (e.note.toLowerCase().includes(q)) return true;
        if (e.category.toLowerCase().includes(q)) return true;
        const accName = accountMap.get(e.accountId)?.name;
        if (accName && accName.toLowerCase().includes(q)) return true;
        return ENTRY_KIND_LABELS[e.kind].toLowerCase().includes(q);
      }
      return true;
    });
  }, [entries, selectedAccountId, kindFilter, deferredSearch, accountMap]);

  const visibleEntries = useMemo(
    () => (filtered.length > visibleCount ? filtered.slice(0, visibleCount) : filtered),
    [filtered, visibleCount],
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
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-3.5 py-2.5 border-b border-slate-100 flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="text-sm font-semibold text-slate-900">Activity</h2>
            {selectedAccountId !== 'all' && (
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#FFF2EB] text-[#C2410C] border border-[#FFD0B8] max-w-[200px]">
                <span className="truncate">
                  {accountMap.get(selectedAccountId)?.name ?? 'Filtered account'}
                </span>
                {onClearAccountFilter && (
                  <button
                    type="button"
                    onClick={onClearAccountFilter}
                    className="underline hover:text-[#9A3412] shrink-0 cursor-pointer"
                  >
                    Show all
                  </button>
                )}
              </span>
            )}
          </div>
          <span className="text-[11px] text-slate-500 tabular-nums font-mono">
            {selectedAccountId !== 'all' && filtered.length !== entries.length
              ? `${filtered.length} of ${entries.length} entries`
              : `${filtered.length} ${filtered.length === 1 ? 'entry' : 'entries'}`}
          </span>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-1.5">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search notes, categories, accounts..."
              className="w-full pl-8 pr-2.5 h-7.5 py-1 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF5500]/20 focus:border-[#FF5500]"
            />
          </div>

          <div className="grid grid-cols-4 gap-0.5 p-0.5 bg-slate-100 rounded-lg shrink-0 sm:flex">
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
                className={`px-2 h-6.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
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
      </div>

      {filtered.length === 0 ? (
        <div className="px-4 py-8 text-center">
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
                className="ll-row-cv px-3.5 py-2 flex items-center justify-between gap-2 hover:bg-slate-50/70 transition-colors"
              >
                <div className="flex items-start gap-2 min-w-0 flex-1">
                  <span
                    className="inline-block w-1.5 h-1.5 rounded-full mt-1.5 shrink-0"
                    style={{ backgroundColor: acc?.color ?? '#94A3B8' }}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-slate-900 truncate leading-snug">
                      {entry.note || entry.category}
                    </p>
                    <p className="text-[10px] text-slate-500 truncate">
                      <span className="font-mono tabular-nums">{formatShortDate(entry.entryDate)}</span>
                      {' · '}
                      <span>{acc?.name ?? 'Removed'}</span>
                      {' · '}
                      <span>{entry.category}</span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <div className="text-right">
                    <p
                      className={`font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${
                        positive ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {formatMoney(entry.amount, currency, { signed: true })}
                    </p>
                    <p className="font-mono text-[9px] text-slate-400 tabular-nums whitespace-nowrap">
                      Bal {formatMoney(entry.resultingBalance, currency, { compact: Math.abs(entry.resultingBalance) >= 10000 })}
                    </p>
                  </div>

                  {confirmId === entry.id ? (
                    <div className="inline-flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={deletingId === entry.id}
                        onClick={() => handleConfirmDelete(entry)}
                        className="px-2 h-6 text-[10px] font-semibold text-white bg-red-700 rounded hover:bg-red-800 disabled:opacity-60 cursor-pointer"
                      >
                        {deletingId === entry.id ? '...' : 'Revert'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmId(null)}
                        className="px-1.5 h-6 text-[10px] font-medium text-slate-600 hover:bg-slate-100 rounded cursor-pointer"
                      >
                        No
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmId(entry.id)}
                      aria-label="Delete entry and revert balance"
                      title="Delete entry and revert balance"
                      className="p-1 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          {remainingCount > 0 && (
            <div className="px-3.5 py-2.5 text-center bg-slate-50/60">
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                className="inline-flex items-center justify-center px-3 h-7.5 text-[11px] font-semibold text-[#C2410C] bg-[#FFF2EB] border border-[#FFD0B8] rounded-lg hover:bg-[#FFE6D8] transition-colors cursor-pointer"
              >
                Show more ({remainingCount} remaining)
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
});

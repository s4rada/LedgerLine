import { useMemo, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import {
  ENTRY_KIND_LABELS,
  type Account,
  type CurrencyCode,
  type LedgerEntry,
} from '../types/budget';
import { formatMoney, isAccountIncluded, roundMoney } from '../lib/format';
import { useSheetSwipe } from '../hooks/useSheetSwipe';

interface DaySpendingModalProps {
  isoDate: string | null;
  accounts: Account[];
  entries: LedgerEntry[];
  currency: CurrencyCode;
  selectedAccountId: string | 'all';
  onClose: () => void;
  onLogForDate: (isoDate: string) => void;
  onEditEntry?: (entry: LedgerEntry) => void;
  onDeleteEntry: (entry: LedgerEntry) => Promise<void>;
}

function formatLongDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export function DaySpendingModal({
  isoDate,
  accounts,
  entries,
  currency,
  selectedAccountId,
  onClose,
  onLogForDate,
  onEditEntry,
  onDeleteEntry,
}: DaySpendingModalProps) {
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const { backdropRef, sheetRef } = useSheetSwipe(Boolean(isoDate), onClose);

  const accountMap = useMemo(() => {
    const map = new Map<string, Account>();
    for (const a of accounts) map.set(a.id, a);
    return map;
  }, [accounts]);

  const dayEntries = useMemo(() => {
    if (!isoDate) return [];
    const scopedIds =
      selectedAccountId !== 'all'
        ? new Set([selectedAccountId])
        : new Set(accounts.filter(isAccountIncluded).map((a) => a.id));
    return entries.filter((e) => e.entryDate === isoDate && scopedIds.has(e.accountId));
  }, [isoDate, accounts, entries, selectedAccountId]);

  const totals = useMemo(() => {
    let spent = 0;
    let income = 0;
    let net = 0;
    for (const e of dayEntries) {
      if (e.amount < 0) spent = roundMoney(spent + Math.abs(e.amount));
      if (e.amount > 0) income = roundMoney(income + e.amount);
      net = roundMoney(net + e.amount);
    }
    return { spent, income, net };
  }, [dayEntries]);

  if (!isoDate) return null;

  const handleDelete = async (entry: LedgerEntry) => {
    setDeletingId(entry.id);
    try {
      await onDeleteEntry(entry);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div
      ref={backdropRef}
      className="ll-backdrop fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/45 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="day-spending-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={sheetRef}
        className="ll-sheet w-full sm:max-w-sm bg-white border border-slate-200 rounded-t-2xl sm:rounded-xl overflow-hidden max-h-[82dvh] flex flex-col"
      >
        <div className="sm:hidden w-9 h-1 bg-slate-300 rounded-full mx-auto mt-1.5 shrink-0" aria-hidden="true" />

        <div className="px-4 py-2.5 border-b border-slate-100 shrink-0">
          <h2 id="day-spending-title" className="text-sm font-semibold text-slate-900 truncate">
            {formatLongDate(isoDate)}
          </h2>
          <p className="text-[11px] text-slate-500">
            {dayEntries.length} {dayEntries.length === 1 ? 'entry' : 'entries'}
          </p>
        </div>

        {/* Summary strip */}
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-100 grid grid-cols-3 gap-2.5 shrink-0">
          <div>
            <p className="text-[10px] text-slate-500">Spent</p>
            <p className="font-mono text-xs sm:text-sm font-semibold text-red-700 tabular-nums">
              {totals.spent > 0 ? `-${formatMoney(totals.spent, currency)}` : formatMoney(0, currency)}
            </p>
          </div>
          <div>
            <p className="text-[10px] text-slate-500">Income</p>
            <p className="font-mono text-xs sm:text-sm font-semibold text-emerald-700 tabular-nums">
              {totals.income > 0 ? `+${formatMoney(totals.income, currency)}` : formatMoney(0, currency)}
            </p>
          </div>
          <div>
            <p className="text-[10px] text-slate-500">Net</p>
            <p
              className={`font-mono text-xs sm:text-sm font-semibold tabular-nums ${
                totals.net > 0.004
                  ? 'text-emerald-700'
                  : totals.net < -0.004
                    ? 'text-red-700'
                    : 'text-slate-900'
              }`}
            >
              {formatMoney(totals.net, currency, { signed: true })}
            </p>
          </div>
        </div>

        {/* Entries list */}
        <div className="overflow-y-auto flex-1 divide-y divide-slate-100">
          {dayEntries.length === 0 ? (
            <div className="px-4 py-7 text-center">
              <p className="text-xs font-medium text-slate-700">No spending logged on this day</p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Add a purchase or income entry for this date.
              </p>
            </div>
          ) : (
            dayEntries.map((entry) => {
              const acc = accountMap.get(entry.accountId);
              const positive = entry.amount > 0;
              return (
                <div key={entry.id} className="px-4 py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-slate-900 truncate">
                      {entry.note || entry.category}
                    </p>
                    <p className="text-[10px] text-slate-500 truncate">
                      {entry.category} · {ENTRY_KIND_LABELS[entry.kind]}
                      {acc ? ` · ${acc.name}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <span
                      className={`font-mono text-xs font-semibold tabular-nums mr-0.5 ${
                        positive ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {formatMoney(entry.amount, currency, { signed: true })}
                    </span>
                    {onEditEntry && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onEditEntry(entry);
                        }}
                        aria-label={`Edit ${entry.note || entry.category}`}
                        className="w-7 h-7 inline-flex items-center justify-center text-slate-400 hover:text-[#FF5500] hover:bg-[#FFF2EB] rounded-md cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={deletingId === entry.id}
                      onClick={() => handleDelete(entry)}
                      aria-label="Delete entry"
                      className="w-7 h-7 inline-flex items-center justify-center text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="p-3 border-t border-slate-100 shrink-0 bg-white grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              onClose();
              onLogForDate(isoDate);
            }}
            className="inline-flex items-center justify-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Log entry
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center h-9 px-3 text-xs font-semibold text-white bg-[#FF5500] rounded-lg hover:bg-[#E64D00] transition-colors cursor-pointer"
          >
            Confirm
          </button>
        </div>
      </div>
    </div>
  );
}

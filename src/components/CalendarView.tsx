import { memo, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowLeftRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Plus,
  RefreshCw,
} from 'lucide-react';
import type { Account, CurrencyCode, LedgerEntry } from '../types/budget';
import {
  formatMoney,
  formatShortDate,
  isAccountIncluded,
  roundMoney,
  todayIsoDate,
} from '../lib/format';
import { isTransferEntry } from '../lib/financeInsights';

interface CalendarViewProps {
  accounts: Account[];
  entries: LedgerEntry[];
  currency: CurrencyCode;
  selectedAccountId: string | 'all';
  hideTotal?: boolean;
  onBack: () => void;
  onLogForDate: (isoDate: string) => void;
  onEditEntry: (entry: LedgerEntry) => void;
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function toIso(year: number, monthIndex: number, day: number): string {
  const m = String(monthIndex + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

export const CalendarView = memo(function CalendarView({
  accounts,
  entries,
  currency,
  selectedAccountId,
  hideTotal = false,
  onBack,
  onLogForDate,
  onEditEntry,
}: CalendarViewProps) {
  const todayIso = todayIsoDate();
  const [viewYear, setViewYear] = useState(() => Number(todayIso.slice(0, 4)));
  const [viewMonth, setViewMonth] = useState(() => Number(todayIso.slice(5, 7)) - 1);
  const [selectedIso, setSelectedIso] = useState<string>(todayIso);

  const accountNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of accounts) map.set(a.id, a.name);
    return map;
  }, [accounts]);

  const scopedIds = useMemo(() => {
    if (selectedAccountId !== 'all') return new Set([selectedAccountId]);
    return new Set(accounts.filter(isAccountIncluded).map((a) => a.id));
  }, [accounts, selectedAccountId]);

  const byDay = useMemo(() => {
    const map = new Map<string, { spent: number; income: number; items: LedgerEntry[] }>();
    for (const e of entries) {
      if (!scopedIds.has(e.accountId)) continue;
      const cur = map.get(e.entryDate) ?? { spent: 0, income: 0, items: [] };
      if (!isTransferEntry(e)) {
        if (e.kind === 'purchase') {
          cur.spent = roundMoney(cur.spent + Math.abs(e.amount));
        } else if (e.kind === 'income') {
          cur.income = roundMoney(cur.income + Math.max(0, e.amount));
        }
      }
      cur.items.push(e);
      map.set(e.entryDate, cur);
    }
    return map;
  }, [entries, scopedIds]);

  const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`;
  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const monthTotals = useMemo(() => {
    let spent = 0;
    let income = 0;
    let count = 0;
    for (const [iso, vals] of byDay.entries()) {
      if (!iso.startsWith(monthPrefix)) continue;
      spent = roundMoney(spent + vals.spent);
      income = roundMoney(income + vals.income);
      count += vals.items.length;
    }
    return { spent, income, net: roundMoney(income - spent), count };
  }, [byDay, monthPrefix]);

  const cells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1);
    const startWeekday = (firstDay.getDay() + 6) % 7; // Monday = 0
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const list: Array<{ day: number | null; iso: string }> = [];
    for (let i = 0; i < startWeekday; i += 1) {
      list.push({ day: null, iso: `pad-start-${i}` });
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      list.push({ day: d, iso: toIso(viewYear, viewMonth, d) });
    }
    while (list.length % 7 !== 0) {
      list.push({ day: null, iso: `pad-end-${list.length}` });
    }
    return list;
  }, [viewYear, viewMonth]);

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const goToday = () => {
    setViewYear(Number(todayIso.slice(0, 4)));
    setViewMonth(Number(todayIso.slice(5, 7)) - 1);
    setSelectedIso(todayIso);
  };

  const selectedDay = byDay.get(selectedIso) ?? { spent: 0, income: 0, items: [] };
  const selectedLabel = useMemo(() => {
    const [y, m, d] = selectedIso.split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1).toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
    });
  }, [selectedIso]);

  return (
    <div className="ll-view max-w-4xl mx-auto px-5 sm:px-8 pt-[max(18px,env(safe-area-inset-top))] sm:pt-9 pb-14 space-y-8">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="ll-press inline-flex items-center gap-2 text-[14px] font-medium text-[var(--ll-text-secondary)] hover:text-[var(--ll-text)] min-h-[44px] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Home</span>
        </button>

        <button
          type="button"
          onClick={goToday}
          className="ll-press px-3.5 h-8 rounded-full border border-[var(--ll-border)] bg-[var(--ll-surface)] text-[12px] font-semibold text-[var(--ll-text)] hover:bg-[var(--ll-surface-alt)] cursor-pointer"
        >
          Today
        </button>
      </div>

      {/* Header + Month Switcher */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[var(--ll-text-muted)]">
            Calendar
          </p>
          <h1 className="margin-headline text-[34px] sm:text-[42px] font-medium leading-[1.04] text-[var(--ll-text)]">
            {monthLabel}
          </h1>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={goPrevMonth}
            aria-label="Previous month"
            className="ll-press w-10 h-10 rounded-full border border-[var(--ll-border)] bg-[var(--ll-surface)] inline-flex items-center justify-center text-[var(--ll-text)] hover:bg-[var(--ll-surface-alt)] cursor-pointer"
          >
            <ChevronLeft className="w-4.5 h-4.5" />
          </button>
          <button
            type="button"
            onClick={goNextMonth}
            aria-label="Next month"
            className="ll-press w-10 h-10 rounded-full border border-[var(--ll-border)] bg-[var(--ll-surface)] inline-flex items-center justify-center text-[var(--ll-text)] hover:bg-[var(--ll-surface-alt)] cursor-pointer"
          >
            <ChevronRight className="w-4.5 h-4.5" />
          </button>
        </div>
      </header>

      {/* Monthly Totals Row */}
      <section
        aria-label="Monthly totals"
        className="grid grid-cols-3 gap-4 py-4 border-t border-b border-[var(--ll-border-soft)]"
      >
        <div>
          <p className="text-[11.5px] text-[var(--ll-text-muted)] inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[var(--ll-accent)]" aria-hidden="true" />
            Spent
          </p>
          <p className="font-mono text-[15px] sm:text-[17px] font-semibold tabular-nums text-[var(--ll-text)] mt-1">
            {hideTotal ? '••••' : formatMoney(monthTotals.spent, currency)}
          </p>
        </div>
        <div>
          <p className="text-[11.5px] text-[var(--ll-text-muted)] inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[var(--ll-positive)]" aria-hidden="true" />
            Income
          </p>
          <p className="font-mono text-[15px] sm:text-[17px] font-semibold tabular-nums text-[var(--ll-positive)] mt-1">
            {hideTotal ? '••••' : formatMoney(monthTotals.income, currency, { signed: true })}
          </p>
        </div>
        <div className="text-right">
          <p className="text-[11.5px] text-[var(--ll-text-muted)]">Net</p>
          <p
            className={`font-mono text-[15px] sm:text-[17px] font-semibold tabular-nums mt-1 ${
              hideTotal
                ? 'text-[var(--ll-text)]'
                : monthTotals.net > 0
                  ? 'text-[var(--ll-positive)]'
                  : monthTotals.net < 0
                    ? 'text-[var(--ll-negative)]'
                    : 'text-[var(--ll-text)]'
            }`}
          >
            {hideTotal ? '••••' : formatMoney(monthTotals.net, currency, { signed: true })}
          </p>
        </div>
      </section>

      {/* Monday-Start Month Grid */}
      <section aria-label="Month grid" className="rounded-[26px] bg-[var(--ll-surface)] border border-[var(--ll-border-soft)] p-3 sm:p-5">
        <div className="grid grid-cols-7 gap-1 mb-2">
          {WEEKDAYS.map((day) => (
            <div
              key={day}
              className="text-center text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--ll-text-faint)] py-1.5"
            >
              {day}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
          {cells.map((cell) => {
            if (cell.day === null) {
              return <div key={cell.iso} className="h-[52px] sm:h-[62px]" aria-hidden="true" />;
            }
            const info = byDay.get(cell.iso);
            const isSelected = cell.iso === selectedIso;
            const isToday = cell.iso === todayIso;
            const hasSpent = Boolean(info && info.spent > 0);
            const hasIncome = Boolean(info && info.income > 0);
            const hasAny = Boolean(info && info.items.length > 0);

            return (
              <button
                key={cell.iso}
                type="button"
                onClick={() => setSelectedIso(cell.iso)}
                aria-pressed={isSelected}
                aria-label={`${cell.iso}${hasSpent ? `, spent ${formatMoney(info!.spent, currency)}` : ''}${hasIncome ? `, income ${formatMoney(info!.income, currency)}` : ''}`}
                className={`ll-press h-[52px] sm:h-[62px] rounded-2xl flex flex-col items-center justify-between py-2 px-1 cursor-pointer transition-colors ${
                  isSelected
                    ? 'bg-[#C8F169] text-[#10120F] shadow-[0_8px_22px_-10px_rgba(200,241,105,0.6)]'
                    : isToday
                      ? 'bg-[var(--ll-surface-alt)] text-[var(--ll-text)] border border-[var(--ll-accent-border)]'
                      : 'text-[var(--ll-text)] hover:bg-[var(--ll-surface-alt)] border border-transparent'
                }`}
              >
                <span
                  className={`font-mono text-[13.5px] sm:text-[14.5px] leading-none tabular-nums ${
                    isSelected || isToday ? 'font-bold' : 'font-medium'
                  }`}
                >
                  {cell.day}
                </span>

                {/* Crisp non-pulsing spending & income indicators */}
                <div className="flex items-center justify-center gap-1 h-2">
                  {hasSpent && (
                    <span
                      className={`w-3.5 sm:w-4 h-[3.5px] rounded-full ${
                        isSelected ? 'bg-[#10120F]' : 'bg-[#C8F169]'
                      }`}
                      aria-hidden="true"
                    />
                  )}
                  {hasIncome && (
                    <span
                      className={`w-3.5 sm:w-4 h-[3.5px] rounded-full ${
                        isSelected ? 'bg-[#158F58]' : 'bg-[var(--ll-positive)]'
                      }`}
                      aria-hidden="true"
                    />
                  )}
                  {!hasSpent && !hasIncome && hasAny && (
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isSelected ? 'bg-[#10120F]/60' : 'bg-[var(--ll-text-faint)]'
                      }`}
                      aria-hidden="true"
                    />
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Selected-Day Preview & One-Tap Record Entry */}
      <section aria-label="Selected day details" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="font-editorial text-[24px] font-medium tracking-[-0.02em] text-[var(--ll-text)]">
              {selectedLabel}
            </h2>
            <p className="text-[12.5px] font-mono tabular-nums text-[var(--ll-text-muted)]">
              {hideTotal
                ? `${selectedDay.items.length} ${selectedDay.items.length === 1 ? 'entry' : 'entries'}`
                : `${formatMoney(selectedDay.spent, currency)} spent · ${formatMoney(selectedDay.income, currency, { signed: true })} in`}
            </p>
          </div>

          <button
            type="button"
            onClick={() => onLogForDate(selectedIso)}
            className="ll-press margin-btn-lime inline-flex items-center gap-1.5 px-4.5 h-10 rounded-full text-[13px] font-bold cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Record for {formatShortDate(selectedIso)}
          </button>
        </div>

        {selectedDay.items.length === 0 ? (
          <div className="py-8 border-t border-b border-[var(--ll-border-soft)] text-[14px] text-[var(--ll-text-muted)]">
            Nothing recorded on {selectedLabel}.
          </div>
        ) : (
          <div className="border-t border-[var(--ll-border-soft)] divide-y divide-[var(--ll-border-soft)]">
            {selectedDay.items.map((entry) => {
              const transfer = isTransferEntry(entry);
              const isAdjustment = entry.kind === 'adjustment';
              const isPositive = entry.amount > 0;
              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => onEditEntry(entry)}
                  className="ll-press w-full py-4 min-h-[62px] flex items-center justify-between gap-4 text-left hover:opacity-80 cursor-pointer"
                >
                  <div className="flex items-center gap-3.5 min-w-0 flex-1">
                    <span
                      className={`w-9 h-9 rounded-full inline-flex items-center justify-center shrink-0 ${
                        transfer || isAdjustment
                          ? 'bg-[var(--ll-surface-alt)] text-[var(--ll-text-secondary)]'
                          : isPositive
                            ? 'bg-[var(--ll-positive-soft)] text-[var(--ll-positive)]'
                            : 'bg-[var(--ll-accent-soft)] text-[var(--ll-accent)]'
                      }`}
                      aria-hidden="true"
                    >
                      {transfer ? (
                        <ArrowLeftRight className="w-4 h-4" />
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
                        {accountNameById.get(entry.accountId) ?? 'Account'} · {entry.category}
                      </p>
                    </div>
                  </div>
                  <p
                    className={`font-mono text-[14.5px] font-medium tabular-nums shrink-0 ${
                      transfer
                        ? 'text-[var(--ll-text-secondary)]'
                        : isPositive
                          ? 'text-[var(--ll-positive)]'
                          : 'text-[var(--ll-text)]'
                    }`}
                  >
                    {hideTotal ? '••••' : formatMoney(entry.amount, currency, { signed: true })}
                  </p>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
});

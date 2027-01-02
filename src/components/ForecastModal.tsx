import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  DEFAULT_BUDGET_BEHAVIOR,
  type Account,
  type BudgetBehaviorSettings,
  type CurrencyCode,
  type LedgerEntry,
  type TimeBudget,
} from '../types/budget';
import {
  computeBudgetProgress,
  formatDateRangeShort,
  formatMoney,
  formatShortDate,
  roundMoney,
  todayIsoDate,
} from '../lib/format';
import { useSheetSwipe } from '../hooks/useSheetSwipe';

interface ForecastModalProps {
  open: boolean;
  currency: CurrencyCode;
  accounts: Account[];
  entries: LedgerEntry[];
  budget: TimeBudget | null;
  budgetBehavior?: BudgetBehaviorSettings;
  fallbackAmount: number;
  onClose: () => void;
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function toIso(year: number, monthIndex: number, day: number): string {
  const m = String(monthIndex + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

function parseIso(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function listDatesInRange(startIso: string, endIso: string): string[] {
  const out: string[] = [];
  if (!startIso || !endIso || startIso > endIso) return out;
  const cursor = parseIso(startIso);
  const end = parseIso(endIso);
  let guard = 0;
  while (cursor <= end && guard < 366) {
    out.push(toIso(cursor.getFullYear(), cursor.getMonth(), cursor.getDate()));
    cursor.setDate(cursor.getDate() + 1);
    guard += 1;
  }
  return out;
}

function diffDaysInclusive(startIso: string, endIso: string): number {
  const a = parseIso(startIso).getTime();
  const b = parseIso(endIso).getTime();
  if (b < a) return 0;
  return Math.round((b - a) / 86_400_000) + 1;
}

export function ForecastModal({
  open,
  currency,
  accounts,
  entries,
  budget,
  budgetBehavior = DEFAULT_BUDGET_BEHAVIOR,
  fallbackAmount,
  onClose,
}: ForecastModalProps) {
  const todayIso = todayIsoDate();
  const { backdropRef, sheetRef } = useSheetSwipe(open, onClose);

  const budgetProgress = useMemo(
    () => (budget ? computeBudgetProgress(budget, accounts, entries, todayIso, budgetBehavior) : null),
    [budget, accounts, entries, todayIso, budgetBehavior],
  );

  // Default to the most recent logged budget (remaining if active & positive, else its full logged amount).
  const initialAmount = useMemo(() => {
    if (budget) {
      if (budgetProgress && todayIso <= budget.endDate && budgetProgress.remaining > 0) {
        return roundMoney(budgetProgress.remaining);
      }
      return roundMoney(budget.amount);
    }
    return Math.max(0, roundMoney(fallbackAmount));
  }, [budget, budgetProgress, fallbackAmount, todayIso]);

  const initialDates = useMemo(() => {
    if (budget) {
      const start = budget.startDate > todayIso ? budget.startDate : todayIso;
      if (start <= budget.endDate) {
        return listDatesInRange(start, budget.endDate);
      }
    }
    return [todayIso];
  }, [budget, todayIso]);

  const [amountInput, setAmountInput] = useState<string>(() =>
    initialAmount > 0 ? String(initialAmount) : '',
  );
  const [saveInput, setSaveInput] = useState<string>('');
  const [selectedDates, setSelectedDates] = useState<Set<string>>(() => new Set(initialDates));
  const [viewYear, setViewYear] = useState(() => Number(todayIso.slice(0, 4)));
  const [viewMonth, setViewMonth] = useState(() => Number(todayIso.slice(5, 7)) - 1);
  const [shiftDir, setShiftDir] = useState<'next' | 'prev' | null>(null);

  useEffect(() => {
    if (!open) return;
    setAmountInput(initialAmount > 0 ? String(initialAmount) : '');
    setSaveInput('');
    setSelectedDates(new Set(initialDates));
    const focusIso =
      budget && budget.endDate >= todayIso
        ? budget.startDate > todayIso
          ? budget.startDate
          : todayIso
        : todayIso;
    setViewYear(Number(focusIso.slice(0, 4)));
    setViewMonth(Number(focusIso.slice(5, 7)) - 1);
    setShiftDir(null);
  }, [open, initialAmount, initialDates, budget, todayIso]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const parsedBudget = useMemo(() => {
    const cleaned = amountInput.replace(/,/g, '').trim();
    if (!cleaned) return 0;
    const n = Number(cleaned);
    return Number.isFinite(n) && n >= 0 ? roundMoney(n) : 0;
  }, [amountInput]);

  const parsedSave = useMemo(() => {
    const cleaned = saveInput.replace(/,/g, '').trim();
    if (!cleaned) return 0;
    const n = Number(cleaned);
    return Number.isFinite(n) && n >= 0 ? roundMoney(n) : 0;
  }, [saveInput]);

  const spendableBudget = roundMoney(parsedBudget - parsedSave);
  const saveExceedsBudget = spendableBudget < -0.004;

  const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`;
  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const cells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1);
    const startWeekday = (firstDay.getDay() + 6) % 7;
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const list: Array<{ day: number | null; iso: string }> = [];
    for (let i = 0; i < startWeekday; i += 1) {
      list.push({ day: null, iso: `empty-start-${i}` });
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      list.push({ day: d, iso: toIso(viewYear, viewMonth, d) });
    }
    const rem = list.length % 7;
    if (rem !== 0) {
      for (let i = 0; i < 7 - rem; i += 1) {
        list.push({ day: null, iso: `empty-end-${i}` });
      }
    }
    return list;
  }, [viewYear, viewMonth]);

  const sortedSelected = useMemo(() => Array.from(selectedDates).sort(), [selectedDates]);
  const selectedCount = sortedSelected.length;
  const perSpendingDay =
    selectedCount > 0 ? roundMoney(Math.max(0, spendableBudget) / selectedCount) : 0;
  const lastSelectedIso = selectedCount > 0 ? sortedSelected[selectedCount - 1] : null;
  const firstSelectedIso = selectedCount > 0 ? sortedSelected[0] : null;
  const spanDays =
    firstSelectedIso && lastSelectedIso
      ? diffDaysInclusive(
          firstSelectedIso < todayIso ? firstSelectedIso : todayIso,
          lastSelectedIso,
        )
      : 0;
  const perCalendarDay =
    spanDays > 0 ? roundMoney(Math.max(0, spendableBudget) / spanDays) : 0;
  const exceedsBudgetEnd = Boolean(
    budget && lastSelectedIso && lastSelectedIso > budget.endDate,
  );

  const toggleDate = (iso: string) => {
    setSelectedDates((prev) => {
      const next = new Set(prev);
      if (next.has(iso)) next.delete(iso);
      else next.add(iso);
      return next;
    });
  };

  const shiftMonth = (delta: -1 | 1) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setShiftDir(delta === 1 ? 'next' : 'prev');
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  if (!open) return null;

  return (
    <div
      ref={backdropRef}
      className="ll-backdrop fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/45 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="forecast-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={sheetRef}
        className="ll-sheet w-full sm:max-w-sm bg-white border border-slate-200 rounded-t-2xl sm:rounded-xl overflow-hidden max-h-[86dvh] flex flex-col"
      >
        <div
          className="sm:hidden w-9 h-1 bg-slate-300 rounded-full mx-auto mt-1.5 shrink-0"
          aria-hidden="true"
        />

        {/* Clean minimal text header */}
        <div className="px-3.5 pt-2.5 pb-1 shrink-0">
          <h2
            id="forecast-modal-title"
            className="text-sm font-semibold text-slate-900 truncate"
          >
            Spend Forecast
          </h2>
          {budget && (
            <p className="text-[10px] text-slate-500 truncate">
              {budget.name} · {formatDateRangeShort(budget.startDate, budget.endDate)}
            </p>
          )}
        </div>

        <div className="overflow-y-auto px-3.5 py-3 space-y-2.5">
          {/* Live daily spend result */}
          <div
            className={`rounded-xl border px-3 py-2.5 ${
              saveExceedsBudget
                ? 'bg-red-50 border-red-200'
                : selectedCount === 0
                  ? 'bg-slate-50 border-slate-200'
                  : 'bg-[#FFF2EB] border-[#FFD0B8]'
            }`}
          >
            <div className="flex items-end justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-medium text-[#C2410C]">
                  {selectedCount === 0
                    ? 'Select spending days below'
                    : 'Safe to spend per selected day'}
                </p>
                <p
                  className={`font-mono text-xl sm:text-2xl font-bold tabular-nums leading-tight ${
                    saveExceedsBudget
                      ? 'text-red-700'
                      : selectedCount === 0
                        ? 'text-slate-400'
                        : 'text-slate-900'
                  }`}
                >
                  {selectedCount > 0 ? formatMoney(perSpendingDay, currency) : '---'}
                  {selectedCount > 0 && (
                    <span className="text-[11px] font-medium text-slate-500 ml-1">/ day</span>
                  )}
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="font-mono text-[11px] font-semibold text-slate-900 tabular-nums">
                  {selectedCount} {selectedCount === 1 ? 'day' : 'days'}
                </p>
                {spanDays > 0 && spanDays !== selectedCount && (
                  <p className="font-mono text-[10px] text-slate-500 tabular-nums">
                    {formatMoney(perCalendarDay, currency)} avg / cal day
                  </p>
                )}
              </div>
            </div>

            <div className="mt-1.5 pt-1.5 border-t border-black/5 flex items-center justify-between gap-2 text-[10px] font-mono tabular-nums text-slate-600">
              <span>
                {formatMoney(parsedBudget, currency)} − {formatMoney(parsedSave, currency)} save
              </span>
              <span className={`font-semibold ${saveExceedsBudget ? 'text-red-700' : 'text-slate-900'}`}>
                {saveExceedsBudget
                  ? `-${formatMoney(Math.abs(spendableBudget), currency)}`
                  : formatMoney(spendableBudget, currency)}{' '}
                spendable
              </span>
            </div>

            {saveExceedsBudget && (
              <p className="mt-1 text-[10px] font-medium text-red-700">
                Save goal exceeds budget by {formatMoney(Math.abs(spendableBudget), currency)}.
              </p>
            )}
            {!saveExceedsBudget && exceedsBudgetEnd && budget && (
              <p className="mt-1 text-[10px] font-medium text-amber-700">
                Includes days past budget end ({formatShortDate(budget.endDate)}).
              </p>
            )}
          </div>

          {/* Budget & Value to save inputs */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <div className="flex items-center justify-between gap-1 mb-0.5">
                <label htmlFor="forecast-budget-input" className="text-[11px] font-medium text-slate-600">
                  Budget
                </label>
                {budget && budgetProgress && budgetProgress.spent > 0.004 && (
                  <button
                    type="button"
                    onClick={() => setAmountInput(String(roundMoney(budget.amount)))}
                    className="text-[10px] font-medium text-[#C2410C] hover:underline cursor-pointer"
                  >
                    Full {formatMoney(budget.amount, currency, { compact: budget.amount >= 10000 })}
                  </button>
                )}
              </div>
              <div className="flex items-center bg-slate-50 border border-slate-200 focus-within:border-[#FF5500] focus-within:ring-2 focus-within:ring-[#FF5500]/20 rounded-lg px-2 h-8 transition-[border-color,box-shadow] duration-150">
                <input
                  id="forecast-budget-input"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  placeholder="0.00"
                  className="w-full bg-transparent font-mono text-xs font-semibold text-right text-slate-900 focus:outline-none tabular-nums"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="forecast-save-input"
                className="block text-[11px] font-medium text-slate-600 mb-0.5"
              >
                Value to save
              </label>
              <div className="flex items-center bg-slate-50 border border-slate-200 focus-within:border-[#FF5500] focus-within:ring-2 focus-within:ring-[#FF5500]/20 rounded-lg px-2 h-8 transition-[border-color,box-shadow] duration-150">
                <input
                  id="forecast-save-input"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  value={saveInput}
                  onChange={(e) => setSaveInput(e.target.value)}
                  placeholder="0.00"
                  className="w-full bg-transparent font-mono text-xs font-semibold text-right text-slate-900 focus:outline-none tabular-nums"
                />
              </div>
            </div>
          </div>

          {/* Interactive multi-select calendar */}
          <div className="rounded-2xl p-3 text-white" style={{ backgroundColor: 'var(--ll-accent)' }}>
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <CalendarDays className="w-3.5 h-3.5 text-white shrink-0" />
                <span className="text-xs font-bold text-white truncate">{monthLabel}</span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  aria-label="Previous month"
                  className="ll-press w-6.5 h-6.5 p-1 inline-flex items-center justify-center rounded-lg bg-white/15 backdrop-blur-xs border border-white/30 text-white hover:bg-white/25 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5 text-white" />
                </button>
                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  aria-label="Next month"
                  className="ll-press w-6.5 h-6.5 p-1 inline-flex items-center justify-center rounded-lg bg-white/15 backdrop-blur-xs border border-white/30 text-white hover:bg-white/25 cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5 text-white" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 mb-1">
              {WEEKDAYS.map((wd) => (
                <div
                  key={wd}
                  className="text-center text-[9px] font-semibold uppercase tracking-wide text-white/80 py-0.5 select-none"
                >
                  {wd}
                </div>
              ))}
            </div>

            <div
              key={monthPrefix}
              className={`grid grid-cols-7 gap-1 ${
                shiftDir === 'next' ? 'll-slide-next' : shiftDir === 'prev' ? 'll-slide-prev' : ''
              }`}
            >
              {cells.map((cell) => {
                if (cell.day === null) return <div key={cell.iso} aria-hidden="true" />;
                const selected = selectedDates.has(cell.iso);
                const isToday = cell.iso === todayIso;
                const inBudgetWindow = Boolean(
                  budget && cell.iso >= budget.startDate && cell.iso <= budget.endDate,
                );
                return (
                  <button
                    key={cell.iso}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleDate(cell.iso)}
                    className={`ll-press h-8 rounded-lg font-mono text-[11px] tabular-nums flex items-center justify-center cursor-pointer ${
                      selected
                        ? 'bg-white/30 border border-white/75 text-white font-bold shadow-xs backdrop-blur-xs'
                        : isToday
                          ? 'bg-white/10 border border-white/60 text-white font-bold hover:bg-white/20'
                          : inBudgetWindow
                            ? 'bg-white/15 text-white font-medium hover:bg-white/25'
                            : 'bg-transparent text-white/85 hover:bg-white/15 hover:text-white'
                    } ${selected && isToday ? 'ring-1 ring-white/80' : ''}`}
                  >
                    {cell.day}
                  </button>
                );
              })}
            </div>

            <p className="mt-2 text-[10px] text-white/85 text-center">
              Tap dates to toggle spending days
              {lastSelectedIso ? ` · Last: ${formatShortDate(lastSelectedIso)}` : ''}
            </p>
          </div>
        </div>

        <div className="px-3.5 py-2.5 border-t border-[var(--ll-border-soft)] shrink-0 bg-[var(--ll-surface)] space-y-2">
          <p className="text-[10.5px] text-[var(--ll-text-muted)] text-center leading-snug">
            Forecasts are estimates based on your selected numbers and are not guaranteed outcomes.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="w-full h-10 text-xs font-semibold text-white bg-[var(--ll-accent)] hover:bg-[var(--ll-accent-hover)] rounded-xl transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Account, CurrencyCode, LedgerEntry } from '../types/budget';
import { formatMoney, isAccountIncluded, roundMoney, todayIsoDate } from '../lib/format';

interface SpendingCalendarProps {
  accounts: Account[];
  entries: LedgerEntry[];
  currency: CurrencyCode;
  selectedAccountId: string | 'all';
  onSelectDate: (isoDate: string) => void;
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function toIso(year: number, monthIndex: number, day: number): string {
  const m = String(monthIndex + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

export function SpendingCalendar({
  accounts,
  entries,
  currency,
  selectedAccountId,
  onSelectDate,
}: SpendingCalendarProps) {
  const todayIso = todayIsoDate();
  const [viewYear, setViewYear] = useState(() => Number(todayIso.slice(0, 4)));
  const [viewMonth, setViewMonth] = useState(() => Number(todayIso.slice(5, 7)) - 1);
  const [shiftDir, setShiftDir] = useState<'next' | 'prev' | null>(null);

  const scopedIds = useMemo(() => {
    if (selectedAccountId !== 'all') return new Set([selectedAccountId]);
    return new Set(accounts.filter(isAccountIncluded).map((a) => a.id));
  }, [accounts, selectedAccountId]);

  const byDay = useMemo(() => {
    const map = new Map<string, { spent: number; income: number; count: number }>();
    for (const e of entries) {
      if (!scopedIds.has(e.accountId)) continue;
      const cur = map.get(e.entryDate) ?? { spent: 0, income: 0, count: 0 };
      if (e.kind === 'purchase') {
        cur.spent = roundMoney(cur.spent + Math.abs(e.amount));
      } else if (e.kind === 'income') {
        cur.income = roundMoney(cur.income + e.amount);
      } else if (e.amount < 0) {
        cur.spent = roundMoney(cur.spent + Math.abs(e.amount));
      } else if (e.amount > 0) {
        cur.income = roundMoney(cur.income + e.amount);
      }
      cur.count += 1;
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
    for (const [iso, vals] of byDay.entries()) {
      if (!iso.startsWith(monthPrefix)) continue;
      spent = roundMoney(spent + vals.spent);
      income = roundMoney(income + vals.income);
    }
    return { spent, income };
  }, [byDay, monthPrefix]);

  const cells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1);
    const startWeekday = (firstDay.getDay() + 6) % 7; // Monday = 0
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const list: Array<{ day: number | null; iso: string }> = [];
    for (let i = 0; i < startWeekday; i += 1) {
      list.push({ day: null, iso: `empty-start-${i}` });
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      list.push({ day: d, iso: toIso(viewYear, viewMonth, d) });
    }
    const remainder = list.length % 7;
    if (remainder !== 0) {
      for (let i = 0; i < 7 - remainder; i += 1) {
        list.push({ day: null, iso: `empty-end-${i}` });
      }
    }
    return list;
  }, [viewYear, viewMonth]);

  const weekRows = Math.ceil(cells.length / 7);

  const shiftMonth = (delta: -1 | 1) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setShiftDir(delta === 1 ? 'next' : 'prev');
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  return (
    <section className="flex-1 min-h-0 flex flex-col rounded-2xl overflow-hidden bg-white/50 dark:bg-white/[0.05] backdrop-blur-xl border border-white/60 dark:border-white/10 shadow-sm">
      {/* Glassy header with crisp orange text accents */}
      <div className="px-4 sm:px-6 py-3 sm:py-4 border-b border-black/5 dark:border-white/10 flex items-center justify-between gap-3 shrink-0">
        <div className="min-w-0">
          <h3 className="font-display text-lg sm:text-2xl font-bold text-[#FF5500] tracking-tight truncate">
            {monthLabel}
          </h3>
          <p className="text-xs sm:text-sm font-mono tabular-nums mt-0.5 flex flex-wrap items-center gap-x-2">
            <span className="font-semibold text-[#C2410C] dark:text-[#FF7A33]">
              Out {formatMoney(monthTotals.spent, currency, { compact: monthTotals.spent >= 10000 })}
            </span>
            <span className="text-slate-400/60">·</span>
            <span className="font-semibold text-emerald-700 dark:text-emerald-400">
              In {formatMoney(monthTotals.income, currency, { compact: monthTotals.income >= 10000 })}
            </span>
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
            aria-label="Previous month"
            className="ll-press w-9 h-9 sm:w-10 sm:h-10 inline-flex items-center justify-center rounded-xl bg-white/50 dark:bg-white/[0.06] text-[#C2410C] dark:text-[#FF7A33] hover:bg-white/80 dark:hover:bg-white/15 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
          <button
            type="button"
            onClick={() => shiftMonth(1)}
            aria-label="Next month"
            className="ll-press w-9 h-9 sm:w-10 sm:h-10 inline-flex items-center justify-center rounded-xl bg-white/50 dark:bg-white/[0.06] text-[#C2410C] dark:text-[#FF7A33] hover:bg-white/80 dark:hover:bg-white/15 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
        </div>
      </div>

      {/* Borderless glassy calendar grid with red ping dot (net loss) / green dot (net gain) */}
      <div className="flex-1 min-h-0 flex flex-col p-2.5 sm:p-4">
        <div className="grid grid-cols-7 gap-1 sm:gap-1.5 mb-1.5 shrink-0">
          {WEEKDAYS.map((wd) => (
            <div
              key={wd}
              className="text-center text-[11px] sm:text-xs font-bold uppercase tracking-wider text-[#C2410C] dark:text-[#FF7A33] py-1 select-none"
            >
              {wd}
            </div>
          ))}
        </div>

        <div
          key={monthPrefix}
          className={`flex-1 min-h-0 grid grid-cols-7 gap-1 sm:gap-1.5 ${
            shiftDir === 'next' ? 'll-slide-next' : shiftDir === 'prev' ? 'll-slide-prev' : ''
          }`}
          style={{ gridTemplateRows: `repeat(${weekRows}, minmax(0, 1fr))` }}
        >
          {cells.map((cell) => {
            if (cell.day === null) {
              return <div key={cell.iso} aria-hidden="true" />;
            }
            const info = byDay.get(cell.iso);
            const isToday = cell.iso === todayIso;
            const net = info ? roundMoney(info.income - info.spent) : 0;
            const isNetLoss = Boolean(info && info.spent > info.income && Math.abs(net) > 0.004);
            const isNetGain = Boolean(info && info.income > info.spent && Math.abs(net) > 0.004);

            return (
              <button
                key={cell.iso}
                type="button"
                onClick={() => onSelectDate(cell.iso)}
                className={`ll-press min-h-[50px] sm:min-h-[64px] rounded-xl flex flex-col items-center justify-center gap-1.5 cursor-pointer ${
                  isToday
                    ? 'bg-[#FF5500]/15 dark:bg-[#FF5500]/20 hover:bg-[#FF5500]/25'
                    : 'bg-transparent hover:bg-white/50 dark:hover:bg-white/[0.07]'
                }`}
              >
                <span
                  className={`text-base sm:text-lg font-mono tabular-nums leading-none ${
                    isToday
                      ? 'font-extrabold text-[#FF5500]'
                      : isNetLoss
                        ? 'font-bold text-[#C2410C] dark:text-[#FF8547]'
                        : isNetGain
                          ? 'font-bold text-slate-900 dark:text-white'
                          : 'font-medium text-slate-800 dark:text-slate-200'
                  }`}
                >
                  {cell.day}
                </span>

                {isNetLoss ? (
                  <span className="relative flex h-2.5 w-2.5" aria-label="Net negative day">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-500" />
                  </span>
                ) : isNetGain ? (
                  <span
                    className="inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"
                    aria-label="Net positive day"
                  />
                ) : (
                  <span className="h-2.5 w-2.5" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>

        {/* Minimal legend */}
        <div className="pt-2 flex items-center justify-end gap-4 px-2 text-[11px] text-[#C2410C]/80 dark:text-[#FF8547]/80 shrink-0">
          <span className="inline-flex items-center gap-1.5">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-70" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-red-500" />
            </span>
            More spent
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-flex rounded-full h-2 w-2 bg-emerald-500" />
            More gained
          </span>
        </div>
      </div>
    </section>
  );
}

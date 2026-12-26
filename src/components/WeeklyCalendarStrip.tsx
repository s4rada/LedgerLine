import type { RefObject } from 'react';
import { memo, useMemo } from 'react';
import type { Account, CurrencyCode, LedgerEntry } from '../types/budget';
import { formatMoney, isAccountIncluded, roundMoney, todayIsoDate } from '../lib/format';

interface WeeklyCalendarStripProps {
  variant: 'compact' | 'detailed' | 'morph';
  accounts: Account[];
  entries: LedgerEntry[];
  currency: CurrencyCode;
  selectedAccountId: string | 'all';
  onSelectDate: (isoDate: string) => void;
  totalsRef?: RefObject<HTMLDivElement | null>;
}

const WEEKDAYS_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WEEKDAYS_TINY = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

function parseIsoLocal(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function toIsoLocal(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getWeekStart(iso: string): Date {
  const d = parseIsoLocal(iso);
  const mondayIndex = (d.getDay() + 6) % 7; // Monday = 0
  d.setDate(d.getDate() - mondayIndex);
  return d;
}

function formatWeekRange(start: Date): string {
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  const sameMonth = start.getMonth() === end.getMonth();
  const startStr = start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const endStr = sameMonth
    ? String(end.getDate())
    : end.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return `${startStr} – ${endStr}`;
}

interface DaySummary {
  iso: string;
  dayNum: number;
  shortLabel: string;
  tinyLabel: string;
  isToday: boolean;
  isNetLoss: boolean;
  isNetGain: boolean;
  net: number;
}

export const WeeklyCalendarStrip = memo(function WeeklyCalendarStrip({
  variant,
  accounts,
  entries,
  currency,
  selectedAccountId,
  onSelectDate,
  totalsRef,
}: WeeklyCalendarStripProps) {
  const todayIso = todayIsoDate();

  const scopedIds = useMemo(() => {
    if (selectedAccountId !== 'all') return new Set([selectedAccountId]);
    return new Set(accounts.filter(isAccountIncluded).map((a) => a.id));
  }, [accounts, selectedAccountId]);

  const byDay = useMemo(() => {
    const map = new Map<string, { spent: number; income: number }>();
    for (const e of entries) {
      if (!scopedIds.has(e.accountId)) continue;
      const cur = map.get(e.entryDate) ?? { spent: 0, income: 0 };
      if (e.kind === 'purchase') {
        cur.spent = roundMoney(cur.spent + Math.abs(e.amount));
      } else if (e.kind === 'income') {
        cur.income = roundMoney(cur.income + e.amount);
      } else if (e.amount < 0) {
        cur.spent = roundMoney(cur.spent + Math.abs(e.amount));
      } else if (e.amount > 0) {
        cur.income = roundMoney(cur.income + e.amount);
      }
      map.set(e.entryDate, cur);
    }
    return map;
  }, [entries, scopedIds]);

  const { days, weekRange, weekSpent, weekIncome, weekNet } = useMemo(() => {
    const start = getWeekStart(todayIso);
    const list: DaySummary[] = [];
    let spent = 0;
    let income = 0;

    for (let i = 0; i < 7; i += 1) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const iso = toIsoLocal(d);
      const info = byDay.get(iso);
      const daySpent = info?.spent ?? 0;
      const dayIncome = info?.income ?? 0;
      const net = roundMoney(dayIncome - daySpent);

      spent = roundMoney(spent + daySpent);
      income = roundMoney(income + dayIncome);

      list.push({
        iso,
        dayNum: d.getDate(),
        shortLabel: WEEKDAYS_SHORT[i],
        tinyLabel: WEEKDAYS_TINY[i],
        isToday: iso === todayIso,
        isNetLoss: daySpent > dayIncome && Math.abs(net) > 0.004,
        isNetGain: dayIncome > daySpent && Math.abs(net) > 0.004,
        net,
      });
    }

    return {
      days: list,
      weekRange: formatWeekRange(start),
      weekSpent: spent,
      weekIncome: income,
      weekNet: roundMoney(income - spent),
    };
  }, [todayIso, byDay]);

  const isExpandedStyle = variant === 'detailed' || variant === 'morph';

  const dayGrid = (
    <div className="grid grid-cols-7 w-full">
      {days.map((day) => (
        <button
          key={day.iso}
          type="button"
          onClick={() => onSelectDate(day.iso)}
          tabIndex={variant === 'morph' ? -1 : undefined}
          aria-label={`${day.shortLabel} ${day.dayNum}: ${
            day.isNetLoss
              ? `Spent more by ${formatMoney(Math.abs(day.net), currency)}`
              : day.isNetGain
                ? `Gained more by ${formatMoney(day.net, currency)}`
                : 'No net change'
          }`}
          className="ll-press flex flex-col items-center justify-center gap-1.5 py-1.5 bg-transparent hover:opacity-75 transition-opacity cursor-pointer"
        >
          <span
            className={`text-[10px] font-medium uppercase tracking-wider leading-none ${
              day.isToday
                ? 'text-[#FF5500] font-semibold'
                : 'text-slate-900/50 dark:text-white/50'
            }`}
          >
            <span className="sm:hidden">{day.tinyLabel}</span>
            <span className="hidden sm:inline">{day.shortLabel}</span>
          </span>

          <span
            className={`font-mono tabular-nums leading-none inline-flex items-center justify-center ${
              isExpandedStyle ? 'text-[15px] sm:text-base w-8 h-8' : 'text-[13px] sm:text-[15px] w-7 h-7'
            } rounded-full ${
              day.isToday
                ? 'bg-[#FF5500] text-white font-bold'
                : 'text-slate-900 dark:text-white font-semibold'
            }`}
          >
            {day.dayNum}
          </span>

          <span className="flex items-center justify-center h-2" aria-hidden="true">
            {day.isNetLoss ? (
              <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
            ) : day.isNetGain ? (
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            ) : (
              <span className="w-1.5 h-1.5" />
            )}
          </span>
        </button>
      ))}
    </div>
  );

  if (variant === 'compact') {
    return (
      <div className="w-full h-full flex flex-col justify-center px-3 sm:px-8 py-1.5">
        <div className="w-full max-w-[1220px] mx-auto flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2 px-1">
            <span className="text-[11px] font-medium text-slate-900/70 dark:text-white/75 tracking-tight">
              This week <span className="text-slate-900/40 dark:text-white/40 font-mono ml-1">{weekRange}</span>
            </span>
          </div>
          {dayGrid}
        </div>
      </div>
    );
  }

  return (
    <section
      className={
        variant === 'morph'
          ? 'w-full h-full flex flex-col justify-center px-1 py-1.5 sm:py-2 space-y-2'
          : 'px-1 py-1.5 sm:py-2 space-y-2'
      }
    >
      <div className="flex items-baseline justify-between gap-3 flex-wrap px-1">
        <div className="flex items-baseline gap-2 min-w-0">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white tracking-tight">
            This week
          </h2>
          <span className="text-xs font-mono text-slate-900/45 dark:text-white/45 tabular-nums">
            {weekRange}
          </span>
        </div>

        <div
          ref={totalsRef}
          className="flex items-center gap-3 font-mono text-[11px] tabular-nums"
          style={variant === 'morph' ? { opacity: 0, willChange: 'opacity, transform' } : undefined}
        >
          <span className="text-red-600 dark:text-red-400">
            -{formatMoney(weekSpent, currency, { compact: weekSpent >= 10000 })}
          </span>
          <span className="text-emerald-600 dark:text-emerald-400">
            +{formatMoney(weekIncome, currency, { compact: weekIncome >= 10000 })}
          </span>
          <span
            className={`font-semibold ${
              weekNet > 0.004
                ? 'text-emerald-600 dark:text-emerald-400'
                : weekNet < -0.004
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-slate-900/70 dark:text-white/70'
            }`}
          >
            {formatMoney(weekNet, currency, {
              signed: Math.abs(weekNet) > 0.004,
              compact: Math.abs(weekNet) >= 10000,
            })}
          </span>
        </div>
      </div>

      {dayGrid}
    </section>
  );
});

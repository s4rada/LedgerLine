import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Plus,
  Target,
} from 'lucide-react';
import {
  type Account,
  type CurrencyCode,
  type LedgerEntry,
} from '../types/budget';
import {
  computeAccountMetrics,
  formatMoney,
  formatPercent,
  isAccountIncluded,
} from '../lib/format';

interface AccountsCarouselProps {
  accounts: Account[];
  entries: LedgerEntry[];
  currency: CurrencyCode;
  selectedAccountId: string | 'all';
  onOpenPopup: (initialAccountId: string | null) => void;
  onToggleInclude: (accountId: string, nextValue: boolean) => Promise<void>;
  onAddAccount: () => void;
}

export const AccountsCarousel = memo(function AccountsCarousel({
  accounts,
  entries,
  currency,
  selectedAccountId,
  onOpenPopup,
  onToggleInclude,
  onAddAccount,
}: AccountsCarouselProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const scrollRafRef = useRef<number | null>(null);

  const syncScrollState = () => {
    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = window.requestAnimationFrame(() => {
      scrollRafRef.current = null;
      const el = scrollerRef.current;
      if (!el) return;
      const nextPrev = el.scrollLeft > 4;
      const nextNext = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
      setCanPrev((prev) => (prev === nextPrev ? prev : nextPrev));
      setCanNext((prev) => (prev === nextNext ? prev : nextNext));
      const firstCard = el.querySelector<HTMLElement>('[data-account-card="true"]');
      if (firstCard && firstCard.offsetWidth > 0) {
        const gap = 8;
        const idx = Math.max(
          0,
          Math.min(accounts.length - 1, Math.round(el.scrollLeft / (firstCard.offsetWidth + gap))),
        );
        setActiveIndex((prev) => (prev === idx ? prev : idx));
      }
    });
  };

  useEffect(() => {
    syncScrollState();
    const onResize = () => syncScrollState();
    window.addEventListener('resize', onResize, { passive: true });
    return () => {
      window.removeEventListener('resize', onResize);
      if (scrollRafRef.current !== null) {
        window.cancelAnimationFrame(scrollRafRef.current);
        scrollRafRef.current = null;
      }
    };
  }, [accounts.length]);

  const scrollByCard = (dir: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * el.clientWidth * 0.52, behavior: 'smooth' });
  };

  const handleToggle = async (acc: Account) => {
    setTogglingId(acc.id);
    try {
      await onToggleInclude(acc.id, !isAccountIncluded(acc));
    } finally {
      setTogglingId(null);
    }
  };

  const [collapsed, setCollapsed] = useState(true);

  const includedCount = accounts.filter(isAccountIncluded).length;

  const entriesByAccount = useMemo(() => {
    const map = new Map<string, LedgerEntry[]>();
    for (const e of entries) {
      const bucket = map.get(e.accountId);
      if (bucket) bucket.push(e);
      else map.set(e.accountId, [e]);
    }
    return map;
  }, [entries]);

  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={() => setCollapsed(!collapsed)}
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Expand accounts section' : 'Collapse accounts section'}
            className="flex items-center gap-1.5 min-w-0 text-left group cursor-pointer"
          >
            <ChevronRight
              className={`w-4 h-4 text-[#FF5500] transition-transform duration-200 ${
                collapsed ? '' : 'rotate-90'
              }`}
            />
            <h2 className="text-sm font-semibold text-[#FF5500] transition-colors">
              Accounts
            </h2>
          </button>
          <button
            type="button"
            onClick={() => onOpenPopup(null)}
            className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#C2410C] hover:underline cursor-pointer"
          >
            All ({accounts.length})
          </button>
          <span className="text-[11px] text-slate-400">
            · {includedCount} in total
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {!collapsed && accounts.length > 2 && (
            <div className="hidden sm:flex items-center gap-1 mr-0.5">
              <button
                type="button"
                onClick={() => scrollByCard(-1)}
                disabled={!canPrev}
                aria-label="Scroll accounts left"
                className="w-7 h-7 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => scrollByCard(1)}
                disabled={!canNext}
                aria-label="Scroll accounts right"
                className="w-7 h-7 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onAddAccount}
            className="inline-flex items-center gap-1 px-2 h-7 text-[11px] font-semibold text-[#FF5500] bg-white border border-[#FFD0B8] rounded-lg hover:bg-[#FFF2EB] hover:border-[#FF5500] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            Add
          </button>
        </div>
      </div>

      {!collapsed && (
        <>
          {/* Compact 2-up bank pop-up windows */}
          <div
            ref={scrollerRef}
            onScroll={syncScrollState}
            className="flex overflow-x-auto snap-x snap-mandatory gap-2 no-scrollbar pb-0.5 -mx-3 px-3 sm:mx-0 sm:px-0"
          >
        {accounts.map((acc) => {
          const accEntries = entriesByAccount.get(acc.id) ?? [];
          const m = computeAccountMetrics(acc, accEntries);
          const included = isAccountIncluded(acc);
          const isSelected = selectedAccountId === acc.id;
          const clampedBar = Math.min(100, Math.max(0, m.usedPercentOfThreshold));
          const barColor =
            m.status === 'exceeded'
              ? '#DC2626'
              : m.status === 'warning'
                ? '#D97706'
                : m.status === 'safe'
                  ? '#16A34A'
                  : '#94A3B8';

          return (
            <article
              key={acc.id}
              data-account-card="true"
              className={`snap-start shrink-0 w-[calc(50%-4px)] sm:w-[calc(33.333%-6px)] rounded-2xl border shadow-xs overflow-hidden transition-colors ${
                isSelected
                  ? 'bg-[#FFF2EB]/55 border-[#FF5500]'
                  : included
                    ? 'bg-white border-slate-200 hover:border-slate-300'
                    : 'bg-slate-50/80 border-slate-200 border-dashed'
              }`}
            >
              {/* Compact neon orange bar */}
              <div className="px-2.5 py-1.5 bg-[#FF5500] border-b border-[#E64D00] flex items-center justify-between gap-1">
                <button
                  type="button"
                  onClick={() => onOpenPopup(acc.id)}
                  className="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer group"
                >
                  <span
                    className="inline-block w-1.5 h-1.5 rounded-full shrink-0 ring-1 ring-white/80"
                    style={{ backgroundColor: acc.color }}
                    aria-hidden="true"
                  />
                  <span className="text-[11px] font-semibold text-white truncate group-hover:underline">
                    {acc.name}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={togglingId === acc.id}
                  onClick={() => handleToggle(acc)}
                  aria-label={
                    included
                      ? `Exclude ${acc.name} from total`
                      : `Include ${acc.name} in total`
                  }
                  aria-pressed={included}
                  title={included ? 'Included in total' : 'Excluded from total'}
                  className={`w-3.5 h-3.5 rounded border inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:opacity-50 ${
                    included
                      ? 'bg-white border-white text-[#FF5500]'
                      : 'bg-transparent border-white/60 text-transparent hover:border-white'
                  }`}
                >
                  <Check className="w-2.5 h-2.5" strokeWidth={3} />
                </button>
              </div>

              {/* Compact bank pop-up body */}
              <button
                type="button"
                onClick={() => onOpenPopup(acc.id)}
                className="ll-press w-full px-2.5 py-2 text-left block group cursor-pointer"
              >
                <div className="flex items-baseline justify-between gap-1">
                  <p className="font-mono text-sm sm:text-base font-semibold text-slate-900 tabular-nums truncate">
                    {formatMoney(acc.currentBalance, currency)}
                  </p>
                  <ChevronRight className="w-3 h-3 text-[#FF5500]/60 group-hover:text-[#FF5500] shrink-0 transition-colors" />
                </div>

                {acc.trackStartingTotal === false ? (
                  <p className="text-[10px] font-medium text-slate-400">Live total</p>
                ) : (
                  <p
                    className={`inline-flex items-center gap-0.5 text-[10px] font-mono font-medium tabular-nums ${
                      m.deltaAmount > 0.004
                        ? 'text-emerald-700'
                        : m.deltaAmount < -0.004
                          ? 'text-red-700'
                          : 'text-slate-500'
                    }`}
                  >
                    {m.deltaAmount > 0.004 ? (
                      <ArrowUpRight className="w-2.5 h-2.5 shrink-0" />
                    ) : m.deltaAmount < -0.004 ? (
                      <ArrowDownRight className="w-2.5 h-2.5 shrink-0" />
                    ) : null}
                    <span className="truncate">
                      {formatMoney(m.deltaAmount, currency, { signed: true, compact: true })} (
                      {formatPercent(m.deltaPercent, true)})
                    </span>
                  </p>
                )}

                <div className="mt-1.5 flex items-center gap-1.5">
                  <div className="flex-1 h-1 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                      style={{ width: `${clampedBar}%`, backgroundColor: barColor }}
                    />
                  </div>
                  <span className="font-mono text-[9px] text-slate-500 tabular-nums shrink-0">
                    {m.status === 'unconfigured' ? '—' : `${m.usedPercentOfThreshold.toFixed(0)}%`}
                  </span>
                </div>

                {m.goalTarget !== null && (
                  <div className="mt-1 flex items-center justify-between gap-1 text-[9px] font-mono tabular-nums">
                    <span className="inline-flex items-center gap-0.5 text-[#C2410C] font-semibold truncate">
                      <Target className="w-2.5 h-2.5 shrink-0" />
                      {formatMoney(m.goalTarget, currency, { compact: m.goalTarget >= 1000 })}
                    </span>
                    <span
                      className={`shrink-0 font-semibold ${
                        m.goalReached ? 'text-emerald-700' : 'text-slate-500'
                      }`}
                    >
                      {Math.min(999, m.goalPercent).toFixed(0)}%
                    </span>
                  </div>
                )}
              </button>
            </article>
          );
        })}
      </div>

      {accounts.length > 2 && accounts.length <= 8 && (
        <div className="flex items-center justify-center gap-1" aria-hidden="true">
          {Array.from({ length: Math.max(1, accounts.length - 1) }).map((_, i) => (
            <span
              key={i}
              className={`h-1 rounded-full transition-[width,background-color] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                activeIndex === i ? 'w-4 bg-[#FF5500]' : 'w-1 bg-slate-300'
              }`}
            />
          ))}
        </div>
      )}
        </>
      )}
    </section>
  );
});

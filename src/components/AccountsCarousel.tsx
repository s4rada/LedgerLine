import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Plus,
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
        const gap = 10;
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
    el.scrollBy({ left: dir * el.clientWidth * 0.65, behavior: 'smooth' });
  };

  const handleToggle = async (acc: Account) => {
    setTogglingId(acc.id);
    try {
      await onToggleInclude(acc.id, !isAccountIncluded(acc));
    } finally {
      setTogglingId(null);
    }
  };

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
    <section className="space-y-3">
      <div className="flex items-baseline justify-between gap-2 px-0.5">
        <div className="flex items-baseline gap-2.5 min-w-0">
          <h2 className="font-editorial text-[20px] font-semibold text-slate-900 tracking-[-0.02em]">
            Accounts
          </h2>
          <span className="text-xs text-slate-500 tabular-nums">
            {includedCount} of {accounts.length}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {accounts.length > 2 && (
            <div className="hidden sm:flex items-center gap-1 mr-1">
              <button
                type="button"
                onClick={() => scrollByCard(-1)}
                disabled={!canPrev}
                aria-label="Scroll accounts left"
                className="w-8 h-8 inline-flex items-center justify-center rounded-full border border-slate-200/80 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => scrollByCard(1)}
                disabled={!canNext}
                aria-label="Scroll accounts right"
                className="w-8 h-8 inline-flex items-center justify-center rounded-full border border-slate-200/80 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => onOpenPopup(null)}
            className="px-2.5 h-8 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
          >
            See all
          </button>

          <button
            type="button"
            onClick={onAddAccount}
            aria-label="Add account"
            className="ll-press inline-flex items-center gap-1 px-3 h-8 text-xs font-semibold text-[#C2410C] bg-[#FFF2EB] rounded-full hover:bg-[#FFE6D8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add
          </button>
        </div>
      </div>

      {/* Horizontal Wallet-style Account Cards (edge-to-edge swipe on mobile) */}
      <div
        ref={scrollerRef}
        onScroll={syncScrollState}
        className="flex overflow-x-auto snap-x snap-mandatory gap-3 no-scrollbar pb-1 -mx-4 px-4 sm:mx-0 sm:px-0"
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
              className={`ll-card-play snap-start shrink-0 w-[72%] sm:w-[calc(33.333%-8px)] rounded-[24px] border relative overflow-hidden ${
                isSelected
                  ? 'bg-white border-[#FF5500] ring-1 ring-[#FF5500]/20'
                  : included
                    ? 'bg-white border-slate-200/80 hover:border-slate-300'
                    : 'bg-slate-50/70 border-slate-200/60 opacity-80'
              }`}
              style={{
                backgroundImage: included
                  ? `radial-gradient(85% 75% at 100% 0%, ${acc.color}16 0%, transparent 65%)`
                  : undefined,
              }}
            >
              <div className="p-3.5 flex flex-col gap-2.5">
                {/* Top row: functional account dot + name + generous include toggle */}
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenPopup(acc.id)}
                    className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer group"
                  >
                    <span
                      className="inline-block w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: acc.color }}
                      aria-hidden="true"
                    />
                    <span className="text-[13px] font-semibold text-slate-900 truncate group-hover:text-[#FF5500] transition-colors">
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
                    className="w-8 h-8 -mr-1.5 -my-1.5 inline-flex items-center justify-center shrink-0 rounded-full hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <span
                      className={`w-5 h-5 rounded-full border inline-flex items-center justify-center transition-colors ${
                        included
                          ? 'bg-[#FF5500] border-[#FF5500] text-white'
                          : 'bg-transparent border-slate-300 text-transparent'
                      }`}
                    >
                      <Check className="w-3 h-3" strokeWidth={3} />
                    </span>
                  </button>
                </div>

                {/* Main tappable balance body */}
                <button
                  type="button"
                  onClick={() => onOpenPopup(acc.id)}
                  className="ll-press w-full text-left block cursor-pointer"
                >
                  <p className="font-mono text-xl font-bold text-slate-900 tabular-nums tracking-tight leading-none truncate">
                    {formatMoney(acc.currentBalance, currency)}
                  </p>

                  <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                    {acc.trackStartingTotal === false ? (
                      <span className="text-slate-400 font-sans">Live total</span>
                    ) : (
                      <span
                        className={`inline-flex items-center gap-0.5 font-medium truncate ${
                          m.deltaAmount > 0.004
                            ? 'text-emerald-700'
                            : m.deltaAmount < -0.004
                              ? 'text-red-700'
                              : 'text-slate-500'
                        }`}
                      >
                        {m.deltaAmount > 0.004 ? (
                          <ArrowUpRight className="w-3 h-3 shrink-0" />
                        ) : m.deltaAmount < -0.004 ? (
                          <ArrowDownRight className="w-3 h-3 shrink-0" />
                        ) : null}
                        <span className="truncate">
                          {formatMoney(m.deltaAmount, currency, { signed: true, compact: true })} ·{' '}
                          {formatPercent(m.deltaPercent, true)}
                        </span>
                      </span>
                    )}

                    {m.status !== 'unconfigured' && (
                      <span className="text-slate-500 shrink-0">
                        {m.usedPercentOfThreshold.toFixed(0)}%
                      </span>
                    )}
                  </div>

                  {/* Single slim progress hairline */}
                  <div className="mt-2 h-1 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                      style={{ width: `${clampedBar}%`, backgroundColor: barColor }}
                    />
                  </div>

                  {m.goalTarget !== null && (
                    <p className="mt-1.5 text-[11px] text-slate-500 font-mono tabular-nums truncate">
                      Goal {formatMoney(m.goalTarget, currency, { compact: m.goalTarget >= 1000 })}
                      <span aria-hidden="true"> · </span>
                      <span className={m.goalReached ? 'text-emerald-700 font-semibold' : 'text-slate-700 font-medium'}>
                        {Math.min(999, m.goalPercent).toFixed(0)}%
                      </span>
                    </p>
                  )}
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {accounts.length > 2 && accounts.length <= 8 && (
        <div className="flex items-center justify-center gap-1.5" aria-hidden="true">
          {Array.from({ length: Math.min(accounts.length, 6) }).map((_, i) => (
            <span
              key={i}
              className={`h-1 rounded-full transition-[width,background-color] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                Math.min(activeIndex, 5) === i ? 'w-4 bg-slate-900/40 dark:bg-white/50' : 'w-1 bg-slate-300'
              }`}
            />
          ))}
        </div>
      )}
    </section>
  );
});

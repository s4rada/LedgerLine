import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import {
  type Account,
  type CurrencyCode,
  type LedgerEntry,
} from '../types/budget';
import { formatMoney } from '../lib/format';
import { computeNetWorthSummary } from '../lib/financeInsights';
import { AccountDebitDetail } from './AccountDebitDetail';
import { AccountCardDeck } from './AccountCardDeck';

interface ThresholdOverviewProps {
  accounts: Account[];
  entries: LedgerEntry[];
  currency: CurrencyCode;
  selectedAccountId: string | 'all';
  onSelectAccount: (id: string | 'all') => void;
  onToggleInclude: (accountId: string, nextValue: boolean) => Promise<void>;
  onLogPurchase: (accountId: string) => void;
  onAdjustBalance: (account: Account) => void;
  onEditAccount: (account: Account) => void;
  onDeleteAccount: (accountId: string) => Promise<void>;
  onEditEntry?: (entry: LedgerEntry) => void;
  onDeleteEntry?: (entry: LedgerEntry) => Promise<void>;
  onTransfer?: () => void;
}

export const ThresholdOverview = memo(function ThresholdOverview({
  accounts,
  entries,
  currency,
  selectedAccountId,
  onSelectAccount,
  onToggleInclude,
  onLogPurchase,
  onAdjustBalance,
  onEditAccount,
  onDeleteAccount,
  onEditEntry,
  onDeleteEntry,
  onTransfer,
}: ThresholdOverviewProps) {
  const [detailAccountId, setDetailAccountId] = useState<string | null>(null);

  const stackRef = useRef<HTMLDivElement | null>(null);
  const detailLayerRef = useRef<HTMLDivElement | null>(null);
  const underlayLayerRef = useRef<HTMLDivElement | null>(null);
  const dismissTimerRef = useRef<number | null>(null);
  const dismissSlideRef = useRef<(() => void) | null>(null);

  const detailAccount = useMemo(
    () => (detailAccountId ? accounts.find((a) => a.id === detailAccountId) ?? null : null),
    [accounts, detailAccountId],
  );

  // Interactive 1:1 finger-tracking swipe left-to-right back gesture (full-page slide with parallax reveal)
  useEffect(() => {
    const stack = stackRef.current;
    const detailEl = detailLayerRef.current;
    const underlayEl = underlayLayerRef.current;
    if (!detailAccount || !stack || !detailEl || !underlayEl) return;

    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastTime = 0;
    let velocityX = 0;
    let currentDx = 0;
    let axis: 'none' | 'horizontal' | 'vertical' = 'none';
    let width = stack.clientWidth || window.innerWidth;
    let dismissing = false;

    const resetStyles = (animate: boolean) => {
      const ease = '280ms cubic-bezier(0.32, 0.72, 0, 1)';
      detailEl.style.transition = animate ? `transform ${ease}, box-shadow ${ease}` : 'none';
      detailEl.style.transform = 'translate3d(0px, 0px, 0px)';
      detailEl.style.boxShadow = 'none';
      underlayEl.style.transition = animate ? `transform ${ease}, opacity ${ease}` : 'none';
      underlayEl.style.transform = 'translate3d(-32px, 0px, 0px)';
      if (animate) {
        if (dismissTimerRef.current !== null) window.clearTimeout(dismissTimerRef.current);
        dismissTimerRef.current = window.setTimeout(() => {
          dismissTimerRef.current = null;
          underlayEl.style.opacity = '0';
          underlayEl.style.visibility = 'hidden';
        }, 290);
      } else {
        underlayEl.style.opacity = '0';
        underlayEl.style.visibility = 'hidden';
      }
    };

    const applyProgress = (dx: number) => {
      const progress = Math.min(1, Math.max(0, dx / width));
      detailEl.style.transition = 'none';
      detailEl.style.transform = `translate3d(${dx}px, 0px, 0px)`;
      detailEl.style.boxShadow =
        dx > 1 ? '-18px 0 40px -12px rgba(15, 23, 42, 0.22)' : 'none';

      underlayEl.style.transition = 'none';
      underlayEl.style.visibility = 'visible';
      underlayEl.style.transform = `translate3d(${(-((1 - progress) * 32)).toFixed(1)}px, 0px, 0px)`;
      underlayEl.style.opacity = (0.76 + progress * 0.24).toFixed(3);
    };

    const finishDismiss = () => {
      if (dismissing) return;
      dismissing = true;
      width = stack.clientWidth || window.innerWidth;
      const scrollOffset =
        window.scrollY > 0 ? Math.min(window.scrollY, Math.max(0, detailEl.offsetHeight - 160)) : 0;
      underlayEl.style.top = `${scrollOffset}px`;
      underlayEl.style.visibility = 'visible';

      const ease = '260ms cubic-bezier(0.32, 0.72, 0, 1)';
      detailEl.style.transition = `transform ${ease}, box-shadow ${ease}`;
      detailEl.style.transform = `translate3d(${width + 28}px, 0px, 0px)`;
      detailEl.style.boxShadow = '-18px 0 40px -12px rgba(15, 23, 42, 0.16)';

      underlayEl.style.transition = `transform ${ease}, opacity ${ease}`;
      underlayEl.style.transform = 'translate3d(0px, 0px, 0px)';
      underlayEl.style.opacity = '1';

      if (dismissTimerRef.current !== null) window.clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = window.setTimeout(() => {
        dismissTimerRef.current = null;
        setDetailAccountId(null);
        window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      }, 260);
    };

    dismissSlideRef.current = finishDismiss;

    const onTouchStart = (e: TouchEvent) => {
      if (dismissing || e.touches.length !== 1) return;
      const target = e.target as HTMLElement | null;
      if (target && target.closest('input, textarea, select')) return;
      const t = e.touches[0];
      if (dismissTimerRef.current !== null) {
        window.clearTimeout(dismissTimerRef.current);
        dismissTimerRef.current = null;
      }
      width = stack.clientWidth || window.innerWidth;
      const scrollOffset =
        window.scrollY > 0 ? Math.min(window.scrollY, Math.max(0, detailEl.offsetHeight - 160)) : 0;
      underlayEl.style.top = `${scrollOffset}px`;
      startX = t.clientX;
      startY = t.clientY;
      lastX = t.clientX;
      lastTime = performance.now();
      velocityX = 0;
      currentDx = 0;
      axis = 'none';
    };

    const onTouchMove = (e: TouchEvent) => {
      if (dismissing || e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;

      if (axis === 'none') {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        if (dx > 0 && Math.abs(dx) > Math.abs(dy) * 1.15) {
          axis = 'horizontal';
        } else {
          axis = 'vertical';
          return;
        }
      }

      if (axis !== 'horizontal') return;
      e.preventDefault();

      const now = performance.now();
      const dt = Math.max(1, now - lastTime);
      const instantV = (t.clientX - lastX) / dt;
      velocityX = velocityX * 0.4 + instantV * 0.6;
      lastX = t.clientX;
      lastTime = now;

      // 1:1 tracking when swiping left-to-right; gentle rubber-band if pulled slightly left
      const nextDx =
        dx >= 0 ? Math.min(width, dx) : -Math.min(24, (-dx * 24) / (-dx + 80));
      currentDx = nextDx;
      applyProgress(nextDx);
    };

    const onTouchEnd = () => {
      if (dismissing) return;
      const prevAxis = axis;
      const dx = currentDx;
      const vx = velocityX;
      axis = 'none';
      currentDx = 0;
      velocityX = 0;

      if (prevAxis !== 'horizontal') return;

      const pastThreshold = dx >= width * 0.26;
      const fastFlick = dx >= 24 && vx >= 0.35;
      if (pastThreshold || fastFlick) {
        finishDismiss();
      } else {
        resetStyles(true);
      }
    };

    const onTouchCancel = () => {
      if (dismissing) return;
      axis = 'none';
      currentDx = 0;
      velocityX = 0;
      resetStyles(true);
    };

    resetStyles(false);
    stack.addEventListener('touchstart', onTouchStart, { passive: true });
    stack.addEventListener('touchmove', onTouchMove, { passive: false });
    stack.addEventListener('touchend', onTouchEnd, { passive: true });
    stack.addEventListener('touchcancel', onTouchCancel, { passive: true });

    return () => {
      dismissSlideRef.current = null;
      if (dismissTimerRef.current !== null) {
        window.clearTimeout(dismissTimerRef.current);
        dismissTimerRef.current = null;
      }
      stack.removeEventListener('touchstart', onTouchStart);
      stack.removeEventListener('touchmove', onTouchMove);
      stack.removeEventListener('touchend', onTouchEnd);
      stack.removeEventListener('touchcancel', onTouchCancel);
    };
  }, [detailAccount?.id]);

  const entriesByAccount = useMemo(() => {
    const map = new Map<string, LedgerEntry[]>();
    for (const e of entries) {
      const bucket = map.get(e.accountId);
      if (bucket) bucket.push(e);
      else map.set(e.accountId, [e]);
    }
    return map;
  }, [entries]);

  const netWorth = useMemo(() => computeNetWorthSummary(accounts), [accounts]);

  const handleOpenDetail = (acc: Account) => {
    onSelectAccount(acc.id);
    setDetailAccountId(acc.id);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const listCard = (
    <section className="ll-open-canvas max-w-lg mx-auto w-full flex flex-col justify-between gap-4">
      {/* Compact Net Worth Masthead (zero redundant heading) */}
      {accounts.length > 0 && (
        <div className="flex items-end justify-between gap-3 pb-3 border-b border-slate-200/80 px-0.5">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-500">
              Net worth
              <span className="text-slate-300 mx-1.5" aria-hidden="true">·</span>
              <span className="font-mono text-emerald-700 tabular-nums">
                {formatMoney(netWorth.assets, currency, { compact: netWorth.assets >= 100_000 })}
              </span>
              {netWorth.liabilities > 0 && (
                <>
                  <span className="text-slate-300 mx-1" aria-hidden="true">/</span>
                  <span className="font-mono text-red-700 tabular-nums">
                    -{formatMoney(netWorth.liabilities, currency, { compact: netWorth.liabilities >= 100_000 })}
                  </span>
                </>
              )}
            </p>
            <p
              className={`ll-editorial-num text-[30px] sm:text-[36px] font-semibold leading-none mt-1 truncate ${
                netWorth.netWorth < 0 ? 'text-red-700' : 'text-slate-900'
              }`}
            >
              {formatMoney(netWorth.netWorth, currency, {
                compact: Math.abs(netWorth.netWorth) >= 10_000_000,
              })}
            </p>
          </div>

          {onTransfer && accounts.length >= 2 && (
            <button
              type="button"
              onClick={onTransfer}
              className="ll-press inline-flex items-center gap-1.5 px-3.5 h-9 rounded-full text-xs font-semibold text-[#C2410C] bg-[#FFF2EB] border border-[#FFD0B8] hover:bg-[#FFE5D6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeftRight className="w-3.5 h-3.5 text-[#FF5500]" />
              Transfer
            </button>
          )}
        </div>
      )}

      <AccountCardDeck
        accounts={accounts}
        entriesByAccount={entriesByAccount}
        currency={currency}
        selectedAccountId={selectedAccountId}
        onOpenDetail={handleOpenDetail}
        onToggleInclude={onToggleInclude}
        onLogPurchase={onLogPurchase}
        onAdjustBalance={onAdjustBalance}
        onEditAccount={onEditAccount}
        onDeleteAccount={onDeleteAccount}
      />
    </section>
  );

  if (detailAccount) {
    return (
      <div
        ref={stackRef}
        data-no-pager="true"
        className="relative overflow-x-clip -mx-3 px-3 sm:-mx-6 sm:px-6 touch-pan-y"
      >
        <div
          ref={underlayLayerRef}
          aria-hidden="true"
          className="absolute inset-x-3 sm:inset-x-6 top-0 max-h-full overflow-hidden z-0 pointer-events-none will-change-transform"
          style={{ opacity: 0, visibility: 'hidden' }}
        >
          {listCard}
        </div>
        <div
          ref={detailLayerRef}
          className="relative z-10 -mx-3 px-3 sm:-mx-6 sm:px-6 -mb-[calc(92px+env(safe-area-inset-bottom))] pb-[calc(92px+env(safe-area-inset-bottom))] lg:-mb-8 lg:pb-8 min-h-[calc(100dvh-60px)] will-change-transform"
          style={{ backgroundColor: 'var(--ll-bg)' }}
        >
          <AccountDebitDetail
            account={detailAccount}
            entries={entries}
            currency={currency}
            onBack={() => {
              if (dismissSlideRef.current) {
                dismissSlideRef.current();
              } else {
                setDetailAccountId(null);
                window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
              }
            }}
            onToggleInclude={onToggleInclude}
            onLogPurchase={onLogPurchase}
            onAdjustBalance={onAdjustBalance}
            onEditAccount={onEditAccount}
            onDeleteAccount={onDeleteAccount}
            onEditEntry={onEditEntry}
            onDeleteEntry={onDeleteEntry}
          />
        </div>
      </div>
    );
  }

  return listCard;
});

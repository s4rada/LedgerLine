import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  type Account,
  type CurrencyCode,
  type LedgerEntry,
} from '../types/budget';
import { formatMoney, isAccountIncluded } from '../lib/format';
import { computeNetWorthSummary } from '../lib/financeInsights';
import { AccountDebitDetail } from './AccountDebitDetail';
import { AccountCardDeck, deriveCardSuffix } from './AccountCardDeck';
import { resolveBankCardTheme } from '../lib/bankCardThemes';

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
  const [frontAccount, setFrontAccount] = useState<Account | null>(() => {
    if (selectedAccountId && selectedAccountId !== 'all') {
      return accounts.find((a) => a.id === selectedAccountId) ?? accounts[0] ?? null;
    }
    return accounts[0] ?? null;
  });
  const [menuOpen, setMenuOpen] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const menuContainerRef = useRef<HTMLDivElement | null>(null);
  const stackRef = useRef<HTMLDivElement | null>(null);
  const detailLayerRef = useRef<HTMLDivElement | null>(null);
  const underlayLayerRef = useRef<HTMLDivElement | null>(null);
  const dismissTimerRef = useRef<number | null>(null);
  const dismissSlideRef = useRef<(() => void) | null>(null);

  const detailAccount = useMemo(
    () => (detailAccountId ? accounts.find((a) => a.id === detailAccountId) ?? null : null),
    [accounts, detailAccountId],
  );

  // Keep frontAccount synced when accounts change
  const activeFront = useMemo(() => {
    if (frontAccount) {
      const updated = accounts.find((a) => a.id === frontAccount.id);
      if (updated) return updated;
    }
    return accounts[0] ?? null;
  }, [accounts, frontAccount]);

  const handleFrontAccountChange = useCallback((acc: Account | null) => {
    setFrontAccount(acc);
  }, []);

  // Reset inline delete confirmation when menu closes or card changes
  useEffect(() => {
    if (!menuOpen) setConfirmDelete(false);
  }, [menuOpen]);

  useEffect(() => {
    setConfirmDelete(false);
  }, [activeFront?.id]);

  // Dismiss 3-dot menu on outside click or Escape
  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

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

      const ease = '170ms cubic-bezier(0.32, 0.72, 0, 1)';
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
      }, 170);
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
  const includedCount = useMemo(
    () => accounts.filter((a) => isAccountIncluded(a)).length,
    [accounts],
  );

  const handleOpenDetail = (acc: Account) => {
    setMenuOpen(false);
    onSelectAccount(acc.id);
    setDetailAccountId(acc.id);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const handleToggleInclude = async () => {
    if (!activeFront) return;
    setToggling(true);
    try {
      await onToggleInclude(activeFront.id, !isAccountIncluded(activeFront));
    } finally {
      setToggling(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!activeFront) return;
    setDeleting(true);
    try {
      await onDeleteAccount(activeFront.id);
      setConfirmDelete(false);
      setMenuOpen(false);
    } finally {
      setDeleting(false);
    }
  };

  const frontIncluded = activeFront ? isAccountIncluded(activeFront) : false;
  const frontTheme = activeFront
    ? resolveBankCardTheme(activeFront.institution, activeFront.name, activeFront.color, activeFront.id)
    : null;
  const frontSuffix = activeFront ? deriveCardSuffix(activeFront.id) : '';

  const listCard = (
    <section className="ll-open-canvas flex-1 min-h-[calc(100dvh-44px-env(safe-area-inset-top))] sm:min-h-[calc(100dvh-48px-env(safe-area-inset-top))] w-full max-w-[560px] mx-auto flex flex-col justify-between">
      {/* Editorial Net Worth Masthead with 3-Dot Action Menu */}
      {accounts.length > 0 && (
        <header className="relative z-40 px-5 sm:px-1 pt-6 sm:pt-9 pb-4 flex flex-col gap-3">
          {/* Eyebrow metadata */}
          <div className="flex items-center justify-between gap-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500">
              Net Worth
              <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
              <span className="font-medium normal-case tracking-normal text-slate-400">
                {includedCount} of {accounts.length} included
              </span>
            </p>
          </div>

          {/* Primary editorial figure + 3-dot action trigger */}
          <div className="flex items-center justify-between gap-3">
            <h1
              className={`ll-editorial-num text-[42px] min-[390px]:text-[48px] sm:text-[54px] font-semibold leading-[0.98] tracking-[-0.03em] truncate ${
                netWorth.netWorth < 0 ? 'text-red-700' : 'text-slate-900'
              }`}
            >
              {formatMoney(netWorth.netWorth, currency, {
                compact: Math.abs(netWorth.netWorth) >= 10_000_000,
              })}
            </h1>

            {activeFront && (
              <div ref={menuContainerRef} className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => setMenuOpen((prev) => !prev)}
                  aria-label={`Actions for ${activeFront.name}`}
                  aria-expanded={menuOpen}
                  aria-haspopup="menu"
                  className={`ll-press w-11 h-11 rounded-full inline-flex items-center justify-center border transition-colors cursor-pointer ${
                    menuOpen
                      ? 'bg-[#FF5500] text-white border-[#FF5500]'
                      : 'bg-white text-slate-800 border-slate-200/80 hover:bg-slate-50'
                  }`}
                >
                  <MoreHorizontal className="w-5 h-5" />
                </button>

                {menuOpen && (
                  <div
                    role="menu"
                    className="ll-sheet absolute right-0 top-[calc(100%+8px)] w-56 rounded-2xl bg-white/95 backdrop-blur-2xl border border-slate-200/80 shadow-[0_20px_50px_-14px_rgba(15,23,42,0.28)] overflow-hidden z-50 py-1.5"
                  >
                    <div className="px-3.5 py-2 border-b border-slate-100 flex items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ background: frontTheme?.background ?? '#FF5500' }}
                      />
                      <span className="text-[11px] font-semibold text-slate-700 truncate">
                        {activeFront.name}
                      </span>
                      <span className="ml-auto font-mono text-[10px] text-slate-400 shrink-0">
                        ···· {frontSuffix}
                      </span>
                    </div>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onLogPurchase(activeFront.id);
                      }}
                      className="w-full px-3.5 h-10 flex items-center gap-2.5 text-[13px] font-semibold text-[#C2410C] hover:bg-[#FFF2EB] transition-colors cursor-pointer"
                    >
                      <Plus className="w-4 h-4 text-[#FF5500]" strokeWidth={2.5} />
                      Log entry
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onAdjustBalance(activeFront);
                      }}
                      className="w-full px-3.5 h-10 flex items-center gap-2.5 text-[13px] font-medium text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
                    >
                      <RefreshCw className="w-4 h-4 text-slate-500" />
                      Update balance
                    </button>

                    {onTransfer && accounts.length >= 2 && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuOpen(false);
                          onTransfer();
                        }}
                        className="w-full px-3.5 h-10 flex items-center gap-2.5 text-[13px] font-medium text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
                      >
                        <ArrowLeftRight className="w-4 h-4 text-slate-500" />
                        Transfer funds
                      </button>
                    )}

                    <div className="my-1 border-t border-slate-100" />

                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={frontIncluded}
                      disabled={toggling}
                      onClick={() => void handleToggleInclude()}
                      className="w-full px-3.5 h-10 flex items-center justify-between gap-2.5 text-[13px] font-medium text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2.5">
                        <Check
                          className={`w-4 h-4 ${frontIncluded ? 'text-[#FF5500]' : 'text-slate-300'}`}
                          strokeWidth={2.5}
                        />
                        {frontIncluded ? 'Included in total' : 'Include in total'}
                      </span>
                      <span
                        className={`w-2 h-2 rounded-full ${
                          frontIncluded ? 'bg-[#FF5500]' : 'bg-slate-200'
                        }`}
                      />
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onEditAccount(activeFront);
                      }}
                      className="w-full px-3.5 h-10 flex items-center gap-2.5 text-[13px] font-medium text-slate-800 hover:bg-slate-100/80 transition-colors cursor-pointer"
                    >
                      <Pencil className="w-4 h-4 text-slate-500" />
                      Edit card
                    </button>

                    <div className="my-1 border-t border-slate-100" />

                    {confirmDelete ? (
                      <button
                        type="button"
                        role="menuitem"
                        disabled={deleting}
                        onClick={() => void handleConfirmDelete()}
                        className="w-full px-3.5 h-10 flex items-center gap-2.5 text-[13px] font-semibold text-white bg-red-600 hover:bg-red-700 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-4 h-4" />
                        {deleting ? 'Deleting...' : 'Confirm delete'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => setConfirmDelete(true)}
                        className="w-full px-3.5 h-10 flex items-center gap-2.5 text-[13px] font-medium text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                        Delete card
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Editorial hairline metadata ledger row */}
          <div className="pt-3 border-t border-slate-200/80 flex items-center justify-between gap-3 text-[12px]">
            <div className="flex items-center gap-2.5 min-w-0 font-mono tabular-nums">
              <span className="text-emerald-700">
                {formatMoney(netWorth.assets, currency, { compact: netWorth.assets >= 100_000 })}
              </span>
              {netWorth.liabilities > 0 && (
                <>
                  <span className="text-slate-300" aria-hidden="true">/</span>
                  <span className="text-red-700">
                    -{formatMoney(netWorth.liabilities, currency, { compact: netWorth.liabilities >= 100_000 })}
                  </span>
                </>
              )}
              <span className="font-sans text-[11px] text-slate-400">assets</span>
            </div>

            {activeFront && (
              <div className="flex items-center gap-1.5 min-w-0 shrink">
                <span
                  aria-hidden="true"
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ background: frontTheme?.background ?? '#FF5500' }}
                />
                <span className="text-[12px] font-medium text-slate-600 truncate max-w-[140px]">
                  {activeFront.name}
                </span>
              </div>
            )}
          </div>
        </header>
      )}

      {/* Bottom-Anchored Immersive Centered ATM Card Deck */}
      <div className="w-full mt-auto pt-3 pb-[calc(92px+env(safe-area-inset-bottom))] lg:pb-8 flex flex-col justify-end">
        <AccountCardDeck
          accounts={accounts}
          entriesByAccount={entriesByAccount}
          currency={currency}
          selectedAccountId={selectedAccountId}
          onFrontAccountChange={handleFrontAccountChange}
          onOpenDetail={handleOpenDetail}
        />
      </div>
    </section>
  );

  if (detailAccount) {
    return (
      <div
        ref={stackRef}
        data-no-pager="true"
        className="relative overflow-x-clip px-4 sm:px-0 pt-4 sm:pt-6 touch-pan-y"
      >
        <div
          ref={underlayLayerRef}
          aria-hidden="true"
          className="absolute inset-x-0 top-0 max-h-full overflow-hidden z-0 pointer-events-none"
          style={{ opacity: 0, visibility: 'hidden' }}
        >
          {listCard}
        </div>
        <div
          ref={detailLayerRef}
          className="relative z-10 -mx-4 px-4 sm:mx-0 sm:px-0 pb-[calc(104px+env(safe-area-inset-bottom))] lg:pb-10 min-h-[calc(100dvh-60px)]"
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

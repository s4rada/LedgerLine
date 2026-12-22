import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronRight,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Target,
  Trash2,
} from 'lucide-react';
import {
  ACCOUNT_TYPE_LABELS,
  THRESHOLD_MODE_LABELS,
  type Account,
  type CurrencyCode,
  type LedgerEntry,
} from '../types/budget';
import { computeAccountMetrics, formatMoney, formatPercent, isAccountIncluded } from '../lib/format';
import { AccountDebitDetail } from './AccountDebitDetail';
import { runNovaCircleReveal } from '../lib/novaReveal';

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
  onDeleteEntry?: (entry: LedgerEntry) => Promise<void>;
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
  onDeleteEntry,
}: ThresholdOverviewProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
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

  const filteredAccounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return accounts;
    return accounts.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.institution.toLowerCase().includes(q) ||
        ACCOUNT_TYPE_LABELS[a.type].toLowerCase().includes(q),
    );
  }, [accounts, search]);

  const handleToggle = async (acc: Account) => {
    setTogglingId(acc.id);
    try {
      await onToggleInclude(acc.id, !isAccountIncluded(acc));
    } finally {
      setTogglingId(null);
    }
  };

  const handleConfirmDelete = async (accountId: string) => {
    setDeletingId(accountId);
    try {
      await onDeleteAccount(accountId);
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  };

  const listCard = (
    <section className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden">
      <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-semibold text-slate-900 tracking-tight">
            Accounts & Goals
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Tap an account to view its card & activity, or tap its balance to adjust.
          </p>
        </div>
        <span className="text-xs text-slate-500 tabular-nums font-mono">
          {accounts.length} {accounts.length === 1 ? 'account' : 'accounts'}
        </span>
      </div>

      {accounts.length > 4 && (
        <div className="px-4 pt-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter accounts..."
              className="w-full pl-8.5 pr-3 h-9 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FF5500]/20 focus:border-[#FF5500]"
            />
          </div>
        </div>
      )}

      <div className="p-3 sm:p-4 space-y-3">
        {filteredAccounts.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">
            No accounts match &ldquo;{search}&rdquo;.
          </p>
        ) : (
          filteredAccounts.map((acc) => {
            const accEntries = entriesByAccount.get(acc.id) ?? [];
            const m = computeAccountMetrics(acc, accEntries);
            const isSelected = selectedAccountId === acc.id;
            const clampedBar = Math.min(100, Math.max(0, m.usedPercentOfThreshold));
            const clampedGoal = Math.min(100, Math.max(0, m.goalPercent));

            const statusMeta =
              m.status === 'exceeded'
                ? {
                    label: 'Exceeded',
                    textClass: 'text-red-700',
                    barColor: '#DC2626',
                    Icon: ShieldAlert,
                  }
                : m.status === 'warning'
                  ? {
                      label: 'Near limit',
                      textClass: 'text-amber-700',
                      barColor: '#D97706',
                      Icon: AlertTriangle,
                    }
                  : m.status === 'safe'
                    ? {
                        label: 'Within limit',
                        textClass: 'text-emerald-700',
                        barColor: '#16A34A',
                        Icon: CheckCircle2,
                      }
                    : {
                        label: 'No limit',
                        textClass: 'text-slate-500',
                        barColor: '#94A3B8',
                        Icon: CheckCircle2,
                      };

            const StatusIcon = statusMeta.Icon;

            return (
              <article
                key={acc.id}
                className={`rounded-2xl border overflow-hidden transition-colors bg-white ${
                  isSelected
                    ? 'border-[#FF5500] ring-1 ring-[#FF5500]/25'
                    : 'border-slate-200/80 hover:border-slate-300'
                }`}
              >
                {/* Clean high-contrast account header */}
                <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={(e) => {
                      const origin = e.currentTarget;
                      runNovaCircleReveal(origin, () => {
                        setDetailAccountId(acc.id);
                        window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
                      });
                    }}
                    className="min-w-0 flex-1 text-left group cursor-pointer"
                  >
                    <div className="flex items-center gap-1">
                      <h3 className="text-sm font-semibold text-slate-900 group-hover:text-[#FF5500] transition-colors truncate">
                        {acc.name}
                      </h3>
                      <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#FF5500] shrink-0 transition-transform group-hover:translate-x-0.5" />
                    </div>
                    <p className="text-xs text-slate-500 truncate mt-0.5">
                      {ACCOUNT_TYPE_LABELS[acc.type]}
                      {acc.institution ? ` · ${acc.institution}` : ''}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => onAdjustBalance(acc)}
                    title="Click to update this account total directly"
                    className="group text-right shrink-0 cursor-pointer"
                  >
                    <p className="font-mono text-base font-bold text-slate-900 tabular-nums group-hover:text-[#FF5500] transition-colors leading-tight">
                      {formatMoney(acc.currentBalance, currency)}
                    </p>
                    <p
                      className={`inline-flex items-center gap-0.5 text-[11px] font-mono font-medium tabular-nums mt-0.5 ${
                        m.deltaAmount > 0.004
                          ? 'text-emerald-700'
                          : m.deltaAmount < -0.004
                            ? 'text-red-700'
                            : 'text-slate-500'
                      }`}
                    >
                      {m.deltaAmount > 0.004 ? (
                        <ArrowUpRight className="w-3 h-3" />
                      ) : m.deltaAmount < -0.004 ? (
                        <ArrowDownRight className="w-3 h-3" />
                      ) : null}
                      {formatMoney(m.deltaAmount, currency, { signed: true, compact: Math.abs(m.deltaAmount) >= 10000 })} (
                      {formatPercent(m.deltaPercent, true)})
                    </p>
                  </button>
                </div>

                <div className="px-4 py-3 space-y-2.5">
                  {/* Compact Threshold Progress */}
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] mb-1">
                      <span className={`inline-flex items-center gap-1 font-medium ${statusMeta.textClass}`}>
                        <StatusIcon className="w-3 h-3 shrink-0" />
                        {statusMeta.label}
                        <span className="text-slate-400 font-normal">
                          · {acc.thresholdPercent}% {THRESHOLD_MODE_LABELS[acc.thresholdMode].toLowerCase()}
                        </span>
                      </span>
                      {m.status !== 'unconfigured' && (
                        <span className="font-mono tabular-nums text-[11px] text-slate-600">
                          <span className="font-semibold text-slate-900">
                            {formatMoney(m.usedAmount, currency, { compact: m.usedAmount >= 10000 })}
                          </span>
                          /{formatMoney(m.thresholdBudget, currency, { compact: m.thresholdBudget >= 10000 })}
                          {' · '}
                          <span className={m.remainingBuffer >= 0 ? 'text-slate-700' : 'text-red-700 font-semibold'}>
                            {m.remainingBuffer >= 0
                              ? `${formatMoney(m.remainingBuffer, currency, { compact: m.remainingBuffer >= 10000 })} left`
                              : `${formatMoney(Math.abs(m.remainingBuffer), currency, { compact: Math.abs(m.remainingBuffer) >= 10000 })} over`}
                          </span>
                        </span>
                      )}
                    </div>

                    <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                        style={{ width: `${clampedBar}%`, backgroundColor: statusMeta.barColor }}
                      />
                    </div>
                  </div>

                  {/* Compact Goal Target Progress (when set) */}
                  {m.goalTarget !== null && (
                    <div>
                      <div className="flex items-center justify-between gap-2 text-[11px] mb-1">
                        <span className="inline-flex items-center gap-1 font-medium text-[#C2410C]">
                          <Target className="w-3 h-3 shrink-0" />
                          Goal {formatMoney(m.goalTarget, currency, { compact: m.goalTarget >= 10000 })}
                        </span>
                        <span className="font-mono tabular-nums text-[11px]">
                          {m.goalReached ? (
                            <span className="font-semibold text-emerald-700">
                              Reached ({m.goalPercent.toFixed(0)}%)
                            </span>
                          ) : (
                            <span className="text-slate-600">
                              <span className="font-semibold text-slate-900">
                                {m.goalPercent.toFixed(0)}%
                              </span>
                              {' · '}
                              {formatMoney(Math.max(0, m.goalRemaining), currency, {
                                compact: m.goalRemaining >= 10000,
                              })}{' '}
                              to go
                            </span>
                          )}
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                          style={{
                            width: `${clampedGoal}%`,
                            backgroundColor: m.goalReached ? '#16A34A' : '#FF5500',
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Quick actions */}
                  <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={togglingId === acc.id}
                        onClick={() => handleToggle(acc)}
                        aria-pressed={isAccountIncluded(acc)}
                        className={`inline-flex items-center gap-1 px-2.5 h-8 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                          isAccountIncluded(acc)
                            ? 'text-[#C2410C] bg-[#FFF2EB] border-[#FFD0B8]'
                            : 'text-slate-500 bg-white border-slate-200 border-dashed hover:bg-slate-50'
                        }`}
                      >
                        <Check
                          className={`w-3.5 h-3.5 ${
                            isAccountIncluded(acc) ? 'text-[#FF5500]' : 'text-slate-300'
                          }`}
                        />
                        {isAccountIncluded(acc) ? 'In total' : 'Excluded'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onLogPurchase(acc.id)}
                        className="inline-flex items-center gap-1 px-2.5 h-8 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Log
                      </button>
                      <button
                        type="button"
                        onClick={() => onAdjustBalance(acc)}
                        className="inline-flex items-center gap-1 px-2.5 h-8 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Balance
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditAccount(acc)}
                        className="inline-flex items-center gap-1 px-2.5 h-8 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Edit
                      </button>
                    </div>

                    {confirmDeleteId === acc.id ? (
                      <div className="flex items-center gap-1.5 text-xs">
                        <button
                          type="button"
                          disabled={deletingId === acc.id}
                          onClick={() => handleConfirmDelete(acc.id)}
                          className="px-2.5 h-8 text-xs font-semibold text-white bg-red-700 rounded-lg hover:bg-red-800 disabled:opacity-60 cursor-pointer"
                        >
                          {deletingId === acc.id ? '...' : 'Delete'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2.5 h-8 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(acc.id)}
                        aria-label={`Delete ${acc.name}`}
                        className="inline-flex items-center justify-center w-8 h-8 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })
        )}
      </div>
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
          className="absolute inset-x-3 sm:inset-x-6 top-0 z-0 pointer-events-none will-change-transform"
          style={{ opacity: 0, visibility: 'hidden' }}
        >
          {listCard}
        </div>
        <div
          ref={detailLayerRef}
          className="relative z-10 -mx-3 px-3 sm:-mx-6 sm:px-6 min-h-[calc(100dvh-130px)] will-change-transform"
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
            onDeleteEntry={onDeleteEntry}
          />
        </div>
      </div>
    );
  }

  return listCard;
});

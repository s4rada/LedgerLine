import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowLeftRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronRight,
  MoreHorizontal,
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
  type Account,
  type CurrencyCode,
  type LedgerEntry,
} from '../types/budget';
import { computeAccountMetrics, formatMoney, formatPercent, isAccountIncluded } from '../lib/format';
import { computeNetWorthSummary } from '../lib/financeInsights';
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
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [detailAccountId, setDetailAccountId] = useState<string | null>(null);

  useEffect(() => {
    if (!menuOpenId) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-account-menu="true"]')) return;
      setMenuOpenId(null);
      setConfirmDeleteId(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpenId(null);
        setConfirmDeleteId(null);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpenId]);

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
    <section className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2 px-0.5">
        <div>
          <h2 className="text-[17px] font-bold text-slate-900 tracking-tight">Accounts</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Tap any account for its card & activity, or tap its balance to adjust.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {onTransfer && accounts.length >= 2 && (
            <button
              type="button"
              onClick={onTransfer}
              className="inline-flex items-center gap-1.5 px-3 h-8 rounded-full text-xs font-semibold text-[#C2410C] bg-[#FFF2EB] hover:bg-[#FFE5D6] transition-colors cursor-pointer"
            >
              <ArrowLeftRight className="w-3.5 h-3.5 text-[#FF5500]" />
              Transfer
            </button>
          )}
          <span className="text-xs text-slate-500 tabular-nums font-mono">
            {accounts.length} {accounts.length === 1 ? 'account' : 'accounts'}
          </span>
        </div>
      </div>

      {accounts.length > 0 && (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 space-y-3">
          <div className="grid grid-cols-3 gap-3">
            <div className="min-w-0">
              <p className="text-[11px] text-slate-500 mb-0.5 truncate">Assets</p>
              <p className="font-mono text-sm sm:text-base font-semibold text-emerald-700 tabular-nums truncate">
                {formatMoney(netWorth.assets, currency, { compact: netWorth.assets >= 1_000_000 })}
              </p>
            </div>
            <div className="min-w-0">
              <p className="text-[11px] text-slate-500 mb-0.5 truncate">Credit / Debt</p>
              <p className="font-mono text-sm sm:text-base font-semibold text-red-700 tabular-nums truncate">
                {netWorth.liabilities > 0
                  ? `-${formatMoney(netWorth.liabilities, currency, { compact: netWorth.liabilities >= 1_000_000 })}`
                  : formatMoney(0, currency)}
              </p>
            </div>
            <div className="min-w-0 text-right">
              <p className="text-[11px] text-slate-500 mb-0.5 truncate">Net worth</p>
              <p
                className={`font-mono text-sm sm:text-base font-bold tabular-nums truncate ${
                  netWorth.netWorth < 0 ? 'text-red-700' : 'text-slate-900'
                }`}
              >
                {formatMoney(netWorth.netWorth, currency, {
                  compact: Math.abs(netWorth.netWorth) >= 1_000_000,
                })}
              </p>
            </div>
          </div>

          {netWorth.goalTotalTarget > 0 && (
            <div className="pt-2.5 border-t border-slate-100 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1 text-slate-600 font-medium">
                  <Target className="w-3.5 h-3.5 text-[#FF5500]" />
                  Combined goals
                </span>
                <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                  {formatMoney(netWorth.goalTotalCurrent, currency, { compact: netWorth.goalTotalCurrent >= 100_000 })} /{' '}
                  {formatMoney(netWorth.goalTotalTarget, currency, { compact: netWorth.goalTotalTarget >= 100_000 })} (
                  {Math.min(100, Math.round((netWorth.goalTotalCurrent / netWorth.goalTotalTarget) * 100))}%)
                </span>
              </div>
              <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#FF5500] transition-[width] duration-300"
                  style={{
                    width: `${Math.min(100, (netWorth.goalTotalCurrent / netWorth.goalTotalTarget) * 100)}%`,
                  }}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {accounts.length > 4 && (
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter accounts..."
            className="w-full pl-8.5 pr-3 h-9 text-xs bg-white border border-slate-200/80 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FF5500]/20 focus:border-[#FF5500]"
          />
        </div>
      )}

      {filteredAccounts.length === 0 ? (
        <div className="bg-white border border-slate-200/80 rounded-2xl py-8 text-center">
          <p className="text-xs text-slate-500">
            No accounts match &ldquo;{search}&rdquo;.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-stretch">
          {filteredAccounts.map((acc) => {
            const accEntries = entriesByAccount.get(acc.id) ?? [];
            const m = computeAccountMetrics(acc, accEntries);
            const isSelected = selectedAccountId === acc.id;
            const included = isAccountIncluded(acc);
            const clampedBar = Math.min(100, Math.max(0, m.usedPercentOfThreshold));
            const clampedGoal = Math.min(100, Math.max(0, m.goalPercent));
            const menuOpen = menuOpenId === acc.id;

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
                className={`ll-card-play relative flex flex-col rounded-2xl border bg-white transition-colors ${
                  isSelected
                    ? 'border-[#FF5500] ring-1 ring-[#FF5500]/20'
                    : 'border-slate-200/80 hover:border-slate-300'
                }`}
                style={{
                  backgroundImage: `radial-gradient(75% 65% at 100% 0%, ${acc.color}18 0%, transparent 65%)`,
                }}
              >
                {/* Calm iOS Card Header with functional account color identifier */}
                <div className="px-4 pt-3.5 pb-2 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      const origin = e.currentTarget;
                      runNovaCircleReveal(origin, () => {
                        setDetailAccountId(acc.id);
                        window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
                      });
                    }}
                    className="min-w-0 flex-1 text-left flex items-center gap-2.5 group cursor-pointer"
                  >
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: acc.color }}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1">
                        <h3 className="text-[15px] font-semibold text-slate-900 tracking-tight truncate group-hover:text-[#FF5500] transition-colors">
                          {acc.name}
                        </h3>
                        <ChevronRight className="w-4 h-4 text-slate-300 shrink-0 transition-transform group-hover:translate-x-0.5" />
                      </div>
                      <p className="text-xs text-slate-500 truncate leading-tight">
                        {ACCOUNT_TYPE_LABELS[acc.type]}
                        {acc.institution ? ` · ${acc.institution}` : ''}
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0" data-account-menu="true">
                    <button
                      type="button"
                      disabled={togglingId === acc.id}
                      onClick={() => handleToggle(acc)}
                      aria-pressed={included}
                      title={included ? 'Included in combined total' : 'Excluded from combined total'}
                      className={`inline-flex items-center gap-1 px-2.5 h-8 rounded-full text-xs font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60 ${
                        included
                          ? 'bg-[#FFF2EB] text-[#C2410C]'
                          : 'bg-slate-100 text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      {included && <Check className="w-3 h-3 text-[#FF5500]" strokeWidth={2.75} />}
                      {included ? 'In total' : 'Excluded'}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDeleteId(null);
                        setMenuOpenId((prev) => (prev === acc.id ? null : acc.id));
                      }}
                      aria-expanded={menuOpen}
                      aria-label={`More actions for ${acc.name}`}
                      className="w-9 h-9 rounded-full hover:bg-slate-100 text-slate-500 inline-flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <MoreHorizontal className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Clean Popover Menu for Edit & Delete */}
                {menuOpen && (
                  <div
                    data-account-menu="true"
                    className="absolute right-3 top-12 z-20 w-44 bg-white border border-slate-200/80 rounded-xl shadow-lg p-1.5 space-y-0.5"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpenId(null);
                        setConfirmDeleteId(null);
                        onEditAccount(acc);
                      }}
                      className="w-full flex items-center gap-2 px-2.5 h-8.5 text-xs font-medium text-slate-800 hover:bg-slate-50 rounded-lg transition-colors text-left cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5 text-slate-500" />
                      Edit account
                    </button>

                    {confirmDeleteId === acc.id ? (
                      <div className="p-1.5 rounded-lg bg-red-50 border border-red-200 space-y-1.5">
                        <p className="text-[11px] font-medium text-red-800 px-1">
                          Delete account & entries?
                        </p>
                        <div className="grid grid-cols-2 gap-1">
                          <button
                            type="button"
                            disabled={deletingId === acc.id}
                            onClick={() => handleConfirmDelete(acc.id)}
                            className="h-7 text-[11px] font-semibold text-white bg-red-700 hover:bg-red-800 rounded-md disabled:opacity-60 cursor-pointer"
                          >
                            {deletingId === acc.id ? '...' : 'Delete'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="h-7 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(acc.id)}
                        className="w-full flex items-center gap-2 px-2.5 h-8.5 text-xs font-medium text-red-700 hover:bg-red-50 rounded-lg transition-colors text-left cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete account
                      </button>
                    )}
                  </div>
                )}

                {/* Compact, Balanced Body */}
                <div className="px-4 pb-3.5 pt-1 space-y-3 flex-1">
                  {/* Balance & Variance Row */}
                  <button
                    type="button"
                    onClick={() => onAdjustBalance(acc)}
                    title="Tap to adjust this account balance"
                    className="w-full flex items-baseline justify-between gap-3 text-left group cursor-pointer"
                  >
                    <span className="font-mono text-2xl font-bold text-slate-900 group-hover:text-[#FF5500] transition-colors tabular-nums tracking-tight leading-none">
                      {formatMoney(acc.currentBalance, currency)}
                    </span>

                    {acc.trackStartingTotal === false ? (
                      <span className="text-xs font-medium text-slate-400 shrink-0">
                        Live total
                      </span>
                    ) : (
                      <span
                        className={`inline-flex items-center gap-0.5 text-xs font-mono font-semibold tabular-nums shrink-0 ${
                          m.deltaAmount > 0.004
                            ? 'text-emerald-700'
                            : m.deltaAmount < -0.004
                              ? 'text-red-700'
                              : 'text-slate-500'
                        }`}
                      >
                        {m.deltaAmount > 0.004 ? (
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        ) : m.deltaAmount < -0.004 ? (
                          <ArrowDownRight className="w-3.5 h-3.5" />
                        ) : null}
                        {formatMoney(m.deltaAmount, currency, {
                          signed: true,
                          compact: Math.abs(m.deltaAmount) >= 10000,
                        })}{' '}
                        ({formatPercent(m.deltaPercent, true)})
                      </span>
                    )}
                  </button>

                  {/* Threshold Progress */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className={`inline-flex items-center gap-1 font-medium truncate ${statusMeta.textClass}`}>
                        <StatusIcon className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{statusMeta.label}</span>
                        <span className="text-slate-400 font-normal shrink-0">
                          · {acc.thresholdPercent}%
                        </span>
                      </span>
                      {m.status !== 'unconfigured' && (
                        <span className="font-mono tabular-nums text-xs text-slate-500 shrink-0">
                          <span className="font-semibold text-slate-900">
                            {formatMoney(m.usedAmount, currency, { compact: m.usedAmount >= 10000 })}
                          </span>
                          /{formatMoney(m.thresholdBudget, currency, { compact: m.thresholdBudget >= 10000 })}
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

                  {/* Goal Progress (when set) */}
                  {m.goalTarget !== null && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="inline-flex items-center gap-1 font-medium text-slate-700 truncate">
                          <Target className="w-3.5 h-3.5 text-[#FF5500] shrink-0" />
                          Goal {formatMoney(m.goalTarget, currency, { compact: m.goalTarget >= 10000 })}
                        </span>
                        <span className="font-mono tabular-nums text-xs shrink-0">
                          {m.goalReached ? (
                            <span className="font-semibold text-emerald-700">
                              {m.goalPercent.toFixed(0)}%
                            </span>
                          ) : (
                            <span className="text-slate-500">
                              <span className="font-semibold text-slate-900">
                                {m.goalPercent.toFixed(0)}%
                              </span>
                              {' · '}
                              {formatMoney(Math.max(0, m.goalRemaining), currency, {
                                compact: m.goalRemaining >= 10000,
                              })}{' '}
                              left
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
                </div>

                {/* Symmetrical 2-Column Hairline Footer */}
                <div className="mt-auto border-t border-slate-100 grid grid-cols-2 rounded-b-[15px] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => onLogPurchase(acc.id)}
                    className="h-11 border-r border-slate-100 inline-flex items-center justify-center gap-1.5 text-[13px] font-semibold text-[#C2410C] hover:bg-[#FFF7F3] transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Log
                  </button>
                  <button
                    type="button"
                    onClick={() => onAdjustBalance(acc)}
                    className="h-11 inline-flex items-center justify-center gap-1.5 text-[13px] font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Balance
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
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

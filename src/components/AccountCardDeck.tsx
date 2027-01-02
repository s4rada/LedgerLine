import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Check,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Wifi,
} from 'lucide-react';
import {
  ACCOUNT_TYPE_LABELS,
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
import { resolveBankCardTheme } from '../lib/bankCardThemes';

export function deriveCardSuffix(id: string): string {
  const cleaned = id.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  if (cleaned.length >= 4) return cleaned.slice(-4);
  return cleaned.padStart(4, '0');
}

interface AccountCardDeckProps {
  accounts: Account[];
  entriesByAccount: Map<string, LedgerEntry[]>;
  currency: CurrencyCode;
  selectedAccountId: string | 'all';
  onOpenDetail: (account: Account) => void;
  onToggleInclude: (accountId: string, nextValue: boolean) => Promise<void>;
  onLogPurchase: (accountId: string) => void;
  onAdjustBalance: (account: Account) => void;
  onEditAccount: (account: Account) => void;
  onDeleteAccount: (accountId: string) => Promise<void>;
}

const MAX_VISIBLE_PEEK = 5;
const PEEK_STEP_PX = 36;

export const AccountCardDeck = memo(function AccountCardDeck({
  accounts,
  entriesByAccount,
  currency,
  selectedAccountId,
  onOpenDetail,
  onToggleInclude,
  onLogPurchase,
  onAdjustBalance,
  onEditAccount,
  onDeleteAccount,
}: AccountCardDeckProps) {
  const [deckOrder, setDeckOrder] = useState<string[]>(() => accounts.map((a) => a.id));
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [shufflingOut, setShufflingOut] = useState<{ id: string; dir: 1 | -1 | 'down' } | null>(null);
  const [pullingUpId, setPullingUpId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const dragRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    lastTime: number;
    vx: number;
    vy: number;
    moved: boolean;
  }>({
    active: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    lastTime: 0,
    vx: 0,
    vy: 0,
    moved: false,
  });

  const shuffleTimerRef = useRef<number | null>(null);
  const pullTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setDeckOrder((prev) => {
      const validIds = new Set(accounts.map((a) => a.id));
      const kept = prev.filter((id) => validIds.has(id));
      const missing = accounts.map((a) => a.id).filter((id) => !kept.includes(id));
      if (kept.length === prev.length && missing.length === 0) return prev;
      return [...kept, ...missing];
    });
  }, [accounts]);

  useEffect(() => {
    if (!selectedAccountId || selectedAccountId === 'all') return;
    setDeckOrder((prev) => {
      if (!prev.includes(selectedAccountId) || prev[0] === selectedAccountId) return prev;
      return [selectedAccountId, ...prev.filter((id) => id !== selectedAccountId)];
    });
  }, [selectedAccountId]);

  useEffect(() => {
    return () => {
      if (shuffleTimerRef.current !== null) window.clearTimeout(shuffleTimerRef.current);
      if (pullTimerRef.current !== null) window.clearTimeout(pullTimerRef.current);
    };
  }, []);

  const orderedAccounts = useMemo(() => {
    const map = new Map<string, Account>();
    for (const a of accounts) map.set(a.id, a);
    const out: Account[] = [];
    for (const id of deckOrder) {
      const acc = map.get(id);
      if (acc) out.push(acc);
    }
    for (const a of accounts) {
      if (!deckOrder.includes(a.id)) out.push(a);
    }
    return out;
  }, [accounts, deckOrder]);

  const frontAccount = orderedAccounts[0] ?? null;

  useEffect(() => {
    setConfirmDelete(false);
  }, [frontAccount?.id]);

  const cycleNext = useCallback(
    (dir: 1 | -1 | 'down' = 1) => {
      if (orderedAccounts.length <= 1 || shufflingOut || pullingUpId) return;
      const topId = orderedAccounts[0].id;
      setShufflingOut({ id: topId, dir });
      setDragOffset({ x: 0, y: 0 });
      setIsDragging(false);

      if (shuffleTimerRef.current !== null) window.clearTimeout(shuffleTimerRef.current);
      shuffleTimerRef.current = window.setTimeout(() => {
        shuffleTimerRef.current = null;
        setDeckOrder((prev) => {
          if (prev.length <= 1) return prev;
          return [...prev.slice(1), prev[0]];
        });
        setShufflingOut(null);
      }, 220);
    },
    [orderedAccounts, shufflingOut, pullingUpId],
  );

  const cyclePrev = useCallback(() => {
    if (orderedAccounts.length <= 1 || shufflingOut || pullingUpId) return;
    setDragOffset({ x: 0, y: 0 });
    setIsDragging(false);
    setDeckOrder((prev) => {
      if (prev.length <= 1) return prev;
      return [prev[prev.length - 1], ...prev.slice(0, prev.length - 1)];
    });
  }, [orderedAccounts.length, shufflingOut, pullingUpId]);

  const bringToFront = useCallback(
    (accountId: string) => {
      if (shufflingOut || pullingUpId) return;
      setDeckOrder((prev) => {
        if (prev[0] === accountId) return prev;
        return [accountId, ...prev.filter((id) => id !== accountId)];
      });
    },
    [shufflingOut, pullingUpId],
  );

  const triggerPullUp = useCallback(
    (account: Account) => {
      if (pullingUpId || shufflingOut) return;
      setDragOffset({ x: 0, y: 0 });
      setIsDragging(false);
      setPullingUpId(account.id);

      if (pullTimerRef.current !== null) window.clearTimeout(pullTimerRef.current);
      pullTimerRef.current = window.setTimeout(() => {
        pullTimerRef.current = null;
        setPullingUpId(null);
        onOpenDetail(account);
      }, 250);
    },
    [pullingUpId, shufflingOut, onOpenDetail],
  );

  const handleFrontPointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (shufflingOut || pullingUpId) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      lastTime: performance.now(),
      vx: 0,
      vy: 0,
      moved: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
  };

  const handleFrontPointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    const d = dragRef.current;
    if (!d.active || d.pointerId !== e.pointerId) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    const now = performance.now();
    const dt = Math.max(4, now - d.lastTime);
    d.vx = d.vx * 0.45 + ((e.clientX - d.lastX) / dt) * 0.55;
    d.vy = d.vy * 0.45 + ((e.clientY - d.lastY) / dt) * 0.55;
    d.lastX = e.clientX;
    d.lastY = e.clientY;
    d.lastTime = now;

    if (Math.hypot(dx, dy) > 8) {
      d.moved = true;
    }

    const nextY = dy < 0 ? Math.max(-130, dy * 0.72) : Math.min(125, dy * 0.78);
    const nextX = Math.max(-220, Math.min(220, dx));
    setDragOffset({ x: nextX, y: nextY });
  };

  const handleFrontPointerUp = (e: ReactPointerEvent<HTMLElement>, account: Account) => {
    const d = dragRef.current;
    if (!d.active || d.pointerId !== e.pointerId) return;
    d.active = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);

    if (!d.moved || (absX < 12 && absY < 12)) {
      setDragOffset({ x: 0, y: 0 });
      setIsDragging(false);
      triggerPullUp(account);
      return;
    }

    if (dy < -60 || (dy < -34 && d.vy < -0.4 && absY > absX)) {
      triggerPullUp(account);
      return;
    }

    if (orderedAccounts.length > 1) {
      if (dx > 68 || (dx > 34 && d.vx > 0.4)) {
        cycleNext(1);
        return;
      }
      if (dx < -68 || (dx < -34 && d.vx < -0.4)) {
        cycleNext(-1);
        return;
      }
      if (dy > 60 || (dy > 34 && d.vy > 0.4 && absY > absX)) {
        cycleNext('down');
        return;
      }
    }

    setDragOffset({ x: 0, y: 0 });
    setIsDragging(false);
  };

  const handleToggleInclude = async (acc: Account) => {
    setTogglingId(acc.id);
    try {
      await onToggleInclude(acc.id, !isAccountIncluded(acc));
    } finally {
      setTogglingId(null);
    }
  };

  const handleConfirmDelete = async (accountId: string) => {
    setDeleting(true);
    try {
      await onDeleteAccount(accountId);
      setConfirmDelete(false);
    } finally {
      setDeleting(false);
    }
  };

  if (orderedAccounts.length === 0) return null;

  const visibleStackCount = Math.min(orderedAccounts.length, MAX_VISIBLE_PEEK);
  const stackTopPaddingPx = (visibleStackCount - 1) * PEEK_STEP_PX;
  const stackItems = orderedAccounts.slice(0, visibleStackCount).reverse();
  const frontIncluded = frontAccount ? isAccountIncluded(frontAccount) : false;

  return (
    <div className="max-w-lg mx-auto w-full flex flex-col gap-3.5 select-none">
      {/* Stacked Vibrant Bank Card Deck */}
      <div
        className="relative w-full transition-[padding-top] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]"
        style={{ paddingTop: `${stackTopPaddingPx}px` }}
      >
        <div className="aspect-[1.62/1] w-full pointer-events-none" aria-hidden="true" />

        {stackItems.map((acc) => {
          const depth = orderedAccounts.findIndex((a) => a.id === acc.id);
          const isFront = depth === 0;
          const accEntries = entriesByAccount.get(acc.id) ?? [];
          const m = computeAccountMetrics(acc, accEntries);
          const included = isAccountIncluded(acc);
          const theme = resolveBankCardTheme(acc.institution, acc.name, acc.color, acc.id);
          const suffix = deriveCardSuffix(acc.id);
          const isShufflingThis = shufflingOut?.id === acc.id;
          const isPullingThis = pullingUpId === acc.id;

          const visualDepth =
            shufflingOut && !isFront ? Math.max(0, depth - 1) : depth;
          const translateYBase = -visualDepth * PEEK_STEP_PX;
          const scaleBase = 1 - visualDepth * 0.036;
          const brightnessBase = theme.isLight ? 1 - visualDepth * 0.045 : 1 - visualDepth * 0.06;

          let transform = `translate3d(0px, ${translateYBase}px, 0px) scale(${scaleBase})`;
          let opacity = 1;
          let zIndex = 30 - depth;
          let transition = isDragging
            ? 'transform 260ms cubic-bezier(0.32, 0.72, 0, 1), opacity 220ms ease, filter 220ms ease'
            : 'transform 320ms cubic-bezier(0.32, 1.24, 0.45, 1), opacity 220ms ease, filter 220ms ease';

          if (isFront) {
            if (isPullingThis) {
              transform = 'translate3d(0px, -64px, 0px) scale(1.045)';
              opacity = 0.96;
              zIndex = 60;
              transition = 'transform 240ms cubic-bezier(0.32, 0.72, 0, 1), opacity 220ms ease';
            } else if (isShufflingThis) {
              const dir = shufflingOut.dir;
              if (dir === 'down') {
                transform = 'translate3d(0px, 130px, 0px) scale(0.88) rotate(-2deg)';
              } else {
                transform = `translate3d(${dir * 290}px, 24px, 0px) scale(0.86) rotate(${dir * 12}deg)`;
              }
              opacity = 0;
              zIndex = 5;
              transition = 'transform 210ms cubic-bezier(0.4, 0, 0.2, 1), opacity 190ms ease';
            } else if (isDragging) {
              const rot = (dragOffset.x / 220) * 8;
              const scaleDrag = dragOffset.y < 0 ? 1 + Math.min(0.03, Math.abs(dragOffset.y) / 1800) : 1;
              transform = `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0px) scale(${scaleDrag}) rotate(${rot.toFixed(2)}deg)`;
              transition = 'none';
            }
          } else if (pullingUpId) {
            opacity = Math.max(0.3, 1 - visualDepth * 0.16);
            transform = `translate3d(0px, ${translateYBase + 10}px, 0px) scale(${scaleBase * 0.97})`;
          }

          const clampedBar = Math.min(100, Math.max(0, m.usedPercentOfThreshold));
          const ink = theme.isLight ? 'text-slate-900' : 'text-white';
          const inkMuted = theme.isLight ? 'text-slate-600' : 'text-white/75';
          const chipBorder = theme.isLight ? 'border-slate-900/25 bg-slate-900/5' : 'border-white/50 bg-white/15';
          const chipLine = theme.isLight ? 'border-slate-900/15' : 'border-white/30';
          const barTrack = theme.isLight ? 'bg-slate-900/12' : 'bg-white/25';
          const barFill = theme.barColor ?? (theme.isLight ? '#0F172A' : '#FFFFFF');

          return (
            <article
              key={acc.id}
              role="button"
              tabIndex={isFront ? 0 : -1}
              aria-label={
                isFront
                  ? `${acc.name}, balance ${formatMoney(acc.currentBalance, currency)}. Tap to open card, swipe to shuffle.`
                  : `Bring ${acc.name} card to front`
              }
              onClick={isFront ? undefined : () => bringToFront(acc.id)}
              onPointerDown={isFront ? handleFrontPointerDown : undefined}
              onPointerMove={isFront ? handleFrontPointerMove : undefined}
              onPointerUp={isFront ? (e) => handleFrontPointerUp(e, acc) : undefined}
              onPointerCancel={
                isFront
                  ? () => {
                      dragRef.current.active = false;
                      setDragOffset({ x: 0, y: 0 });
                      setIsDragging(false);
                    }
                  : undefined
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  if (isFront) triggerPullUp(acc);
                  else bringToFront(acc.id);
                } else if (isFront && e.key === 'ArrowRight') {
                  e.preventDefault();
                  cycleNext(1);
                } else if (isFront && e.key === 'ArrowLeft') {
                  e.preventDefault();
                  cyclePrev();
                }
              }}
              className={`absolute left-0 right-0 bottom-0 aspect-[1.62/1] rounded-[24px] p-5 sm:p-6 flex flex-col justify-between overflow-hidden will-change-transform outline-none focus-visible:ring-2 focus-visible:ring-[#FF5500] focus-visible:ring-offset-2 ${ink} ${
                isFront
                  ? 'cursor-grab active:cursor-grabbing touch-none'
                  : 'cursor-pointer hover:brightness-105'
              }`}
              style={{
                background: theme.background,
                boxShadow: theme.shadow,
                transform,
                opacity,
                zIndex,
                transition,
                filter: `brightness(${brightnessBase.toFixed(2)})`,
                transformOrigin: 'center bottom',
              }}
            >
              {/* Subtle glass sheen */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-[linear-gradient(128deg,rgba(255,255,255,0.22)_0%,rgba(255,255,255,0)_44%,rgba(0,0,0,0.06)_100%)]"
              />

              {/* Top peeking edge */}
              <div className="relative z-10 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-[12px] font-semibold tracking-tight truncate">
                    {acc.name}
                  </span>
                  {acc.institution.trim() && (
                    <span className={`text-[11px] truncate hidden sm:inline ${inkMuted}`}>
                      · {acc.institution}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className={`font-mono text-[11px] font-medium tabular-nums ${inkMuted}`}>
                    {isFront ? `•••• ${suffix}` : formatMoney(acc.currentBalance, currency, { compact: true })}
                  </span>
                  {isFront && (
                    <Wifi className={`w-3.5 h-3.5 rotate-90 ${inkMuted}`} aria-hidden="true" />
                  )}
                </div>
              </div>

              {/* Middle: EMV chip + Editorial serif balance */}
              <div className="relative z-10 flex items-center gap-3 my-auto">
                <div
                  aria-hidden="true"
                  className={`w-9 h-6 rounded-[5px] border shrink-0 grid grid-cols-2 grid-rows-2 overflow-hidden ${chipBorder}`}
                >
                  <div className={`border-r border-b ${chipLine}`} />
                  <div className={`border-b ${chipLine}`} />
                  <div className={`border-r ${chipLine}`} />
                  <div />
                </div>
                <div className="min-w-0">
                  <p className={`text-[10px] font-medium uppercase tracking-[0.12em] truncate ${inkMuted}`}>
                    {acc.institution.trim() || ACCOUNT_TYPE_LABELS[acc.type]}
                    {!included ? ' · Excluded' : ''}
                  </p>
                  <p className="ll-editorial-num text-[28px] sm:text-[34px] font-semibold leading-tight truncate">
                    {formatMoney(acc.currentBalance, currency)}
                  </p>
                </div>
              </div>

              {/* Bottom edge: compact variance + slim meter */}
              <div className="relative z-10 space-y-1.5">
                <div className={`flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums ${inkMuted}`}>
                  {acc.trackStartingTotal === false ? (
                    <span className="font-sans">Live total</span>
                  ) : (
                    <span className="inline-flex items-center gap-0.5 truncate">
                      {m.deltaAmount > 0.004 ? (
                        <ArrowUpRight className="w-3 h-3 shrink-0" />
                      ) : m.deltaAmount < -0.004 ? (
                        <ArrowDownRight className="w-3 h-3 shrink-0" />
                      ) : null}
                      {formatMoney(m.deltaAmount, currency, {
                        signed: true,
                        compact: Math.abs(m.deltaAmount) >= 10000,
                      })}{' '}
                      ({formatPercent(m.deltaPercent, true)})
                    </span>
                  )}
                  <span className="shrink-0">
                    {m.status !== 'unconfigured'
                      ? `${m.usedPercentOfThreshold.toFixed(0)}% used`
                      : m.goalTarget !== null
                        ? `Goal ${Math.min(999, m.goalPercent).toFixed(0)}%`
                        : 'Tap to open'}
                  </span>
                </div>
                {m.status !== 'unconfigured' && (
                  <div className={`h-[2.5px] w-full rounded-full overflow-hidden ${barTrack}`}>
                    <div
                      className="h-full rounded-full transition-[width] duration-300"
                      style={{ width: `${clampedBar}%`, backgroundColor: barFill }}
                    />
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {/* Single Ultra-Compact Action Row for Front Card (No Shuffle Bar, Zero Redundancy) */}
      {frontAccount && (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onLogPurchase(frontAccount.id)}
            className="ll-press flex-1 h-10.5 inline-flex items-center justify-center gap-1.5 rounded-full text-[13px] font-semibold text-white bg-[#FF5500] hover:bg-[#E04A00] cursor-pointer"
          >
            <Plus className="w-4 h-4" strokeWidth={2.5} />
            Log
          </button>
          <button
            type="button"
            onClick={() => onAdjustBalance(frontAccount)}
            className="ll-press flex-1 h-10.5 inline-flex items-center justify-center gap-1.5 rounded-full text-[13px] font-medium text-slate-800 bg-white border border-slate-200/80 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Balance
          </button>
          <button
            type="button"
            disabled={togglingId === frontAccount.id}
            onClick={() => handleToggleInclude(frontAccount)}
            aria-pressed={frontIncluded}
            aria-label={frontIncluded ? `Exclude ${frontAccount.name} from total` : `Include ${frontAccount.name} in total`}
            title={frontIncluded ? 'Included in total' : 'Excluded from total'}
            className={`ll-press w-10.5 h-10.5 inline-flex items-center justify-center rounded-full border transition-colors shrink-0 cursor-pointer disabled:opacity-50 ${
              frontIncluded
                ? 'text-[#FF5500] bg-[#FFF2EB] border-[#FFD0B8]'
                : 'text-slate-400 bg-white border-slate-200/80 hover:bg-slate-50'
            }`}
          >
            <Check className="w-4 h-4" strokeWidth={2.5} />
          </button>
          <button
            type="button"
            onClick={() => onEditAccount(frontAccount)}
            aria-label={`Edit ${frontAccount.name}`}
            title="Edit account"
            className="ll-press w-10.5 h-10.5 inline-flex items-center justify-center rounded-full text-slate-700 bg-white border border-slate-200/80 hover:bg-slate-50 cursor-pointer shrink-0"
          >
            <Pencil className="w-4 h-4" />
          </button>
          {confirmDelete ? (
            <button
              type="button"
              disabled={deleting}
              onClick={() => void handleConfirmDelete(frontAccount.id)}
              onBlur={() => setConfirmDelete(false)}
              className="px-3 h-10.5 rounded-full text-xs font-semibold text-white bg-red-600 hover:bg-red-700 cursor-pointer disabled:opacity-50 shrink-0"
            >
              {deleting ? '...' : 'Confirm'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              aria-label={`Delete ${frontAccount.name}`}
              title="Delete account"
              className="ll-press w-10.5 h-10.5 inline-flex items-center justify-center rounded-full text-slate-500 bg-white border border-slate-200/80 hover:text-red-700 hover:bg-red-50 hover:border-red-200 cursor-pointer shrink-0"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      )}
    </div>
  );
});

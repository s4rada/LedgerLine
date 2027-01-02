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
  onFrontAccountChange?: (account: Account | null) => void;
  onOpenDetail: (account: Account) => void;
}

const MAX_VISIBLE_PEEK = 5;
const PEEK_STEP_PX = 38;

export const AccountCardDeck = memo(function AccountCardDeck({
  accounts,
  entriesByAccount,
  currency,
  selectedAccountId,
  onFrontAccountChange,
  onOpenDetail,
}: AccountCardDeckProps) {
  const [deckOrder, setDeckOrder] = useState<string[]>(() => accounts.map((a) => a.id));
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [shufflingOut, setShufflingOut] = useState<{ id: string; dir: 1 | -1 | 'down' } | null>(null);
  const [pullingUpId, setPullingUpId] = useState<string | null>(null);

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
    onFrontAccountChange?.(frontAccount);
  }, [frontAccount, onFrontAccountChange]);

  const flushPendingShuffle = useCallback(() => {
    if (shuffleTimerRef.current !== null) {
      window.clearTimeout(shuffleTimerRef.current);
      shuffleTimerRef.current = null;
    }
    setShufflingOut((current) => {
      if (current) {
        setDeckOrder((prev) => (prev.length > 1 ? [...prev.slice(1), prev[0]] : prev));
      }
      return null;
    });
  }, []);

  const cycleNext = useCallback(
    (dir: 1 | -1 | 'down' = 1) => {
      if (orderedAccounts.length <= 1) return;
      flushPendingShuffle();
      const topId = orderedAccounts[0].id;
      setShufflingOut({ id: topId, dir });
      setDragOffset({ x: 0, y: 0 });
      setIsDragging(false);

      shuffleTimerRef.current = window.setTimeout(() => {
        shuffleTimerRef.current = null;
        setDeckOrder((prev) => (prev.length <= 1 ? prev : [...prev.slice(1), prev[0]]));
        setShufflingOut(null);
      }, 170);
    },
    [orderedAccounts, flushPendingShuffle],
  );

  const cyclePrev = useCallback(() => {
    if (orderedAccounts.length <= 1) return;
    flushPendingShuffle();
    setDragOffset({ x: 0, y: 0 });
    setIsDragging(false);
    setDeckOrder((prev) => {
      if (prev.length <= 1) return prev;
      return [prev[prev.length - 1], ...prev.slice(0, prev.length - 1)];
    });
  }, [orderedAccounts.length, flushPendingShuffle]);

  const bringToFront = useCallback(
    (accountId: string) => {
      flushPendingShuffle();
      setPullingUpId(null);
      setDeckOrder((prev) => {
        if (prev[0] === accountId) return prev;
        return [accountId, ...prev.filter((id) => id !== accountId)];
      });
    },
    [flushPendingShuffle],
  );

  const triggerPullUp = useCallback(
    (account: Account) => {
      flushPendingShuffle();
      setDragOffset({ x: 0, y: 0 });
      setIsDragging(false);
      setPullingUpId(account.id);
      if (pullTimerRef.current !== null) window.clearTimeout(pullTimerRef.current);
      pullTimerRef.current = null;
      onOpenDetail(account);
    },
    [flushPendingShuffle, onOpenDetail],
  );

  const handleFrontPointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (shufflingOut) flushPendingShuffle();
    setPullingUpId(null);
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

    const nextY = dy < 0 ? Math.max(-140, dy * 0.72) : Math.min(130, dy * 0.78);
    const nextX = Math.max(-240, Math.min(240, dx));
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

  if (orderedAccounts.length === 0) return null;

  const visibleStackCount = Math.min(orderedAccounts.length, MAX_VISIBLE_PEEK);
  const stackTopPaddingPx = (visibleStackCount - 1) * PEEK_STEP_PX;
  const stackItems = orderedAccounts.slice(0, visibleStackCount).reverse();

  return (
    <div className="w-full max-w-[460px] mx-auto px-3 sm:px-0 select-none">
      <div
        className="relative w-full mx-auto transition-[padding-top] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]"
        style={{ paddingTop: `${stackTopPaddingPx}px` }}
      >
        {/* True ISO/IEC 7810 ID-1 ATM card aspect ratio (1.586:1) */}
        <div
          className="w-full aspect-[1.586/1] pointer-events-none"
          aria-hidden="true"
        />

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
          const scaleBase = 1 - visualDepth * 0.032;
          const brightnessBase = theme.isLight ? 1 - visualDepth * 0.04 : 1 - visualDepth * 0.055;

          let transform = `translate3d(0px, ${translateYBase}px, 0px) scale(${scaleBase})`;
          let opacity = 1;
          let zIndex = 30 - depth;
          let transition = isDragging
            ? 'transform 260ms cubic-bezier(0.32, 0.72, 0, 1), opacity 220ms ease, filter 220ms ease'
            : 'transform 320ms cubic-bezier(0.32, 1.24, 0.45, 1), opacity 220ms ease, filter 220ms ease';

          if (isFront) {
            if (isPullingThis) {
              transform = 'translate3d(0px, -68px, 0px) scale(1.035)';
              opacity = 0.96;
              zIndex = 60;
              transition = 'transform 240ms cubic-bezier(0.32, 0.72, 0, 1), opacity 220ms ease';
            } else if (isShufflingThis) {
              const dir = shufflingOut.dir;
              if (dir === 'down') {
                transform = 'translate3d(0px, 140px, 0px) scale(0.88) rotate(-2deg)';
              } else {
                transform = `translate3d(${dir * 320}px, 28px, 0px) scale(0.86) rotate(${dir * 12}deg)`;
              }
              opacity = 0;
              zIndex = 5;
              transition = 'transform 210ms cubic-bezier(0.4, 0, 0.2, 1), opacity 190ms ease';
            } else if (isDragging) {
              const rot = (dragOffset.x / 240) * 7.5;
              const scaleDrag = dragOffset.y < 0 ? 1 + Math.min(0.025, Math.abs(dragOffset.y) / 2000) : 1;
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
              className={`absolute inset-x-0 bottom-0 w-full aspect-[1.586/1] rounded-[20px] sm:rounded-[22px] p-5 sm:p-6 flex flex-col justify-between overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-[#FF5500] focus-visible:ring-offset-2 ${ink} ${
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
              {/* Tactile specular sheen */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-[linear-gradient(128deg,rgba(255,255,255,0.24)_0%,rgba(255,255,255,0)_42%,rgba(0,0,0,0.08)_100%)]"
              />

              {/* Top peeking edge (visible on all fanned ATM cards) */}
              <div className="relative z-10 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-[13px] font-semibold tracking-tight truncate">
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
                    {isFront
                      ? `•••• ${suffix}`
                      : formatMoney(acc.currentBalance, currency, { compact: true })}
                  </span>
                  {isFront && (
                    <Wifi className={`w-3.5 h-3.5 rotate-90 ${inkMuted}`} aria-hidden="true" />
                  )}
                </div>
              </div>

              {/* Center: ATM EMV chip + Editorial balance numeral */}
              <div className="relative z-10 flex items-center gap-3.5 my-auto">
                <div
                  aria-hidden="true"
                  className={`w-10 h-7 rounded-[5px] border shrink-0 grid grid-cols-2 grid-rows-2 overflow-hidden ${chipBorder}`}
                >
                  <div className={`border-r border-b ${chipLine}`} />
                  <div className={`border-b ${chipLine}`} />
                  <div className={`border-r ${chipLine}`} />
                  <div />
                </div>
                <div className="min-w-0 flex-1">
                  <p className={`text-[9.5px] font-semibold uppercase tracking-[0.13em] truncate ${inkMuted}`}>
                    {acc.institution.trim() || ACCOUNT_TYPE_LABELS[acc.type]}
                    {!included ? ' · Excluded' : ''}
                  </p>
                  <p className="ll-editorial-num text-[28px] min-[390px]:text-[32px] sm:text-[36px] font-semibold leading-[1.06] tracking-[-0.025em] truncate">
                    {formatMoney(acc.currentBalance, currency)}
                  </p>
                </div>
              </div>

              {/* Bottom ATM card edge: variance + threshold bar */}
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
                  <span className="shrink-0 font-sans text-[10.5px] font-medium">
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
    </div>
  );
});

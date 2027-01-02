import { useCallback, useRef, useState, type PointerEvent } from 'react';
import { EyeOff, Wifi } from 'lucide-react';
import {
  ACCOUNT_TYPE_LABELS,
  type Account,
  type AccountMetrics,
  type CurrencyCode,
} from '../types/budget';
import { formatMoney, isAccountIncluded } from '../lib/format';
import {
  deriveCardSuffix,
  getInstitutionMonogram,
  resolveBankCardTheme,
} from '../lib/bankCardThemes';
import { triggerHaptic } from '../lib/haptics';

export interface DeckCardItem {
  account: Account;
  metrics: AccountMetrics;
}

interface StackedCardDeckProps {
  items: DeckCardItem[];
  currency: CurrencyCode;
  hideTotal?: boolean;
  onSelectCard: (accountId: string) => void;
}

interface DragState {
  pointerId: number;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  lastTime: number;
  dx: number;
  dy: number;
  vx: number;
  vy: number;
  dragging: boolean;
}

const SWIPE_DISTANCE_PX = 84;
const SWIPE_VELOCITY = 0.55; // px/ms

export function StackedCardDeck({
  items,
  currency,
  hideTotal = false,
  onSelectCard,
}: StackedCardDeckProps) {
  const [frontIndex, setFrontIndex] = useState(0);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0, active: false });
  const [dismissingDir, setDismissingDir] = useState<'left' | 'right' | 'down' | null>(null);
  const dragRef = useRef<DragState | null>(null);

  const count = items.length;
  const safeFront = count > 0 ? frontIndex % count : 0;

  const advanceDeck = useCallback(
    (dir: 'left' | 'right' | 'down', step = 1) => {
      if (count <= 1 || dismissingDir) return;
      triggerHaptic(7);
      setDismissingDir(dir);
      setDragOffset({ x: 0, y: 0, active: false });
      window.setTimeout(() => {
        setFrontIndex((prev) => (prev + step + count) % count);
        setDismissingDir(null);
      }, 175);
    },
    [count, dismissingDir],
  );

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (dismissingDir || count === 0) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      lastTime: performance.now(),
      dx: 0,
      dy: 0,
      vx: 0,
      vy: 0,
      dragging: false,
    };
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const state = dragRef.current;
    if (!state || state.pointerId !== e.pointerId) return;
    const now = performance.now();
    const dt = Math.max(1, now - state.lastTime);
    const dx = e.clientX - state.startX;
    const dy = e.clientY - state.startY;
    state.vx = (e.clientX - state.lastX) / dt;
    state.vy = (e.clientY - state.lastY) / dt;
    state.lastX = e.clientX;
    state.lastY = e.clientY;
    state.lastTime = now;
    state.dx = dx;
    state.dy = dy;

    if (!state.dragging && Math.hypot(dx, dy) > 8) {
      state.dragging = true;
    }

    if (state.dragging && count > 1) {
      setDragOffset({ x: dx, y: Math.max(-28, dy), active: true });
    }
  };

  const handlePointerUp = (e: PointerEvent<HTMLDivElement>, accountId: string) => {
    const state = dragRef.current;
    if (!state || state.pointerId !== e.pointerId) return;
    dragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if already released
    }

    if (!state.dragging) {
      triggerHaptic(5);
      onSelectCard(accountId);
      return;
    }

    if (count <= 1) {
      setDragOffset({ x: 0, y: 0, active: false });
      return;
    }

    const { dx, dy, vx, vy } = state;
    if (dx <= -SWIPE_DISTANCE_PX || vx <= -SWIPE_VELOCITY) {
      advanceDeck('left', 1);
    } else if (dx >= SWIPE_DISTANCE_PX || vx >= SWIPE_VELOCITY) {
      advanceDeck('right', -1);
    } else if (dy >= SWIPE_DISTANCE_PX || vy >= SWIPE_VELOCITY) {
      advanceDeck('down', 1);
    } else {
      setDragOffset({ x: 0, y: 0, active: false });
    }
  };

  if (count === 0) return null;

  // Render up to 4 cards deep so the physical stack feels substantial and dimensional
  const visibleDepth = Math.min(count, 4);
  const stackEntries = Array.from({ length: visibleDepth }, (_, depth) => {
    const idx = (safeFront + depth) % count;
    return { item: items[idx], depth, idx };
  }).reverse();

  return (
    <div className="w-full flex flex-col items-center gap-6 select-none">
      {/* Stacked Physical ISO/IEC 7810 ID-1 Card Stage (aspect-[1.586/1]) */}
      <div className="relative w-full max-w-[410px] sm:max-w-[440px] pt-10 pb-2 px-1">
        <div className="relative w-full aspect-[1.586/1]">
          {stackEntries.map(({ item, depth }) => {
            const { account, metrics } = item;
            const isFront = depth === 0;
            const included = isAccountIncluded(account);
            const theme = resolveBankCardTheme(
              account.institution,
              account.name,
              account.color,
              account.id,
            );
            const isLight = Boolean(theme.isLight);
            const textPrimary = isLight ? 'text-[#141517]' : 'text-white';
            const textMuted = isLight ? 'text-[#141517]/65' : 'text-white/70';
            const dividerColor = isLight ? 'bg-[#141517]/15' : 'bg-white/22';
            const barFill = theme.barColor
              ? theme.barColor
              : metrics.status === 'exceeded'
                ? '#FF453A'
                : metrics.status === 'warning'
                  ? '#FFD60A'
                  : isLight
                    ? '#141517'
                    : '#FFFFFF';

            // Velocity-aware drag & depth transform (compositor-only: transform + opacity)
            const dragProgress = Math.min(
              1,
              Math.hypot(dragOffset.x, Math.max(0, dragOffset.y)) / 180,
            );

            let translateX = 0;
            let translateY = -depth * 14;
            let scale = 1 - depth * 0.048;
            let rotate = 0;
            let opacity = 1 - depth * 0.14;

            if (isFront) {
              if (dismissingDir === 'left') {
                translateX = -460;
                translateY = 26;
                rotate = -14;
                opacity = 0;
              } else if (dismissingDir === 'right') {
                translateX = 460;
                translateY = 26;
                rotate = 14;
                opacity = 0;
              } else if (dismissingDir === 'down') {
                translateX = 0;
                translateY = 380;
                rotate = 4;
                opacity = 0;
              } else if (dragOffset.active) {
                translateX = dragOffset.x;
                translateY = dragOffset.y;
                rotate = Math.max(-14, Math.min(14, dragOffset.x * 0.045));
              }
            } else if (dragOffset.active || dismissingDir) {
              const lift = dismissingDir ? 1 : dragProgress;
              const targetDepth = Math.max(0, depth - lift);
              translateY = -targetDepth * 14;
              scale = 1 - targetDepth * 0.048;
              opacity = Math.min(1, 1 - targetDepth * 0.14);
            }

            const monogram = getInstitutionMonogram(account);
            const suffix = deriveCardSuffix(account.id);

            return (
              <div
                key={account.id}
                role={isFront ? 'button' : undefined}
                tabIndex={isFront ? 0 : -1}
                aria-label={
                  isFront
                    ? `Open ${account.name} details. Balance ${hideTotal ? 'hidden' : formatMoney(account.currentBalance, currency)}.`
                    : undefined
                }
                onKeyDown={
                  isFront
                    ? (e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectCard(account.id);
                        } else if (e.key === 'ArrowRight') {
                          advanceDeck('left', 1);
                        } else if (e.key === 'ArrowLeft') {
                          advanceDeck('right', -1);
                        }
                      }
                    : undefined
                }
                onPointerDown={isFront ? handlePointerDown : undefined}
                onPointerMove={isFront ? handlePointerMove : undefined}
                onPointerUp={isFront ? (e) => handlePointerUp(e, account.id) : undefined}
                onPointerCancel={
                  isFront
                    ? () => {
                        dragRef.current = null;
                        setDragOffset({ x: 0, y: 0, active: false });
                      }
                    : undefined
                }
                className={`absolute inset-0 rounded-[22px] sm:rounded-[26px] overflow-hidden touch-none will-change-transform ${
                  isFront ? 'cursor-grab active:cursor-grabbing z-30' : 'pointer-events-none'
                }`}
                style={{
                  background: theme.background,
                  boxShadow: isFront
                    ? theme.shadow
                    : '0 14px 28px -18px rgba(0, 0, 0, 0.45)',
                  transform: `translate3d(${translateX}px, ${translateY}px, 0) scale(${scale}) rotate(${rotate}deg)`,
                  opacity,
                  transition: dragOffset.active
                    ? 'none'
                    : 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease',
                  zIndex: 30 - depth,
                }}
              >
                {/* Physical light sheen + brushed metallic grain overlays */}
                <div className="margin-card-grain pointer-events-none absolute inset-0" aria-hidden="true" />
                <div className="margin-card-sheen pointer-events-none absolute inset-0" aria-hidden="true" />

                {/* Subtle hairline inner rim */}
                <div
                  className={`pointer-events-none absolute inset-0 rounded-[22px] sm:rounded-[26px] border ${
                    isLight ? 'border-black/10' : 'border-white/22'
                  }`}
                  aria-hidden="true"
                />

                {/* Card Face Composition — authentic horizontal ISO/IEC 7810 ID-1 balance */}
                <div className={`relative z-10 h-full p-5 sm:p-6 flex flex-col justify-between ${textPrimary}`}>
                  {/* Top Row: Institution Wordmark / Monogram & Account Type */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className={`text-[11px] font-semibold uppercase tracking-[0.14em] truncate ${textMuted}`}>
                        {account.institution || ACCOUNT_TYPE_LABELS[account.type]}
                      </p>
                      <p className="text-[17px] sm:text-[19px] font-bold tracking-[-0.02em] truncate leading-tight mt-0.5">
                        {account.name}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {!included && (
                        <span
                          title="Excluded from total"
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-[0.04em] ${
                            isLight ? 'bg-black/10 text-black/80' : 'bg-white/18 text-white'
                          }`}
                        >
                          <EyeOff className="w-2.5 h-2.5" />
                          Off
                        </span>
                      )}
                      <span
                        className={`w-8 h-8 rounded-[9px] inline-flex items-center justify-center font-mono text-[11px] font-bold ${
                          isLight ? 'bg-black/10 text-black/85' : 'bg-white/18 text-white backdrop-blur-sm'
                        }`}
                      >
                        {monogram}
                      </span>
                    </div>
                  </div>

                  {/* Middle Row: Metallic EMV Chip + Contactless Symbol + Identifier */}
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div
                        className={`w-[38px] h-[27px] rounded-[6px] relative overflow-hidden ${
                          isLight ? 'margin-emv-chip-silver' : 'margin-emv-chip'
                        }`}
                        aria-hidden="true"
                      >
                        <div className="absolute inset-x-0 top-1/2 h-[1px] -translate-y-1/2 bg-black/22" />
                        <div className="absolute inset-y-0 left-[34%] w-[1px] bg-black/20" />
                        <div className="absolute inset-y-0 right-[34%] w-[1px] bg-black/20" />
                        <div className="absolute inset-x-[34%] inset-y-[26%] rounded-[2px] border border-black/22" />
                      </div>
                      <Wifi className={`w-4 h-4 rotate-90 opacity-75 ${textPrimary}`} aria-hidden="true" />
                    </div>

                    <p className={`font-mono text-[12px] tracking-[0.16em] tabular-nums ${textMuted}`}>
                      •••• {suffix}
                    </p>
                  </div>

                  {/* Bottom Row: Oversized Tabular Balance & Slim Threshold Bar */}
                  <div className="space-y-2.5">
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="margin-num text-[28px] sm:text-[34px] font-medium leading-none tracking-[-0.025em] tabular-nums">
                        {hideTotal ? '••••••' : formatMoney(account.currentBalance, currency)}
                      </p>
                      <span className={`text-[11px] font-mono uppercase tracking-[0.06em] shrink-0 ${textMuted}`}>
                        {metrics.status === 'exceeded'
                          ? 'Over limit'
                          : metrics.status === 'warning'
                            ? `${Math.round(metrics.usedPercentOfThreshold)}% used`
                            : ACCOUNT_TYPE_LABELS[account.type]}
                      </span>
                    </div>

                    <div className={`h-[3.5px] w-full rounded-full overflow-hidden ${dividerColor}`}>
                      <div
                        className="h-full rounded-full transition-[width] duration-300"
                        style={{
                          width: `${hideTotal ? 0 : Math.min(100, Math.max(0, metrics.usedPercentOfThreshold))}%`,
                          backgroundColor: barFill,
                        }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Minimal Deck Position Indicator (No shuffle button) */}
      {count > 1 && (
        <div className="flex flex-col items-center gap-2">
          <div className="flex items-center gap-1.5" role="tablist" aria-label="Card position">
            {items.map((item, idx) => {
              const active = idx === safeFront;
              return (
                <button
                  key={item.account.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-label={`Show ${item.account.name}`}
                  onClick={() => {
                    triggerHaptic(5);
                    setFrontIndex(idx);
                  }}
                  className={`h-1.5 rounded-full transition-all duration-200 cursor-pointer ${
                    active
                      ? 'w-7 bg-[#C8F169]'
                      : 'w-1.5 bg-[var(--ll-border)] hover:bg-[var(--ll-text-muted)]'
                  }`}
                />
              );
            })}
          </div>
          <p className="text-[11.5px] font-mono tabular-nums text-[var(--ll-text-faint)]">
            {safeFront + 1} / {count} · Swipe to cycle · Tap to inspect
          </p>
        </div>
      )}
    </div>
  );
}

import { memo } from 'react';
import { AlertTriangle, CheckCircle2, Gauge, ShieldAlert } from 'lucide-react';
import type { CurrencyCode } from '../types/budget';
import { formatMoney } from '../lib/format';

interface ThresholdInstrumentProps {
  label?: string;
  usedAmount: number;
  thresholdBudget: number;
  usedPercent: number;
  remainingBuffer: number;
  currency: CurrencyCode;
  hideValues?: boolean;
  compact?: boolean;
  floorBalance?: number;
  modeLabel?: string;
}

const SEGMENTS = 24;

export const ThresholdInstrument = memo(function ThresholdInstrument({
  label = 'Margin status',
  usedAmount,
  thresholdBudget,
  usedPercent,
  remainingBuffer,
  currency,
  hideValues = false,
  compact = false,
  floorBalance,
  modeLabel,
}: ThresholdInstrumentProps) {
  const configured = thresholdBudget > 0;
  const pct = configured ? Math.max(0, usedPercent) : 0;
  const pctClamped = Math.min(100, pct);
  const filledSegments = configured && !hideValues ? Math.round((pctClamped / 100) * SEGMENTS) : 0;

  let statusLabel = 'No threshold set';
  let detailText = 'Set a spending or loss threshold on an account to measure your breathing room.';
  let toneClass = 'text-[var(--ll-text-muted)]';
  let activeColor = 'var(--ll-positive)';
  let glowColor = 'rgba(39, 200, 121, 0.32)';
  let Icon = Gauge;

  if (configured) {
    if (pct >= 100 || remainingBuffer < -0.004) {
      statusLabel = 'Threshold exceeded';
      detailText = `${formatMoney(Math.abs(remainingBuffer), currency, { compact: Math.abs(remainingBuffer) >= 100_000 })} past limit`;
      toneClass = 'text-[var(--ll-negative)]';
      activeColor = 'var(--ll-negative-bar)';
      glowColor = 'rgba(229, 88, 76, 0.38)';
      Icon = ShieldAlert;
    } else if (pct >= 85) {
      statusLabel = 'Near threshold';
      detailText = `${formatMoney(remainingBuffer, currency, { compact: remainingBuffer >= 100_000 })} left before limit`;
      toneClass = 'text-[var(--ll-warning)]';
      activeColor = 'var(--ll-warning-bar)';
      glowColor = 'rgba(226, 190, 69, 0.34)';
      Icon = AlertTriangle;
    } else if (pct >= 65) {
      statusLabel = 'Approaching limit';
      detailText = `${formatMoney(remainingBuffer, currency, { compact: remainingBuffer >= 100_000 })} breathing room left`;
      toneClass = 'text-[var(--ll-warning)]';
      activeColor = 'var(--ll-accent)';
      glowColor = 'rgba(200, 241, 105, 0.35)';
      Icon = AlertTriangle;
    } else {
      statusLabel = 'Healthy margin';
      detailText = `${formatMoney(remainingBuffer, currency, { compact: remainingBuffer >= 100_000 })} of breathing room left`;
      toneClass = 'text-[var(--ll-positive)]';
      activeColor = 'var(--ll-accent)';
      glowColor = 'rgba(200, 241, 105, 0.35)';
      Icon = CheckCircle2;
    }
  }

  return (
    <div
      className={`rounded-[26px] bg-[var(--ll-surface)] border border-[var(--ll-border-soft)] ${
        compact ? 'p-4 sm:p-5 space-y-3.5' : 'p-5 sm:p-6 space-y-5'
      }`}
    >
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div className="space-y-1.5 min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--ll-text-muted)]">
            {label}
            {modeLabel ? ` · ${modeLabel}` : ''}
          </p>
          <div className="inline-flex items-center gap-2">
            <span
              className={`w-6 h-6 rounded-full inline-flex items-center justify-center shrink-0 ${
                pct >= 100
                  ? 'bg-[var(--ll-negative-soft)] text-[var(--ll-negative)]'
                  : pct >= 85
                    ? 'bg-[var(--ll-warning-soft)] text-[var(--ll-warning)]'
                    : 'bg-[var(--ll-accent-soft)] text-[var(--ll-accent-text)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" strokeWidth={2.2} aria-hidden="true" />
            </span>
            <span className={`text-[17px] sm:text-[18px] font-semibold tracking-[-0.015em] ${pct >= 65 ? toneClass : 'text-[var(--ll-text)]'}`}>
              {statusLabel}
            </span>
          </div>
        </div>

        <div className="text-right shrink-0">
          <p className="margin-num text-[34px] sm:text-[40px] font-medium leading-none text-[var(--ll-text)] tabular-nums">
            {hideValues ? '••%' : configured ? `${Math.round(pct)}%` : '—'}
          </p>
          {configured && (
            <p className="text-[11px] font-mono uppercase tracking-[0.06em] text-[var(--ll-text-faint)] mt-1">
              used
            </p>
          )}
        </div>
      </div>

      {/* Signature Segmented Precision Threshold Meter */}
      <div className="space-y-2">
        <div
          className="grid gap-[3px] sm:gap-[4px] h-[28px] sm:h-[32px]"
          style={{ gridTemplateColumns: `repeat(${SEGMENTS}, minmax(0, 1fr))` }}
          aria-hidden="true"
        >
          {Array.from({ length: SEGMENTS }, (_, idx) => {
            const isFilled = idx < filledSegments;
            const segPct = ((idx + 1) / SEGMENTS) * 100;
            const isDangerZone = segPct >= 86;
            const isWarnZone = segPct >= 66 && segPct < 86;

            let bg = 'var(--ll-elevated)';
            let boxShadow = 'none';
            if (isFilled) {
              if (pct >= 100 || (isDangerZone && pct >= 85)) {
                bg = 'var(--ll-negative-bar)';
                boxShadow = `0 0 10px -2px ${glowColor}`;
              } else if (isWarnZone && pct >= 65) {
                bg = 'var(--ll-warning-bar)';
              } else {
                bg = activeColor;
                boxShadow = `0 0 10px -3px ${glowColor}`;
              }
            }

            return (
              <span
                key={idx}
                className="h-full rounded-[4px] sm:rounded-[5px] transition-[background-color,opacity,transform] duration-300"
                style={{
                  backgroundColor: bg,
                  boxShadow,
                  opacity: isFilled ? 1 : 0.7,
                }}
              />
            );
          })}
        </div>

        {/* Minimalist scale ticks */}
        <div
          className="relative h-4 font-mono text-[10px] tabular-nums text-[var(--ll-text-faint)] select-none"
          aria-hidden="true"
        >
          <span className="absolute left-0">0%</span>
          <span className="absolute -translate-x-1/2" style={{ left: '65%' }}>
            65%
          </span>
          <span className="absolute -translate-x-1/2" style={{ left: '85%' }}>
            85%
          </span>
          <span className="absolute right-0">100%</span>
        </div>
      </div>

      {/* Readout Footer */}
      <div className="pt-3 border-t border-[var(--ll-border-soft)] flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-[12.5px]">
        <p className="text-[var(--ll-text-secondary)] font-medium">
          {hideValues ? 'Values hidden for privacy' : detailText}
        </p>

        {configured && !hideValues && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11.5px] tabular-nums text-[var(--ll-text-muted)]">
            <span>
              {formatMoney(usedAmount, currency, { compact: Math.abs(usedAmount) >= 100_000 })} used
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {formatMoney(thresholdBudget, currency, {
                compact: Math.abs(thresholdBudget) >= 100_000,
              })}{' '}
              limit
            </span>
            {typeof floorBalance === 'number' && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  Floor{' '}
                  {formatMoney(floorBalance, currency, {
                    compact: Math.abs(floorBalance) >= 100_000,
                  })}
                </span>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
});

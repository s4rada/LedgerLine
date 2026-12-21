import type { CSSProperties, Ref } from 'react';

interface LedgerlineLogoProps {
  /** Extends the horizontal arrow toward the right (reduced 62% reach) on the hero cover */
  fullWidth?: boolean;
  /** Stroke thickness in px for the horizontal arrow */
  strokePx?: number;
  className?: string;
  style?: CSSProperties;
  arrowRef?: Ref<HTMLSpanElement>;
  arrowStyle?: CSSProperties;
  shaftRef?: Ref<HTMLSpanElement>;
  pathRef?: Ref<SVGPathElement>;
}

export function LedgerlineLogo({
  fullWidth = false,
  strokePx = 2,
  className = '',
  style,
  arrowRef,
  arrowStyle,
  shaftRef,
  pathRef,
}: LedgerlineLogoProps) {
  return (
    <span
      aria-label="Ledgerline"
      className={`${fullWidth ? 'flex w-full' : 'inline-flex'} items-stretch gap-[0.055em] py-[0.04em] font-display font-extrabold uppercase select-none whitespace-nowrap ${className}`}
      style={style}
    >
      {/* LEDGER at 100% height */}
      <span
        className="shrink-0 tracking-[0.015em]"
        style={{ fontSize: '1em', lineHeight: 0.78 }}
      >
        LEDGER
      </span>

      {/* Right lockup locked to LEDGER's cap-top and baseline:
          Top 3/4 = LINE riding on the horizontal shaft;
          Bottom 1/4 = thicker arrow with reduced length strictly inline with LEDGER */}
      <span
        className={`flex flex-col items-start justify-between pt-[0.03em] pb-[0.035em] ${
          fullWidth ? 'flex-1 min-w-0' : 'shrink-0'
        }`}
      >
        <span
          className="tracking-[0.02em]"
          style={{ fontSize: '0.73em', lineHeight: 0.7 }}
        >
          LINE
        </span>

        <span
          ref={arrowRef}
          aria-hidden="true"
          className={`flex-1 flex items-center ${fullWidth ? 'w-[62%]' : 'w-full'}`}
          style={arrowStyle}
        >
          <span
            ref={shaftRef}
            className="flex-1 bg-current rounded-l-full -mr-[0.5px]"
            style={{ height: `${strokePx}px` }}
          />
          <svg
            viewBox="0 0 8 8"
            preserveAspectRatio="xMaxYMid meet"
            className="w-auto shrink-0"
            style={{ height: 'max(5.5px, 0.11em)' }}
          >
            <path
              ref={pathRef}
              d="M0 4 H6.8 M4.1 1.4 L6.8 4 L4.1 6.6"
              fill="none"
              stroke="currentColor"
              strokeWidth={strokePx}
              vectorEffect="non-scaling-stroke"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      </span>
    </span>
  );
}

import type { CSSProperties } from 'react';

interface MarginLogoProps {
  /** Precision mark expressing breathing room between boundaries */
  showMark?: boolean;
  className?: string;
  style?: CSSProperties;
}

export function MarginLogo({ showMark = true, className = '', style }: MarginLogoProps) {
  return (
    <span
      aria-label="MARGIN"
      className={`inline-flex items-center gap-2 font-display font-bold uppercase tracking-[0.18em] whitespace-nowrap shrink-0 select-none ${className}`}
      style={style}
    >
      {showMark && (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className="w-[1.24em] h-[1.24em] shrink-0"
        >
          {/* Architectural vertical rails framing an electric lime margin bar */}
          <rect x="2.2" y="4" width="2.4" height="16" rx="1.2" fill="currentColor" opacity="0.92" />
          <rect x="19.4" y="4" width="2.4" height="16" rx="1.2" fill="currentColor" opacity="0.42" />
          <rect x="6.8" y="9.8" width="10.4" height="4.4" rx="2.2" fill="#C8F169" />
        </svg>
      )}
      <span className="leading-none">
        MARG<span className="font-editorial italic font-medium lowercase tracking-[0.02em] text-[1.08em]">i</span>N
      </span>
    </span>
  );
}

import { useEffect, useState } from 'react';

interface StartupSplashProps {
  /** True once auth & initial shell are ready to reveal underneath */
  ready: boolean;
  /** Called after the exit animation finishes so the splash unmounts cleanly */
  onDone?: () => void;
}

const LEDGER_LETTERS = ['L', 'E', 'D', 'G', 'E', 'R'] as const;
const LINE_LETTERS = ['L', 'I', 'N', 'E'] as const;

export function StartupSplash({ ready, onDone }: StartupSplashProps) {
  const [minTimeElapsed, setMinTimeElapsed] = useState(false);
  const [forceReady, setForceReady] = useState(false);
  const [exiting, setExiting] = useState(false);

  // Fast startup choreography (never traps the user on cold launch)
  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const minMs = reduced ? 60 : 300;
    const timer = window.setTimeout(() => setMinTimeElapsed(true), minMs);
    const safetyTimer = window.setTimeout(() => setForceReady(true), 1200);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(safetyTimer);
    };
  }, []);

  useEffect(() => {
    if ((!ready && !forceReady) || !minTimeElapsed || exiting) return;
    setExiting(true);
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const exitMs = reduced ? 60 : 150;
    const timer = window.setTimeout(() => {
      onDone?.();
    }, exitMs);
    return () => window.clearTimeout(timer);
  }, [ready, forceReady, minTimeElapsed, exiting, onDone]);

  const dismissEarly = () => {
    if (!ready || exiting) return;
    setMinTimeElapsed(true);
  };

  return (
    <div
      role="status"
      aria-label="Loading Ledgerline"
      onPointerDown={dismissEarly}
      className={`fixed inset-0 z-[100] flex flex-col justify-center overflow-hidden bg-[#FF5500] select-none ${
        exiting ? 'll-splash-exit pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Keep iOS status bar seamless neon orange */}
      <div
        className="absolute top-0 inset-x-0 h-[max(env(safe-area-inset-top),4px)] bg-[#FF5500]"
        aria-hidden="true"
      />

      {/* Centered hero lockup matching the Cover LedgerlineLogo geometry */}
      <div className="relative z-10 w-full px-5 sm:px-10">
        <div
          className={`flex flex-col items-start transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            exiting ? '-translate-y-3 scale-[0.985]' : 'translate-y-0 scale-100'
          }`}
        >
          <span
            aria-hidden="true"
            className="flex w-full items-stretch gap-[0.055em] py-[0.04em] font-display font-extrabold uppercase whitespace-nowrap text-white"
            style={{ fontSize: 'clamp(2.05rem, 9.6vw, 7.2rem)' }}
          >
            {/* LEDGER — immediate spring pop from frame 0 */}
            <span
              className="shrink-0 flex tracking-[0.015em]"
              style={{ fontSize: '1em', lineHeight: 0.78 }}
            >
              {LEDGER_LETTERS.map((char, idx) => (
                <span key={`${char}-${idx}`} className="inline-block overflow-hidden py-[0.04em]">
                  <span
                    className="ll-splash-letter inline-block"
                    style={{ animationDelay: `${idx * 18}ms` }}
                  >
                    {char}
                  </span>
                </span>
              ))}
            </span>

            {/* Right lockup: LINE stacked above the signature extending arrow */}
            <span className="flex flex-1 min-w-0 flex-col items-start justify-between pt-[0.03em] pb-[0.035em]">
              <span
                className="flex tracking-[0.02em]"
                style={{ fontSize: '0.73em', lineHeight: 0.7 }}
              >
                {LINE_LETTERS.map((char, idx) => (
                  <span key={`${char}-${idx}`} className="inline-block overflow-hidden py-[0.05em]">
                    <span
                      className="ll-splash-line-letter inline-block"
                      style={{ animationDelay: `${80 + idx * 18}ms` }}
                    >
                      {char}
                    </span>
                  </span>
                ))}
              </span>

              {/* Signature extending arrow */}
              <span className="flex-1 flex items-center w-[62%] relative">
                <span className="ll-splash-arrow-track flex-1 flex items-center relative origin-left">
                  <span
                    className="flex-1 bg-white rounded-l-full -mr-[0.5px] relative overflow-hidden"
                    style={{ height: '3.25px' }}
                  />
                  <span className="relative shrink-0 inline-flex items-center">
                    <svg
                      viewBox="0 0 8 8"
                      preserveAspectRatio="xMaxYMid meet"
                      className="ll-splash-arrowhead w-auto shrink-0"
                      style={{ height: 'max(5.5px, 0.11em)' }}
                    >
                      <path
                        d="M0 4 H6.8 M4.1 1.4 L6.8 4 L4.1 6.6"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={3.25}
                        vectorEffect="non-scaling-stroke"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </span>
                </span>
              </span>
            </span>
          </span>

          {/* Tagline glides up smoothly under the logo */}
          <span className="ll-splash-tagline mt-2.5 text-[10px] font-medium uppercase text-white/90 tracking-[0.14em]">
            Track your finances
          </span>
        </div>
      </div>
    </div>
  );
}

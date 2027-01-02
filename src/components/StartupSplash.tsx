import { useEffect, useState } from 'react';
import { MarginLogo } from './MarginLogo';

interface StartupSplashProps {
  ready: boolean;
  onDone?: () => void;
}

export function StartupSplash({ ready, onDone }: StartupSplashProps) {
  const [minTimeElapsed, setMinTimeElapsed] = useState(false);
  const [forceReady, setForceReady] = useState(false);
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const timer = window.setTimeout(() => setMinTimeElapsed(true), reduced ? 60 : 280);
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
    const timer = window.setTimeout(() => {
      onDone?.();
    }, reduced ? 50 : 180);
    return () => window.clearTimeout(timer);
  }, [ready, forceReady, minTimeElapsed, exiting, onDone]);

  const dismissEarly = () => {
    if (!ready || exiting) return;
    setMinTimeElapsed(true);
  };

  return (
    <div
      role="status"
      aria-label="Loading MARGIN"
      onPointerDown={dismissEarly}
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center select-none ${
        exiting ? 'll-splash-exit pointer-events-none' : 'opacity-100'
      }`}
      style={{ backgroundColor: 'var(--ll-bg)', color: 'var(--ll-text)' }}
    >
      <div className="ll-splash-rise flex flex-col items-center text-center px-6">
        <MarginLogo className="text-[26px] sm:text-[30px]" />
        <p className="mt-3 text-[13px] font-normal" style={{ color: 'var(--ll-text-muted)' }}>
          Know what's yours to spend.
        </p>
      </div>
    </div>
  );
}

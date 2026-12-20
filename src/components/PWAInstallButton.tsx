import { useState } from 'react';
import { CheckCircle2, Download, PlusSquare, Share, Smartphone, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'cover' | 'header' | 'settings';
}

export function PWAInstallButton({ variant = 'header' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    if (variant !== 'settings') return null;
    return (
      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
        <CheckCircle2 className="w-3.5 h-3.5" />
        Installed as app
      </span>
    );
  }

  const canTrigger = isInstallable || isIOS || variant === 'settings';
  if (!canTrigger) return null;

  const handlePress = () => {
    if (isInstallable) {
      void install();
    } else {
      setShowGuide(true);
    }
  };

  const buttonClass =
    variant === 'cover'
      ? 'inline-flex items-center gap-1 px-2.5 h-8 text-xs font-semibold text-white bg-white/15 border border-white/25 rounded-lg hover:bg-white/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer'
      : variant === 'header'
        ? 'inline-flex items-center gap-1 px-2 h-7 text-[11px] font-semibold text-white bg-white/15 border border-white/30 rounded-md hover:bg-white/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer'
        : 'inline-flex items-center justify-center gap-1.5 px-3 h-8 text-xs font-semibold text-white bg-[#FF5500] rounded-lg hover:bg-[#E64D00] transition-colors whitespace-nowrap shrink-0 cursor-pointer';

  const label = isInstallable
    ? 'Install app'
    : isIOS
      ? 'Add to iPhone'
      : 'Install guide';

  return (
    <>
      <button type="button" onClick={handlePress} className={buttonClass}>
        {isIOS && !isInstallable ? (
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <Download className="w-3.5 h-3.5 shrink-0" />
        )}
        <span>{label}</span>
      </button>

      {showGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowGuide(false);
          }}
          className="ll-backdrop fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/45 backdrop-blur-[2px] sm:p-4"
        >
          <div className="ll-sheet w-full sm:max-w-sm bg-white border border-slate-200 rounded-t-2xl sm:rounded-xl overflow-hidden shadow-xl">
            <div className="flex items-center justify-between px-4 py-2.5 bg-[#FF5500] text-white">
              <div className="flex items-center gap-1.5">
                <Smartphone className="w-4 h-4" />
                <h3 id="pwa-install-title" className="text-sm font-bold">
                  Install Ledgerline App
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install instructions"
                className="w-7 h-7 inline-flex items-center justify-center rounded-md hover:bg-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 text-xs text-slate-700">
              {isIOS ? (
                <ol className="space-y-2.5">
                  <li className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-[#FFF2EB] text-[#C2410C] font-bold inline-flex items-center justify-center shrink-0">
                      1
                    </span>
                    <span>
                      Open this link in <strong>Safari</strong>, then tap the{' '}
                      <strong className="inline-flex items-center gap-0.5">
                        Share <Share className="w-3 h-3 inline text-[#FF5500]" />
                      </strong>{' '}
                      button at the bottom or top bar.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-[#FFF2EB] text-[#C2410C] font-bold inline-flex items-center justify-center shrink-0">
                      2
                    </span>
                    <span>
                      Scroll down and tap{' '}
                      <strong className="inline-flex items-center gap-0.5">
                        Add to Home Screen <PlusSquare className="w-3 h-3 inline text-[#FF5500]" />
                      </strong>
                      .
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-[#FFF2EB] text-[#C2410C] font-bold inline-flex items-center justify-center shrink-0">
                      3
                    </span>
                    <span>
                      Tap <strong>Add</strong> — Ledgerline opens full-screen from your Home
                      Screen like a native iOS app.
                    </span>
                  </li>
                </ol>
              ) : (
                <div className="space-y-2">
                  <p>
                    Use your browser’s install icon in the address bar (Chrome / Edge), or open the
                    browser menu and select <strong>Install Ledgerline</strong> /{' '}
                    <strong>Add to Home screen</strong>.
                  </p>
                  <p className="text-[11px] text-slate-500">
                    On iPhone or iPad, open the Share URL in Safari and tap{' '}
                    <strong>Share → Add to Home Screen</strong>.
                  </p>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full h-9 text-xs font-semibold text-white bg-[#FF5500] hover:bg-[#E64D00] rounded-lg transition-colors cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[calc(54px+env(safe-area-inset-bottom))] lg:bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-slate-900 border border-slate-700 px-3 py-1.5 text-[11px] font-medium text-white shadow-lg"
    >
      <span className="h-2 w-2 rounded-full bg-[#FF5500] animate-pulse" />
      Offline mode · Cached view
    </div>
  );
}

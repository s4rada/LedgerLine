import { useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowDownRight, ArrowUpRight, Loader2, ShieldCheck, UserRound } from 'lucide-react';
import { LedgerlineLogo } from './LedgerlineLogo';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthGateProps {
  onSignIn: () => Promise<void>;
  onGuestSignIn: () => Promise<void>;
}

const PREVIEW_SERIES = [
  { label: 'Day 1', balance: 12000 },
  { label: 'Day 5', balance: 11680 },
  { label: 'Day 9', balance: 11420 },
  { label: 'Day 13', balance: 11910 },
  { label: 'Day 17', balance: 11340 },
  { label: 'Day 21', balance: 11180 },
  { label: 'Day 25', balance: 11590 },
];

export function AuthGate({ onSignIn, onGuestSignIn }: AuthGateProps) {
  const [submitting, setSubmitting] = useState<'google' | 'guest' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleClick = async () => {
    setError(null);
    setSubmitting('google');
    try {
      await onSignIn();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in failed. Please try again.';
      setError(
        msg.includes('popup-closed-by-user')
          ? 'Sign-in window was closed before completing.'
          : msg,
      );
    } finally {
      setSubmitting(null);
    }
  };

  const handleGuestClick = async () => {
    setError(null);
    setSubmitting('guest');
    try {
      await onGuestSignIn();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Guest sign-in failed. Please try again.';
      if (
        msg.includes('operation-not-allowed') ||
        msg.includes('admin-restricted-operation')
      ) {
        setError(
          'Guest sign-in is disabled in Firebase Console. Enable Anonymous under Authentication → Sign-in method.',
        );
      } else {
        setError(msg);
      }
    } finally {
      setSubmitting(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] flex flex-col">
      <div className="sticky top-0 z-30 h-[env(safe-area-inset-top)] w-full bg-[#FF5500] shrink-0 ll-elastic-header" aria-hidden="true" />
      <header className="w-full max-w-6xl mx-auto px-5 sm:px-6 py-4 flex items-center justify-between gap-4">
        <LedgerlineLogo strokePx={1.85} className="text-slate-900 text-lg shrink-0" />
        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton variant="settings" />
          <button
            type="button"
            onClick={handleClick}
            disabled={submitting !== null}
            className="px-4 py-2 text-sm font-semibold text-white bg-[#FF5500] rounded-lg hover:bg-[#E64D00] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {submitting !== null ? 'Signing in...' : 'Sign in'}
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-5 sm:px-6 py-4 sm:py-6 lg:py-8 grid lg:grid-cols-12 gap-6 lg:gap-10 items-center">
        <section className="lg:col-span-5">
          <p className="text-xs font-medium text-slate-500 mb-3">
            Personal accounts · Spending & loss thresholds
          </p>
          <h1
            className="text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight text-slate-900 leading-[1.12] mb-5"
            style={{ textWrap: 'balance' }}
          >
            Track every balance against the limit you set.
          </h1>
          <p className="text-[15px] leading-relaxed text-slate-600 mb-8 max-w-md">
            Add bank accounts with a starting balance, log purchases or update a total directly,
            and see how far each account is up, down, or close to your spending or loss threshold.
          </p>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <button
              type="button"
              onClick={handleClick}
              disabled={submitting !== null}
              className="inline-flex items-center justify-center gap-3 px-6 py-3 text-sm font-semibold text-slate-950 bg-[#FF5500] rounded-lg hover:bg-[#E64D00] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {submitting === 'google' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 5.04c1.66 0 3.16.57 4.33 1.7l3.25-3.25C17.61 1.66 15.05.5 12 .5 7.39.5 3.43 3.14 1.52 7l3.79 2.94C6.21 7.21 8.87 5.04 12 5.04z"
                  />
                  <path
                    fill="#4285F4"
                    d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58l3.71 2.88c2.16-1.99 3.71-4.92 3.71-8.7z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.31 14.06A7.22 7.22 0 0 1 4.93 12c0-.72.13-1.41.38-2.06L1.52 7A11.49 11.49 0 0 0 .5 12c0 1.86.44 3.62 1.22 5.18l3.59-3.12z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23.5c3.24 0 5.95-1.07 7.94-2.9l-3.71-2.88c-1.07.72-2.45 1.16-4.23 1.16-3.13 0-5.79-2.17-6.69-5.06l-3.59 3.12C3.63 20.86 7.59 23.5 12 23.5z"
                  />
                </svg>
              )}
              <span>{submitting === 'google' ? 'Connecting...' : 'Continue with Google'}</span>
            </button>

            <button
              type="button"
              onClick={handleGuestClick}
              disabled={submitting !== null}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors cursor-pointer"
            >
              {submitting === 'guest' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <UserRound className="w-4 h-4 text-slate-600 shrink-0" />
              )}
              <span>{submitting === 'guest' ? 'Starting guest...' : 'Use as guest'}</span>
            </button>
          </div>

          {error && <p className="mt-3 text-xs text-red-700 font-medium">{error}</p>}

          <div className="mt-8 pt-6 border-t border-slate-200 flex items-start gap-2.5 text-xs text-slate-500">
            <ShieldCheck className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
            <span>
              Private to your account. Sign in with Google to sync across devices, or start
              immediately as a guest.
            </span>
          </div>
        </section>

        <section className="lg:col-span-7">
          <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-3 pb-4 border-b border-slate-100">
              <div>
                <p className="text-xs text-slate-500 mb-1">Sample layout · Balance & floor line</p>
                <div className="flex items-baseline gap-3">
                  <span className="font-mono text-2xl sm:text-3xl font-semibold text-slate-900 tabular-nums">
                    $11,590.00
                  </span>
                  <span className="inline-flex items-center gap-0.5 text-xs font-medium text-red-700 tabular-nums">
                    <ArrowDownRight className="w-3.5 h-3.5" />
                    -$410.00 (-3.4%)
                  </span>
                </div>
              </div>
              <div className="text-right">
                <p className="text-xs text-slate-500 mb-1">10% loss threshold</p>
                <p className="font-mono text-sm font-medium text-slate-900 tabular-nums">
                  Floor $10,800.00
                </p>
              </div>
            </div>

            <div className="h-44 sm:h-52 w-full mt-4">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={PREVIEW_SERIES} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="previewFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#FF5500" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#FF5500" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[10500, 12300]}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    width={52}
                    tickFormatter={(v) => `$${(v / 1000).toFixed(1)}k`}
                  />
                  <ReferenceLine
                    y={12000}
                    stroke="#64748B"
                    strokeDasharray="4 4"
                    label={{
                      value: 'Start',
                      position: 'insideTopRight',
                      fontSize: 10,
                      fill: '#64748B',
                    }}
                  />
                  <ReferenceLine
                    y={10800}
                    stroke="#DC2626"
                    strokeDasharray="4 4"
                    label={{
                      value: 'Floor (10%)',
                      position: 'insideBottomRight',
                      fontSize: 10,
                      fill: '#DC2626',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="balance"
                    stroke="#FF5500"
                    strokeWidth={2.5}
                    fill="url(#previewFill)"
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-3 gap-4">
              <div>
                <p className="text-xs text-slate-500 mb-1">Threshold used</p>
                <p className="font-mono text-sm font-semibold text-slate-900 tabular-nums">34.2%</p>
              </div>
              <div>
                <p className="text-xs text-slate-500 mb-1">Safe buffer left</p>
                <p className="font-mono text-sm font-semibold text-emerald-700 tabular-nums inline-flex items-center gap-1">
                  <ArrowUpRight className="w-3.5 h-3.5" />
                  $790.00
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 mb-1">Direct updates</p>
                <p className="text-sm font-medium text-slate-900">Purchases or balance sync</p>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

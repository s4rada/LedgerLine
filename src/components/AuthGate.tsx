import { useState } from 'react';
import { ArrowRight, Loader2, ShieldCheck, UserRound } from 'lucide-react';
import onboardingArtwork from '../assets/images/margin_lime_onboarding_1798908493756.jpg';
import { MarginLogo } from './MarginLogo';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthGateProps {
  onSignIn: () => Promise<void>;
  onGuestSignIn: () => Promise<void>;
}

export function AuthGate({ onSignIn, onGuestSignIn }: AuthGateProps) {
  const [expanded, setExpanded] = useState(false);
  const [submitting, setSubmitting] = useState<'google' | 'guest' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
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

  const handleGuest = async () => {
    setError(null);
    setSubmitting('guest');
    try {
      await onGuestSignIn();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Guest sign-in failed. Please try again.');
    } finally {
      setSubmitting(null);
    }
  };

  return (
    <div className="relative min-h-[100dvh] w-full overflow-hidden bg-[#10120F] text-[#F5F5EF] flex flex-col justify-between">
      {/* Full-bleed obsidian & electric lime sculptural 3D artwork */}
      <img
        src={onboardingArtwork}
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 w-full h-full object-cover object-top scale-[1.02] select-none"
      />

      {/* Atmospheric gradient scrim ensuring ultra-crisp legibility */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(16,18,15,0.52) 0%, rgba(16,18,15,0.08) 34%, rgba(16,18,15,0.62) 60%, rgba(16,18,15,0.96) 85%, #10120F 100%)',
        }}
      />

      {/* Top Bar */}
      <header className="relative z-10 w-full max-w-6xl mx-auto px-6 sm:px-10 pt-[max(24px,env(safe-area-inset-top))] flex items-center justify-between gap-4">
        <MarginLogo className="text-[16px] sm:text-[17px] text-[#F5F5EF]" />
        <div className="shrink-0">
          <PWAInstallButton />
        </div>
      </header>

      {/* Bottom Editorial Display & Get Started Flow */}
      <main className="relative z-10 w-full max-w-6xl mx-auto px-6 sm:px-10 pb-[max(34px,env(safe-area-inset-bottom))] pt-16">
        <div className="max-w-xl space-y-6">
          <div className="space-y-4">
            <h1 className="font-editorial font-medium text-[46px] sm:text-[64px] lg:text-[72px] leading-[0.98] tracking-[-0.03em] text-[#F5F5EF]">
              Your money.
              <br />
              <span className="italic font-normal text-[#C8F169]">Your perspective.</span>
            </h1>

            <p className="text-[15.5px] sm:text-[17px] leading-[1.52] text-[#999E91] max-w-[44ch]">
              See what is truly yours to spend, guard your limits, and move with clarity across
              every account.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-2xl border border-[#E5584C]/40 bg-[#E5584C]/14 px-4 py-3 text-[13px] text-[#FFC4BF]"
            >
              {error}
            </div>
          )}

          {!expanded ? (
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => setExpanded(true)}
                className="ll-press margin-btn-lime group h-[56px] px-8 rounded-full text-[15.5px] font-bold inline-flex items-center justify-center gap-2.5 cursor-pointer"
              >
                <span>Get Started</span>
                <ArrowRight className="w-4.5 h-4.5 transition-transform duration-200 group-hover:translate-x-0.5" />
              </button>

              <button
                type="button"
                onClick={() => void handleGuest()}
                disabled={submitting !== null}
                className="ll-press h-[56px] px-6 rounded-full border border-white/16 bg-[#1D211B]/80 hover:bg-[#242921] text-[#F5F5EF] text-[14.5px] font-medium inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {submitting === 'guest' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <UserRound className="w-4 h-4 text-[#C8F169]" />
                )}
                <span>Continue as Guest</span>
              </button>
            </div>
          ) : (
            <div className="ll-view space-y-3 pt-1 max-w-sm">
              <button
                type="button"
                onClick={() => void handleGoogleSignIn()}
                disabled={submitting !== null}
                className="ll-press w-full h-[54px] px-6 rounded-full bg-[#F1F2E9] hover:bg-white text-[#10120F] text-[15px] font-semibold inline-flex items-center justify-center gap-3 cursor-pointer disabled:opacity-60 shadow-[0_18px_36px_-14px_rgba(0,0,0,0.65)]"
              >
                {submitting === 'google' ? (
                  <Loader2 className="w-4.5 h-4.5 animate-spin" />
                ) : (
                  <svg className="w-4.5 h-4.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                    />
                  </svg>
                )}
                <span>Continue with Google</span>
              </button>

              <button
                type="button"
                onClick={() => void handleGuest()}
                disabled={submitting !== null}
                className="ll-press w-full h-[50px] px-6 rounded-full border border-white/16 bg-[#1D211B]/80 hover:bg-[#242921] text-[#F5F5EF] text-[14px] font-medium inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {submitting === 'guest' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <UserRound className="w-4 h-4 text-[#C8F169]" />
                )}
                <span>Explore as Guest</span>
              </button>

              <p className="inline-flex items-center gap-1.5 text-[12px] text-[#999E91] pt-1 pl-1">
                <ShieldCheck className="w-3.5 h-3.5 text-[#27C879] shrink-0" />
                Private cloud sync · Upgrade guest data anytime.
              </p>
            </div>
          )}

          <p className="text-[11.5px] font-mono uppercase tracking-[0.1em] text-[#6F7567] pt-2">
            MARGIN — Know what’s yours to spend.
          </p>
        </div>
      </main>
    </div>
  );
}

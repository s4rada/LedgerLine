import { useState, type FormEvent } from 'react';
import { AlertTriangle, CheckCircle2, LogOut, Moon, Sun, Trash2 } from 'lucide-react';
import { CURRENCIES, type CurrencyCode } from '../types/budget';
import type { ThemeMode } from '../lib/quickLog';
import { PWAInstallButton } from './PWAInstallButton';

const CURRENCY_LABELS: Record<CurrencyCode, string> = {
  USD: 'USD — US Dollar ($)',
  EUR: 'EUR — Euro (€)',
  GBP: 'GBP — British Pound (£)',
  CAD: 'CAD — Canadian Dollar ($)',
  AUD: 'AUD — Australian Dollar ($)',
  JPY: 'JPY — Japanese Yen (¥)',
  PHP: 'PHP — Philippine Peso (₱)',
  SGD: 'SGD — Singapore Dollar ($)',
  INR: 'INR — Indian Rupee (₹)',
  CHF: 'CHF — Swiss Franc',
};

interface SettingsPanelProps {
  currency: CurrencyCode;
  onChangeCurrency: (next: CurrencyCode) => Promise<void>;
  homeMode: 'split' | 'expanded';
  onChangeHomeMode: (mode: 'split' | 'expanded') => void;
  themeMode: ThemeMode;
  onChangeThemeMode: (mode: ThemeMode) => void;
  userDisplayName: string | null;
  userEmail: string | null;
  isGuest: boolean;
  onLinkGoogle: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onResetAllData: () => Promise<void>;
}

export function SettingsPanel({
  currency,
  onChangeCurrency,
  homeMode,
  onChangeHomeMode,
  themeMode,
  onChangeThemeMode,
  userDisplayName,
  userEmail,
  isGuest,
  onLinkGoogle,
  onSignOut,
  onResetAllData,
}: SettingsPanelProps) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [emailInput, setEmailInput] = useState('');
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetDone, setResetDone] = useState(false);
  const [linking, setLinking] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);

  const expectedToken = isGuest ? 'reset' : (userEmail ?? '').trim().toLowerCase();
  const displayConfirmToken = isGuest ? 'RESET' : (userEmail ?? '');
  const matchesConfirm = expectedToken.length > 0 && emailInput.trim().toLowerCase() === expectedToken;

  const handleLinkClick = async () => {
    if (linking) return;
    setLinking(true);
    setLinkError(null);
    try {
      await onLinkGoogle();
    } catch (err) {
      setLinkError(err instanceof Error ? err.message : 'Could not link Google account.');
    } finally {
      setLinking(false);
    }
  };

  const handleOpenConfirm = () => {
    setConfirmOpen(true);
    setEmailInput('');
    setResetError(null);
    setResetDone(false);
  };

  const handleCloseConfirm = () => {
    if (resetting) return;
    setConfirmOpen(false);
    setEmailInput('');
    setResetError(null);
  };

  const handleConfirmReset = async (e: FormEvent) => {
    e.preventDefault();
    if (!matchesConfirm || resetting) return;
    setResetting(true);
    setResetError(null);
    try {
      await onResetAllData();
      setConfirmOpen(false);
      setEmailInput('');
      setResetDone(true);
    } catch (err) {
      setResetError(err instanceof Error ? err.message : 'Unable to reset data right now.');
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-3 max-w-xl">
      <section className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 space-y-3">
        <div className="pb-2 border-b border-slate-100">
          <h2 className="text-sm font-semibold text-slate-900">Preferences</h2>
          <p className="text-[11px] text-slate-500">
            Display currency, theme, and Home layout.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <label
              htmlFor="settings-currency-select"
              className="block text-xs font-medium text-slate-900"
            >
              Display currency
            </label>
            <p className="text-[11px] text-slate-500">Applied across all totals and charts.</p>
          </div>
          <select
            id="settings-currency-select"
            value={currency}
            onChange={(e) => void onChangeCurrency(e.target.value as CurrencyCode)}
            className="w-full sm:w-56 px-2.5 h-8 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF5500]/30 focus:border-[#FF5500]"
          >
            {CURRENCIES.map((code) => (
              <option key={code} value={code}>
                {CURRENCY_LABELS[code]}
              </option>
            ))}
          </select>
        </div>

        <div className="pt-2.5 border-t border-slate-100 space-y-1.5">
          <p className="text-xs font-medium text-slate-900">Appearance</p>
          <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg max-w-xs">
            {(
              [
                { id: 'light', label: 'Light', Icon: Sun },
                { id: 'dark', label: 'Dark', Icon: Moon },
                { id: 'amoled', label: 'AMOLED', Icon: Moon },
              ] as const
            ).map(({ id, label, Icon }) => {
              const active = themeMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onChangeThemeMode(id)}
                  className={`flex-1 h-8 px-2 inline-flex items-center justify-center gap-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? id === 'amoled'
                        ? 'bg-black text-white ring-1 ring-[#FF5500]'
                        : 'bg-[#FF5500] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-3 h-3 shrink-0" />
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="pt-2.5 border-t border-slate-100 space-y-1.5">
          <p className="text-xs font-medium text-slate-900">Home layout</p>
          <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg max-w-xs">
            <button
              type="button"
              onClick={() => onChangeHomeMode('split')}
              className={`flex-1 h-8 px-2.5 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
                homeMode === 'split'
                  ? 'bg-[#FF5500] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              3/4 Cover
            </button>
            <button
              type="button"
              onClick={() => onChangeHomeMode('expanded')}
              className={`flex-1 h-8 px-2.5 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
                homeMode === 'expanded'
                  ? 'bg-[#FF5500] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Dashboard
            </button>
          </div>
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900">Install App</h2>
            <p className="text-[11px] text-slate-500">
              Add Ledgerline to your iPhone, Android, or desktop Home Screen.
            </p>
          </div>
          <PWAInstallButton variant="settings" />
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900">Account</h2>
            <p className="text-xs text-slate-700 truncate">
              {isGuest ? 'Guest session' : userDisplayName || 'Signed in with Google'}
            </p>
            <p className="text-[11px] text-slate-500 truncate">
              {isGuest ? 'Link Google to keep your data across devices' : userEmail}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {isGuest && (
              <button
                type="button"
                disabled={linking}
                onClick={() => void handleLinkClick()}
                className="inline-flex items-center justify-center px-3 h-8 text-xs font-semibold text-white bg-[#FF5500] rounded-lg hover:bg-[#E64D00] disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
              >
                {linking ? 'Linking...' : 'Link Google'}
              </button>
            )}
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="inline-flex items-center justify-center gap-1.5 px-3 h-8 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign out
            </button>
          </div>
        </div>
        {linkError && <p className="text-[11px] font-medium text-red-700">{linkError}</p>}
      </section>

      {/* Danger Zone: Reset All Data with Email/Token Confirmation */}
      <section className="bg-white border border-red-200 rounded-xl p-3.5 sm:p-4 space-y-2.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-red-700">Reset all data</h2>
            <p className="text-[11px] text-slate-600">
              Permanently delete all accounts, entries, and budget history.
            </p>
          </div>

          {!confirmOpen && (
            <button
              type="button"
              disabled={!expectedToken}
              onClick={handleOpenConfirm}
              className="inline-flex items-center justify-center gap-1.5 px-3 h-8 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Reset all
            </button>
          )}
        </div>

        {resetDone && !confirmOpen && (
          <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            All accounts, entries, and budgets have been cleared.
          </p>
        )}

        {confirmOpen && (
          <form
            onSubmit={handleConfirmReset}
            className="pt-2.5 border-t border-red-100 space-y-2.5"
          >
            <div className="flex items-start gap-2 bg-red-50 border border-red-200 rounded-lg px-2.5 py-2">
              <AlertTriangle className="w-3.5 h-3.5 text-red-700 shrink-0 mt-0.5" />
              <p className="text-[11px] text-red-800 leading-snug">
                Type <span className="font-mono font-semibold break-all">{displayConfirmToken}</span>{' '}
                to confirm wiping all of your data.
              </p>
            </div>

            <div>
              <label
                htmlFor="reset-email-confirm"
                className="block text-[11px] font-medium text-slate-700 mb-1"
              >
                {isGuest ? 'Type RESET to confirm' : 'Confirm your email'}
              </label>
              <input
                id="reset-email-confirm"
                type={isGuest ? 'text' : 'email'}
                autoComplete="off"
                autoFocus
                placeholder={isGuest ? 'RESET' : userEmail ?? 'Enter your email'}
                value={emailInput}
                onChange={(e) => {
                  setEmailInput(e.target.value);
                  setResetError(null);
                }}
                className="w-full px-3 h-8 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-600"
              />
            </div>

            {resetError && <p className="text-[11px] font-medium text-red-700">{resetError}</p>}

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={resetting}
                onClick={handleCloseConfirm}
                className="px-3 h-8 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!matchesConfirm || resetting}
                className="inline-flex items-center gap-1 px-3 h-8 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 disabled:bg-red-300 disabled:cursor-not-allowed rounded-lg transition-colors cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                {resetting ? 'Resetting...' : 'Delete everything'}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}

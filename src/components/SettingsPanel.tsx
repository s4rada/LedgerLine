import { useState, type FormEvent } from 'react';
import { AlertTriangle, CheckCircle2, Download, FileJson, LogOut, Moon, Sun, Trash2 } from 'lucide-react';
import {
  CURRENCIES,
  type Account,
  type BudgetBehaviorSettings,
  type CurrencyCode,
  type LedgerEntry,
  type TimeBudget,
} from '../types/budget';
import type { ThemeMode } from '../lib/quickLog';
import { exportBackupJson, exportEntriesToCsv } from '../lib/financeInsights';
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
  budgetBehavior: BudgetBehaviorSettings;
  onChangeBudgetBehavior: (next: BudgetBehaviorSettings) => Promise<void> | void;
  userDisplayName: string | null;
  userEmail: string | null;
  isGuest: boolean;
  onLinkGoogle: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onResetAllData: () => Promise<void>;
  accounts?: Account[];
  entries?: LedgerEntry[];
  budgets?: TimeBudget[];
  hideTotal?: boolean;
  onToggleHideTotal?: () => void;
}

export function SettingsPanel({
  currency,
  onChangeCurrency,
  homeMode,
  onChangeHomeMode,
  themeMode,
  onChangeThemeMode,
  budgetBehavior,
  onChangeBudgetBehavior,
  userDisplayName,
  userEmail,
  isGuest,
  onLinkGoogle,
  onSignOut,
  onResetAllData,
  accounts = [],
  entries = [],
  budgets = [],
  hideTotal = false,
  onToggleHideTotal,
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
    <div className="space-y-6 max-w-2xl">
      {/* Preferences Group */}
      <div className="space-y-2">
        <h2 className="px-3 text-xs font-medium text-slate-500 uppercase tracking-wider">
          Preferences
        </h2>
        <section className="bg-white border border-slate-200/80 rounded-3xl divide-y divide-slate-100 overflow-hidden">
          <div className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <label
                htmlFor="settings-currency-select"
                className="block text-[15px] font-medium text-slate-900"
              >
                Display currency
              </label>
              <p className="text-xs text-slate-500 mt-0.5">Applied across all totals and charts.</p>
            </div>
            <select
              id="settings-currency-select"
              value={currency}
              onChange={(e) => void onChangeCurrency(e.target.value as CurrencyCode)}
              className="w-full sm:w-60 px-3.5 h-11 text-xs font-medium text-slate-900 bg-slate-50 border border-slate-200/80 rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#FF5500]/25 focus:border-[#FF5500]"
            >
              {CURRENCIES.map((code) => (
                <option key={code} value={code}>
                  {CURRENCY_LABELS[code]}
                </option>
              ))}
            </select>
          </div>

          <div className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-[15px] font-medium text-slate-900">Appearance</p>
              <p className="text-xs text-slate-500 mt-0.5">Porcelain light, obsidian dark, or AMOLED.</p>
            </div>
            <div className="flex items-center gap-0.5 p-1 bg-slate-100 rounded-full sm:w-64">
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
                    className={`ll-press flex-1 h-9 px-2.5 inline-flex items-center justify-center gap-1 text-xs font-medium rounded-full transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-[#FF5500]' : ''}`} />
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div>
              <p className="text-[14px] font-medium text-slate-900">Home layout</p>
              <p className="text-xs text-slate-500">Open on the cover or straight to summary.</p>
            </div>
            <div className="flex items-center gap-0.5 p-1 bg-slate-100 rounded-xl sm:w-56">
              <button
                type="button"
                onClick={() => onChangeHomeMode('split')}
                className={`flex-1 h-8.5 px-3 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  homeMode === 'split'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Cover
              </button>
              <button
                type="button"
                onClick={() => onChangeHomeMode('expanded')}
                className={`flex-1 h-8.5 px-3 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  homeMode === 'expanded'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Dashboard
              </button>
            </div>
          </div>

          {onToggleHideTotal && (
            <button
              type="button"
              role="switch"
              aria-checked={hideTotal}
              onClick={onToggleHideTotal}
              className="w-full px-4 py-3.5 min-h-[56px] flex items-center justify-between gap-4 text-left hover:bg-slate-50/60 transition-colors cursor-pointer"
            >
              <div className="min-w-0">
                <p className="text-[14px] font-medium text-slate-900">Hide balances</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Mask your main home balance when in public.
                </p>
              </div>
              <span
                className={`w-[46px] h-[28px] rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
                  hideTotal ? 'bg-[#FF5500] justify-end' : 'bg-slate-300 justify-start'
                }`}
                aria-hidden="true"
              >
                <span className="w-6 h-6 rounded-full bg-white shadow-sm" />
              </span>
            </button>
          )}
        </section>
      </div>

      {/* Budget Rules Group */}
      <div className="space-y-1.5">
        <h2 className="px-3 text-xs font-medium text-slate-500 uppercase tracking-wider">
          Budget Rules
        </h2>
        <section className="bg-white border border-slate-200/80 rounded-2xl divide-y divide-slate-100 overflow-hidden">
          <button
            type="button"
            role="switch"
            aria-checked={budgetBehavior.incomeRestoresBudget}
            onClick={() =>
              void onChangeBudgetBehavior({
                ...budgetBehavior,
                incomeRestoresBudget: !budgetBehavior.incomeRestoresBudget,
              })
            }
            className="w-full px-4 py-3.5 min-h-[56px] flex items-center justify-between gap-4 text-left hover:bg-slate-50/60 transition-colors cursor-pointer"
          >
            <div className="min-w-0">
              <p className="text-[14px] font-medium text-slate-900">Received income restores budget</p>
              <p className="text-xs text-slate-500 mt-0.5">
                Income offsets spent budget back up to its limit.
              </p>
            </div>
            <span
              className={`w-[46px] h-[28px] rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
                budgetBehavior.incomeRestoresBudget ? 'bg-[#FF5500] justify-end' : 'bg-slate-300 justify-start'
              }`}
              aria-hidden="true"
            >
              <span className="w-6 h-6 rounded-full bg-white shadow-sm" />
            </span>
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={budgetBehavior.adjustmentsAffectBudget}
            onClick={() =>
              void onChangeBudgetBehavior({
                ...budgetBehavior,
                adjustmentsAffectBudget: !budgetBehavior.adjustmentsAffectBudget,
              })
            }
            className="w-full px-4 py-3.5 min-h-[56px] flex items-center justify-between gap-4 text-left hover:bg-slate-50/60 transition-colors cursor-pointer"
          >
            <div className="min-w-0">
              <p className="text-[14px] font-medium text-slate-900">Adjustments affect budget</p>
              <p className="text-xs text-slate-500 mt-0.5">
                Keep off to adjust balances without shifting budget remaining.
              </p>
            </div>
            <span
              className={`w-[46px] h-[28px] rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
                budgetBehavior.adjustmentsAffectBudget ? 'bg-[#FF5500] justify-end' : 'bg-slate-300 justify-start'
              }`}
              aria-hidden="true"
            >
              <span className="w-6 h-6 rounded-full bg-white shadow-sm" />
            </span>
          </button>
        </section>
      </div>

      {/* App & Account Group */}
      <div className="space-y-1.5">
        <h2 className="px-3 text-xs font-medium text-slate-500 uppercase tracking-wider">
          Account & App
        </h2>
        <section className="bg-white border border-slate-200/80 rounded-2xl divide-y divide-slate-100 overflow-hidden">
          <div className="px-4 py-3.5 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[14px] font-medium text-slate-900">Install App</p>
              <p className="text-xs text-slate-500 mt-0.5">
                Add to your Home Screen for instant access.
              </p>
            </div>
            <PWAInstallButton variant="settings" />
          </div>

          <div className="px-4 py-3.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[14px] font-medium text-slate-900 truncate">
                {isGuest ? 'Guest session' : userDisplayName || 'Signed in with Google'}
              </p>
              <p className="text-xs text-slate-500 truncate mt-0.5">
                {isGuest ? 'Link Google to sync across devices' : userEmail}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {isGuest && (
                <button
                  type="button"
                  disabled={linking}
                  onClick={() => void handleLinkClick()}
                  className="inline-flex items-center justify-center px-3.5 h-9 text-xs font-semibold text-white bg-[#FF5500] rounded-full hover:bg-[#E64D00] disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
                >
                  {linking ? 'Linking...' : 'Link Google'}
                </button>
              )}
              <button
                type="button"
                onClick={() => void onSignOut()}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 h-9 text-xs font-medium text-slate-700 bg-slate-100 rounded-full hover:bg-slate-200/70 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign out
              </button>
            </div>
          </div>
          {linkError && (
            <p className="px-4 py-2 text-xs font-medium text-red-700">{linkError}</p>
          )}
        </section>
      </div>

      {/* Data Group */}
      <div className="space-y-1.5">
        <h2 className="px-3 text-xs font-medium text-slate-500 uppercase tracking-wider">
          Data
        </h2>
        <section className="bg-white border border-slate-200/80 rounded-2xl divide-y divide-slate-100 overflow-hidden">
          <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[14px] font-medium text-slate-900">Export & Backup</p>
              <p className="text-xs text-slate-500 mt-0.5">
                {accounts.length} {accounts.length === 1 ? 'account' : 'accounts'} · {entries.length}{' '}
                {entries.length === 1 ? 'entry' : 'entries'} · {budgets.length}{' '}
                {budgets.length === 1 ? 'budget' : 'budgets'}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={entries.length === 0}
                onClick={() => exportEntriesToCsv(entries, accounts, currency, 'all-activity')}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 h-9 text-xs font-medium text-slate-800 bg-slate-100 rounded-full hover:bg-slate-200/70 disabled:opacity-45 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                CSV
              </button>
              <button
                type="button"
                disabled={accounts.length === 0 && entries.length === 0 && budgets.length === 0}
                onClick={() => exportBackupJson(accounts, entries, budgets, currency)}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 h-9 text-xs font-medium text-slate-800 bg-slate-100 rounded-full hover:bg-slate-200/70 disabled:opacity-45 transition-colors whitespace-nowrap cursor-pointer"
              >
                <FileJson className="w-3.5 h-3.5" />
                Backup JSON
              </button>
            </div>
          </div>

          <div className="p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[14px] font-medium text-red-700">Reset all data</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Permanently delete all accounts, entries, and budget history.
                </p>
            </div>

            {!confirmOpen && (
              <button
                type="button"
                disabled={!expectedToken}
                onClick={handleOpenConfirm}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 h-9 text-xs font-semibold text-red-700 bg-red-50 rounded-full hover:bg-red-100 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Reset all
              </button>
            )}
          </div>

          {resetDone && !confirmOpen && (
            <p className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              All accounts, entries, and budgets have been cleared.
            </p>
          )}

          {confirmOpen && (
            <form
              onSubmit={handleConfirmReset}
              className="pt-3 border-t border-slate-100 space-y-2.5"
            >
              <div className="flex items-start gap-2 bg-red-50 rounded-xl px-3 py-2.5">
                <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                <p className="text-xs text-red-800 leading-snug">
                  Type <span className="font-mono font-semibold break-all">{displayConfirmToken}</span>{' '}
                  to confirm wiping all of your data.
                </p>
              </div>

              <div>
                <label
                  htmlFor="reset-email-confirm"
                  className="block text-xs font-medium text-slate-700 mb-1"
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
                  className="w-full px-3 h-10 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-600"
                />
              </div>

              {resetError && <p className="text-xs font-medium text-red-700">{resetError}</p>}

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={resetting}
                  onClick={handleCloseConfirm}
                  className="px-4 h-9 text-xs font-medium text-slate-700 bg-slate-100 rounded-full hover:bg-slate-200/70 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!matchesConfirm || resetting}
                  className="inline-flex items-center gap-1.5 px-4 h-9 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:bg-red-300 disabled:cursor-not-allowed rounded-full transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {resetting ? 'Resetting...' : 'Delete everything'}
                </button>
              </div>
            </form>
          )}
          </div>
        </section>
      </div>
    </div>
  );
}

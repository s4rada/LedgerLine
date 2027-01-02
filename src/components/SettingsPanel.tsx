import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  FileJson,
  LogOut,
  Moon,
  Sun,
  Trash2,
} from 'lucide-react';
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
  onBack?: () => void;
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
  onBack,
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
  const matchesConfirm =
    expectedToken.length > 0 && emailInput.trim().toLowerCase() === expectedToken;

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

  const initials = (userDisplayName || userEmail || 'M')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0])
    .join('')
    .toUpperCase();

  return (
    <div className="ll-view max-w-3xl mx-auto px-5 sm:px-8 pt-5 sm:pt-9 pb-14 space-y-10">
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className="ll-press inline-flex items-center gap-2 text-[13.5px] font-medium text-[var(--ll-text-secondary)] hover:text-[var(--ll-text)] cursor-pointer min-h-[44px]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>
      )}

      {/* Header + Account Identity */}
      <header className="space-y-6">
        <div>
          <p className="text-[12.5px] text-[var(--ll-text-muted)]">Preferences & account</p>
          <h1 className="margin-headline text-[36px] sm:text-[48px] font-medium leading-[1.04] text-[var(--ll-text)] mt-1">
            Settings
          </h1>
        </div>

        <div className="py-5 border-t border-b border-[var(--ll-border-soft)] flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <span
              className="w-12 h-12 rounded-full bg-[var(--ll-text)] text-[var(--ll-bg)] inline-flex items-center justify-center font-editorial text-[18px] font-medium shrink-0"
              aria-hidden="true"
            >
              {initials}
            </span>
            <div className="min-w-0">
              <p className="text-[16px] font-semibold text-[var(--ll-text)] truncate">
                {isGuest ? 'Guest session' : userDisplayName || 'Signed in with Google'}
              </p>
              <p className="text-[13px] text-[var(--ll-text-muted)] truncate mt-0.5">
                {isGuest ? 'Link Google to sync across devices' : userEmail}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isGuest && (
              <button
                type="button"
                disabled={linking}
                onClick={() => void handleLinkClick()}
                className="ll-press px-4 h-9.5 rounded-full bg-[var(--ll-accent)] hover:bg-[var(--ll-accent-hover)] text-white text-[12.5px] font-semibold disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                {linking ? 'Linking...' : 'Link Google'}
              </button>
            )}
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="ll-press inline-flex items-center gap-1.5 px-4 h-9.5 rounded-full border border-[var(--ll-border)] text-[12.5px] font-medium text-[var(--ll-text)] hover:bg-[var(--ll-surface-alt)] cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign out
            </button>
          </div>
          {linkError && (
            <p className="w-full text-[12.5px] font-medium text-[var(--ll-negative)]">{linkError}</p>
          )}
        </div>
      </header>

      {/* Display & Appearance */}
      <section className="space-y-2">
        <h2 className="font-editorial text-[20px] font-medium text-[var(--ll-text)] pb-2">
          Display
        </h2>

        <div className="border-t border-[var(--ll-border-soft)] divide-y divide-[var(--ll-border-soft)]">
          <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-[15px] font-medium text-[var(--ll-text)]">Appearance</p>
              <p className="text-[12.5px] text-[var(--ll-text-muted)] mt-0.5">
                Porcelain light, warm obsidian dark, or true black AMOLED.
              </p>
            </div>
            <div className="flex items-center gap-0.5 p-1 bg-[var(--ll-surface-alt)] rounded-full sm:w-64">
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
                    className={`ll-press flex-1 h-9 px-2 inline-flex items-center justify-center gap-1 text-[12px] font-medium rounded-full transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-[var(--ll-surface)] text-[var(--ll-text)] shadow-xs'
                        : 'text-[var(--ll-text-muted)] hover:text-[var(--ll-text)]'
                    }`}
                  >
                    <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-[var(--ll-accent)]' : ''}`} />
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <label
                htmlFor="settings-currency-select"
                className="block text-[15px] font-medium text-[var(--ll-text)]"
              >
                Currency
              </label>
              <p className="text-[12.5px] text-[var(--ll-text-muted)] mt-0.5">
                Used for all balances, charts, and exports.
              </p>
            </div>
            <select
              id="settings-currency-select"
              value={currency}
              onChange={(e) => void onChangeCurrency(e.target.value as CurrencyCode)}
              className="w-full sm:w-64 h-11 px-3.5 rounded-full bg-[var(--ll-surface)] border border-[var(--ll-border)] text-[13px] font-medium text-[var(--ll-text)] focus:outline-none focus:border-[var(--ll-accent)] cursor-pointer"
            >
              {CURRENCIES.map((code) => (
                <option key={code} value={code}>
                  {CURRENCY_LABELS[code]}
                </option>
              ))}
            </select>
          </div>

          <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-[15px] font-medium text-[var(--ll-text)]">Home journal</p>
              <p className="text-[12.5px] text-[var(--ll-text-muted)] mt-0.5">
                Include the active budget timeline or keep Home minimal.
              </p>
            </div>
            <div className="flex items-center gap-0.5 p-1 bg-[var(--ll-surface-alt)] rounded-full sm:w-56">
              <button
                type="button"
                onClick={() => onChangeHomeMode('split')}
                className={`flex-1 h-9 px-3 text-[12px] font-medium rounded-full transition-colors whitespace-nowrap cursor-pointer ${
                  homeMode === 'split'
                    ? 'bg-[var(--ll-surface)] text-[var(--ll-text)] shadow-xs'
                    : 'text-[var(--ll-text-muted)] hover:text-[var(--ll-text)]'
                }`}
              >
                Full journal
              </button>
              <button
                type="button"
                onClick={() => onChangeHomeMode('expanded')}
                className={`flex-1 h-9 px-3 text-[12px] font-medium rounded-full transition-colors whitespace-nowrap cursor-pointer ${
                  homeMode === 'expanded'
                    ? 'bg-[var(--ll-surface)] text-[var(--ll-text)] shadow-xs'
                    : 'text-[var(--ll-text-muted)] hover:text-[var(--ll-text)]'
                }`}
              >
                Focused
              </button>
            </div>
          </div>

          {onToggleHideTotal && (
            <button
              type="button"
              role="switch"
              aria-checked={hideTotal}
              onClick={onToggleHideTotal}
              className="w-full py-4 min-h-[60px] flex items-center justify-between gap-4 text-left cursor-pointer"
            >
              <div>
                <p className="text-[15px] font-medium text-[var(--ll-text)]">Privacy mode</p>
                <p className="text-[12.5px] text-[var(--ll-text-muted)] mt-0.5">
                  Mask balances across screens when in public.
                </p>
              </div>
              <span
                className={`w-[46px] h-[28px] rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
                  hideTotal ? 'bg-[var(--ll-accent)] justify-end' : 'bg-[var(--ll-muted-bg)] justify-start'
                }`}
                aria-hidden="true"
              >
                <span className="w-6 h-6 rounded-full bg-white shadow-sm" />
              </span>
            </button>
          )}
        </div>
      </section>

      {/* Budget Rules */}
      <section className="space-y-2">
        <h2 className="font-editorial text-[20px] font-medium text-[var(--ll-text)] pb-2">
          Budget rules
        </h2>
        <div className="border-t border-[var(--ll-border-soft)] divide-y divide-[var(--ll-border-soft)]">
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
            className="w-full py-4 min-h-[60px] flex items-center justify-between gap-4 text-left cursor-pointer"
          >
            <div>
              <p className="text-[15px] font-medium text-[var(--ll-text)]">
                Income restores budget
              </p>
              <p className="text-[12.5px] text-[var(--ll-text-muted)] mt-0.5">
                Received income offsets spending back up to the budget limit.
              </p>
            </div>
            <span
              className={`w-[46px] h-[28px] rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
                budgetBehavior.incomeRestoresBudget
                  ? 'bg-[var(--ll-accent)] justify-end'
                  : 'bg-[var(--ll-muted-bg)] justify-start'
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
            className="w-full py-4 min-h-[60px] flex items-center justify-between gap-4 text-left cursor-pointer"
          >
            <div>
              <p className="text-[15px] font-medium text-[var(--ll-text)]">
                Balance adjustments affect budget
              </p>
              <p className="text-[12.5px] text-[var(--ll-text-muted)] mt-0.5">
                Leave off to reconcile balances without shifting remaining budget.
              </p>
            </div>
            <span
              className={`w-[46px] h-[28px] rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
                budgetBehavior.adjustmentsAffectBudget
                  ? 'bg-[var(--ll-accent)] justify-end'
                  : 'bg-[var(--ll-muted-bg)] justify-start'
              }`}
              aria-hidden="true"
            >
              <span className="w-6 h-6 rounded-full bg-white shadow-sm" />
            </span>
          </button>
        </div>
      </section>

      {/* Data & App */}
      <section className="space-y-2">
        <h2 className="font-editorial text-[20px] font-medium text-[var(--ll-text)] pb-2">
          Data & app
        </h2>
        <div className="border-t border-[var(--ll-border-soft)] divide-y divide-[var(--ll-border-soft)]">
          <div className="py-4 flex items-center justify-between gap-4">
            <div>
              <p className="text-[15px] font-medium text-[var(--ll-text)]">Install app</p>
              <p className="text-[12.5px] text-[var(--ll-text-muted)] mt-0.5">
                Add MARGIN to your Home Screen for quick access.
              </p>
            </div>
            <PWAInstallButton variant="settings" />
          </div>

          <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-[15px] font-medium text-[var(--ll-text)]">Export & backup</p>
              <p className="text-[12.5px] text-[var(--ll-text-muted)] mt-0.5">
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
                className="ll-press inline-flex items-center gap-1.5 px-4 h-9.5 rounded-full border border-[var(--ll-border)] text-[12.5px] font-medium text-[var(--ll-text)] hover:bg-[var(--ll-surface-alt)] disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                disabled={accounts.length === 0 && entries.length === 0 && budgets.length === 0}
                onClick={() => exportBackupJson(accounts, entries, budgets, currency)}
                className="ll-press inline-flex items-center gap-1.5 px-4 h-9.5 rounded-full border border-[var(--ll-border)] text-[12.5px] font-medium text-[var(--ll-text)] hover:bg-[var(--ll-surface-alt)] disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                <FileJson className="w-3.5 h-3.5" />
                Backup JSON
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Separated Danger Zone */}
      <section className="pt-4 border-t border-[var(--ll-negative)]/25 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-[15px] font-semibold text-[var(--ll-negative)]">Reset all data</p>
            <p className="text-[12.5px] text-[var(--ll-text-muted)] mt-0.5">
              Permanently remove all accounts, transactions, and budget history.
            </p>
          </div>
          {!confirmOpen && (
            <button
              type="button"
              disabled={!expectedToken}
              onClick={() => {
                setConfirmOpen(true);
                setEmailInput('');
                setResetError(null);
                setResetDone(false);
              }}
              className="ll-press inline-flex items-center justify-center gap-1.5 px-4 h-9.5 rounded-full bg-[var(--ll-negative-soft)] text-[var(--ll-negative)] text-[12.5px] font-semibold hover:opacity-85 disabled:opacity-45 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Reset all
            </button>
          )}
        </div>

        {resetDone && !confirmOpen && (
          <p className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--ll-positive)]">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            All accounts, entries, and budgets have been cleared.
          </p>
        )}

        {confirmOpen && (
          <form onSubmit={handleConfirmReset} className="space-y-3 max-w-md">
            <div className="flex items-start gap-2.5 text-[12.5px] text-[var(--ll-negative)]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <p>
                Type <span className="font-mono font-semibold">{displayConfirmToken}</span> to permanently delete all of your data.
              </p>
            </div>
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
              className="w-full px-4 h-11 rounded-full bg-[var(--ll-surface)] border border-[var(--ll-border)] text-[13px] text-[var(--ll-text)] focus:outline-none focus:border-[var(--ll-negative)]"
            />
            {resetError && <p className="text-[12px] text-[var(--ll-negative)]">{resetError}</p>}
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={!matchesConfirm || resetting}
                className="px-4 h-9.5 rounded-full bg-[var(--ll-negative-bar)] text-white text-[12.5px] font-semibold disabled:opacity-45 cursor-pointer"
              >
                {resetting ? 'Resetting...' : 'Delete everything'}
              </button>
              <button
                type="button"
                disabled={resetting}
                onClick={() => {
                  setConfirmOpen(false);
                  setEmailInput('');
                }}
                className="px-4 h-9.5 rounded-full bg-[var(--ll-surface-alt)] text-[var(--ll-text)] text-[12.5px] font-medium cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}

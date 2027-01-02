import { memo, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Eye,
  EyeOff,
  MoreHorizontal,
  Pencil,
  RefreshCw,
  SlidersHorizontal,
  Target,
  Trash2,
} from 'lucide-react';
import {
  ACCOUNT_TYPE_LABELS,
  THRESHOLD_MODE_LABELS,
  type Account,
  type CurrencyCode,
  type LedgerEntry,
} from '../types/budget';
import {
  computeAccountMetrics,
  formatMoney,
  formatPercent,
  formatShortDate,
  isAccountIncluded,
} from '../lib/format';
import { isTransferEntry } from '../lib/financeInsights';
import {
  extractSwatchColor,
  getInstitutionMonogram,
  resolveBankCardTheme,
} from '../lib/bankCardThemes';
import { ThresholdInstrument } from './ThresholdInstrument';

interface AccountDetailViewProps {
  account: Account;
  entries: LedgerEntry[];
  currency: CurrencyCode;
  canTransfer: boolean;
  hideTotal?: boolean;
  onBack: () => void;
  onLogPurchase: (accountId: string) => void;
  onLogIncome: (accountId: string) => void;
  onTransfer: (accountId: string) => void;
  onAdjustBalance: (account: Account) => void;
  onEditAccount: (account: Account) => void;
  onToggleInclude: (account: Account) => Promise<void> | void;
  onDeleteAccount: (accountId: string) => Promise<void>;
  onEditEntry: (entry: LedgerEntry) => void;
}

export const AccountDetailView = memo(function AccountDetailView({
  account,
  entries,
  currency,
  canTransfer,
  hideTotal = false,
  onBack,
  onLogPurchase,
  onLogIncome,
  onTransfer,
  onAdjustBalance,
  onEditAccount,
  onToggleInclude,
  onDeleteAccount,
  onEditEntry,
}: AccountDetailViewProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const accountEntries = useMemo(
    () => entries.filter((e) => e.accountId === account.id),
    [entries, account.id],
  );

  const metrics = useMemo(
    () => computeAccountMetrics(account, accountEntries),
    [account, accountEntries],
  );

  const included = isAccountIncluded(account);
  const theme = useMemo(
    () => resolveBankCardTheme(account.institution, account.name, account.color, account.id),
    [account.institution, account.name, account.color, account.id],
  );
  const swatch = extractSwatchColor(theme.background, account.color);
  const monogram = getInstitutionMonogram(account);

  const handleConfirmDelete = async () => {
    if (deleting) return;
    setDeleting(true);
    try {
      await onDeleteAccount(account.id);
      onBack();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="ll-card-pull-up max-w-4xl mx-auto px-5 sm:px-8 pt-5 sm:pt-9 pb-12 space-y-10">
      {/* Top Navigation & Overflow Action Menu */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="ll-press inline-flex items-center gap-2 text-[13.5px] font-medium text-[var(--ll-text-secondary)] hover:text-[var(--ll-text)] cursor-pointer min-h-[44px]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Accounts</span>
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setMenuOpen((p) => !p);
              setConfirmDelete(false);
            }}
            aria-label="Account actions"
            aria-expanded={menuOpen}
            className="ll-press w-11 h-11 rounded-full inline-flex items-center justify-center text-[var(--ll-text-secondary)] hover:bg-[var(--ll-surface-alt)] hover:text-[var(--ll-text)] cursor-pointer"
          >
            <MoreHorizontal className="w-5 h-5" />
          </button>

          {menuOpen && (
            <>
              <div
                className="fixed inset-0 z-20"
                onClick={() => setMenuOpen(false)}
                aria-hidden="true"
              />
              <div
                role="menu"
                className="absolute right-0 mt-1.5 z-30 w-56 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] shadow-xl py-1.5 text-[13.5px]"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onEditAccount(account);
                  }}
                  className="w-full px-4 py-2.5 flex items-center gap-2.5 text-left text-[var(--ll-text)] hover:bg-[var(--ll-surface-alt)] cursor-pointer"
                >
                  <Pencil className="w-4 h-4 text-[var(--ll-text-muted)]" />
                  Edit account
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onAdjustBalance(account);
                  }}
                  className="w-full px-4 py-2.5 flex items-center gap-2.5 text-left text-[var(--ll-text)] hover:bg-[var(--ll-surface-alt)] cursor-pointer"
                >
                  <SlidersHorizontal className="w-4 h-4 text-[var(--ll-text-muted)]" />
                  Adjust balance
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    void onToggleInclude(account);
                  }}
                  className="w-full px-4 py-2.5 flex items-center gap-2.5 text-left text-[var(--ll-text)] hover:bg-[var(--ll-surface-alt)] cursor-pointer"
                >
                  {included ? (
                    <EyeOff className="w-4 h-4 text-[var(--ll-text-muted)]" />
                  ) : (
                    <Eye className="w-4 h-4 text-[var(--ll-text-muted)]" />
                  )}
                  {included ? 'Exclude from total' : 'Include in total'}
                </button>

                <div className="my-1.5 border-t border-[var(--ll-border-soft)]" />

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    setConfirmDelete(true);
                  }}
                  className="w-full px-4 py-2.5 flex items-center gap-2.5 text-left text-[var(--ll-negative)] hover:bg-[var(--ll-negative-soft)] cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  Delete account
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Delete Confirmation Banner */}
      {confirmDelete && (
        <div className="rounded-2xl border border-[var(--ll-negative)]/35 bg-[var(--ll-negative-soft)] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-0.5">
            <p className="text-[14.5px] font-semibold text-[var(--ll-negative)]">
              Delete {account.name}?
            </p>
            <p className="text-[12.5px] text-[var(--ll-text-secondary)]">
              This permanently removes the account and its {accountEntries.length}{' '}
              {accountEntries.length === 1 ? 'entry' : 'entries'}.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={deleting}
              onClick={() => setConfirmDelete(false)}
              className="px-4 h-9 rounded-full bg-[var(--ll-surface)] text-[12.5px] font-medium text-[var(--ll-text)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={() => void handleConfirmDelete()}
              className="px-4 h-9 rounded-full bg-[var(--ll-negative-bar)] text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-60"
            >
              {deleting ? 'Deleting...' : 'Delete'}
            </button>
          </div>
        </div>
      )}

      {/* Editorial Account Identity Header */}
      <header className="space-y-6">
        <div className="h-[3px] w-16 rounded-full" style={{ backgroundColor: swatch }} aria-hidden="true" />

        <div className="flex items-start justify-between gap-4">
          <div className="space-y-2 min-w-0">
            <div className="flex items-center gap-2.5">
              <span
                className="w-8 h-8 rounded-[9px] inline-flex items-center justify-center font-mono text-[11px] font-bold shrink-0"
                style={{
                  background: theme.background,
                  color: theme.isLight ? '#191917' : '#FFFFFF',
                }}
                aria-hidden="true"
              >
                {monogram}
              </span>
              <p className="text-[13px] text-[var(--ll-text-muted)] truncate">
                {ACCOUNT_TYPE_LABELS[account.type]}
                {account.institution ? ` · ${account.institution}` : ''}
                {!included ? ' · Excluded from total' : ''}
              </p>
            </div>

            <h1 className="margin-headline text-[34px] sm:text-[44px] font-medium leading-[1.06] text-[var(--ll-text)]">
              {account.name}
            </h1>
          </div>
        </div>

        <div className="space-y-1.5">
          <p className="text-[12px] font-medium text-[var(--ll-text-muted)]">Current balance</p>
          <p
            className={`margin-num text-[48px] sm:text-[64px] font-medium leading-[0.95] tracking-[-0.03em] tabular-nums ${
              !hideTotal && account.currentBalance < 0 ? 'text-[var(--ll-negative)]' : 'text-[var(--ll-text)]'
            }`}
          >
            {hideTotal ? '••••••' : formatMoney(account.currentBalance, currency)}
          </p>
        </div>

        {/* Focused Action Strip */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onLogPurchase(account.id)}
            className="ll-press margin-btn-lime inline-flex items-center gap-1.5 px-4.5 h-10 rounded-full text-[13px] font-bold cursor-pointer whitespace-nowrap"
          >
            <ArrowUpRight className="w-4 h-4" />
            Purchase
          </button>
          <button
            type="button"
            onClick={() => onLogIncome(account.id)}
            className="ll-press inline-flex items-center gap-1.5 px-4 h-10 rounded-full border border-[var(--ll-border)] bg-transparent text-[var(--ll-text)] text-[13px] font-medium hover:bg-[var(--ll-surface-alt)] cursor-pointer whitespace-nowrap"
          >
            <ArrowDownLeft className="w-4 h-4 text-[var(--ll-positive)]" />
            Income
          </button>
          {canTransfer && (
            <button
              type="button"
              onClick={() => onTransfer(account.id)}
              className="ll-press inline-flex items-center gap-1.5 px-4 h-10 rounded-full border border-[var(--ll-border)] bg-transparent text-[var(--ll-text)] text-[13px] font-medium hover:bg-[var(--ll-surface-alt)] cursor-pointer whitespace-nowrap"
            >
              <ArrowLeftRight className="w-4 h-4 text-[var(--ll-text-muted)]" />
              Transfer
            </button>
          )}
          <button
            type="button"
            onClick={() => onAdjustBalance(account)}
            className="ll-press inline-flex items-center gap-1.5 px-3 h-10 text-[13px] font-medium text-[var(--ll-text-secondary)] hover:text-[var(--ll-text)] cursor-pointer whitespace-nowrap"
          >
            Adjust balance
          </button>
        </div>
      </header>

      {/* Performance Summary Strip */}
      <section
        aria-label="Account performance"
        className="grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-4 py-5 border-t border-b border-[var(--ll-border-soft)]"
      >
        <div>
          <p className="text-[12px] text-[var(--ll-text-muted)]">Starting</p>
          <p className="font-mono text-[15px] font-medium tabular-nums text-[var(--ll-text)] mt-1">
            {hideTotal ? '••••' : formatMoney(account.startingBalance, currency)}
          </p>
        </div>
        <div>
          <p className="text-[12px] text-[var(--ll-text-muted)]">Total spent</p>
          <p className="font-mono text-[15px] font-medium tabular-nums text-[var(--ll-text)] mt-1">
            {hideTotal ? '••••' : formatMoney(metrics.totalSpent, currency)}
          </p>
        </div>
        <div>
          <p className="text-[12px] text-[var(--ll-text-muted)]">Total income</p>
          <p className="font-mono text-[15px] font-medium tabular-nums text-[var(--ll-positive)] mt-1">
            {hideTotal ? '••••' : formatMoney(metrics.totalIncome, currency, { signed: true })}
          </p>
        </div>
        <div>
          <p className="text-[12px] text-[var(--ll-text-muted)]">Net change</p>
          <p
            className={`font-mono text-[15px] font-medium tabular-nums mt-1 ${
              hideTotal
                ? 'text-[var(--ll-text)]'
                : metrics.deltaAmount > 0.004
                  ? 'text-[var(--ll-positive)]'
                  : metrics.deltaAmount < -0.004
                    ? 'text-[var(--ll-negative)]'
                    : 'text-[var(--ll-text)]'
            }`}
          >
            {hideTotal
              ? '••••'
              : `${formatMoney(metrics.deltaAmount, currency, { signed: true })} (${formatPercent(metrics.deltaPercent, true)})`}
          </p>
        </div>
      </section>

      {/* Signature Threshold Instrument */}
      <section aria-label="Account threshold">
        <ThresholdInstrument
          label="Threshold status"
          modeLabel={THRESHOLD_MODE_LABELS[account.thresholdMode]}
          usedAmount={metrics.usedAmount}
          thresholdBudget={metrics.thresholdBudget}
          usedPercent={metrics.usedPercentOfThreshold}
          remainingBuffer={metrics.remainingBuffer}
          floorBalance={account.thresholdMode === 'loss' ? metrics.floorBalance : undefined}
          currency={currency}
          hideValues={hideTotal}
        />
      </section>

      {/* Goal Progress (if configured) */}
      {metrics.goalTarget !== null && (
        <section aria-label="Goal progress" className="pt-4 border-t border-[var(--ll-border-soft)] space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="inline-flex items-center gap-2 text-[14px] font-semibold text-[var(--ll-text)]">
              <Target className="w-4 h-4 text-[var(--ll-positive)]" />
              <span>Savings goal</span>
            </div>
            <p className="font-mono text-[13px] tabular-nums text-[var(--ll-text-secondary)]">
              {hideTotal
                ? '••%'
                : `${Math.round(metrics.goalPercent)}% · target ${formatMoney(metrics.goalTarget, currency)}`}
            </p>
          </div>
          <div className="h-[5px] w-full rounded-full bg-[var(--ll-muted-bg)] overflow-hidden">
            <div
              className="h-full rounded-full bg-[var(--ll-positive)] transition-[width] duration-300"
              style={{ width: `${hideTotal ? 0 : Math.min(100, metrics.goalPercent)}%` }}
            />
          </div>
          {!hideTotal && (
            <p className="text-[12.5px] text-[var(--ll-text-muted)]">
              {metrics.goalReached
                ? 'Goal reached.'
                : `${formatMoney(metrics.goalRemaining, currency)} remaining to reach target.`}
            </p>
          )}
        </section>
      )}

      {/* Account Transaction History */}
      <section aria-label="Account transaction history" className="space-y-4 pt-4 border-t border-[var(--ll-border-soft)]">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-editorial text-[24px] font-medium tracking-[-0.02em] text-[var(--ll-text)]">
            History
          </h2>
          <p className="text-[12.5px] text-[var(--ll-text-muted)] font-mono tabular-nums">
            {accountEntries.length} {accountEntries.length === 1 ? 'entry' : 'entries'}
          </p>
        </div>

        {accountEntries.length === 0 ? (
          <p className="py-6 text-[14px] text-[var(--ll-text-muted)]">
            No transactions recorded for {account.name} yet.
          </p>
        ) : (
          <div className="border-t border-[var(--ll-border-soft)] divide-y divide-[var(--ll-border-soft)]">
            {accountEntries.map((entry) => {
              const transfer = isTransferEntry(entry);
              const isAdjustment = entry.kind === 'adjustment';
              const isPositive = entry.amount > 0;
              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => onEditEntry(entry)}
                  className="ll-press w-full py-4 min-h-[62px] flex items-center justify-between gap-4 text-left hover:opacity-80 transition-opacity cursor-pointer"
                >
                  <div className="flex items-center gap-3.5 min-w-0 flex-1">
                    <span
                      className={`w-8 h-8 rounded-full inline-flex items-center justify-center shrink-0 ${
                        transfer || isAdjustment
                          ? 'bg-[var(--ll-surface-alt)] text-[var(--ll-text-secondary)]'
                          : isPositive
                            ? 'bg-[var(--ll-positive-soft)] text-[var(--ll-positive)]'
                            : 'bg-[var(--ll-accent-soft)] text-[var(--ll-accent)]'
                      }`}
                      aria-hidden="true"
                    >
                      {transfer ? (
                        <ArrowLeftRight className="w-3.5 h-3.5" />
                      ) : isAdjustment ? (
                        <RefreshCw className="w-3.5 h-3.5" />
                      ) : isPositive ? (
                        <ArrowDownLeft className="w-4 h-4" />
                      ) : (
                        <ArrowUpRight className="w-4 h-4" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[14.5px] font-medium text-[var(--ll-text)] truncate">
                        {entry.note.trim() || entry.category}
                      </p>
                      <p className="text-[12px] text-[var(--ll-text-muted)] mt-0.5 truncate">
                        <span className="font-mono tabular-nums">{formatShortDate(entry.entryDate)}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{entry.category}</span>
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0 font-mono tabular-nums">
                    <p
                      className={`text-[14.5px] font-medium ${
                        transfer
                          ? 'text-[var(--ll-text-secondary)]'
                          : isPositive
                            ? 'text-[var(--ll-positive)]'
                            : 'text-[var(--ll-text)]'
                      }`}
                    >
                      {hideTotal ? '••••' : formatMoney(entry.amount, currency, { signed: true })}
                    </p>
                    <p className="text-[11px] text-[var(--ll-text-faint)] mt-0.5">
                      {hideTotal ? '•••' : formatMoney(entry.resultingBalance, currency)}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
});

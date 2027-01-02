import { memo, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  Pencil,
  Plus,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
  Target,
  Trash2,
  Wifi,
} from 'lucide-react';
import {
  ACCOUNT_TYPE_LABELS,
  ENTRY_KIND_LABELS,
  THRESHOLD_MODE_LABELS,
  type Account,
  type CurrencyCode,
  type LedgerEntry,
} from '../types/budget';
import {
  computeAccountMetrics,
  formatMoney,
  formatShortDate,
  isAccountIncluded,
} from '../lib/format';
import { deriveCardSuffix } from './AccountCardDeck';
import { resolveBankCardTheme } from '../lib/bankCardThemes';

interface AccountDebitDetailProps {
  account: Account;
  entries: LedgerEntry[];
  currency: CurrencyCode;
  onBack: (originEl?: HTMLElement | null) => void;
  onToggleInclude: (accountId: string, nextValue: boolean) => Promise<void>;
  onLogPurchase: (accountId: string) => void;
  onAdjustBalance: (account: Account) => void;
  onEditAccount: (account: Account) => void;
  onDeleteAccount: (accountId: string) => Promise<void>;
  onEditEntry?: (entry: LedgerEntry) => void;
  onDeleteEntry?: (entry: LedgerEntry) => Promise<void>;
}

export const AccountDebitDetail = memo(function AccountDebitDetail({
  account,
  entries,
  currency,
  onBack,
  onToggleInclude,
  onLogPurchase,
  onAdjustBalance,
  onEditAccount,
  onDeleteAccount,
  onEditEntry,
  onDeleteEntry,
}: AccountDebitDetailProps) {
  const [activityFilter, setActivityFilter] = useState<'all' | 'purchase' | 'income'>('all');
  const [toggling, setToggling] = useState(false);
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [confirmDeleteEntryId, setConfirmDeleteEntryId] = useState<string | null>(null);
  const [deletingEntryId, setDeletingEntryId] = useState<string | null>(null);

  const accountEntries = useMemo(
    () =>
      entries
        .filter((e) => e.accountId === account.id)
        .slice()
        .sort((a, b) => {
          const dateCmp = b.entryDate.localeCompare(a.entryDate);
          if (dateCmp !== 0) return dateCmp;
          const tA = a.createdAt?.toMillis?.() ?? 0;
          const tB = b.createdAt?.toMillis?.() ?? 0;
          return tB - tA;
        }),
    [entries, account.id],
  );

  const visibleEntries = useMemo(() => {
    if (activityFilter === 'all') return accountEntries;
    return accountEntries.filter((e) => e.kind === activityFilter);
  }, [accountEntries, activityFilter]);

  const metrics = useMemo(
    () => computeAccountMetrics(account, accountEntries),
    [account, accountEntries],
  );

  const included = isAccountIncluded(account);
  const clampedBar = Math.min(100, Math.max(0, metrics.usedPercentOfThreshold));
  const clampedGoal = Math.min(100, Math.max(0, metrics.goalPercent));
  const cardSuffix = deriveCardSuffix(account.id);
  const cardTheme = useMemo(
    () => resolveBankCardTheme(account.institution, account.name, account.color, account.id),
    [account.institution, account.name, account.color, account.id],
  );
  const cardInk = cardTheme.isLight ? 'text-slate-900' : 'text-white';
  const cardInkMuted = cardTheme.isLight ? 'text-slate-600' : 'text-white/75';
  const cardInkSoft = cardTheme.isLight ? 'text-slate-500' : 'text-white/70';

  const statusMeta =
    metrics.status === 'exceeded'
      ? {
          label: 'Exceeded',
          textClass: 'text-red-700',
          barColor: '#DC2626',
          Icon: ShieldAlert,
        }
      : metrics.status === 'warning'
        ? {
            label: 'Near limit',
            textClass: 'text-amber-700',
            barColor: '#D97706',
            Icon: AlertTriangle,
          }
        : metrics.status === 'safe'
          ? {
              label: 'Within limit',
              textClass: 'text-emerald-700',
              barColor: '#16A34A',
              Icon: CheckCircle2,
            }
          : {
              label: 'No limit',
              textClass: 'text-slate-500',
              barColor: '#94A3B8',
              Icon: CheckCircle2,
            };

  const StatusIcon = statusMeta.Icon;

  const conciseSummary =
    metrics.status === 'unconfigured'
      ? `${accountEntries.length} ${accountEntries.length === 1 ? 'entry' : 'entries'} logged`
      : metrics.remainingBuffer >= 0
        ? `${formatMoney(metrics.remainingBuffer, currency, { compact: metrics.remainingBuffer >= 10000 })} buffer left`
        : `${formatMoney(Math.abs(metrics.remainingBuffer), currency, { compact: Math.abs(metrics.remainingBuffer) >= 10000 })} over limit`;

  const handleToggleInclude = async () => {
    setToggling(true);
    try {
      await onToggleInclude(account.id, !included);
    } finally {
      setToggling(false);
    }
  };

  const handleConfirmDeleteAccount = async () => {
    setDeletingAccount(true);
    try {
      await onDeleteAccount(account.id);
      setConfirmDeleteAccount(false);
      onBack();
    } finally {
      setDeletingAccount(false);
    }
  };

  const handleConfirmDeleteEntry = async (entry: LedgerEntry) => {
    if (!onDeleteEntry) return;
    setDeletingEntryId(entry.id);
    try {
      await onDeleteEntry(entry);
      setConfirmDeleteEntryId(null);
    } finally {
      setDeletingEntryId(null);
    }
  };

  return (
    <div data-no-pager="true" className="space-y-3.5 ll-view">
      {/* Top navigation bar */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={(e) => onBack(e.currentTarget)}
          className="ll-press inline-flex items-center gap-1 px-3.5 h-9 text-xs font-semibold text-slate-700 bg-white border border-slate-200/80 rounded-full hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4 text-[#FF5500]" />
          Accounts
        </button>

        <button
          type="button"
          disabled={toggling}
          onClick={handleToggleInclude}
          aria-pressed={included}
          className={`ll-press inline-flex items-center gap-1.5 px-3.5 h-9 text-xs font-semibold rounded-full border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
            included
              ? 'text-[#C2410C] bg-[#FFF2EB] border-[#FFD0B8]'
              : 'text-slate-500 bg-white border-slate-200 border-dashed hover:bg-slate-50'
          }`}
        >
          <Check className={`w-3.5 h-3.5 ${included ? 'text-[#FF5500]' : 'text-slate-300'}`} />
          {included ? 'Included in total' : 'Excluded from total'}
        </button>
      </div>

      {/* Editorial Signature Debit Card Hero (matches pulled-up deck card) */}
      <div className="max-w-lg mx-auto w-full">
        <article
          aria-label={`${account.name} debit card`}
          className={`ll-card-pull-up relative overflow-hidden rounded-[22px] sm:rounded-[24px] p-5 sm:p-6 aspect-[1.586/1] flex flex-col justify-between ${cardInk}`}
          style={{
            background: cardTheme.background,
            boxShadow: cardTheme.shadow,
          }}
        >
          {/* Crisp architectural sheen */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[linear-gradient(125deg,rgba(255,255,255,0.22)_0%,rgba(255,255,255,0)_42%,rgba(0,0,0,0.06)_100%)]"
          />

          {/* Card top row: Bank Institution + Contactless / Type */}
          <div className="relative z-10 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className={`text-[11px] font-semibold uppercase tracking-[0.14em] truncate ${cardInk}`}>
                {account.institution.trim() || 'Ledgerline Card'}
              </p>
              <p className={`text-[11px] font-medium mt-0.5 ${cardInkMuted}`}>
                {ACCOUNT_TYPE_LABELS[account.type]} · •••• {cardSuffix}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className={`text-[10px] font-semibold uppercase tracking-[0.12em] ${cardInkMuted}`}>
                {included ? 'Active' : 'Excluded'}
              </span>
              <Wifi className={`w-4 h-4 rotate-90 ${cardInkMuted}`} aria-hidden="true" />
            </div>
          </div>

          {/* Card middle: Chip + Prominent Current Balance */}
          <div className="relative z-10 flex items-center justify-between gap-4 my-auto py-1">
            <div className="flex items-center gap-3 min-w-0">
              {/* Minimal EMV chip */}
              <div
                aria-hidden="true"
                className={`w-10 h-7 rounded-md border shrink-0 grid grid-cols-2 grid-rows-2 overflow-hidden ${
                  cardTheme.isLight ? 'border-slate-900/25 bg-slate-900/5' : 'border-white/55 bg-white/18'
                }`}
              >
                <div className={`border-r border-b ${cardTheme.isLight ? 'border-slate-900/15' : 'border-white/35'}`} />
                <div className={`border-b ${cardTheme.isLight ? 'border-slate-900/15' : 'border-white/35'}`} />
                <div className={`border-r ${cardTheme.isLight ? 'border-slate-900/15' : 'border-white/35'}`} />
                <div />
              </div>
              <button
                type="button"
                onClick={() => onAdjustBalance(account)}
                title="Tap to update account balance"
                className="text-left group cursor-pointer min-w-0"
              >
                <p className={`text-[10px] uppercase tracking-[0.12em] ${cardInkMuted}`}>
                  {account.trackStartingTotal === false ? 'Live total' : 'Current total'}
                </p>
                <p className={`ll-editorial-num text-[28px] sm:text-[34px] font-semibold leading-tight group-hover:underline truncate ${cardInk}`}>
                  {formatMoney(account.currentBalance, currency)}
                </p>
              </button>
            </div>
          </div>

          {/* Card bottom row: Account Name + Concise Summary */}
          <div className="relative z-10 flex items-end justify-between gap-3 pt-1">
            <div className="min-w-0">
              <p className={`text-[10px] uppercase tracking-[0.12em] ${cardInkSoft}`}>
                Account
              </p>
              <h2 className={`text-base sm:text-lg font-bold truncate leading-snug ${cardInk}`}>
                {account.name}
              </h2>
            </div>
            <div className="text-right shrink-0">
              <p className={`text-[10px] uppercase tracking-[0.12em] ${cardInkSoft}`}>
                Summary
              </p>
              <p className={`text-xs sm:text-sm font-semibold tabular-nums ${cardInk}`}>
                {conciseSummary}
              </p>
            </div>
          </div>
        </article>
      </div>

      {/* Quick actions under the debit card */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onLogPurchase(account.id)}
            className="ll-press inline-flex items-center gap-1.5 px-3.5 h-9 text-xs font-semibold text-white bg-[#FF5500] rounded-xl hover:bg-[#E04A00] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Log entry
          </button>
          <button
            type="button"
            onClick={() => onAdjustBalance(account)}
            className="ll-press inline-flex items-center gap-1.5 px-3 h-9 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Balance
          </button>
          <button
            type="button"
            onClick={() => onEditAccount(account)}
            className="ll-press inline-flex items-center gap-1.5 px-3 h-9 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5" />
            Edit
          </button>
        </div>

        {confirmDeleteAccount ? (
          <div className="flex items-center gap-1.5 text-xs">
            <span className="text-slate-600 hidden sm:inline">Delete account?</span>
            <button
              type="button"
              disabled={deletingAccount}
              onClick={handleConfirmDeleteAccount}
              className="px-2.5 h-8 text-xs font-semibold text-white bg-red-700 rounded-lg hover:bg-red-800 disabled:opacity-60 cursor-pointer"
            >
              {deletingAccount ? 'Deleting...' : 'Delete'}
            </button>
            <button
              type="button"
              onClick={() => setConfirmDeleteAccount(false)}
              className="px-2.5 h-8 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmDeleteAccount(true)}
            aria-label={`Delete ${account.name}`}
            className="inline-flex items-center gap-1 px-2.5 h-8 text-xs font-medium text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors shrink-0 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Delete</span>
          </button>
        )}
      </div>

      {/* Spending / Income / Limit KPI summary */}
      <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
        <div className="bg-white border border-slate-200/80 rounded-2xl p-3.5">
          <p className="text-[11px] font-medium text-slate-500">Total spent</p>
          <p className="font-mono text-sm sm:text-base font-bold text-slate-900 tabular-nums mt-0.5 truncate">
            {formatMoney(metrics.totalSpent, currency, { compact: metrics.totalSpent >= 100000 })}
          </p>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-2xl p-3.5">
          <p className="text-[11px] font-medium text-slate-500">Total income</p>
          <p className="font-mono text-sm sm:text-base font-bold text-emerald-700 tabular-nums mt-0.5 truncate">
            {formatMoney(metrics.totalIncome, currency, { compact: metrics.totalIncome >= 100000 })}
          </p>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-2xl p-3.5">
          <p className="text-[11px] font-medium text-slate-500">
            {metrics.status === 'unconfigured'
              ? 'Activity'
              : metrics.remainingBuffer >= 0
                ? 'Buffer left'
                : 'Over limit'}
          </p>
          <p
            className={`font-mono text-sm sm:text-base font-bold tabular-nums mt-0.5 truncate ${
              metrics.status === 'exceeded'
                ? 'text-red-700'
                : metrics.status === 'warning'
                  ? 'text-amber-700'
                  : 'text-slate-900'
            }`}
          >
            {metrics.status === 'unconfigured'
              ? `${accountEntries.length}`
              : formatMoney(Math.abs(metrics.remainingBuffer), currency, {
                  compact: Math.abs(metrics.remainingBuffer) >= 100000,
                })}
          </p>
        </div>
      </div>

      {/* Limit & Goal details */}
      <section className="bg-white border border-slate-200/80 rounded-2xl p-4 space-y-3.5">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs mb-1.5">
            <span className={`inline-flex items-center gap-1.5 font-semibold ${statusMeta.textClass}`}>
              <StatusIcon className="w-3.5 h-3.5 shrink-0" />
              {statusMeta.label}
              <span className="text-slate-400 font-normal">
                · {account.thresholdPercent}% {THRESHOLD_MODE_LABELS[account.thresholdMode].toLowerCase()}
              </span>
            </span>
            {metrics.status !== 'unconfigured' && (
              <span className="font-mono tabular-nums text-xs text-slate-600">
                <span className="font-semibold text-slate-900">
                  {formatMoney(metrics.usedAmount, currency, { compact: metrics.usedAmount >= 10000 })}
                </span>
                {' / '}
                {formatMoney(metrics.thresholdBudget, currency, { compact: metrics.thresholdBudget >= 10000 })}
              </span>
            )}
          </div>
          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full rounded-full transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{ width: `${clampedBar}%`, backgroundColor: statusMeta.barColor }}
            />
          </div>
        </div>

        {metrics.goalTarget !== null && (
          <div className="pt-2.5 border-t border-slate-100">
            <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#C2410C]">
                <Target className="w-3.5 h-3.5 shrink-0" />
                Goal {formatMoney(metrics.goalTarget, currency, { compact: metrics.goalTarget >= 10000 })}
              </span>
              <span className="font-mono tabular-nums text-xs">
                {metrics.goalReached ? (
                  <span className="font-semibold text-emerald-700">
                    Reached ({metrics.goalPercent.toFixed(0)}%)
                  </span>
                ) : (
                  <span className="text-slate-600">
                    <span className="font-semibold text-slate-900">
                      {metrics.goalPercent.toFixed(0)}%
                    </span>
                    {' · '}
                    {formatMoney(Math.max(0, metrics.goalRemaining), currency, {
                      compact: metrics.goalRemaining >= 10000,
                    })}{' '}
                    to go
                  </span>
                )}
              </span>
            </div>
            <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full rounded-full transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                style={{
                  width: `${clampedGoal}%`,
                  backgroundColor: metrics.goalReached ? '#16A34A' : '#FF5500',
                }}
              />
            </div>
          </div>
        )}
      </section>

      {/* Card activity / transaction ledger */}
      <section className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden">
        <div className="px-4 sm:px-5 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Card Activity</h3>
            <p className="text-[11px] text-slate-500">
              {visibleEntries.length} {visibleEntries.length === 1 ? 'transaction' : 'transactions'}
            </p>
          </div>

          <div className="inline-flex items-center gap-0.5 p-1 bg-slate-200/70 rounded-xl">
            {(['all', 'purchase', 'income'] as const).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setActivityFilter(key)}
                className={`px-3 h-7 text-[11px] font-semibold rounded-lg transition-colors cursor-pointer ${
                  activityFilter === key
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {key === 'all' ? 'All' : key === 'purchase' ? 'Spent' : 'Income'}
              </button>
            ))}
          </div>
        </div>

        {visibleEntries.length === 0 ? (
          <div className="py-10 px-4 text-center">
            <p className="text-xs font-medium text-slate-700">
              {activityFilter === 'all'
                ? 'No activity logged for this card yet'
                : `No ${activityFilter === 'purchase' ? 'purchases' : 'income'} logged yet`}
            </p>
            <button
              type="button"
              onClick={() => onLogPurchase(account.id)}
              className="mt-3 inline-flex items-center gap-1.5 px-3.5 h-9 text-xs font-semibold text-[#C2410C] bg-[#FFF2EB] rounded-xl hover:bg-[#FFE6D8] transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Log first entry
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {visibleEntries.map((entry) => {
              const isPositive = entry.amount > 0;
              const isAdjustment = entry.kind === 'adjustment';
              return (
                <li
                  key={entry.id}
                  className="px-4 sm:px-5 py-3 flex items-center justify-between gap-2.5 hover:bg-slate-50/70 transition-colors"
                >
                  {onEditEntry ? (
                    <button
                      type="button"
                      onClick={() => onEditEntry(entry)}
                      className="flex items-center justify-between gap-3 min-w-0 flex-1 text-left cursor-pointer group"
                      aria-label={`Edit ${entry.note || entry.category}`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                            isAdjustment
                              ? 'bg-slate-100 text-slate-600'
                              : isPositive
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-orange-50 text-[#FF5500]'
                          }`}
                          aria-hidden="true"
                        >
                          {isAdjustment ? (
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                          ) : isPositive ? (
                            <ArrowDownLeft className="w-4 h-4" />
                          ) : (
                            <ArrowUpRight className="w-4 h-4" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="text-[13px] sm:text-sm font-semibold text-slate-900 group-hover:text-[#FF5500] transition-colors truncate">
                            {entry.note.trim() || entry.category}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {formatShortDate(entry.entryDate)} · {entry.note.trim() ? entry.category : ENTRY_KIND_LABELS[entry.kind]}
                          </p>
                        </div>
                      </div>

                      <span
                        className={`font-mono text-[13px] sm:text-sm font-semibold tabular-nums shrink-0 ${
                          isPositive ? 'text-emerald-700' : 'text-slate-900'
                        }`}
                      >
                        {formatMoney(entry.amount, currency, { signed: true })}
                      </span>
                    </button>
                  ) : (
                    <div className="flex items-center justify-between gap-3 min-w-0 flex-1">
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                            isAdjustment
                              ? 'bg-slate-100 text-slate-600'
                              : isPositive
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-orange-50 text-[#FF5500]'
                          }`}
                          aria-hidden="true"
                        >
                          {isAdjustment ? (
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                          ) : isPositive ? (
                            <ArrowDownLeft className="w-4 h-4" />
                          ) : (
                            <ArrowUpRight className="w-4 h-4" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="text-[13px] sm:text-sm font-semibold text-slate-900 truncate">
                            {entry.note.trim() || entry.category}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {formatShortDate(entry.entryDate)} · {entry.note.trim() ? entry.category : ENTRY_KIND_LABELS[entry.kind]}
                          </p>
                        </div>
                      </div>

                      <span
                        className={`font-mono text-[13px] sm:text-sm font-semibold tabular-nums shrink-0 ${
                          isPositive ? 'text-emerald-700' : 'text-slate-900'
                        }`}
                      >
                        {formatMoney(entry.amount, currency, { signed: true })}
                      </span>
                    </div>
                  )}

                  {(onEditEntry || onDeleteEntry) && (
                    <div className="flex items-center gap-0.5 shrink-0">
                      {onDeleteEntry && confirmDeleteEntryId === entry.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={deletingEntryId === entry.id}
                            onClick={() => handleConfirmDeleteEntry(entry)}
                            className="px-2.5 h-8 text-[11px] font-semibold text-white bg-red-700 rounded-lg hover:bg-red-800 disabled:opacity-60 cursor-pointer"
                          >
                            {deletingEntryId === entry.id ? '...' : 'Del'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteEntryId(null)}
                            className="px-2 h-8 text-[11px] font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <>
                          {onEditEntry && (
                            <button
                              type="button"
                              onClick={() => onEditEntry(entry)}
                              aria-label={`Edit ${entry.note || entry.category}`}
                              className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-[#FF5500] hover:bg-[#FFF2EB] transition-colors cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {onDeleteEntry && (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteEntryId(entry.id)}
                              aria-label={`Delete ${entry.note || entry.category}`}
                              className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
});

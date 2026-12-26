import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowLeft,
  ArrowUpRight,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronRight,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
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
  isAccountIncluded,
} from '../lib/format';
import { useSheetSwipe } from '../hooks/useSheetSwipe';

interface AccountsPopupModalProps {
  open: boolean;
  initialAccountId: string | null;
  accounts: Account[];
  entries: LedgerEntry[];
  currency: CurrencyCode;
  selectedAccountId: string | 'all';
  onClose: () => void;
  onSelectScope: (id: string | 'all') => void;
  onToggleInclude: (accountId: string, nextValue: boolean) => Promise<void>;
  onLogPurchase: (accountId: string) => void;
  onAdjustBalance: (account: Account) => void;
  onEditAccount: (account: Account) => void;
  onDeleteAccount: (accountId: string) => Promise<void>;
  onAddAccount: () => void;
}

export function AccountsPopupModal({
  open,
  initialAccountId,
  accounts,
  entries,
  currency,
  selectedAccountId,
  onClose,
  onSelectScope,
  onToggleInclude,
  onLogPurchase,
  onAdjustBalance,
  onEditAccount,
  onDeleteAccount,
  onAddAccount,
}: AccountsPopupModalProps) {
  const [focusedId, setFocusedId] = useState<string | null>(initialAccountId);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const { backdropRef, sheetRef } = useSheetSwipe(open, onClose);

  useEffect(() => {
    if (!open) return;
    setFocusedId(initialAccountId);
    setConfirmDeleteId(null);
    setSearch('');
  }, [open, initialAccountId]);

  const entriesByAccount = useMemo(() => {
    const map = new Map<string, LedgerEntry[]>();
    for (const e of entries) {
      const bucket = map.get(e.accountId);
      if (bucket) bucket.push(e);
      else map.set(e.accountId, [e]);
    }
    return map;
  }, [entries]);

  const filteredAccounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return accounts;
    return accounts.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.institution.toLowerCase().includes(q) ||
        ACCOUNT_TYPE_LABELS[a.type].toLowerCase().includes(q),
    );
  }, [accounts, search]);

  if (!open) return null;

  const focusedAccount = focusedId ? accounts.find((a) => a.id === focusedId) ?? null : null;

  const handleToggle = async (acc: Account) => {
    setTogglingId(acc.id);
    try {
      await onToggleInclude(acc.id, !isAccountIncluded(acc));
    } finally {
      setTogglingId(null);
    }
  };

  const handleConfirmDelete = async (accountId: string) => {
    setDeletingId(accountId);
    try {
      await onDeleteAccount(accountId);
      setConfirmDeleteId(null);
      setFocusedId(null);
    } finally {
      setDeletingId(null);
    }
  };

  const includedCount = accounts.filter(isAccountIncluded).length;

  return (
    <div
      ref={backdropRef}
      className="ll-backdrop fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/45 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="accounts-popup-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={sheetRef}
        className="ll-sheet w-full sm:max-w-md bg-white border border-slate-200 rounded-t-2xl sm:rounded-xl overflow-hidden max-h-[84dvh] flex flex-col"
      >
        <div
          className="sm:hidden w-9 h-1 bg-slate-300 rounded-full mx-auto mt-2 shrink-0"
          aria-hidden="true"
        />

        {/* Clean Text Header */}
        <div className="flex items-center gap-1.5 px-3.5 pt-2.5 pb-2 border-b border-slate-100 shrink-0">
          {focusedAccount && (
            <button
              type="button"
              onClick={() => {
                setFocusedId(null);
                setConfirmDeleteId(null);
              }}
              aria-label="Back to all accounts"
              className="p-1 -ml-1 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <div className="min-w-0">
            <h2 id="accounts-popup-title" className="text-sm font-semibold text-slate-900 truncate">
              {focusedAccount ? focusedAccount.name : `Accounts (${accounts.length})`}
            </h2>
            <p className="text-[11px] text-slate-500 truncate">
              {focusedAccount
                ? `${ACCOUNT_TYPE_LABELS[focusedAccount.type]}${
                    focusedAccount.institution ? ` · ${focusedAccount.institution}` : ''
                  }`
                : `${includedCount} of ${accounts.length} included in total`}
            </p>
          </div>
        </div>

        {/* Body */}
        {focusedAccount ? (
          (() => {
            const acc = focusedAccount;
            const accEntries = entriesByAccount.get(acc.id) ?? [];
            const m = computeAccountMetrics(acc, accEntries);
            const included = isAccountIncluded(acc);
            const isScoped = selectedAccountId === acc.id;
            const clampedBar = Math.min(100, Math.max(0, m.usedPercentOfThreshold));
            const clampedGoal = Math.min(100, Math.max(0, m.goalPercent));
            const statusMeta =
              m.status === 'exceeded'
                ? { label: 'Exceeded', textClass: 'text-red-700', barColor: '#DC2626', Icon: ShieldAlert }
                : m.status === 'warning'
                  ? { label: 'Approaching', textClass: 'text-amber-700', barColor: '#D97706', Icon: AlertTriangle }
                  : m.status === 'safe'
                    ? { label: 'Within limit', textClass: 'text-emerald-700', barColor: '#16A34A', Icon: CheckCircle2 }
                    : { label: 'No limit', textClass: 'text-slate-500', barColor: '#94A3B8', Icon: CheckCircle2 };
            const StatusIcon = statusMeta.Icon;

            return (
              <div className="flex flex-col flex-1 min-h-0">
                <div className="p-3.5 overflow-y-auto flex-1 space-y-3">
                {/* Balance Summary */}
                <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3">
                  <p className="text-[11px] text-slate-500">Current total</p>
                  <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                    {formatMoney(acc.currentBalance, currency)}
                  </p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px]">
                    {acc.trackStartingTotal === false ? (
                      <span className="text-slate-500">Live total · No starting baseline</span>
                    ) : (
                      <>
                        <span
                          className={`inline-flex items-center gap-0.5 font-mono font-medium tabular-nums ${
                            m.deltaAmount > 0.004
                              ? 'text-emerald-700'
                              : m.deltaAmount < -0.004
                                ? 'text-red-700'
                                : 'text-slate-500'
                          }`}
                        >
                          {m.deltaAmount > 0.004 ? (
                            <ArrowUpRight className="w-3 h-3" />
                          ) : m.deltaAmount < -0.004 ? (
                            <ArrowDownRight className="w-3 h-3" />
                          ) : null}
                          {formatMoney(m.deltaAmount, currency, { signed: true })} (
                          {formatPercent(m.deltaPercent, true)})
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-500 font-mono tabular-nums">
                          Start {formatMoney(acc.startingBalance, currency)}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {/* Goal Target Progress (when set) */}
                {m.goalTarget !== null && (
                  <div className="rounded-xl border border-[#FFD0B8] bg-[#FFF7F3] px-3 py-2 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="inline-flex items-center gap-1 font-semibold text-[#C2410C]">
                        <Target className="w-3.5 h-3.5" />
                        Goal {formatMoney(m.goalTarget, currency)}
                      </span>
                      <span
                        className={`font-mono font-semibold tabular-nums ${
                          m.goalReached ? 'text-emerald-700' : 'text-slate-900'
                        }`}
                      >
                        {m.goalReached
                          ? `Reached (${m.goalPercent.toFixed(0)}%)`
                          : `${m.goalPercent.toFixed(0)}% · ${formatMoney(Math.max(0, m.goalRemaining), currency)} left`}
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-white/90 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-[width] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)]"
                        style={{
                          width: `${clampedGoal}%`,
                          backgroundColor: m.goalReached ? '#16A34A' : '#FF5500',
                        }}
                      />
                    </div>
                  </div>
                )}

                {/* Threshold Breakdown */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className={`inline-flex items-center gap-1 font-medium ${statusMeta.textClass}`}>
                      <StatusIcon className="w-3.5 h-3.5 shrink-0" />
                      {statusMeta.label}
                    </span>
                    <span className="text-slate-500">
                      {acc.thresholdPercent}% {THRESHOLD_MODE_LABELS[acc.thresholdMode].toLowerCase()}
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-[width,background-color] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)]"
                      style={{ width: `${clampedBar}%`, backgroundColor: statusMeta.barColor }}
                    />
                  </div>
                  {m.status !== 'unconfigured' && (
                    <div className="grid grid-cols-3 gap-2 pt-0.5 text-[11px]">
                      <div>
                        <p className="text-slate-500">Used</p>
                        <p className="font-mono font-semibold text-slate-900 tabular-nums">
                          {formatMoney(m.usedAmount, currency)}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500">Limit</p>
                        <p className="font-mono font-semibold text-slate-900 tabular-nums">
                          {formatMoney(m.thresholdBudget, currency)}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500">Floor</p>
                        <p className="font-mono font-semibold text-red-700 tabular-nums">
                          {formatMoney(m.floorBalance, currency)}
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {/* Include in total switch */}
                <button
                  type="button"
                  disabled={togglingId === acc.id}
                  onClick={() => handleToggle(acc)}
                  aria-pressed={included}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-60"
                >
                  <div className="text-left">
                    <p className="text-xs font-medium text-slate-900">Include in combined total</p>
                    <p className="text-[11px] text-slate-500">
                      {included ? 'Counted in total & analytics' : 'Excluded from total'}
                    </p>
                  </div>
                  <span
                    className={`w-5 h-5 rounded-md border inline-flex items-center justify-center shrink-0 transition-colors ${
                      included
                        ? 'bg-[#FF5500] border-[#FF5500] text-white'
                        : 'bg-white border-slate-300 text-transparent'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
                  </span>
                </button>

                {/* Primary Actions */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onLogPurchase(acc.id);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 h-9 px-3 text-xs font-semibold text-white bg-[#FF5500] rounded-lg hover:bg-[#E64D00] transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Log entry
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onAdjustBalance(acc);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Set balance
                  </button>
                </div>

                {/* Secondary Actions */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectScope(isScoped ? 'all' : acc.id);
                      onClose();
                    }}
                    className={`inline-flex items-center justify-center gap-1.5 h-8 px-2.5 text-[11px] font-medium rounded-lg border transition-colors cursor-pointer ${
                      isScoped
                        ? 'bg-[#FFF2EB] border-[#FFD0B8] text-[#C2410C]'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <BarChart3 className="w-3.5 h-3.5" />
                    {isScoped ? 'Show all included' : 'Filter charts'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onEditAccount(acc);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 h-8 px-2.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Edit / Goal
                  </button>
                </div>

                {/* Delete */}
                <div className="pt-2 border-t border-slate-100 flex items-center justify-end">
                  {confirmDeleteId === acc.id ? (
                    <div className="flex items-center gap-2 text-xs w-full justify-between">
                      <span className="text-red-700 font-medium text-[11px]">Delete account & entries?</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={deletingId === acc.id}
                          onClick={() => handleConfirmDelete(acc.id)}
                          className="px-2.5 h-7 text-[11px] font-medium text-white bg-red-700 rounded-md hover:bg-red-800 disabled:opacity-60 cursor-pointer"
                        >
                          {deletingId === acc.id ? '...' : 'Confirm'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2.5 h-7 text-[11px] font-medium text-slate-600 hover:bg-slate-100 rounded-md cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(acc.id)}
                      className="inline-flex items-center gap-1 px-2.5 h-7 text-[11px] text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      Delete
                    </button>
                  )}
                </div>
                </div>

                <div className="p-2.5 border-t border-slate-100 shrink-0 bg-white">
                  <button
                    type="button"
                    onClick={onClose}
                    className="w-full h-9 text-xs font-semibold text-white bg-[#FF5500] hover:bg-[#E64D00] rounded-lg transition-colors cursor-pointer"
                  >
                    Confirm
                  </button>
                </div>
              </div>
            );
          })()
        ) : (
          /* Compact List of all clickable accounts */
          <div className="flex flex-col flex-1 min-h-0">
            {accounts.length > 5 && (
              <div className="px-3 pt-2.5 shrink-0">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search accounts..."
                    className="w-full pl-8 pr-3 h-8 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF5500]/20 focus:border-[#FF5500]"
                  />
                </div>
              </div>
            )}

            <div className="overflow-y-auto p-3 space-y-2 flex-1">
              <button
                type="button"
                onClick={() => {
                  onSelectScope('all');
                  onClose();
                }}
                className={`w-full px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                  selectedAccountId === 'all'
                    ? 'bg-[#FFF2EB] border-[#FF5500]'
                    : 'bg-white border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div>
                  <p className="text-xs font-semibold text-slate-900">All included accounts</p>
                  <p className="text-[11px] text-slate-500">
                    {includedCount} of {accounts.length} active in combined total
                  </p>
                </div>
                {selectedAccountId === 'all' && (
                  <span className="text-[11px] font-semibold text-[#C2410C] shrink-0">Active</span>
                )}
              </button>

              {filteredAccounts.map((acc) => {
                const accEntries = entriesByAccount.get(acc.id) ?? [];
                const m = computeAccountMetrics(acc, accEntries);
                const included = isAccountIncluded(acc);
                const clampedBar = Math.min(100, Math.max(0, m.usedPercentOfThreshold));
                const barColor =
                  m.status === 'exceeded'
                    ? '#DC2626'
                    : m.status === 'warning'
                      ? '#D97706'
                      : m.status === 'safe'
                        ? '#16A34A'
                        : '#94A3B8';

                return (
                  <div
                    key={acc.id}
                    className="rounded-xl border border-slate-200 overflow-hidden bg-white"
                  >
                    <div className="px-2.5 py-1.5 bg-[#FF5500] flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setFocusedId(acc.id)}
                        className="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer group"
                      >
                        <span
                          className="inline-block w-2 h-2 rounded-full shrink-0 ring-1 ring-white/80"
                          style={{ backgroundColor: acc.color }}
                          aria-hidden="true"
                        />
                        <span className="text-xs font-bold text-white truncate group-hover:underline">
                          {acc.name}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={togglingId === acc.id}
                        onClick={() => handleToggle(acc)}
                        aria-label={
                          included
                            ? `Exclude ${acc.name} from total`
                            : `Include ${acc.name} in total`
                        }
                        aria-pressed={included}
                        className={`w-4 h-4 rounded border inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:opacity-60 ${
                          included
                            ? 'bg-white border-white text-[#FF5500]'
                            : 'bg-transparent border-white/60 text-transparent hover:border-white'
                        }`}
                      >
                        <Check className="w-3 h-3" strokeWidth={3} />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setFocusedId(acc.id)}
                      className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-slate-50 transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 truncate">
                          <span>{included ? 'In total' : 'Excluded'}</span>
                          {acc.institution && <span>· {acc.institution}</span>}
                          {m.goalTarget !== null && (
                            <span className="inline-flex items-center gap-0.5 text-[#C2410C] font-mono font-medium">
                              · <Target className="w-2.5 h-2.5" />
                              {Math.min(999, m.goalPercent).toFixed(0)}%
                            </span>
                          )}
                        </div>
                        <div className="mt-1 w-24 max-w-full h-1 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{ width: `${clampedBar}%`, backgroundColor: barColor }}
                          />
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <p className="font-mono text-xs sm:text-sm font-semibold text-slate-900 tabular-nums">
                          {formatMoney(acc.currentBalance, currency)}
                        </p>
                        {acc.trackStartingTotal === false ? (
                          <p className="text-[10px] font-medium text-slate-400">Live total</p>
                        ) : (
                          <p
                            className={`font-mono text-[10px] font-medium tabular-nums ${
                              m.deltaAmount > 0.004
                                ? 'text-emerald-700'
                                : m.deltaAmount < -0.004
                                  ? 'text-red-700'
                                  : 'text-slate-500'
                            }`}
                          >
                            {formatPercent(m.deltaPercent, true)}
                          </p>
                        )}
                      </div>

                      <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="p-2.5 border-t border-slate-100 shrink-0 bg-white grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onAddAccount();
                }}
                className="inline-flex items-center justify-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add account
              </button>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center justify-center h-9 px-3 text-xs font-semibold text-white bg-[#FF5500] rounded-lg hover:bg-[#E64D00] transition-colors cursor-pointer"
              >
                Confirm
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

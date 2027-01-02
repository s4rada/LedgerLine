import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeftRight,
  Calendar,
  ChevronDown,
  Copy,
  RotateCcw,
  Search,
  Sparkles,
  StickyNote,
  Tag,
  Trash2,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import {
  DEFAULT_BUDGET_BEHAVIOR,
  VALIDATION_LIMITS,
  type Account,
  type BudgetBehaviorSettings,
  type BudgetProgress,
  type CurrencyCode,
  type LedgerEntry,
  type TimeBudget,
} from '../types/budget';
import {
  doesEntryAffectBudget,
  formatDateRangeShort,
  formatMoney,
  formatShortDate,
  isAccountIncluded,
  roundMoney,
  todayIsoDate,
} from '../lib/format';
import {
  getCurrencySymbol,
  getLastUsedAccountId,
  getQuickAmounts,
  getRecentPresets,
  getSortedCategories,
  guessCategory,
  setLastUsedAccountId,
  shiftIsoDate,
  type RecentPreset,
} from '../lib/quickLog';
import type {
  EditEntryInput,
  LogEntryInput,
  SetBalanceDirectInput,
  TransferInput,
} from '../lib/budgetService';
import { useSheetSwipe } from '../hooks/useSheetSwipe';

export type LogModalMode = 'purchase' | 'income' | 'transfer' | 'balance';
type OptionPanel = 'account' | 'category' | 'note' | 'date' | 'quick' | null;

interface LogEntryModalProps {
  open: boolean;
  currency: CurrencyCode;
  accounts: Account[];
  entries: LedgerEntry[];
  defaultAccountId: string | null;
  defaultKind?: LogModalMode;
  defaultDate?: string | null;
  editingEntry?: LedgerEntry | null;
  activeBudget?: TimeBudget | null;
  activeBudgetProgress?: BudgetProgress | null;
  budgetBehavior?: BudgetBehaviorSettings;
  onClose: () => void;
  onSubmit: (input: LogEntryInput) => Promise<void>;
  onUpdateEntry?: (entry: LedgerEntry, input: EditEntryInput) => Promise<void>;
  onDeleteEntry?: (entry: LedgerEntry) => Promise<void>;
  onSetBalance: (input: SetBalanceDirectInput) => Promise<void>;
  onTransfer?: (input: TransferInput) => Promise<void>;
}

function defaultAffectForMode(
  mode: LogModalMode,
  behavior: BudgetBehaviorSettings,
): boolean {
  if (mode === 'purchase') return true;
  if (mode === 'income') return behavior.incomeRestoresBudget;
  if (mode === 'transfer') return false;
  return behavior.adjustmentsAffectBudget;
}

export function LogEntryModal({
  open,
  currency,
  accounts,
  entries,
  defaultAccountId,
  defaultKind = 'purchase',
  defaultDate = null,
  editingEntry = null,
  activeBudget = null,
  activeBudgetProgress = null,
  budgetBehavior = DEFAULT_BUDGET_BEHAVIOR,
  onClose,
  onSubmit,
  onUpdateEntry,
  onDeleteEntry,
  onSetBalance,
  onTransfer,
}: LogEntryModalProps) {
  const [mode, setMode] = useState<LogModalMode>(defaultKind);
  const [adjustmentSign, setAdjustmentSign] = useState<'decrease' | 'increase'>('decrease');
  const [accountId, setAccountId] = useState('');
  const [toAccountId, setToAccountId] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<string>('Groceries');
  const [categoryManuallyPicked, setCategoryManuallyPicked] = useState(false);
  const [autoMatchedCat, setAutoMatchedCat] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [entryDate, setEntryDate] = useState(todayIsoDate());
  const [affectsBudget, setAffectsBudget] = useState<boolean>(true);
  const [openPanel, setOpenPanel] = useState<OptionPanel>(null);
  const [accountQuery, setAccountQuery] = useState('');
  const [showCustomDate, setShowCustomDate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const amountInputRef = useRef<HTMLInputElement | null>(null);

  const { backdropRef, sheetRef } = useSheetSwipe(open, onClose);

  const isEditing = Boolean(editingEntry);
  const isEditingAdjustment = editingEntry?.kind === 'adjustment';

  const todayIso = todayIsoDate();
  const yesterdayIso = useMemo(() => shiftIsoDate(todayIso, -1), [todayIso]);

  const txKind: 'purchase' | 'income' = mode === 'income' ? 'income' : 'purchase';

  const sortedCategories = useMemo(
    () => (mode === 'balance' || mode === 'transfer' ? [] : getSortedCategories(txKind, entries)),
    [mode, txKind, entries],
  );

  const validAccountIds = useMemo(() => new Set(accounts.map((a) => a.id)), [accounts]);

  const recentPresets = useMemo(
    () =>
      mode === 'balance' || mode === 'transfer'
        ? []
        : getRecentPresets(entries, txKind, validAccountIds, 4),
    [mode, entries, txKind, validAccountIds],
  );

  const quickAmounts = useMemo(
    () => (mode === 'balance' ? [] : getQuickAmounts(currency, txKind)),
    [mode, currency, txKind],
  );
  const currencySymbol = useMemo(() => getCurrencySymbol(currency), [currency]);

  const filteredAccounts = useMemo(() => {
    const q = accountQuery.trim().toLowerCase();
    if (!q) return accounts;
    return accounts.filter(
      (a) => a.name.toLowerCase().includes(q) || a.institution.toLowerCase().includes(q),
    );
  }, [accounts, accountQuery]);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setConfirmDelete(false);
    setOpenPanel(null);
    setAccountQuery('');

    if (editingEntry) {
      setMode(editingEntry.kind === 'income' ? 'income' : 'purchase');
      setAdjustmentSign(editingEntry.amount >= 0 ? 'increase' : 'decrease');
      const chosenId = accounts.some((a) => a.id === editingEntry.accountId)
        ? editingEntry.accountId
        : accounts[0]?.id ?? '';
      setAccountId(chosenId);
      setAmount(String(Math.abs(editingEntry.amount)));
      setCategory(editingEntry.category || 'Other');
      setCategoryManuallyPicked(true);
      setAutoMatchedCat(null);
      setNote(editingEntry.note || '');
      const targetDate = editingEntry.entryDate || todayIso;
      setEntryDate(targetDate);
      setShowCustomDate(targetDate !== todayIso && targetDate !== yesterdayIso);
      setAffectsBudget(doesEntryAffectBudget(editingEntry, budgetBehavior));

      const timer = window.setTimeout(() => {
        amountInputRef.current?.focus();
      }, 50);
      return () => window.clearTimeout(timer);
    }

    setMode(defaultKind);
    setAdjustmentSign('decrease');
    setAffectsBudget(defaultAffectForMode(defaultKind, budgetBehavior));

    const remembered = getLastUsedAccountId();
    const scopedBudgetAccId =
      activeBudget &&
      activeBudget.accountId !== 'all' &&
      accounts.some((a) => a.id === activeBudget.accountId)
        ? activeBudget.accountId
        : null;
    const chosenId =
      defaultAccountId && accounts.some((a) => a.id === defaultAccountId)
        ? defaultAccountId
        : scopedBudgetAccId
          ? scopedBudgetAccId
          : remembered && accounts.some((a) => a.id === remembered)
            ? remembered
            : accounts[0]?.id ?? '';
    setAccountId(chosenId);
    const fallbackTo = accounts.find((a) => a.id !== chosenId)?.id ?? '';
    setToAccountId(fallbackTo);

    if (defaultKind === 'balance') {
      const acc = accounts.find((a) => a.id === chosenId);
      setAmount(acc ? String(acc.currentBalance) : '');
    } else {
      setAmount('');
    }
    const topCategories = getSortedCategories(
      defaultKind === 'income' ? 'income' : 'purchase',
      entries,
    );
    setCategory(topCategories[0] ?? 'Other');
    setCategoryManuallyPicked(false);
    setAutoMatchedCat(null);
    setNote('');

    const targetDate = defaultDate || todayIso;
    setEntryDate(targetDate);
    setShowCustomDate(targetDate !== todayIso && targetDate !== yesterdayIso);

    const timer = window.setTimeout(() => {
      amountInputRef.current?.focus();
      if (defaultKind === 'balance') amountInputRef.current?.select();
    }, 50);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editingEntry, defaultAccountId, defaultKind, defaultDate]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const selectedAccount = accounts.find((a) => a.id === accountId) ?? null;
  const toAccount = accounts.find((a) => a.id === toAccountId) ?? null;
  const canTransfer = Boolean(onTransfer) && accounts.length >= 2;
  const parsedAmount = Number(amount);
  const hasValidTxAmount = Number.isFinite(parsedAmount) && parsedAmount > 0;
  const hasValidAdjustmentAmount =
    amount.trim() !== '' && Number.isFinite(parsedAmount) && parsedAmount >= 0;
  const hasValidBalance = amount.trim() !== '' && Number.isFinite(parsedAmount);

  const balanceDiff =
    mode === 'balance' && selectedAccount && hasValidBalance
      ? roundMoney(parsedAmount - selectedAccount.currentBalance)
      : 0;

  const editedSignedDelta = isEditingAdjustment
    ? hasValidAdjustmentAmount
      ? adjustmentSign === 'decrease'
        ? -parsedAmount
        : parsedAmount
      : editingEntry?.amount ?? 0
    : hasValidTxAmount
      ? mode === 'purchase'
        ? -parsedAmount
        : parsedAmount
      : editingEntry?.amount ?? 0;

  const projectedBalance =
    editingEntry && selectedAccount
      ? selectedAccount.id === editingEntry.accountId
        ? roundMoney(selectedAccount.currentBalance - editingEntry.amount + editedSignedDelta)
        : roundMoney(selectedAccount.currentBalance + editedSignedDelta)
      : mode === 'balance'
        ? hasValidBalance
          ? parsedAmount
          : selectedAccount?.currentBalance ?? 0
        : mode === 'transfer'
          ? selectedAccount && hasValidTxAmount
            ? roundMoney(selectedAccount.currentBalance - parsedAmount)
            : selectedAccount?.currentBalance ?? 0
          : selectedAccount && hasValidTxAmount
            ? selectedAccount.currentBalance + (mode === 'purchase' ? -parsedAmount : parsedAmount)
            : selectedAccount?.currentBalance ?? 0;

  const projectedToBalance =
    mode === 'transfer' && toAccount
      ? hasValidTxAmount
        ? roundMoney(toAccount.currentBalance + parsedAmount)
        : toAccount.currentBalance
      : 0;

  const entryInBudgetWindow =
    Boolean(activeBudget) &&
    entryDate >= activeBudget!.startDate &&
    entryDate <= activeBudget!.endDate;
  const accountMatchesBudget =
    Boolean(activeBudget) &&
    selectedAccount !== null &&
    (activeBudget!.accountId === 'all'
      ? isAccountIncluded(selectedAccount)
      : selectedAccount.id === activeBudget!.accountId);
  const inBudgetScope = Boolean(activeBudget && activeBudgetProgress) && entryInBudgetWindow && accountMatchesBudget;

  // Live projected remaining budget (accounting for income restoring spent & adjustments isolation)
  const pendingSignedDelta =
    mode === 'balance'
      ? balanceDiff
      : isEditing
        ? editedSignedDelta
        : hasValidTxAmount
          ? mode === 'purchase'
            ? -parsedAmount
            : parsedAmount
          : 0;

  let budgetAfterThis = activeBudgetProgress?.remaining ?? 0;
  if (activeBudget && activeBudgetProgress && inBudgetScope && affectsBudget) {
    let baseSpent = activeBudgetProgress.spent;
    if (editingEntry && doesEntryAffectBudget(editingEntry, budgetBehavior)) {
      const oldMatches =
        editingEntry.entryDate >= activeBudget.startDate &&
        editingEntry.entryDate <= activeBudget.endDate &&
        (activeBudget.accountId === 'all' || editingEntry.accountId === activeBudget.accountId);
      if (oldMatches) {
        baseSpent = Math.max(0, roundMoney(baseSpent + editingEntry.amount));
      }
    }
    const nextSpent = Math.max(0, roundMoney(baseSpent - pendingSignedDelta));
    budgetAfterThis = roundMoney(activeBudget.amount - nextSpent);
  }

  const handleModeSwitch = (nextMode: LogModalMode) => {
    if (nextMode === mode) return;
    setError(null);
    setMode(nextMode);
    setAffectsBudget(defaultAffectForMode(nextMode, budgetBehavior));
    if (nextMode === 'balance') {
      if (openPanel === 'category' || openPanel === 'quick') setOpenPanel(null);
      const acc = accounts.find((a) => a.id === accountId);
      setAmount(acc ? String(acc.currentBalance) : '');
      window.setTimeout(() => {
        amountInputRef.current?.focus();
        amountInputRef.current?.select();
      }, 20);
      return;
    }
    if (nextMode === 'transfer') {
      if (openPanel === 'category') setOpenPanel(null);
      if (mode === 'balance') setAmount('');
      if (!toAccountId || toAccountId === accountId) {
        const alt = accounts.find((a) => a.id !== accountId);
        if (alt) setToAccountId(alt.id);
      }
      return;
    }
    if (mode === 'balance') {
      setAmount('');
    }
    const topCats = getSortedCategories(nextMode, entries);
    const guess = guessCategory(note, nextMode, entries);
    if (guess) {
      setCategory(guess);
      setAutoMatchedCat(guess);
      setCategoryManuallyPicked(false);
    } else {
      setCategory(topCats[0] ?? 'Other');
      setAutoMatchedCat(null);
      setCategoryManuallyPicked(false);
    }
  };

  const handleAccountSelect = (nextId: string) => {
    setAccountId(nextId);
    if (mode === 'balance') {
      const acc = accounts.find((a) => a.id === nextId);
      setAmount(acc ? String(acc.currentBalance) : '');
    } else if (mode === 'transfer' && nextId === toAccountId) {
      const alt = accounts.find((a) => a.id !== nextId);
      if (alt) setToAccountId(alt.id);
    }
    setOpenPanel(null);
  };

  const handleSwapTransferAccounts = () => {
    if (!toAccountId) return;
    setAccountId(toAccountId);
    setToAccountId(accountId);
  };

  const handleNoteChange = (nextNote: string) => {
    setNote(nextNote);
    if (mode === 'balance' || mode === 'transfer' || categoryManuallyPicked) return;
    const guess = guessCategory(nextNote, txKind, entries);
    if (guess) {
      setCategory(guess);
      setAutoMatchedCat(guess);
    } else {
      setAutoMatchedCat(null);
    }
  };

  const handleAddQuickAmount = (delta: number) => {
    const current = Number(amount);
    const next = Number.isFinite(current) && current > 0 ? roundMoney(current + delta) : delta;
    setAmount(String(next));
    setError(null);
  };

  const handleTransformAmount = (fn: (val: number) => number) => {
    const current = Number(amount);
    if (!Number.isFinite(current) || current <= 0) return;
    const next = roundMoney(fn(current));
    if (next > 0) {
      setAmount(String(next));
      setError(null);
    }
  };

  const handleApplyPreset = (preset: RecentPreset) => {
    setAccountId(preset.accountId);
    setAmount(String(preset.amount));
    setCategory(preset.category);
    setNote(preset.note);
    setCategoryManuallyPicked(true);
    setAutoMatchedCat(null);
    setError(null);
    setOpenPanel(null);
  };

  const togglePanel = (panel: Exclude<OptionPanel, null>) => {
    setOpenPanel((prev) => (prev === panel ? null : panel));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!accountId) {
      setError('Select an account.');
      setOpenPanel('account');
      return;
    }

    if (editingEntry && onUpdateEntry) {
      if (isEditingAdjustment) {
        if (!hasValidAdjustmentAmount) {
          setError('Enter an amount.');
          amountInputRef.current?.focus();
          return;
        }
      } else if (!hasValidTxAmount) {
        setError('Enter an amount.');
        amountInputRef.current?.focus();
        return;
      }

      setSaving(true);
      try {
        setLastUsedAccountId(accountId);
        await onUpdateEntry(editingEntry, {
          accountId,
          kind: isEditingAdjustment ? 'adjustment' : mode === 'income' ? 'income' : 'purchase',
          amount: isEditingAdjustment
            ? adjustmentSign === 'decrease'
              ? -parsedAmount
              : parsedAmount
            : parsedAmount,
          category: isEditingAdjustment ? editingEntry.category || 'Balance Update' : category,
          note: note.trim(),
          entryDate,
          affectsBudget,
        });
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not update entry.');
      } finally {
        setSaving(false);
      }
      return;
    }

    if (mode === 'balance') {
      if (!hasValidBalance) {
        setError('Enter the new balance.');
        amountInputRef.current?.focus();
        return;
      }
      if (Math.abs(balanceDiff) < 0.005) {
        onClose();
        return;
      }
      setSaving(true);
      try {
        setLastUsedAccountId(accountId);
        await onSetBalance({
          accountId,
          newBalance: parsedAmount,
          note: note.trim() || 'Direct balance update',
          entryDate,
          affectsBudget,
        });
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not update balance.');
      } finally {
        setSaving(false);
      }
      return;
    }

    if (mode === 'transfer' && onTransfer) {
      if (!hasValidTxAmount) {
        setError('Enter a transfer amount.');
        amountInputRef.current?.focus();
        return;
      }
      if (!toAccountId || toAccountId === accountId) {
        setError('Choose a different destination account.');
        return;
      }
      setSaving(true);
      try {
        setLastUsedAccountId(accountId);
        await onTransfer({
          fromAccountId: accountId,
          toAccountId,
          amount: parsedAmount,
          note: note.trim(),
          entryDate,
        });
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not complete transfer.');
      } finally {
        setSaving(false);
      }
      return;
    }

    if (!hasValidTxAmount) {
      setError('Enter an amount.');
      amountInputRef.current?.focus();
      return;
    }
    setSaving(true);
    try {
      setLastUsedAccountId(accountId);
      await onSubmit({
        accountId,
        kind: mode === 'income' ? 'income' : 'purchase',
        amount: parsedAmount,
        category,
        note: note.trim(),
        entryDate,
        affectsBudget,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save entry.');
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicateCurrent = async () => {
    if (!editingEntry || editingEntry.kind === 'adjustment' || saving) return;
    setSaving(true);
    setError(null);
    try {
      await onSubmit({
        accountId: editingEntry.accountId,
        kind: editingEntry.kind,
        amount: Math.abs(editingEntry.amount),
        category: editingEntry.category || 'Other',
        note: editingEntry.note || '',
        entryDate: todayIso,
        affectsBudget: doesEntryAffectBudget(editingEntry, budgetBehavior),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not duplicate entry.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCurrent = async () => {
    if (!editingEntry || !onDeleteEntry || deleting) return;
    setDeleting(true);
    setError(null);
    try {
      await onDeleteEntry(editingEntry);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete entry.');
    } finally {
      setDeleting(false);
    }
  };

  const isToday = entryDate === todayIso;
  const isYesterday = entryDate === yesterdayIso;
  const dateLabel = isToday ? 'Today' : isYesterday ? 'Yesterday' : formatShortDate(entryDate);

  return (
    <div
      ref={backdropRef}
      className="ll-backdrop fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/40 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="log-entry-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Generous ~1/4+ viewport sheet height with internal scrolling drawers */}
      <div
        ref={sheetRef}
        className="ll-sheet w-full sm:max-w-md bg-[var(--ll-surface)] border border-[var(--ll-border-soft)] rounded-t-[28px] sm:rounded-[28px] overflow-hidden min-h-[30dvh] sm:min-h-[290px] max-h-[86dvh] flex flex-col shadow-2xl"
      >
        <div
          className="sm:hidden w-9 h-1 bg-[var(--ll-border)] rounded-full mx-auto mt-2.5 shrink-0"
          aria-hidden="true"
        />

        {/* 1. Core Top Bar — Clean iOS Segmented Control */}
        <div className="px-4 pt-3 pb-2.5 border-b border-slate-100 shrink-0">
          {isEditingAdjustment ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between px-0.5">
                <span className="text-xs font-medium text-slate-500">
                  Edit balance adjustment
                </span>
              </div>
              <div className="flex items-center gap-0.5 p-1 bg-slate-100 rounded-xl">
                {(
                  [
                    { id: 'decrease', label: 'Decrease (−)' },
                    { id: 'increase', label: 'Increase (+)' },
                  ] as const
                ).map(({ id, label }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setAdjustmentSign(id)}
                    className={`flex-1 h-8.5 px-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                      adjustmentSign === id
                        ? id === 'decrease'
                          ? 'bg-white text-[#C2410C] shadow-xs'
                          : 'bg-white text-emerald-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-0.5 p-1 bg-[var(--ll-surface-alt)] rounded-full">
              {(isEditing
                ? ([
                    { id: 'purchase', label: 'Purchase' },
                    { id: 'income', label: 'Income' },
                  ] as const)
                : canTransfer
                  ? ([
                      { id: 'purchase', label: 'Purchase' },
                      { id: 'income', label: 'Income' },
                      { id: 'transfer', label: 'Transfer' },
                      { id: 'balance', label: 'Balance' },
                    ] as const)
                  : ([
                      { id: 'purchase', label: 'Purchase' },
                      { id: 'income', label: 'Income' },
                      { id: 'balance', label: 'Balance' },
                    ] as const)
              ).map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleModeSwitch(id)}
                  className={`flex-1 h-9 px-2 text-xs font-semibold rounded-full transition-colors whitespace-nowrap cursor-pointer ${
                    mode === id
                      ? id === 'purchase'
                        ? 'bg-[var(--ll-surface)] text-[var(--ll-accent-text)] shadow-xs'
                        : id === 'income'
                          ? 'bg-[var(--ll-surface)] text-[var(--ll-positive)] shadow-xs'
                          : 'bg-[var(--ll-surface)] text-[var(--ll-text)] shadow-xs'
                      : 'text-[var(--ll-text-muted)] hover:text-[var(--ll-text)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          <h2 id="log-entry-title" className="sr-only">
            {isEditing
              ? 'Edit Entry'
              : mode === 'purchase'
                ? 'Log Purchase'
                : mode === 'income'
                  ? 'Log Income'
                  : mode === 'transfer'
                    ? 'Transfer Between Accounts'
                    : 'Set New Account Balance'}
          </h2>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 justify-between">
          {/* 2. Always-Visible Data Input + Save Row */}
          <div className="px-4 pt-3.5 pb-3 space-y-3 shrink-0">
            <div className="flex items-stretch gap-2.5">
              <div className="flex-1 min-w-0 flex items-center border-b border-[var(--ll-border)] px-1 h-16 transition-colors focus-within:border-[var(--ll-accent)]">
                <span
                  className={`font-editorial text-[32px] font-medium mr-1.5 select-none ${
                    isEditingAdjustment
                      ? adjustmentSign === 'decrease'
                        ? 'text-[var(--ll-accent)]'
                        : 'text-[var(--ll-positive)]'
                      : mode === 'purchase'
                        ? 'text-[var(--ll-accent)]'
                        : mode === 'income'
                          ? 'text-[var(--ll-positive)]'
                          : 'text-[var(--ll-text)]'
                  }`}
                >
                  {isEditingAdjustment
                    ? adjustmentSign === 'decrease'
                      ? '−'
                      : '+'
                    : mode === 'purchase'
                      ? '−'
                      : mode === 'income'
                        ? '+'
                        : mode === 'transfer'
                          ? '⇄'
                          : ''}
                  {currencySymbol}
                </span>
                <input
                  ref={amountInputRef}
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min={mode === 'balance' ? undefined : isEditingAdjustment ? '0' : '0.01'}
                  required
                  placeholder="0.00"
                  value={amount}
                  onChange={(e) => {
                    setAmount(e.target.value);
                    setError(null);
                  }}
                  aria-label={mode === 'balance' ? 'New account balance' : 'Amount'}
                  className="ll-amount-input flex-1 min-w-0 bg-transparent margin-num text-[38px] font-medium text-[var(--ll-text)] placeholder:text-[var(--ll-text-faint)]/45 outline-none focus:outline-none focus-visible:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
                {amount && (
                  <button
                    type="button"
                    onClick={() => {
                      setAmount('');
                      amountInputRef.current?.focus();
                    }}
                    aria-label="Clear amount"
                    className="w-8 h-8 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-full cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <button
                type="submit"
                disabled={saving || deleting}
                className={`ll-press px-5 h-14 rounded-full text-[13.5px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                  isEditingAdjustment
                    ? adjustmentSign === 'decrease'
                      ? 'bg-[var(--ll-accent)] hover:bg-[var(--ll-accent-hover)] text-white'
                      : 'bg-[var(--ll-positive)] hover:opacity-90 text-white'
                    : mode === 'purchase'
                      ? 'bg-[var(--ll-accent)] hover:bg-[var(--ll-accent-hover)] text-white'
                      : mode === 'income'
                        ? 'bg-[var(--ll-positive)] hover:opacity-90 text-white'
                        : 'bg-[var(--ll-text)] text-[var(--ll-bg)] hover:opacity-90'
                }`}
              >
                {saving
                  ? '...'
                  : isEditing
                    ? 'Update'
                    : mode === 'balance'
                      ? 'Set'
                      : mode === 'transfer'
                        ? 'Move'
                        : 'Save'}
              </button>
            </div>

            {/* Compact Transfer From -> To Picker */}
            {mode === 'transfer' && !isEditing && (
              <div className="flex items-center gap-1.5 pt-0.5">
                <select
                  aria-label="From account"
                  value={accountId}
                  onChange={(e) => handleAccountSelect(e.target.value)}
                  className="flex-1 min-w-0 px-2.5 h-9 text-xs font-medium text-slate-900 bg-slate-50 border border-slate-200/80 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FF5500]/20 focus:border-[#FF5500]"
                >
                  {accounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      From: {acc.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleSwapTransferAccounts}
                  aria-label="Swap transfer accounts"
                  title="Swap accounts"
                  className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-700 inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                </button>
                <select
                  aria-label="To account"
                  value={toAccountId}
                  onChange={(e) => setToAccountId(e.target.value)}
                  className="flex-1 min-w-0 px-2.5 h-9 text-xs font-medium text-slate-900 bg-slate-50 border border-slate-200/80 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FF5500]/20 focus:border-[#FF5500]"
                >
                  {accounts
                    .filter((a) => a.id !== accountId)
                    .map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        To: {acc.name}
                      </option>
                    ))}
                </select>
              </div>
            )}

            {/* Compact 1-line summary of chosen account/category/balance & active budget */}
            <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-500 px-0.5">
              {mode === 'transfer' && selectedAccount && toAccount ? (
                <span className="truncate">
                  {selectedAccount.name}:{' '}
                  <span className="font-semibold text-slate-800">
                    {formatMoney(projectedBalance, currency, { compact: Math.abs(projectedBalance) >= 100000 })}
                  </span>
                  <span className="mx-1.5 text-slate-300">→</span>
                  {toAccount.name}:{' '}
                  <span className="font-semibold text-emerald-700">
                    {formatMoney(projectedToBalance, currency, { compact: Math.abs(projectedToBalance) >= 100000 })}
                  </span>
                </span>
              ) : selectedAccount ? (
                <span className="truncate">
                  {selectedAccount.name}
                  {mode !== 'balance' && !isEditingAdjustment ? ` · ${category}` : ''}
                  {!isToday ? ` · ${dateLabel}` : ''}
                  {': '}
                  <span className="font-semibold text-slate-800">
                    {formatMoney(projectedBalance, currency, {
                      compact: Math.abs(projectedBalance) >= 100000,
                    })}
                  </span>
                  {mode === 'balance' && hasValidBalance && Math.abs(balanceDiff) >= 0.005 && (
                    <span className={balanceDiff > 0 ? ' text-emerald-700' : ' text-red-700'}>
                      {' '}
                      ({formatMoney(balanceDiff, currency, { signed: true, compact: true })})
                    </span>
                  )}
                </span>
              ) : (
                <span>No account</span>
              )}

              {mode === 'transfer' ? (
                <span className="shrink-0 text-slate-400">No budget impact</span>
              ) : (
                activeBudget &&
                activeBudgetProgress &&
                inBudgetScope &&
                affectsBudget && (
                  <span
                    className={`shrink-0 font-semibold ${
                      budgetAfterThis < -0.004 ? 'text-red-700' : 'text-[#C2410C]'
                    }`}
                  >
                    {budgetAfterThis < -0.004
                      ? `${formatMoney(Math.abs(budgetAfterThis), currency, { compact: true })} over`
                      : `${formatMoney(budgetAfterThis, currency, { compact: true })} left`}
                  </span>
                )
              )}
            </div>

            {/* 3. Generic Option Trigger Buttons */}
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-0.5">
              {mode !== 'transfer' && (
                <button
                  type="button"
                  onClick={() => togglePanel('account')}
                  aria-expanded={openPanel === 'account'}
                  className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 h-8 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                    openPanel === 'account'
                      ? 'bg-[#FF5500] border-[#FF5500] text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Wallet className="w-3.5 h-3.5 shrink-0" />
                  <span>Account</span>
                  <ChevronDown className="w-3 h-3 shrink-0 opacity-75" />
                </button>
              )}

              {mode !== 'balance' && mode !== 'transfer' && !isEditingAdjustment && (
                <button
                  type="button"
                  onClick={() => togglePanel('category')}
                  aria-expanded={openPanel === 'category'}
                  className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 h-8 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                    openPanel === 'category'
                      ? 'bg-[#FF5500] border-[#FF5500] text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Tag className="w-3.5 h-3.5 shrink-0" />
                  <span>Category</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => togglePanel('note')}
                aria-expanded={openPanel === 'note'}
                className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 h-8 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                  openPanel === 'note'
                    ? 'bg-[#FF5500] border-[#FF5500] text-white'
                    : note
                      ? 'bg-[#FFF2EB] border-[#FFD0B8] text-[#C2410C]'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <StickyNote className="w-3.5 h-3.5 shrink-0" />
                <span>Note</span>
              </button>

              <button
                type="button"
                onClick={() => togglePanel('date')}
                aria-expanded={openPanel === 'date'}
                className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 h-8 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                  openPanel === 'date'
                    ? 'bg-[#FF5500] border-[#FF5500] text-white'
                    : !isToday
                      ? 'bg-[#FFF2EB] border-[#FFD0B8] text-[#C2410C]'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Calendar className="w-3.5 h-3.5 shrink-0" />
                <span>Date</span>
              </button>

              {mode !== 'balance' && !isEditing && (
                <button
                  type="button"
                  onClick={() => togglePanel('quick')}
                  aria-expanded={openPanel === 'quick'}
                  className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 h-8 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                    openPanel === 'quick'
                      ? 'bg-[#FF5500] border-[#FF5500] text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Zap className="w-3.5 h-3.5 shrink-0" />
                  <span>Quick</span>
                </button>
              )}
            </div>

            {/* Budget impact switch when an active budget matches or editing */}
            {mode !== 'transfer' && (inBudgetScope || isEditing || mode === 'balance') && activeBudget && (
              <button
                type="button"
                onClick={() => setAffectsBudget((prev) => !prev)}
                aria-pressed={affectsBudget}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-slate-50 border border-slate-200/80 hover:bg-slate-100/70 transition-colors cursor-pointer"
              >
                <span className="text-[11px] font-medium text-slate-700 truncate">
                  {mode === 'income'
                    ? `Restore "${activeBudget.name}" budget`
                    : affectsBudget
                      ? `Counts toward "${activeBudget.name}"`
                      : `Readjust without affecting budget`}
                </span>
                <span
                  className={`w-8 h-4.5 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
                    affectsBudget ? 'bg-[#FF5500] justify-end' : 'bg-slate-300 justify-start'
                  }`}
                  aria-hidden="true"
                >
                  <span className="w-3.5 h-3.5 rounded-full bg-white shadow-xs" />
                </span>
              </button>
            )}

            {error && <p className="text-[11px] text-red-700 font-medium px-0.5">{error}</p>}
          </div>

          {/* 4. Scrollable Collapsible Drawer for Chosen Option */}
          {openPanel !== null && (
            <div className="border-t border-slate-100 bg-slate-50/70 px-3.5 py-2.5 overflow-y-auto flex-1 space-y-2">
              {openPanel === 'account' && (
                <div className="space-y-2">
                  {accounts.length > 5 && (
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        autoFocus
                        value={accountQuery}
                        onChange={(e) => setAccountQuery(e.target.value)}
                        placeholder={`Search ${accounts.length} accounts...`}
                        className="w-full pl-8 pr-3 h-8.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF5500]/20 focus:border-[#FF5500]"
                      />
                    </div>
                  )}

                  {filteredAccounts.length === 0 ? (
                    <p className="py-3 text-center text-xs text-slate-500">No matching accounts</p>
                  ) : (
                    <div className="space-y-1">
                      {filteredAccounts.map((acc) => {
                        const active = acc.id === accountId;
                        return (
                          <button
                            key={acc.id}
                            type="button"
                            onClick={() => handleAccountSelect(acc.id)}
                            className={`w-full px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#FF5500] border-[#FF5500] text-white'
                                : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50'
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <span
                                className="inline-block w-2 h-2 rounded-full shrink-0 ring-1 ring-white/60"
                                style={{ backgroundColor: acc.color }}
                                aria-hidden="true"
                              />
                              <span className="text-xs font-medium truncate">{acc.name}</span>
                              {acc.institution && (
                                <span
                                  className={`text-[10px] truncate ${
                                    active ? 'text-white/80' : 'text-slate-400'
                                  }`}
                                >
                                  · {acc.institution}
                                </span>
                              )}
                            </span>
                            <span
                              className={`font-mono text-xs font-semibold tabular-nums shrink-0 ${
                                active ? 'text-white' : 'text-slate-600'
                              }`}
                            >
                              {formatMoney(acc.currentBalance, currency, {
                                compact: Math.abs(acc.currentBalance) >= 10000,
                              })}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {openPanel === 'category' && mode !== 'balance' && (
                <div className="flex flex-wrap gap-1.5">
                  {sortedCategories.map((cat) => {
                    const active = category === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => {
                          setCategory(cat);
                          setCategoryManuallyPicked(true);
                          setAutoMatchedCat(null);
                          setOpenPanel(null);
                        }}
                        className={`px-3 h-8 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                          active
                            ? mode === 'purchase'
                              ? 'bg-[#FF5500] border-[#FF5500] text-white font-semibold'
                              : 'bg-emerald-600 border-emerald-600 text-white font-semibold'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {cat}
                      </button>
                    );
                  })}
                </div>
              )}

              {openPanel === 'note' && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="quick-log-note" className="text-[11px] font-medium text-slate-500">
                      {mode === 'balance' ? 'Adjustment note' : 'Description'}
                    </label>
                    {mode !== 'balance' && autoMatchedCat && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#C2410C]">
                        <Sparkles className="w-2.5 h-2.5" />
                        Auto: {autoMatchedCat}
                      </span>
                    )}
                  </div>
                  <input
                    id="quick-log-note"
                    type="text"
                    autoFocus
                    maxLength={VALIDATION_LIMITS.NOTE_MAX}
                    placeholder={
                      mode === 'purchase'
                        ? 'Add a note...'
                        : mode === 'income'
                          ? 'Source or note...'
                          : 'Balance update note...'
                    }
                    value={note}
                    onChange={(e) => handleNoteChange(e.target.value)}
                    className="w-full px-3 h-9 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF5500]/20 focus:border-[#FF5500]"
                  />
                </div>
              )}

              {openPanel === 'date' && (
                <div className="space-y-2">
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setEntryDate(todayIso);
                        setShowCustomDate(false);
                        setOpenPanel(null);
                      }}
                      className={`flex-1 h-8.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                        isToday
                          ? 'bg-[#FF5500] border-[#FF5500] text-white font-semibold'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      Today
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEntryDate(yesterdayIso);
                        setShowCustomDate(false);
                        setOpenPanel(null);
                      }}
                      className={`flex-1 h-8.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                        isYesterday
                          ? 'bg-[#FF5500] border-[#FF5500] text-white font-semibold'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      Yesterday
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowCustomDate(true)}
                      className={`px-3 h-8.5 rounded-lg border text-xs font-medium cursor-pointer ${
                        showCustomDate
                          ? 'bg-slate-900 border-slate-900 text-white'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      Pick date
                    </button>
                  </div>
                  {showCustomDate && (
                    <input
                      type="date"
                      required
                      value={entryDate}
                      onChange={(e) => setEntryDate(e.target.value)}
                      className="w-full px-2.5 h-8.5 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF5500]/20 focus:border-[#FF5500]"
                    />
                  )}
                </div>
              )}

              {openPanel === 'quick' && mode !== 'balance' && (
                <div className="space-y-2.5">
                  <div>
                    <p className="text-[10px] font-medium text-slate-500 mb-1">Add quick amount</p>
                    <div className="flex items-center gap-1.5">
                      {quickAmounts.map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => handleAddQuickAmount(val)}
                          className="flex-1 h-8.5 rounded-lg border border-slate-200 bg-white hover:bg-[#FFF2EB] hover:border-[#FFD0B8] hover:text-[#C2410C] font-mono text-xs font-semibold text-slate-700 tabular-nums transition-colors cursor-pointer"
                        >
                          +{val >= 1000 ? `${val / 1000}k` : val}
                        </button>
                      ))}
                    </div>
                  </div>

                  {mode === 'purchase' && hasValidTxAmount && (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <p className="text-[10px] font-medium text-slate-500 mb-1">Split bill</p>
                        <div className="grid grid-cols-3 gap-1">
                          {[2, 3, 4].map((n) => (
                            <button
                              key={n}
                              type="button"
                              onClick={() => handleTransformAmount((v) => v / n)}
                              className="h-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 font-mono text-[11px] font-semibold text-slate-700 cursor-pointer"
                            >
                              ÷{n}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <p className="text-[10px] font-medium text-slate-500 mb-1">Add tip</p>
                        <div className="grid grid-cols-3 gap-1">
                          {[10, 15, 20].map((pct) => (
                            <button
                              key={pct}
                              type="button"
                              onClick={() => handleTransformAmount((v) => v * (1 + pct / 100))}
                              className="h-8 rounded-lg border border-slate-200 bg-white hover:bg-[#FFF2EB] hover:border-[#FFD0B8] hover:text-[#C2410C] font-mono text-[11px] font-semibold text-slate-700 cursor-pointer"
                            >
                              +{pct}%
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {recentPresets.length > 0 && (
                    <div>
                      <p className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-500 mb-1">
                        <RotateCcw className="w-2.5 h-2.5" />
                        Repeat recent
                      </p>
                      <div className="grid grid-cols-2 gap-1.5">
                        {recentPresets.map((preset) => (
                          <button
                            key={preset.key}
                            type="button"
                            onClick={() => handleApplyPreset(preset)}
                            className="inline-flex items-center justify-between gap-1.5 px-2.5 h-8.5 rounded-lg border border-slate-200 bg-white hover:bg-[#FFF2EB] hover:border-[#FFD0B8] text-[11px] transition-colors cursor-pointer min-w-0"
                          >
                            <span className="font-medium text-slate-800 truncate">
                              {preset.label}
                            </span>
                            <span className="font-mono font-semibold text-[#C2410C] tabular-nums shrink-0">
                              {formatMoney(preset.amount, currency, { compact: preset.amount >= 1000 })}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {activeBudget && activeBudgetProgress && (
                    <p className="text-[10px] text-slate-500">
                      Active budget: <span className="font-semibold text-slate-800">{activeBudget.name}</span> (
                      {formatDateRangeShort(activeBudget.startDate, activeBudget.endDate)})
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="px-4 py-3 border-t border-[var(--ll-border-soft)] shrink-0 bg-[var(--ll-surface)] flex items-center gap-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            {isEditing && onDeleteEntry && (
              confirmDelete ? (
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void handleDeleteCurrent()}
                  className="inline-flex items-center justify-center gap-1.5 px-4 h-11 text-[13px] font-semibold text-white bg-[var(--ll-negative-bar)] rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                >
                  <Trash2 className="w-4 h-4" />
                  {deleting ? 'Deleting...' : 'Confirm delete'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  aria-label="Delete entry"
                  className="inline-flex items-center justify-center w-11 h-11 text-[var(--ll-negative)] bg-[var(--ll-negative-soft)] hover:opacity-85 rounded-full transition-colors shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )
            )}
            {isEditing && editingEntry && editingEntry.kind !== 'adjustment' && (
              <button
                type="button"
                disabled={saving || deleting}
                onClick={() => void handleDuplicateCurrent()}
                title="Repeat this entry for today"
                aria-label="Duplicate entry for today"
                className="inline-flex items-center justify-center gap-1.5 px-4 h-11 text-[13px] font-medium text-[var(--ll-text)] bg-[var(--ll-surface-alt)] hover:opacity-85 rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                <Copy className="w-3.5 h-3.5" />
                Repeat
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="flex-1 h-11 text-[13px] font-medium text-[var(--ll-text)] bg-[var(--ll-surface-alt)] hover:opacity-85 rounded-full transition-colors cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

import { useEffect, useState, type FormEvent } from 'react';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import {
  DEFAULT_BUDGET_BEHAVIOR,
  VALIDATION_LIMITS,
  type Account,
  type BudgetBehaviorSettings,
  type CurrencyCode,
} from '../types/budget';
import { formatMoney, formatPercent, roundMoney, todayIsoDate } from '../lib/format';
import type { SetBalanceDirectInput } from '../lib/budgetService';
import { useSheetSwipe } from '../hooks/useSheetSwipe';

interface AdjustBalanceModalProps {
  open: boolean;
  currency: CurrencyCode;
  account: Account | null;
  budgetBehavior?: BudgetBehaviorSettings;
  onClose: () => void;
  onSubmit: (input: SetBalanceDirectInput) => Promise<void>;
}

export function AdjustBalanceModal({
  open,
  currency,
  account,
  budgetBehavior = DEFAULT_BUDGET_BEHAVIOR,
  onClose,
  onSubmit,
}: AdjustBalanceModalProps) {
  const [newBalance, setNewBalance] = useState('');
  const [note, setNote] = useState('');
  const [entryDate, setEntryDate] = useState(todayIsoDate());
  const [affectsBudget, setAffectsBudget] = useState(budgetBehavior.adjustmentsAffectBudget);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { backdropRef, sheetRef } = useSheetSwipe(open, onClose);

  useEffect(() => {
    if (!open || !account) return;
    setError(null);
    setNewBalance(String(account.currentBalance));
    setNote('');
    setEntryDate(todayIsoDate());
    setAffectsBudget(budgetBehavior.adjustmentsAffectBudget);
  }, [open, account, budgetBehavior.adjustmentsAffectBudget]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || !account) return null;

  const trackStart = account.trackStartingTotal !== false;
  const parsedNew = Number(newBalance);
  const valid = Number.isFinite(parsedNew);
  const diffFromCurrent = valid ? roundMoney(parsedNew - account.currentBalance) : 0;
  const diffFromStart = valid && trackStart ? roundMoney(parsedNew - account.startingBalance) : 0;
  const pctFromStart =
    valid && trackStart && account.startingBalance !== 0
      ? (diffFromStart / Math.abs(account.startingBalance)) * 100
      : 0;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!valid) {
      setError('Enter a valid balance amount.');
      return;
    }
    if (Math.abs(diffFromCurrent) < 0.005) {
      onClose();
      return;
    }
    setSaving(true);
    try {
      await onSubmit({
        accountId: account.id,
        newBalance: parsedNew,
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
  };

  return (
    <div
      ref={backdropRef}
      className="ll-backdrop fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/40 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="adjust-balance-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={sheetRef}
        className="ll-sheet w-full sm:max-w-sm bg-white border border-slate-200 rounded-t-2xl sm:rounded-2xl overflow-hidden max-h-[85dvh] flex flex-col shadow-xl"
      >
        <div className="sm:hidden w-10 h-1 bg-slate-300 rounded-full mx-auto mt-2 shrink-0" aria-hidden="true" />
        <div className="px-4 py-2.5 border-b border-slate-100 shrink-0">
          <h2 id="adjust-balance-title" className="text-sm font-semibold text-slate-900">
            Update Balance
          </h2>
          <p className="text-[11px] text-slate-500">
            {account.name}
            {account.institution ? ` · ${account.institution}` : ''}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3">
          <div className="flex items-baseline justify-between text-[11px] text-slate-500 pb-2 border-b border-slate-100">
            <span>Current total</span>
            <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
              {formatMoney(account.currentBalance, currency)}
            </span>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-700 mb-1">
              New account total
            </label>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              required
              autoFocus
              value={newBalance}
              onChange={(e) => setNewBalance(e.target.value)}
              className="w-full px-3 h-10 text-base font-mono font-semibold tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF5500]/30 focus:border-[#FF5500]"
            />
          </div>

          {valid && Math.abs(diffFromCurrent) >= 0.005 && (
            <div className="bg-slate-50 border border-slate-200/80 rounded-lg px-3 py-2 space-y-1 text-[11px]">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Change</span>
                <span
                  className={`font-mono font-semibold tabular-nums inline-flex items-center gap-0.5 ${
                    diffFromCurrent > 0 ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {diffFromCurrent > 0 ? (
                    <ArrowUpRight className="w-3 h-3" />
                  ) : (
                    <ArrowDownRight className="w-3 h-3" />
                  )}
                  {formatMoney(diffFromCurrent, currency, { signed: true })}
                </span>
              </div>
              {trackStart && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Vs. start</span>
                  <span
                    className={`font-mono font-medium tabular-nums ${
                      diffFromStart >= 0 ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {formatMoney(diffFromStart, currency, { signed: true })} (
                    {formatPercent(pctFromStart, true)})
                  </span>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-medium text-slate-700 mb-1">Date</label>
              <input
                type="date"
                required
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
                className="w-full px-2.5 h-8.5 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF5500]/20 focus:border-[#FF5500]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-700 mb-1">
                Note (optional)
              </label>
              <input
                type="text"
                maxLength={VALIDATION_LIMITS.NOTE_MAX}
                placeholder="Weekly check"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full px-2.5 h-8.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF5500]/20 focus:border-[#FF5500]"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => setAffectsBudget((prev) => !prev)}
            aria-pressed={affectsBudget}
            className="w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl border border-slate-200/80 bg-slate-50/70 hover:bg-slate-100/70 transition-colors cursor-pointer"
          >
            <div className="text-left min-w-0">
              <p className="text-xs font-medium text-slate-900">Affect active budget</p>
              <p className="text-[10px] text-slate-500 truncate">
                {affectsBudget
                  ? 'Adjustment changes budget spent & left'
                  : 'Readjust account without changing budget'}
              </p>
            </div>
            <span
              className={`w-9 h-5 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
                affectsBudget ? 'bg-[#FF5500] justify-end' : 'bg-slate-300 justify-start'
              }`}
              aria-hidden="true"
            >
              <span className="w-4 h-4 rounded-full bg-white shadow-xs" />
            </span>
          </button>

          {error && <p className="text-[11px] text-red-700 font-medium">{error}</p>}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-3 h-9 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 h-9 text-xs font-semibold text-white bg-[#FF5500] rounded-lg hover:bg-[#E64D00] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {saving ? 'Updating...' : 'Update total'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

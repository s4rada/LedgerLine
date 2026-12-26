import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Archive, CalendarClock, RotateCcw, Trash2 } from 'lucide-react';
import {
  VALIDATION_LIMITS,
  type Account,
  type CurrencyCode,
  type TimeBudget,
} from '../types/budget';
import { formatDateRangeShort, todayIsoDate } from '../lib/format';
import { getCurrencySymbol, shiftIsoDate } from '../lib/quickLog';
import type { SaveBudgetInput } from '../lib/budgetService';
import { useSheetSwipe } from '../hooks/useSheetSwipe';

interface BudgetModalProps {
  open: boolean;
  currency: CurrencyCode;
  accounts: Account[];
  editingBudget: TimeBudget | null;
  onClose: () => void;
  onCreate: (input: SaveBudgetInput) => Promise<void>;
  onUpdate: (budgetId: string, input: SaveBudgetInput) => Promise<void>;
  onSetStatus?: (budgetId: string, status: 'active' | 'archived') => Promise<void>;
  onDelete?: (budgetId: string) => Promise<void>;
}

function getCurrentMonthRange(baseIso: string): { start: string; end: string } {
  const [y, m] = baseIso.split('-').map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  const mm = String(m).padStart(2, '0');
  return {
    start: `${y}-${mm}-01`,
    end: `${y}-${mm}-${String(lastDay).padStart(2, '0')}`,
  };
}

function getCurrentWeekRange(baseIso: string): { start: string; end: string } {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const day = dt.getDay();
  const diffToMon = day === 0 ? -6 : 1 - day;
  const start = shiftIsoDate(baseIso, diffToMon);
  const end = shiftIsoDate(start, 6);
  return { start, end };
}

export function BudgetModal({
  open,
  currency,
  accounts,
  editingBudget,
  onClose,
  onCreate,
  onUpdate,
  onSetStatus,
  onDelete,
}: BudgetModalProps) {
  const todayIso = useMemo(() => todayIsoDate(), []);
  const currencySymbol = useMemo(() => getCurrencySymbol(currency), [currency]);

  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [startDate, setStartDate] = useState(todayIso);
  const [endDate, setEndDate] = useState(shiftIsoDate(todayIso, 6));
  const [accountId, setAccountId] = useState<string>('all');
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const amountRef = useRef<HTMLInputElement | null>(null);
  const { backdropRef, sheetRef } = useSheetSwipe(open, onClose);

  const presets = useMemo(() => {
    const wk = getCurrentWeekRange(todayIso);
    const mo = getCurrentMonthRange(todayIso);
    return [
      { id: 'week', label: 'This week', defaultName: 'Weekly budget', start: wk.start, end: wk.end },
      {
        id: '7d',
        label: '7 days',
        defaultName: '7-day budget',
        start: todayIso,
        end: shiftIsoDate(todayIso, 6),
      },
      { id: 'month', label: 'This month', defaultName: 'Monthly budget', start: mo.start, end: mo.end },
      {
        id: '30d',
        label: '30 days',
        defaultName: '30-day budget',
        start: todayIso,
        end: shiftIsoDate(todayIso, 29),
      },
    ];
  }, [todayIso]);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setConfirmDelete(false);
    if (editingBudget) {
      setName(editingBudget.name);
      setAmount(String(editingBudget.amount));
      setStartDate(editingBudget.startDate);
      setEndDate(editingBudget.endDate);
      setAccountId(editingBudget.accountId || 'all');
    } else {
      const mo = getCurrentMonthRange(todayIso);
      setName('Monthly budget');
      setAmount('');
      setStartDate(mo.start);
      setEndDate(mo.end);
      setAccountId('all');
    }
    const timer = window.setTimeout(() => {
      amountRef.current?.focus();
    }, 50);
    return () => window.clearTimeout(timer);
  }, [open, editingBudget, todayIso]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const activePresetId =
    presets.find((p) => p.start === startDate && p.end === endDate)?.id ?? null;

  const handleApplyPreset = (preset: (typeof presets)[number]) => {
    setStartDate(preset.start);
    setEndDate(preset.end);
    if (
      !editingBudget &&
      (!name.trim() || presets.some((p) => p.defaultName === name.trim()))
    ) {
      setName(preset.defaultName);
    }
    setError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsedAmount = Number(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Enter a budget limit greater than 0.');
      amountRef.current?.focus();
      return;
    }
    if (!startDate || !endDate || endDate < startDate) {
      setError('End date must be on or after the start date.');
      return;
    }
    const finalName = name.trim() || 'Budget period';

    setSaving(true);
    try {
      const payload: SaveBudgetInput = {
        name: finalName,
        amount: parsedAmount,
        startDate,
        endDate,
        accountId: accountId || 'all',
        status: editingBudget?.status ?? 'active',
      };
      if (editingBudget) {
        await onUpdate(editingBudget.id, payload);
      } else {
        await onCreate(payload);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save budget.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleArchive = async () => {
    if (!editingBudget || !onSetStatus) return;
    setSaving(true);
    setError(null);
    try {
      await onSetStatus(
        editingBudget.id,
        editingBudget.status === 'archived' ? 'active' : 'archived',
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update budget status.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editingBudget || !onDelete) return;
    setSaving(true);
    setError(null);
    try {
      await onDelete(editingBudget.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete budget.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      ref={backdropRef}
      className="ll-backdrop fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/45 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="budget-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={sheetRef}
        className="ll-sheet w-full sm:max-w-sm bg-white border border-slate-200 rounded-t-2xl sm:rounded-xl overflow-hidden max-h-[85dvh] flex flex-col"
      >
        <div
          className="sm:hidden w-9 h-1 bg-slate-300 rounded-full mx-auto mt-1.5 shrink-0"
          aria-hidden="true"
        />

        <div className="flex items-center gap-1.5 px-3.5 py-2.5 border-b border-slate-100 shrink-0">
          <CalendarClock className="w-4 h-4 text-[#FF5500] shrink-0" />
          <h2 id="budget-modal-title" className="text-sm font-semibold text-slate-900 truncate">
            {editingBudget ? 'Edit time budget' : 'Set time budget'}
          </h2>
        </div>

        <form onSubmit={handleSubmit} className="p-3.5 space-y-2.5 overflow-y-auto">
          {/* Limit Hero Input */}
          <div>
            <label htmlFor="budget-limit-input" className="block text-[11px] font-medium text-slate-500 mb-1">
              Spending limit
            </label>
            <div className="flex items-center bg-slate-50 border border-slate-200 focus-within:border-[#FF5500] focus-within:ring-2 focus-within:ring-[#FF5500]/20 rounded-xl px-3 h-11 transition-[border-color,box-shadow] duration-150">
              <span className="font-mono text-lg font-semibold text-[#FF5500] mr-1.5 select-none">
                {currencySymbol}
              </span>
              <input
                ref={amountRef}
                id="budget-limit-input"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                required
                placeholder="0.00"
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  setError(null);
                }}
                className="flex-1 min-w-0 bg-transparent font-mono text-2xl font-bold text-slate-900 tabular-nums placeholder:text-slate-300 focus:outline-none"
              />
            </div>
          </div>

          {/* Label */}
          <div>
            <label htmlFor="budget-name-input" className="block text-[11px] font-medium text-slate-500 mb-1">
              Budget name
            </label>
            <input
              id="budget-name-input"
              type="text"
              maxLength={VALIDATION_LIMITS.NAME_MAX}
              placeholder="Monthly budget, Groceries, Trip..."
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-2.5 h-8 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF5500]/20 focus:border-[#FF5500]"
            />
          </div>

          {/* Quick Time Constraint Presets + Dates */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-slate-500">Time window</span>
              <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                {startDate && endDate && endDate >= startDate
                  ? formatDateRangeShort(startDate, endDate)
                  : 'Select dates'}
              </span>
            </div>

            <div className="grid grid-cols-4 gap-1">
              {presets.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleApplyPreset(p)}
                  className={`h-7 rounded-lg text-[10px] font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                    activePresetId === p.id
                      ? 'bg-[#FF5500] border-[#FF5500] text-white font-semibold'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="budget-start-date" className="block text-[10px] font-medium text-slate-500 mb-0.5">
                  Start date
                </label>
                <input
                  id="budget-start-date"
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => {
                    const nextStart = e.target.value;
                    setStartDate(nextStart);
                    if (endDate < nextStart) setEndDate(nextStart);
                    setError(null);
                  }}
                  className="w-full px-2 h-8 text-[11px] font-mono tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF5500]/20 focus:border-[#FF5500]"
                />
              </div>
              <div>
                <label htmlFor="budget-end-date" className="block text-[10px] font-medium text-slate-500 mb-0.5">
                  End date
                </label>
                <input
                  id="budget-end-date"
                  type="date"
                  required
                  min={startDate}
                  value={endDate}
                  onChange={(e) => {
                    setEndDate(e.target.value);
                    setError(null);
                  }}
                  className="w-full px-2 h-8 text-[11px] font-mono tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF5500]/20 focus:border-[#FF5500]"
                />
              </div>
            </div>
          </div>

          {/* Account Scope */}
          <div>
            <label htmlFor="budget-account-scope" className="block text-[11px] font-medium text-slate-500 mb-1">
              Track purchases from
            </label>
            <select
              id="budget-account-scope"
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="w-full px-2.5 h-8 text-xs font-medium bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF5500]/20 focus:border-[#FF5500]"
            >
              <option value="all">All included accounts</option>
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  Only {acc.name}
                </option>
              ))}
            </select>
          </div>

          {error && <p className="text-[11px] text-red-700 font-medium">{error}</p>}

          {/* Footer */}
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
            {editingBudget ? (
              <div className="flex items-center gap-1">
                {onSetStatus && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleToggleArchive}
                    className="inline-flex items-center gap-1 px-2 h-8 text-[11px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                  >
                    {editingBudget.status === 'archived' ? (
                      <>
                        <RotateCcw className="w-3 h-3" />
                        Restore
                      </>
                    ) : (
                      <>
                        <Archive className="w-3 h-3" />
                        Archive
                      </>
                    )}
                  </button>
                )}
                {onDelete &&
                  (confirmDelete ? (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleDelete}
                      className="px-2.5 h-8 text-[11px] font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors cursor-pointer"
                    >
                      Confirm
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => setConfirmDelete(true)}
                      aria-label="Delete budget"
                      className="w-8 h-8 inline-flex items-center justify-center text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  ))}
              </div>
            ) : (
              <span className="text-[10px] text-slate-400">Saved to history</span>
            )}

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="px-3 h-9 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 h-9 rounded-lg text-xs font-semibold text-white bg-[#FF5500] hover:bg-[#E64D00] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {saving ? 'Saving...' : editingBudget ? 'Save changes' : 'Save budget'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

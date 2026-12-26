import { useEffect, useState, type FormEvent } from 'react';
import { Target } from 'lucide-react';
import {
  ACCOUNT_PALETTE,
  ACCOUNT_TYPE_LABELS,
  ACCOUNT_TYPES,
  THRESHOLD_MODE_LABELS,
  VALIDATION_LIMITS,
  type Account,
  type AccountType,
  type CurrencyCode,
  type ThresholdMode,
} from '../types/budget';
import { formatMoney } from '../lib/format';
import type { CreateAccountInput, UpdateAccountInput } from '../lib/budgetService';
import { useSheetSwipe } from '../hooks/useSheetSwipe';

interface AccountModalProps {
  open: boolean;
  currency: CurrencyCode;
  editingAccount: Account | null;
  adjustmentAffectsBudget?: boolean;
  onClose: () => void;
  onCreate: (input: CreateAccountInput) => Promise<void>;
  onUpdate: (accountId: string, input: UpdateAccountInput) => Promise<void>;
}

export function AccountModal({
  open,
  currency,
  editingAccount,
  adjustmentAffectsBudget = false,
  onClose,
  onCreate,
  onUpdate,
}: AccountModalProps) {
  const [name, setName] = useState('');
  const [institution, setInstitution] = useState('');
  const [type, setType] = useState<AccountType>('checking');
  const [trackStartingTotal, setTrackStartingTotal] = useState(true);
  const [startingBalance, setStartingBalance] = useState('5000');
  const [currentBalance, setCurrentBalance] = useState('5000');
  const [goalTarget, setGoalTarget] = useState('');
  const [thresholdPercent, setThresholdPercent] = useState('20');
  const [thresholdMode, setThresholdMode] = useState<ThresholdMode>('loss');
  const [color, setColor] = useState<string>(ACCOUNT_PALETTE[0]);
  const [includeInTotal, setIncludeInTotal] = useState(true);
  const [resetCurrentToStarting, setResetCurrentToStarting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { backdropRef, sheetRef } = useSheetSwipe(open, onClose);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingAccount) {
      setName(editingAccount.name);
      setInstitution(editingAccount.institution);
      setType(editingAccount.type);
      setTrackStartingTotal(editingAccount.trackStartingTotal !== false);
      setStartingBalance(String(editingAccount.startingBalance));
      setCurrentBalance(String(editingAccount.currentBalance));
      setGoalTarget(
        typeof editingAccount.goalTarget === 'number' && editingAccount.goalTarget > 0
          ? String(editingAccount.goalTarget)
          : '',
      );
      setThresholdPercent(String(editingAccount.thresholdPercent));
      setThresholdMode(editingAccount.thresholdMode);
      setColor(editingAccount.color);
      setIncludeInTotal(editingAccount.includeInTotal !== false);
      setResetCurrentToStarting(false);
    } else {
      setName('');
      setInstitution('');
      setType('checking');
      setTrackStartingTotal(true);
      setStartingBalance('5000');
      setCurrentBalance('5000');
      setGoalTarget('');
      setThresholdPercent('20');
      setThresholdMode('loss');
      setColor(ACCOUNT_PALETTE[0]);
      setIncludeInTotal(true);
      setResetCurrentToStarting(false);
    }
  }, [open, editingAccount]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const parsedStart = Number(startingBalance);
  const parsedCurrent = Number(currentBalance);
  const activeBalanceNumber = trackStartingTotal ? parsedStart : parsedCurrent;
  const parsedPct = Number(thresholdPercent);
  const trimmedGoal = goalTarget.trim();
  const parsedGoal = trimmedGoal === '' ? null : Number(trimmedGoal);

  const validPreview =
    Number.isFinite(activeBalanceNumber) &&
    Number.isFinite(parsedPct) &&
    parsedPct >= 0 &&
    parsedPct <= 100;
  const thresholdBudget = validPreview ? (Math.abs(activeBalanceNumber) * parsedPct) / 100 : 0;
  const floorBalance = validPreview ? activeBalanceNumber - thresholdBudget : 0;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('Enter an account name.');
      return;
    }
    if (trackStartingTotal && !Number.isFinite(parsedStart)) {
      setError('Enter a valid starting total.');
      return;
    }
    if (!trackStartingTotal && !Number.isFinite(parsedCurrent)) {
      setError('Enter a valid current total.');
      return;
    }
    if (!Number.isFinite(parsedPct) || parsedPct < 0 || parsedPct > 100) {
      setError('Threshold percentage must be between 0 and 100.');
      return;
    }
    if (
      parsedGoal !== null &&
      (!Number.isFinite(parsedGoal) || parsedGoal < 0 || parsedGoal > VALIDATION_LIMITS.MAX_AMOUNT)
    ) {
      setError('Goal target must be 0 or higher.');
      return;
    }

    setSaving(true);
    try {
      const cleanGoal = parsedGoal && parsedGoal > 0 ? parsedGoal : null;
      if (editingAccount) {
        await onUpdate(editingAccount.id, {
          name: name.trim(),
          institution: institution.trim(),
          type,
          startingBalance: Number.isFinite(parsedStart)
            ? parsedStart
            : editingAccount.startingBalance,
          trackStartingTotal,
          ...(trackStartingTotal
            ? {}
            : {
                currentBalance: parsedCurrent,
                previousCurrentBalance: editingAccount.currentBalance,
                adjustmentAffectsBudget,
              }),
          thresholdPercent: parsedPct,
          thresholdMode,
          goalTarget: cleanGoal,
          color,
          includeInTotal,
          resetCurrentToStarting: trackStartingTotal ? resetCurrentToStarting : false,
        });
      } else {
        await onCreate({
          name: name.trim(),
          institution: institution.trim(),
          type,
          startingBalance: activeBalanceNumber,
          trackStartingTotal,
          thresholdPercent: parsedPct,
          thresholdMode,
          goalTarget: cleanGoal,
          color,
          includeInTotal,
        });
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save account.');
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
      aria-labelledby="account-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={sheetRef}
        className="ll-sheet w-full sm:max-w-md bg-white border border-slate-200 rounded-t-2xl sm:rounded-2xl overflow-hidden max-h-[88dvh] flex flex-col shadow-xl"
      >
        <div
          className="sm:hidden w-10 h-1 bg-slate-300 rounded-full mx-auto mt-2 shrink-0"
          aria-hidden="true"
        />
        <div className="px-4 py-2.5 border-b border-slate-100 shrink-0 flex items-center justify-between gap-2">
          <h2 id="account-modal-title" className="text-sm font-semibold text-slate-900">
            {editingAccount ? 'Edit Account' : 'Add Bank Account'}
          </h2>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3 overflow-y-auto">
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Account name
              </label>
              <input
                type="text"
                required
                maxLength={VALIDATION_LIMITS.NAME_MAX}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Everyday Checking"
                className="w-full px-2.5 h-8.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF5500]/20 focus:border-[#FF5500]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Bank / institution
              </label>
              <input
                type="text"
                maxLength={VALIDATION_LIMITS.INSTITUTION_MAX}
                value={institution}
                onChange={(e) => setInstitution(e.target.value)}
                placeholder="Chase, Ally..."
                className="w-full px-2.5 h-8.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF5500]/20 focus:border-[#FF5500]"
              />
            </div>
          </div>

          {/* Segmented mode switcher: Starting total vs Current total only */}
          <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-slate-700">Balance tracking</span>
              <button
                type="button"
                onClick={() => setTrackStartingTotal((prev) => !prev)}
                aria-pressed={trackStartingTotal}
                className={`px-2.5 h-6.5 rounded-full text-[11px] font-semibold transition-colors cursor-pointer ${
                  trackStartingTotal
                    ? 'bg-[#FF5500] text-white'
                    : 'bg-slate-200 text-slate-700 hover:bg-slate-300/80'
                }`}
              >
                {trackStartingTotal ? 'Starting total: On' : 'Starting total: Off'}
              </button>
            </div>
            <p className="text-[10px] text-slate-500 leading-snug">
              {trackStartingTotal
                ? 'Tracks gain/drop progress relative to your starting total.'
                : editingAccount
                  ? 'Edit your current total directly — changes automatically log to Activity.'
                  : 'Tracks your live balance without measuring variance from a starting baseline.'}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Type
              </label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as AccountType)}
                className="w-full px-2 h-8.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF5500]/20 focus:border-[#FF5500]"
              >
                {ACCOUNT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {ACCOUNT_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>

            {trackStartingTotal ? (
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Starting total
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={startingBalance}
                  onChange={(e) => setStartingBalance(e.target.value)}
                  className="w-full px-2.5 h-8.5 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF5500]/20 focus:border-[#FF5500]"
                />
              </div>
            ) : (
              <div>
                <label className="block text-[11px] font-medium text-[#C2410C] mb-1">
                  Current total
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={currentBalance}
                  onChange={(e) => setCurrentBalance(e.target.value)}
                  className="w-full px-2.5 h-8.5 text-xs font-mono font-semibold tabular-nums bg-white border border-[#FFD0B8] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF5500]/20 focus:border-[#FF5500]"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="account-goal-target"
                className="flex items-center gap-1 text-[11px] font-medium text-[#C2410C] mb-1"
              >
                <Target className="w-3 h-3 shrink-0" />
                Goal target
              </label>
              <input
                id="account-goal-target"
                type="number"
                min="0"
                step="0.01"
                placeholder="Optional"
                value={goalTarget}
                onChange={(e) => setGoalTarget(e.target.value)}
                className="w-full px-2.5 h-8.5 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF5500]/20 focus:border-[#FF5500]"
              />
            </div>
          </div>

          <div className="pt-2.5 border-t border-slate-100 space-y-2.5">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Allowed loss / spend (%)
                </label>
                <div className="relative">
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    required
                    value={thresholdPercent}
                    onChange={(e) => setThresholdPercent(e.target.value)}
                    className="w-full px-2.5 h-8.5 pr-6 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF5500]/20 focus:border-[#FF5500]"
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">
                    %
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Track threshold by
                </label>
                <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg h-8.5">
                  {(['loss', 'spend'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setThresholdMode(mode)}
                      className={`flex-1 h-7.5 px-2 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        thresholdMode === mode
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {mode === 'loss' ? 'Net drop' : 'Spend'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {validPreview && (trackStartingTotal || thresholdMode === 'spend') && (
              <div className="bg-slate-50 border border-slate-200/80 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div>
                  <span className="text-slate-500">{THRESHOLD_MODE_LABELS[thresholdMode]}: </span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {formatMoney(thresholdBudget, currency)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Floor: </span>
                  <span className="font-mono font-semibold text-red-700 tabular-nums">
                    {formatMoney(floorBalance, currency)}
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 pt-0.5">
            <span className="text-[11px] font-medium text-slate-600">Color</span>
            <div className="flex items-center gap-2 flex-wrap">
              {ACCOUNT_PALETTE.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setColor(hex)}
                  aria-label={`Select color ${hex}`}
                  className={`w-5 h-5 rounded-full transition-transform cursor-pointer ${
                    color === hex ? 'ring-2 ring-offset-2 ring-[#FF5500] scale-110' : 'opacity-80 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          </div>

          <div className="space-y-1.5 pt-0.5">
            <label className="flex items-center gap-2.5 min-h-[32px] text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={includeInTotal}
                onChange={(e) => setIncludeInTotal(e.target.checked)}
                className="w-3.5 h-3.5 rounded border-slate-300 accent-[#FF5500] focus:ring-[#FF5500]"
              />
              <span>Include in combined total and analytics</span>
            </label>

            {editingAccount && trackStartingTotal && (
              <label className="flex items-center gap-2.5 min-h-[32px] text-[11px] text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={resetCurrentToStarting}
                  onChange={(e) => setResetCurrentToStarting(e.target.checked)}
                  className="w-3.5 h-3.5 rounded border-slate-300 accent-[#FF5500] focus:ring-[#FF5500]"
                />
                <span>Reset current balance to match starting total</span>
              </label>
            )}
          </div>

          {error && <p className="text-xs text-red-700 font-medium">{error}</p>}

          <div className="flex items-center justify-end gap-2 pt-2.5 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 h-9 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 h-9 text-xs font-semibold text-white bg-[#FF5500] rounded-lg hover:bg-[#E64D00] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {saving ? 'Saving...' : editingAccount ? 'Save changes' : 'Add account'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

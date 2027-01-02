import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Plus,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { triggerHaptic } from '../lib/haptics';

export type QuickActionKind = 'purchase' | 'income' | 'transfer' | 'balance';

interface QuickActionSheetProps {
  open: boolean;
  accountCount: number;
  onClose: () => void;
  onSelectAction: (kind: QuickActionKind) => void;
  onAddAccount: () => void;
}

export function QuickActionSheet({
  open,
  accountCount,
  onClose,
  onSelectAction,
  onAddAccount,
}: QuickActionSheetProps) {
  if (!open) return null;

  const canTransfer = accountCount >= 2;

  const actions: Array<{
    kind: QuickActionKind;
    title: string;
    subtitle: string;
    Icon: typeof ArrowUpRight;
    accentClass: string;
    disabled?: boolean;
  }> = [
    {
      kind: 'purchase',
      title: 'Purchase',
      subtitle: 'Log spending against your margin',
      Icon: ArrowUpRight,
      accentClass: 'bg-[var(--ll-accent-soft)] text-[var(--ll-accent-text)]',
    },
    {
      kind: 'income',
      title: 'Income',
      subtitle: 'Record salary, inflow, or refund',
      Icon: ArrowDownLeft,
      accentClass: 'bg-[var(--ll-positive-soft)] text-[var(--ll-positive)]',
    },
    {
      kind: 'transfer',
      title: 'Transfer',
      subtitle: canTransfer ? 'Move funds between your accounts' : 'Add a second account to transfer',
      Icon: ArrowLeftRight,
      accentClass: 'bg-[var(--ll-surface-alt)] text-[var(--ll-text)]',
      disabled: !canTransfer,
    },
    {
      kind: 'balance',
      title: 'Adjust balance',
      subtitle: 'Reconcile an exact current balance',
      Icon: SlidersHorizontal,
      accentClass: 'bg-[var(--ll-surface-alt)] text-[var(--ll-text-secondary)]',
    },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-action-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="ll-backdrop fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 sm:p-4"
    >
      <div className="ll-sheet w-full sm:max-w-[400px] rounded-t-[30px] sm:rounded-[30px] border border-[var(--ll-border)] bg-[var(--ll-surface)] shadow-2xl overflow-hidden pb-[max(18px,env(safe-area-inset-bottom))] sm:pb-5">
        <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
          <span className="w-10 h-1 rounded-full bg-[var(--ll-border)]" />
        </div>

        <div className="px-6 pt-4 pb-3 flex items-center justify-between gap-3">
          <div>
            <h2
              id="quick-action-title"
              className="font-editorial text-[24px] font-medium tracking-[-0.02em] text-[var(--ll-text)] leading-tight"
            >
              Quick action
            </h2>
            <p className="text-[12.5px] text-[var(--ll-text-muted)]">
              Record a change to your accounts
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick actions"
            className="ll-press w-9 h-9 rounded-full inline-flex items-center justify-center text-[var(--ll-text-muted)] hover:bg-[var(--ll-surface-alt)] cursor-pointer"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </div>

        {accountCount === 0 ? (
          <div className="px-6 pt-2 pb-4 space-y-4">
            <p className="text-[14px] text-[var(--ll-text-secondary)]">
              Create your first account before recording transactions.
            </p>
            <button
              type="button"
              onClick={() => {
                triggerHaptic(6);
                onClose();
                onAddAccount();
              }}
              className="ll-press margin-btn-lime w-full h-12 rounded-full text-[14.5px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Plus className="w-4.5 h-4.5" />
              Add first account
            </button>
          </div>
        ) : (
          <div className="px-4 pt-1 space-y-1">
            {actions.map(({ kind, title, subtitle, Icon, accentClass, disabled }) => (
              <button
                key={kind}
                type="button"
                disabled={disabled}
                onClick={() => {
                  triggerHaptic(7);
                  onClose();
                  onSelectAction(kind);
                }}
                className="ll-press w-full px-3.5 py-3.5 rounded-2xl flex items-center gap-3.5 text-left hover:bg-[var(--ll-surface-alt)] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors"
              >
                <span
                  className={`w-11 h-11 rounded-2xl inline-flex items-center justify-center shrink-0 ${accentClass}`}
                  aria-hidden="true"
                >
                  <Icon className="w-5 h-5" strokeWidth={2} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-semibold text-[var(--ll-text)] leading-tight">
                    {title}
                  </p>
                  <p className="text-[12.5px] text-[var(--ll-text-muted)] mt-0.5 truncate">
                    {subtitle}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

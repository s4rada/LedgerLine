import { memo, useMemo } from 'react';
import { Plus } from 'lucide-react';
import type { Account, CurrencyCode, LedgerEntry } from '../types/budget';
import { computeAccountMetrics, formatMoney, isAccountIncluded } from '../lib/format';
import { StackedCardDeck, type DeckCardItem } from './StackedCardDeck';

interface AccountsDeckViewProps {
  accounts: Account[];
  entries: LedgerEntry[];
  currency: CurrencyCode;
  hideTotal?: boolean;
  onSelectAccountDetail: (accountId: string) => void;
  onAddAccount: () => void;
}

export const AccountsDeckView = memo(function AccountsDeckView({
  accounts,
  entries,
  currency,
  hideTotal = false,
  onSelectAccountDetail,
  onAddAccount,
}: AccountsDeckViewProps) {
  const { deckItems, includedTotal, includedCount, excludedCount } = useMemo(() => {
    const entriesByAccount = new Map<string, LedgerEntry[]>();
    for (const e of entries) {
      const list = entriesByAccount.get(e.accountId);
      if (list) list.push(e);
      else entriesByAccount.set(e.accountId, [e]);
    }

    let incTotal = 0;
    let incCount = 0;
    let excCount = 0;

    const items: DeckCardItem[] = accounts.map((account) => {
      const accEntries = entriesByAccount.get(account.id) ?? [];
      const metrics = computeAccountMetrics(account, accEntries);
      if (isAccountIncluded(account)) {
        incTotal += account.currentBalance;
        incCount += 1;
      } else {
        excCount += 1;
      }
      return { account, metrics };
    });

    return {
      deckItems: items,
      includedTotal: incTotal,
      includedCount: incCount,
      excludedCount: excCount,
    };
  }, [accounts, entries]);

  return (
    <div className="ll-view max-w-4xl mx-auto px-5 sm:px-8 pt-6 sm:pt-10 pb-8 min-h-[calc(100dvh-165px)] lg:min-h-[calc(100dvh-48px)] flex flex-col justify-between gap-8">
      {/* Compact Editorial Top Overview */}
      <header className="space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[var(--ll-text-muted)]">
              Accounts
            </p>
            <h1 className="margin-headline text-[34px] sm:text-[42px] font-medium leading-[1.03] text-[var(--ll-text)]">
              Your accounts.
            </h1>
          </div>

          <button
            type="button"
            onClick={onAddAccount}
            className="ll-press margin-btn-lime inline-flex items-center gap-1.5 px-4.5 h-10 rounded-full text-[13px] font-bold cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Add</span>
          </button>
        </div>

        <div className="pt-4 border-t border-[var(--ll-border-soft)] flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
          <div>
            <p className="text-[11.5px] text-[var(--ll-text-muted)]">Total included</p>
            <p
              className={`margin-num text-[44px] sm:text-[56px] font-medium leading-[0.95] tracking-[-0.03em] tabular-nums mt-1 ${
                !hideTotal && includedTotal < 0 ? 'text-[var(--ll-negative)]' : 'text-[var(--ll-text)]'
              }`}
            >
              {hideTotal ? '••••••' : formatMoney(includedTotal, currency)}
            </p>
          </div>

          <p className="text-[12.5px] font-mono tabular-nums text-[var(--ll-text-muted)]">
            {accounts.length} {accounts.length === 1 ? 'card' : 'cards'}
            {excludedCount > 0 ? ` · ${includedCount} included · ${excludedCount} off` : ''}
          </p>
        </div>
      </header>

      {/* Stacked ISO/IEC 7810 ID-1 Card Deck */}
      {accounts.length === 0 ? (
        <section className="my-auto py-12 border-t border-b border-[var(--ll-border-soft)] text-center space-y-4">
          <h2 className="font-editorial text-[26px] font-medium text-[var(--ll-text)]">
            Your wallet is empty.
          </h2>
          <p className="text-[14.5px] text-[var(--ll-text-muted)] max-w-sm mx-auto">
            Add your bank accounts, digital wallets, or credit cards to see them styled as an
            interactive card deck.
          </p>
          <button
            type="button"
            onClick={onAddAccount}
            className="ll-press margin-btn-lime inline-flex items-center gap-2 px-5 h-11 rounded-full text-[14px] font-bold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add first account
          </button>
        </section>
      ) : (
        <section aria-label="Stacked account card deck" className="w-full pb-2 sm:pb-6">
          <StackedCardDeck
            items={deckItems}
            currency={currency}
            hideTotal={hideTotal}
            onSelectCard={onSelectAccountDetail}
          />
        </section>
      )}
    </div>
  );
});

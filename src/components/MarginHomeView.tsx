import { memo, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  Bell,
  Calendar,
  CheckCircle2,
  Eye,
  EyeOff,
  Plus,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react';
import heroArtwork from '../assets/images/margin_lime_hero_1798908492542.jpg';
import type {
  Account,
  BudgetProgress,
  CurrencyCode,
  LedgerEntry,
  TimeBudget,
} from '../types/budget';
import {
  computeAccountMetrics,
  formatDateRangeShort,
  formatMoney,
  formatPercent,
  formatShortDate,
  isAccountIncluded,
  roundMoney,
  todayIsoDate,
} from '../lib/format';
import {
  addDaysIso,
  computeBudgetPace,
  detectRecurringExpenses,
  isTransferEntry,
} from '../lib/financeInsights';
import { resolveBankCardTheme } from '../lib/bankCardThemes';
import { MarginLogo } from './MarginLogo';
import { ThresholdInstrument } from './ThresholdInstrument';

interface MarginHomeSummary {
  totalCurrent: number;
  totalStarting: number;
  totalDelta: number;
  totalDeltaPct: number;
  totalThresholdBudget: number;
  totalUsedAgainstThreshold: number;
  totalThresholdPct: number;
  totalSafeRemaining: number;
}

interface MarginHomeBudgetSummary {
  id: string;
  name: string;
  amount: number;
  spent: number;
  remaining: number;
  pctUsed: number;
  startDate: string;
  endDate: string;
  stateLabel: string;
}

interface MarginHomeViewProps {
  firstName: string | null;
  userInitials: string;
  currency: CurrencyCode;
  summary: MarginHomeSummary;
  includedCount: number;
  totalCount: number;
  selectedAccount: Account | null;
  activeBudget: TimeBudget | null;
  activeBudgetProgress: BudgetProgress | null;
  coverActiveBudget: MarginHomeBudgetSummary | null;
  entries: LedgerEntry[];
  accounts: Account[];
  hideTotal: boolean;
  onToggleHideTotal: () => void;
  onClearScope: () => void;
  homeMode: 'split' | 'expanded';
  onToggleHomeMode: () => void;
  onOpenSettings: () => void;
  onOpenCalendar: () => void;
  onSelectDate: (isoDate: string) => void;
  onOpenQuickAction: () => void;
  onOpenActivity: () => void;
  onOpenBudgets: () => void;
  onOpenAccounts: () => void;
  onOpenAccountDetail: (accountId: string) => void;
  onOpenInsights: () => void;
  onAddAccount: () => void;
  onAddBudget: () => void;
  onEditEntry: (entry: LedgerEntry) => void;
  onSeedSample: () => Promise<void>;
  seeding: boolean;
}

interface HomeAlertItem {
  id: string;
  level: 'critical' | 'warning' | 'info';
  title: string;
  detail: string;
  action?: () => void;
  actionLabel?: string;
}

function BudgetRadialRing({
  pctUsed,
  overBudget,
  hideValues,
}: {
  pctUsed: number;
  overBudget: boolean;
  hideValues: boolean;
}) {
  const clamped = Math.max(0, Math.min(100, pctUsed));
  const r = 41;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - clamped / 100);
  const stroke = overBudget ? '#D94D43' : clamped >= 85 ? '#C48A0D' : '#1C7C4E';

  return (
    <div className="relative w-[104px] h-[104px] shrink-0 flex items-center justify-center">
      <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90" aria-hidden="true">
        <circle cx="50" cy="50" r={r} fill="none" stroke="currentColor" strokeOpacity="0.14" strokeWidth="8" />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke={stroke}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={hideValues ? c : offset}
          className="transition-[stroke-dashoffset] duration-500 ease-out"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="font-mono text-[17px] font-bold tabular-nums leading-none">
          {hideValues ? '••%' : `${Math.round(pctUsed)}%`}
        </span>
        <span className="text-[10px] uppercase tracking-[0.06em] opacity-65 mt-1 leading-none">
          {overBudget ? 'over' : 'used'}
        </span>
      </div>
    </div>
  );
}

export const MarginHomeView = memo(function MarginHomeView({
  firstName,
  userInitials,
  currency,
  summary,
  includedCount,
  totalCount,
  selectedAccount,
  activeBudget,
  activeBudgetProgress,
  coverActiveBudget,
  entries,
  accounts,
  hideTotal,
  onToggleHideTotal,
  onClearScope,
  homeMode,
  onOpenSettings,
  onOpenCalendar,
  onSelectDate,
  onOpenQuickAction,
  onOpenActivity,
  onOpenBudgets,
  onOpenAccounts,
  onOpenAccountDetail,
  onOpenInsights,
  onAddAccount,
  onAddBudget,
  onEditEntry,
  onSeedSample,
  seeding,
}: MarginHomeViewProps) {
  const [scrolled, setScrolled] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const isExpanded = homeMode === 'expanded';
  const todayIso = todayIsoDate();

  // Lightweight scroll listener to compact the hero bar subtly when scrolling down
  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 56);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const accountNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const acc of accounts) map.set(acc.id, acc.name);
    return map;
  }, [accounts]);

  const scopedAccountIds = useMemo(() => {
    if (selectedAccount) return new Set([selectedAccount.id]);
    return new Set(accounts.filter(isAccountIncluded).map((a) => a.id));
  }, [accounts, selectedAccount]);

  const recentEntries = useMemo(() => {
    const filtered = selectedAccount
      ? entries.filter((e) => e.accountId === selectedAccount.id)
      : entries;
    return filtered.slice(0, 3);
  }, [entries, selectedAccount]);

  // Real live financial notifications derived strictly from user data
  const alerts = useMemo<HomeAlertItem[]>(() => {
    const list: HomeAlertItem[] = [];
    const entriesByAcc = new Map<string, LedgerEntry[]>();
    for (const e of entries) {
      const bucket = entriesByAcc.get(e.accountId);
      if (bucket) bucket.push(e);
      else entriesByAcc.set(e.accountId, [e]);
    }

    for (const acc of accounts) {
      const m = computeAccountMetrics(acc, entriesByAcc.get(acc.id) ?? []);
      if (m.status === 'exceeded') {
        list.push({
          id: `acc-exceeded-${acc.id}`,
          level: 'critical',
          title: `${acc.name} exceeded limit`,
          detail: `${formatMoney(Math.abs(m.remainingBuffer), currency)} past your threshold`,
          action: () => onOpenAccountDetail(acc.id),
          actionLabel: 'Inspect',
        });
      } else if (m.status === 'warning') {
        list.push({
          id: `acc-warn-${acc.id}`,
          level: 'warning',
          title: `${acc.name} nearing limit`,
          detail: `${Math.round(m.usedPercentOfThreshold)}% used · ${formatMoney(m.remainingBuffer, currency)} left`,
          action: () => onOpenAccountDetail(acc.id),
          actionLabel: 'Inspect',
        });
      }
    }

    if (activeBudget && activeBudgetProgress) {
      if (activeBudgetProgress.remaining < -0.004) {
        list.push({
          id: `budget-over-${activeBudget.id}`,
          level: 'critical',
          title: `${activeBudget.name} over budget`,
          detail: `${formatMoney(Math.abs(activeBudgetProgress.remaining), currency)} above your target`,
          action: onOpenBudgets,
          actionLabel: 'Budgets',
        });
      } else if (activeBudgetProgress.pctUsed >= 85) {
        list.push({
          id: `budget-warn-${activeBudget.id}`,
          level: 'warning',
          title: `${activeBudget.name} almost used`,
          detail: `${Math.round(activeBudgetProgress.pctUsed)}% spent · ${activeBudgetProgress.daysLeft}d remaining`,
          action: onOpenBudgets,
          actionLabel: 'Budgets',
        });
      }
    }

    const dueSoon = detectRecurringExpenses(entries, accounts, 'all', todayIso).filter(
      (r) => r.isDueSoon,
    );
    for (const item of dueSoon.slice(0, 3)) {
      list.push({
        id: `rec-${item.key}`,
        level: 'info',
        title: `Upcoming: ${item.label}`,
        detail: `~${formatMoney(item.avgAmount, currency)} expected ${formatShortDate(item.nextExpectedDate)}`,
        action: onOpenInsights,
        actionLabel: 'Insights',
      });
    }

    return list;
  }, [accounts, entries, activeBudget, activeBudgetProgress, currency, todayIso, onOpenAccountDetail, onOpenBudgets, onOpenInsights]);

  const weeklyActivity = useMemo(() => {
    const map = new Map<string, { spent: number; income: number }>();
    for (const e of entries) {
      if (!scopedAccountIds.has(e.accountId) || isTransferEntry(e)) continue;
      const cur = map.get(e.entryDate) ?? { spent: 0, income: 0 };
      if (e.kind === 'purchase') cur.spent = roundMoney(cur.spent + Math.abs(e.amount));
      else if (e.kind === 'income') cur.income = roundMoney(cur.income + Math.max(0, e.amount));
      map.set(e.entryDate, cur);
    }

    const days: Array<{
      iso: string;
      weekday: string;
      dayNum: string;
      spent: number;
      income: number;
      isToday: boolean;
    }> = [];

    let maxVal = 0;
    let totalSpent = 0;
    let totalIncome = 0;

    for (let i = 6; i >= 0; i -= 1) {
      const iso = addDaysIso(todayIso, -i);
      const [y, m, d] = iso.split('-').map(Number);
      const dt = new Date(y, (m || 1) - 1, d || 1);
      const stats = map.get(iso) ?? { spent: 0, income: 0 };
      if (stats.spent > maxVal) maxVal = stats.spent;
      if (stats.income > maxVal) maxVal = stats.income;
      totalSpent = roundMoney(totalSpent + stats.spent);
      totalIncome = roundMoney(totalIncome + stats.income);
      days.push({
        iso,
        weekday: dt.toLocaleDateString('en-US', { weekday: 'short' }).slice(0, 2),
        dayNum: String(d),
        spent: stats.spent,
        income: stats.income,
        isToday: iso === todayIso,
      });
    }

    return { days, maxVal: Math.max(maxVal, 1), totalSpent, totalIncome };
  }, [entries, scopedAccountIds, todayIso]);

  const budgetPace = useMemo(
    () =>
      activeBudget && activeBudgetProgress
        ? computeBudgetPace(activeBudget, activeBudgetProgress)
        : null,
    [activeBudget, activeBudgetProgress],
  );

  const greetingHour = new Date().getHours();
  const greetingPrefix =
    greetingHour < 12 ? 'Good morning' : greetingHour < 18 ? 'Good afternoon' : 'Good evening';

  const displayBudget = coverActiveBudget;
  const pctUsed = displayBudget?.pctUsed ?? 0;
  const isOverBudget = displayBudget ? displayBudget.remaining < 0 : false;
  const todayLabel = new Date().toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

  const isPositiveDelta = summary.totalDelta > 0.004;
  const isNegativeDelta = summary.totalDelta < -0.004;
  const includedAccountsList = useMemo(() => accounts.filter(isAccountIncluded).slice(0, 6), [accounts]);

  return (
    <div className="ll-view w-full pb-12">
      {/* Compact Sticky Scroll Header (appears smoothly once scrolled past hero top) */}
      <div
        className={`lg:hidden fixed top-0 inset-x-0 z-30 transition-opacity duration-200 pointer-events-none ${
          scrolled ? 'opacity-100 pointer-events-auto' : 'opacity-0'
        }`}
      >
        <div className="margin-header-glass border-b border-[var(--ll-border-soft)] pt-[env(safe-area-inset-top)]">
          <div className="h-[52px] px-5 flex items-center justify-between gap-3">
            <MarginLogo className="text-[15px] text-[var(--ll-text)]" />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onOpenCalendar}
                aria-label="Open calendar"
                className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[var(--ll-text-secondary)] cursor-pointer"
              >
                <Calendar className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setAlertsOpen(true)}
                aria-label="Notifications"
                className="relative w-8 h-8 rounded-full inline-flex items-center justify-center text-[var(--ll-text-secondary)] cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {alerts.length > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#C8F169]" />
                )}
              </button>
              <button
                type="button"
                onClick={onOpenSettings}
                aria-label="Open profile and settings"
                className="w-8 h-8 rounded-full bg-[#C8F169] text-[#10120F] font-editorial text-[12px] font-bold inline-flex items-center justify-center cursor-pointer"
              >
                {userInitials}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* FULL-BLEED OBSIDIAN & LIME SCULPTURAL HERO */}
      <section
        aria-label="MARGIN hero"
        className={`relative w-full overflow-hidden bg-[#10120F] text-[#F5F5EF] flex flex-col justify-between transition-[min-height] duration-300 ${
          isExpanded
            ? 'min-h-[168px]'
            : 'min-h-[38dvh] sm:min-h-[42dvh] max-h-[410px]'
        }`}
      >
        <img
          src={heroArtwork}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 w-full h-full object-cover object-center select-none opacity-95"
        />

        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(16,18,15,0.52) 0%, rgba(16,18,15,0.12) 45%, rgba(16,18,15,0.62) 78%, var(--ll-bg) 100%)',
          }}
        />

        {/* Integrated Floating Hero Controls: Wordmark, Notifications, Calendar, Privacy, Profile */}
        <div className="relative z-10 w-full max-w-5xl mx-auto px-5 sm:px-8 pt-[max(16px,env(safe-area-inset-top))] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <MarginLogo className="text-[15.5px] sm:text-[16.5px] text-[#F5F5EF] lg:hidden" />
            <span className="hidden lg:inline-flex items-center gap-2 text-[11.5px] font-mono uppercase tracking-[0.08em] text-[#F5F5EF]/75">
              <span className="w-1.5 h-1.5 rounded-full bg-[#C8F169]" aria-hidden="true" />
              {todayLabel}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setAlertsOpen(true)}
              aria-label={`Notifications${alerts.length > 0 ? ` (${alerts.length})` : ''}`}
              className="ll-press relative w-9 h-9 rounded-full bg-[#10120F]/55 border border-white/15 backdrop-blur-md text-[#F5F5EF] hover:bg-[#1D211B] inline-flex items-center justify-center cursor-pointer"
            >
              <Bell className="w-[16.5px] h-[16.5px]" strokeWidth={1.85} />
              {alerts.length > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#C8F169] text-[#10120F] font-mono text-[9.5px] font-bold inline-flex items-center justify-center">
                  {alerts.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onOpenCalendar}
              aria-label="Open calendar"
              className="ll-press w-9 h-9 rounded-full bg-[#10120F]/55 border border-white/15 backdrop-blur-md text-[#F5F5EF] hover:bg-[#1D211B] inline-flex items-center justify-center cursor-pointer"
            >
              <Calendar className="w-[16.5px] h-[16.5px]" strokeWidth={1.85} />
            </button>

            <button
              type="button"
              onClick={onToggleHideTotal}
              aria-label={hideTotal ? 'Show amounts' : 'Hide amounts'}
              aria-pressed={hideTotal}
              className="ll-press w-9 h-9 rounded-full bg-[#10120F]/55 border border-white/15 backdrop-blur-md text-[#F5F5EF] hover:bg-[#1D211B] inline-flex items-center justify-center cursor-pointer"
            >
              {hideTotal ? (
                <EyeOff className="w-[16.5px] h-[16.5px]" strokeWidth={1.85} />
              ) : (
                <Eye className="w-[16.5px] h-[16.5px]" strokeWidth={1.85} />
              )}
            </button>

            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Open profile and settings"
              className="lg:hidden ll-press w-9 h-9 rounded-full bg-[#C8F169] text-[#10120F] font-editorial text-[13px] font-bold inline-flex items-center justify-center cursor-pointer shadow-md"
            >
              {userInitials}
            </button>
          </div>
        </div>

        {/* Hero Lower Copy — Integrated Financial Greeting */}
        <div className="relative z-10 w-full max-w-5xl mx-auto px-5 sm:px-8 pb-6 sm:pb-8 pt-10 flex items-end justify-between gap-4">
          <div className="space-y-1">
            <p className="text-[12px] font-medium text-[#CFD3C7] tracking-[0.02em]">
              {greetingPrefix}
              {firstName ? `, ${firstName}` : ''}
              <span className="lg:hidden"> · {todayLabel}</span>
            </p>
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#C8F169]">
              {selectedAccount ? `${selectedAccount.name} scope` : 'Available balance'}
            </p>
          </div>
          {selectedAccount && (
            <button
              type="button"
              onClick={onClearScope}
              className="ll-press inline-flex items-center gap-1.5 px-3 h-7 rounded-full bg-[#1D211B]/80 border border-white/20 text-[11.5px] font-medium text-[#F5F5EF] cursor-pointer shrink-0"
            >
              <span className="truncate max-w-[110px]">{selectedAccount.name}</span>
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </section>

      {/* Main Content Flow */}
      <div className="max-w-5xl mx-auto px-5 sm:px-8 space-y-6 sm:space-y-8 -mt-2 relative z-10">
        {/* 1. Primary Financial Overview — Oversized Balance Display */}
        <section aria-label="Financial overview" className="space-y-5 pb-2">
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
            <p
              className={`margin-num font-medium leading-[0.92] tracking-[-0.04em] tabular-nums text-[48px] sm:text-[68px] lg:text-[78px] ${
                !hideTotal && summary.totalCurrent < 0
                  ? 'text-[var(--ll-negative)]'
                  : 'text-[var(--ll-text)]'
              }`}
            >
              {hideTotal ? '••••••' : formatMoney(summary.totalCurrent, currency)}
            </p>

            {/* Bold Lime / Semantic Delta Pill */}
            <div
              className={`inline-flex items-center gap-2 px-3.5 h-8 rounded-full font-mono text-[12.5px] font-semibold tabular-nums ${
                hideTotal
                  ? 'bg-[var(--ll-surface-alt)] text-[var(--ll-text-muted)]'
                  : isPositiveDelta
                    ? 'bg-[#C8F169] text-[#10120F]'
                    : isNegativeDelta
                      ? 'bg-[var(--ll-negative-soft)] text-[var(--ll-negative)]'
                      : 'bg-[var(--ll-surface-alt)] text-[var(--ll-text-secondary)]'
              }`}
            >
              <span>
                {hideTotal
                  ? '••••'
                  : formatMoney(summary.totalDelta, currency, { signed: true })}
              </span>
              <span className="opacity-55">·</span>
              <span>{hideTotal ? '••%' : formatPercent(summary.totalDeltaPct, true)}</span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4 pt-4 border-t border-[var(--ll-border-soft)]">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--ll-text-faint)]">
                Starting
              </p>
              <p className="font-mono text-[14px] sm:text-[15.5px] font-medium tabular-nums text-[var(--ll-text)] mt-1">
                {hideTotal ? '••••' : formatMoney(summary.totalStarting, currency)}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--ll-text-faint)]">
                Included
              </p>
              <p className="font-mono text-[14px] sm:text-[15.5px] font-medium tabular-nums text-[var(--ll-text)] mt-1">
                {includedCount} of {totalCount}
              </p>
            </div>
            <div className="text-right">
              <button
                type="button"
                onClick={onOpenAccounts}
                className="ll-press inline-flex items-center gap-1.5 px-3.5 h-8 rounded-full border border-[var(--ll-border)] bg-[var(--ll-surface)] text-[12.5px] font-semibold text-[var(--ll-text)] hover:border-[var(--ll-accent)] cursor-pointer mt-1"
              >
                <span>Cards</span>
                <ArrowRight className="w-3.5 h-3.5 text-[var(--ll-accent-text)]" />
              </button>
            </div>
          </div>
        </section>

        {/* Empty State */}
        {accounts.length === 0 ? (
          <section className="rounded-[28px] bg-[var(--ll-surface)] border border-[var(--ll-border-soft)] p-6 sm:p-8 space-y-5">
            <h2 className="font-editorial text-[28px] sm:text-[34px] font-medium leading-[1.08] tracking-[-0.025em] text-[var(--ll-text)]">
              Add your first account to activate your margin.
            </h2>
            <p className="text-[14.5px] text-[var(--ll-text-muted)] max-w-md leading-relaxed">
              Track your real available balance, spending thresholds, budgets, and physical card
              deck in one focused space.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onAddAccount}
                className="ll-press margin-btn-lime inline-flex items-center gap-2 px-5 h-11 rounded-full text-[14px] font-bold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Add account
              </button>
              <button
                type="button"
                onClick={() => void onSeedSample()}
                disabled={seeding}
                className="ll-press inline-flex items-center px-5 h-11 rounded-full border border-[var(--ll-border)] bg-[var(--ll-surface-alt)] text-[var(--ll-text)] text-[14px] font-medium hover:bg-[var(--ll-elevated)] cursor-pointer disabled:opacity-60"
              >
                {seeding ? 'Loading sample...' : 'Try sample data'}
              </button>
            </div>
          </section>
        ) : (
          <>
            {/* 2. Signature Segmented Threshold Instrument */}
            <section aria-label="Margin status">
              <ThresholdInstrument
                label="Margin status"
                modeLabel={selectedAccount ? selectedAccount.name : `${includedCount} accounts`}
                usedAmount={summary.totalUsedAgainstThreshold}
                thresholdBudget={summary.totalThresholdBudget}
                usedPercent={summary.totalThresholdPct}
                remainingBuffer={summary.totalSafeRemaining}
                currency={currency}
                hideValues={hideTotal}
              />
            </section>

            {/* 3. Sculptural Contrast Budget Module (Alabaster #F1F2E9 inside Dark!) */}
            <section aria-label="Active budget">
              {displayBudget ? (
                <div className="margin-contrast-panel rounded-[28px] p-5 sm:p-7 space-y-5 shadow-[0_22px_50px_-24px_rgba(0,0,0,0.55)]">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.1em] opacity-60">
                        Active budget
                      </p>
                      <h2 className="font-editorial text-[22px] sm:text-[26px] font-medium leading-tight truncate">
                        {displayBudget.name}
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={onOpenBudgets}
                      className="ll-press inline-flex items-center gap-1 px-3.5 h-8 rounded-full bg-black/8 hover:bg-black/14 text-[12px] font-semibold cursor-pointer shrink-0"
                    >
                      <span>All budgets</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center gap-5 sm:gap-6">
                    <BudgetRadialRing
                      pctUsed={pctUsed}
                      overBudget={isOverBudget}
                      hideValues={hideTotal}
                    />

                    <div className="min-w-0 flex-1 space-y-1">
                      <p
                        className={`margin-num text-[34px] sm:text-[44px] font-medium leading-[0.98] tabular-nums ${
                          !hideTotal && isOverBudget ? 'text-[#C23B30]' : ''
                        }`}
                      >
                        {hideTotal ? '••••' : formatMoney(Math.abs(displayBudget.remaining), currency)}
                      </p>
                      <p className="text-[13px] opacity-75">
                        {hideTotal
                          ? 'Hidden'
                          : isOverBudget
                            ? `Over your ${formatMoney(displayBudget.amount, currency)} budget`
                            : `left of ${formatMoney(displayBudget.amount, currency)}`}
                      </p>
                      <p className="text-[11.5px] font-mono opacity-60 pt-0.5">
                        {formatDateRangeShort(displayBudget.startDate, displayBudget.endDate)}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2 pt-1">
                    <div className="relative h-[7px] w-full rounded-full bg-black/12 overflow-visible">
                      <div
                        className={`h-full rounded-full transition-[width] duration-500 ease-out ${
                          isOverBudget
                            ? 'bg-[#D94D43]'
                            : pctUsed >= 85
                              ? 'bg-[#C48A0D]'
                              : 'bg-[#1C7C4E]'
                        }`}
                        style={{ width: `${hideTotal ? 0 : Math.min(100, pctUsed)}%` }}
                      />
                      {budgetPace && !hideTotal && (
                        <span
                          aria-hidden="true"
                          title="Expected spending pace today"
                          className="absolute -top-1.5 w-[2.5px] h-[19px] rounded-full bg-current"
                          style={{
                            left: `clamp(0%, ${Math.min(100, Math.max(0, budgetPace.elapsedPct))}%, 100%)`,
                          }}
                        />
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] font-mono tabular-nums">
                      <span className="opacity-70">
                        {activeBudgetProgress
                          ? `${activeBudgetProgress.daysLeft}d remaining`
                          : displayBudget.stateLabel}
                      </span>
                      {budgetPace && !hideTotal && (
                        <span
                          className={`font-sans font-semibold ${
                            budgetPace.status === 'over'
                              ? 'text-[#C23B30]'
                              : budgetPace.status === 'fast'
                                ? 'text-[#9E7512]'
                                : 'text-[#158F58]'
                          }`}
                        >
                          {budgetPace.status === 'over'
                            ? 'Over limit'
                            : budgetPace.status === 'fast'
                              ? 'Ahead of pace'
                              : `Safe ~${formatMoney(budgetPace.dailyAllowance, currency)}/day`}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-[26px] bg-[var(--ll-surface)] border border-[var(--ll-border-soft)] p-5 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--ll-text-faint)]">
                      Budget
                    </p>
                    <p className="text-[14.5px] text-[var(--ll-text-secondary)] mt-0.5">
                      Set a timeframe spending limit to track daily safe pace.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onAddBudget}
                    className="ll-press inline-flex items-center gap-1.5 px-4 h-9 rounded-full bg-[#C8F169] text-[#10120F] text-[13px] font-bold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    New budget
                  </button>
                </div>
              )}
            </section>

            {/* Expanded Home Account Strip */}
            {isExpanded && includedAccountsList.length > 0 && (
              <section aria-label="Accounts overview" className="space-y-3 pt-2">
                <div className="flex items-baseline justify-between gap-3">
                  <h2 className="font-editorial text-[22px] font-medium text-[var(--ll-text)]">
                    Accounts
                  </h2>
                  <button
                    type="button"
                    onClick={onOpenAccounts}
                    className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-[var(--ll-accent-text)] cursor-pointer"
                  >
                    Open deck <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {includedAccountsList.map((acc) => {
                    const t = resolveBankCardTheme(acc.institution, acc.name, acc.color, acc.id);
                    return (
                      <button
                        key={acc.id}
                        type="button"
                        onClick={() => onOpenAccountDetail(acc.id)}
                        className="ll-press rounded-2xl bg-[var(--ll-surface)] border border-[var(--ll-border-soft)] p-3.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:border-[var(--ll-border)]"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-2.5 h-8 rounded-full shrink-0" style={{ background: t.background }} />
                          <div className="min-w-0">
                            <p className="text-[13.5px] font-semibold text-[var(--ll-text)] truncate">{acc.name}</p>
                            <p className="text-[11px] text-[var(--ll-text-muted)] truncate">{acc.institution || acc.type}</p>
                          </div>
                        </div>
                        <p className="font-mono text-[13px] font-medium tabular-nums text-[var(--ll-text)] shrink-0">
                          {hideTotal ? '••••' : formatMoney(acc.currentBalance, currency)}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* 4. Interactive 7-Day Activity (Lime Spent vs Emerald Income) */}
            <section
              aria-label="Weekly activity"
              className="rounded-[26px] bg-[var(--ll-surface)] border border-[var(--ll-border-soft)] p-5 sm:p-6 space-y-5"
            >
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="space-y-1.5">
                  <h2 className="font-editorial text-[22px] sm:text-[24px] font-medium tracking-[-0.02em] text-[var(--ll-text)]">
                    Last 7 days
                  </h2>
                  <div className="flex items-center gap-4 text-[12px] font-mono tabular-nums">
                    <span className="inline-flex items-center gap-1.5 text-[var(--ll-text-secondary)]">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#C8F169]" aria-hidden="true" />
                      {hideTotal ? '••••' : formatMoney(weeklyActivity.totalSpent, currency)} out
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-[var(--ll-positive)]">
                      <span className="w-2.5 h-2.5 rounded-full bg-[var(--ll-positive)]" aria-hidden="true" />
                      {hideTotal ? '••••' : formatMoney(weeklyActivity.totalIncome, currency)} in
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onOpenCalendar}
                  className="ll-press inline-flex items-center gap-1 text-[12.5px] font-semibold text-[var(--ll-text-secondary)] hover:text-[var(--ll-text)] cursor-pointer"
                >
                  <span>Calendar</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-7 gap-1.5 sm:gap-2.5">
                {weeklyActivity.days.map((day) => {
                  const spentH =
                    day.spent > 0 ? Math.max(12, Math.round((day.spent / weeklyActivity.maxVal) * 100)) : 0;
                  const incomeH =
                    day.income > 0 ? Math.max(12, Math.round((day.income / weeklyActivity.maxVal) * 100)) : 0;

                  return (
                    <button
                      key={day.iso}
                      type="button"
                      onClick={() => onSelectDate(day.iso)}
                      aria-label={`${day.iso}: spent ${formatMoney(day.spent, currency)}, income ${formatMoney(day.income, currency)}`}
                      className={`ll-press flex flex-col items-center gap-2 rounded-2xl py-2.5 px-1 cursor-pointer transition-colors ${
                        day.isToday
                          ? 'bg-[var(--ll-surface-alt)] border border-[var(--ll-accent-border)]'
                          : 'hover:bg-[var(--ll-surface-alt)]/70 border border-transparent'
                      }`}
                    >
                      <div className="h-[80px] sm:h-[92px] w-full flex items-end justify-center gap-[4px] px-0.5">
                        <span
                          className="w-[8px] sm:w-[10px] rounded-full bg-[#C8F169] transition-[height] duration-300"
                          style={{
                            height: hideTotal ? '5px' : spentH > 0 ? `${spentH}%` : '5px',
                            opacity: spentH > 0 && !hideTotal ? 1 : 0.14,
                          }}
                          aria-hidden="true"
                        />
                        <span
                          className="w-[8px] sm:w-[10px] rounded-full bg-[var(--ll-positive)] transition-[height] duration-300"
                          style={{
                            height: hideTotal ? '5px' : incomeH > 0 ? `${incomeH}%` : '5px',
                            opacity: incomeH > 0 && !hideTotal ? 1 : 0.14,
                          }}
                          aria-hidden="true"
                        />
                      </div>

                      <div className="flex flex-col items-center leading-tight">
                        <span
                          className={`text-[10.5px] font-semibold ${
                            day.isToday ? 'text-[var(--ll-accent-text)]' : 'text-[var(--ll-text-faint)]'
                          }`}
                        >
                          {day.weekday}
                        </span>
                        <span
                          className={`font-mono text-[12px] tabular-nums mt-0.5 ${
                            day.isToday ? 'font-bold text-[var(--ll-text)]' : 'font-medium text-[var(--ll-text-secondary)]'
                          }`}
                        >
                          {day.dayNum}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 5. Recent Activity — Strictly Latest 3 Transactions */}
            <section aria-label="Recent activity" className="pt-2 space-y-3">
              <div className="flex items-baseline justify-between gap-4 px-1">
                <h2 className="font-editorial text-[22px] sm:text-[24px] font-medium tracking-[-0.02em] text-[var(--ll-text)]">
                  Recent activity
                </h2>
                <button
                  type="button"
                  onClick={onOpenActivity}
                  className="ll-press inline-flex items-center gap-1 text-[12.5px] font-semibold text-[var(--ll-text-secondary)] hover:text-[var(--ll-text)] cursor-pointer"
                >
                  <span>View all</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {recentEntries.length === 0 ? (
                <div className="py-6 px-1 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--ll-border-soft)]">
                  <p className="text-[14px] text-[var(--ll-text-muted)]">No transactions recorded yet.</p>
                  <button
                    type="button"
                    onClick={onOpenQuickAction}
                    className="ll-press inline-flex items-center gap-1.5 px-4 h-9 rounded-full bg-[#C8F169] text-[#10120F] text-[13px] font-bold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Record entry
                  </button>
                </div>
              ) : (
                <div className="border-t border-[var(--ll-border-soft)] divide-y divide-[var(--ll-border-soft)]">
                  {recentEntries.map((entry) => {
                    const transfer = isTransferEntry(entry);
                    const isAdjustment = entry.kind === 'adjustment';
                    const isPositive = entry.amount > 0;
                    const accName = accountNameById.get(entry.accountId) ?? 'Account';
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => onEditEntry(entry)}
                        className="ll-press w-full py-4 px-1 min-h-[64px] flex items-center justify-between gap-4 text-left hover:opacity-80 transition-opacity cursor-pointer"
                      >
                        <div className="flex items-center gap-3.5 min-w-0 flex-1">
                          <span
                            className={`w-10 h-10 rounded-full inline-flex items-center justify-center shrink-0 ${
                              transfer || isAdjustment
                                ? 'bg-[var(--ll-surface-alt)] text-[var(--ll-text-secondary)]'
                                : isPositive
                                  ? 'bg-[var(--ll-positive-soft)] text-[var(--ll-positive)]'
                                  : 'bg-[var(--ll-accent-soft)] text-[var(--ll-accent-text)]'
                            }`}
                            aria-hidden="true"
                          >
                            {transfer ? (
                              <ArrowLeftRight className="w-4 h-4" />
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
                              {accName}
                              <span aria-hidden="true"> · </span>
                              <span className="font-mono tabular-nums">
                                {formatShortDate(entry.entryDate)}
                              </span>
                            </p>
                          </div>
                        </div>

                        <p
                          className={`font-mono text-[14.5px] font-semibold tabular-nums shrink-0 ${
                            transfer
                              ? 'text-[var(--ll-text-secondary)]'
                              : isPositive
                                ? 'text-[var(--ll-positive)]'
                                : 'text-[var(--ll-text)]'
                          }`}
                        >
                          {hideTotal ? '••••' : formatMoney(entry.amount, currency, { signed: true })}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}
      </div>

      {/* Live Financial Alerts / Notifications Sheet */}
      {alertsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="margin-alerts-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAlertsOpen(false);
          }}
          className="ll-backdrop fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 sm:p-4"
        >
          <div className="ll-sheet w-full sm:max-w-md rounded-t-[30px] sm:rounded-[30px] border border-[var(--ll-border)] bg-[var(--ll-surface)] shadow-2xl overflow-hidden pb-[max(20px,env(safe-area-inset-bottom))] sm:pb-5">
            <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
              <span className="w-10 h-1 rounded-full bg-[var(--ll-border)]" />
            </div>
            <div className="px-6 pt-4 pb-3 border-b border-[var(--ll-border-soft)] flex items-center justify-between gap-3">
              <div>
                <h2 id="margin-alerts-title" className="font-editorial text-[24px] font-medium text-[var(--ll-text)] leading-tight">
                  Notifications
                </h2>
                <p className="text-[12px] text-[var(--ll-text-muted)]">
                  Threshold, budget, and upcoming activity alerts
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAlertsOpen(false)}
                aria-label="Close notifications"
                className="w-9 h-9 rounded-full inline-flex items-center justify-center text-[var(--ll-text-muted)] hover:bg-[var(--ll-surface-alt)] cursor-pointer"
              >
                <X className="w-4.5 h-4.5" />
              </button>
            </div>

            <div className="p-4 space-y-2 max-h-[60dvh] overflow-y-auto">
              {alerts.length === 0 ? (
                <div className="py-8 text-center space-y-2">
                  <span className="w-11 h-11 mx-auto rounded-full bg-[var(--ll-positive-soft)] text-[var(--ll-positive)] inline-flex items-center justify-center">
                    <CheckCircle2 className="w-5 h-5" />
                  </span>
                  <p className="text-[14.5px] font-semibold text-[var(--ll-text)]">All clear</p>
                  <p className="text-[12.5px] text-[var(--ll-text-muted)]">
                    Your thresholds and active budget are comfortably within range.
                  </p>
                </div>
              ) : (
                alerts.map((alert) => (
                  <button
                    key={alert.id}
                    type="button"
                    onClick={() => {
                      setAlertsOpen(false);
                      alert.action?.();
                    }}
                    className="ll-press w-full p-3.5 rounded-2xl bg-[var(--ll-surface-alt)] border border-[var(--ll-border-soft)] flex items-start gap-3 text-left cursor-pointer hover:border-[var(--ll-border)]"
                  >
                    <span
                      className={`w-9 h-9 rounded-full inline-flex items-center justify-center shrink-0 ${
                        alert.level === 'critical'
                          ? 'bg-[var(--ll-negative-soft)] text-[var(--ll-negative)]'
                          : alert.level === 'warning'
                            ? 'bg-[var(--ll-warning-soft)] text-[var(--ll-warning)]'
                            : 'bg-[var(--ll-accent-soft)] text-[var(--ll-accent-text)]'
                      }`}
                    >
                      {alert.level === 'critical' ? (
                        <ShieldAlert className="w-4 h-4" />
                      ) : alert.level === 'warning' ? (
                        <AlertTriangle className="w-4 h-4" />
                      ) : (
                        <Bell className="w-4 h-4" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[13.5px] font-semibold text-[var(--ll-text)] leading-snug">
                        {alert.title}
                      </p>
                      <p className="text-[12px] text-[var(--ll-text-muted)] mt-0.5">
                        {alert.detail}
                      </p>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
});

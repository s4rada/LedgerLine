import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  linkWithPopup,
  onAuthStateChanged,
  signInAnonymously,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  BarChart3,
  Calendar,
  CalendarClock,
  Home,
  Landmark,
  Plus,
  ReceiptText,
} from 'lucide-react';
import { auth, googleProvider, wakeFirestoreNetwork } from './lib/firebase';
import {
  clearLastUsedAccountId,
  clearSummaryCache,
  getBudgetBehaviorSettings,
  getHideTotal,
  getThemeMode,
  loadSummaryCache,
  saveSummaryCache,
  setBudgetBehaviorSettings,
  setHideTotal,
  setThemeMode,
  type CachedCoverSummary,
  type ThemeMode,
} from './lib/quickLog';
import {
  createAccount,
  createBudget,
  deleteAccountWithEntries,
  deleteBudget,
  deleteEntryAndRevertBalance,
  ensureUserPreferences,
  queueAccountBalanceDirect,
  queueDeleteEntryAndRevertBalance,
  queueEditEntry,
  queueLogEntry,
  queueTransfer,
  resetAllUserData,
  seedSampleBudgetData,
  setBudgetStatus,
  subscribeAccounts,
  subscribeBudgets,
  subscribeEntries,
  toggleAccountIncludeInTotal,
  updateAccount,
  updateBudget,
  updateUserBudgetBehavior,
  updateUserCurrency,
  type CreateAccountInput,
  type EditEntryInput,
  type LogEntryInput,
  type LoggedEntryResult,
  type SaveBudgetInput,
  type SetBalanceDirectInput,
  type TransferInput,
  type UpdateAccountInput,
} from './lib/budgetService';
import { addDaysIso, diffDaysIso } from './lib/financeInsights';
import {
  computeAccountMetrics,
  computeBudgetProgress,
  formatMoney,
  isAccountIncluded,
  pickActiveBudget,
  roundMoney,
} from './lib/format';
import {
  DEFAULT_BUDGET_BEHAVIOR,
  type Account,
  type BudgetBehaviorSettings,
  type BudgetStatus,
  type CurrencyCode,
  type LedgerEntry,
  type TimeBudget,
} from './types/budget';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MarginLogo } from './components/MarginLogo';
import { MarginHomeView } from './components/MarginHomeView';
import { OfflineIndicator } from './components/PWAInstallButton';
import { StartupSplash } from './components/StartupSplash';
import { triggerHaptic } from './lib/haptics';

const AuthGate = lazy(() =>
  import('./components/AuthGate').then((m) => ({ default: m.AuthGate })),
);
const AccountModal = lazy(() =>
  import('./components/AccountModal').then((m) => ({ default: m.AccountModal })),
);
const LogEntryModal = lazy(() =>
  import('./components/LogEntryModal').then((m) => ({ default: m.LogEntryModal })),
);
const AdjustBalanceModal = lazy(() =>
  import('./components/AdjustBalanceModal').then((m) => ({ default: m.AdjustBalanceModal })),
);
const DaySpendingModal = lazy(() =>
  import('./components/DaySpendingModal').then((m) => ({ default: m.DaySpendingModal })),
);
const BudgetModal = lazy(() =>
  import('./components/BudgetModal').then((m) => ({ default: m.BudgetModal })),
);
const ForecastModal = lazy(() =>
  import('./components/ForecastModal').then((m) => ({ default: m.ForecastModal })),
);
const QuickActionSheet = lazy(() =>
  import('./components/QuickActionSheet').then((m) => ({ default: m.QuickActionSheet })),
);

const loadInsightsView = () =>
  import('./components/InsightsView').then((m) => ({ default: m.InsightsView }));
const loadAccountsDeckView = () =>
  import('./components/AccountsDeckView').then((m) => ({ default: m.AccountsDeckView }));
const loadAccountDetailView = () =>
  import('./components/AccountDetailView').then((m) => ({ default: m.AccountDetailView }));
const loadActivityLedgerView = () =>
  import('./components/ActivityLedgerView').then((m) => ({ default: m.ActivityLedgerView }));
const loadBudgetsTimelineView = () =>
  import('./components/BudgetsTimelineView').then((m) => ({ default: m.BudgetsTimelineView }));
const loadCalendarView = () =>
  import('./components/CalendarView').then((m) => ({ default: m.CalendarView }));
const loadSettingsPanel = () =>
  import('./components/SettingsPanel').then((m) => ({ default: m.SettingsPanel }));

const InsightsView = lazy(loadInsightsView);
const AccountsDeckView = lazy(loadAccountsDeckView);
const AccountDetailView = lazy(loadAccountDetailView);
const ActivityLedgerView = lazy(loadActivityLedgerView);
const BudgetsTimelineView = lazy(loadBudgetsTimelineView);
const CalendarView = lazy(loadCalendarView);
const SettingsPanel = lazy(loadSettingsPanel);

type NavTab = 'home' | 'insights' | 'accounts' | 'activity';
type HomeMode = 'split' | 'expanded';

function preloadNavTab(tab: NavTab): void {
  if (tab === 'insights') {
    void loadInsightsView();
  } else if (tab === 'accounts') {
    void loadAccountsDeckView();
    void loadAccountDetailView();
  } else if (tab === 'activity') {
    void loadActivityLedgerView();
  }
}

function PanelSkeleton({ heightClass = 'h-56' }: { heightClass?: string }) {
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-6">
      <div
        className={`${heightClass} w-full rounded-[22px] bg-[var(--ll-surface)] border border-[var(--ll-border-soft)] animate-pulse`}
        aria-hidden="true"
      />
    </div>
  );
}

function BudgetWorkspace({ onAuthReady }: { onAuthReady?: () => void }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const [, setSeededDemo] = useState(false);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [entries, setEntries] = useState<LedgerEntry[]>([]);
  const [budgets, setBudgets] = useState<TimeBudget[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);
  const [resyncNonce, setResyncNonce] = useState(0);
  const prevUidRef = useRef<string | null>(null);
  const hiddenAtRef = useRef<number | null>(null);
  const dataErrorRef = useRef<string | null>(null);
  dataErrorRef.current = dataError;

  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [showSettings, setShowSettings] = useState(false);
  const [showBudgets, setShowBudgets] = useState(false);
  const [showCalendar, setShowCalendar] = useState(false);
  const [selectedDetailAccountId, setSelectedDetailAccountId] = useState<string | null>(null);
  const [homeMode, setHomeMode] = useState<HomeMode>('split');
  const [selectedAccountId, setSelectedAccountId] = useState<string | 'all'>('all');
  const [seeding, setSeeding] = useState(false);

  // Modals / Sheets
  const [quickActionOpen, setQuickActionOpen] = useState(false);

  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);

  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [editingBudget, setEditingBudget] = useState<TimeBudget | null>(null);

  const [logModalOpen, setLogModalOpen] = useState(false);
  const [logDefaultAccountId, setLogDefaultAccountId] = useState<string | null>(null);
  const [logDefaultDate, setLogDefaultDate] = useState<string | null>(null);
  const [logDefaultKind, setLogDefaultKind] = useState<'purchase' | 'income' | 'transfer' | 'balance'>('purchase');
  const [editingEntry, setEditingEntry] = useState<LedgerEntry | null>(null);

  const [adjustAccount, setAdjustAccount] = useState<Account | null>(null);

  const [forecastOpen, setForecastOpen] = useState(false);
  const [forecastBudget, setForecastBudget] = useState<TimeBudget | null>(null);
  const [selectedCalendarDate, setSelectedCalendarDate] = useState<string | null>(null);

  const [hideTotal, setHideTotalState] = useState<boolean>(() => getHideTotal());
  const [themeMode, setThemeModeState] = useState<ThemeMode>(() => getThemeMode());
  const [budgetBehavior, setBudgetBehavior] = useState<BudgetBehaviorSettings>(() =>
    getBudgetBehaviorSettings(),
  );
  const [cachedSummary, setCachedSummary] = useState<CachedCoverSummary | null>(null);
  const [lastSavedToast, setLastSavedToast] = useState<LoggedEntryResult | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const anyModalOpen =
    quickActionOpen ||
    accountModalOpen ||
    budgetModalOpen ||
    logModalOpen ||
    adjustAccount !== null ||
    forecastOpen ||
    selectedCalendarDate !== null;

  // Gently preload tab chunks on idle so every tab tap renders immediately.
  useEffect(() => {
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (conn?.saveData) return;
    const warm = () => {
      void loadInsightsView();
      void loadAccountsDeckView();
      void loadAccountDetailView();
      void loadActivityLedgerView();
      void loadBudgetsTimelineView();
      void loadCalendarView();
      void loadSettingsPanel();
    };
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(warm, { timeout: 1400 });
      return () => w.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(warm, 800);
    return () => window.clearTimeout(timer);
  }, []);

  const handleNavTabSelect = (nextTab: NavTab) => {
    preloadNavTab(nextTab);
    const leavingSubView =
      showSettings ||
      showBudgets ||
      showCalendar ||
      (nextTab === 'accounts' && selectedDetailAccountId !== null);
    setShowSettings(false);
    setShowBudgets(false);
    setShowCalendar(false);
    if (nextTab === 'accounts') {
      setSelectedDetailAccountId(null);
    }
    if (nextTab === activeTab && !leavingSubView) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    triggerHaptic(6);
    setActiveTab(nextTab);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const toggleHideTotal = () => {
    setHideTotalState((prev) => {
      const next = !prev;
      setHideTotal(next);
      return next;
    });
  };

  const handleThemeModeChange = (mode: ThemeMode) => {
    setThemeModeState(mode);
    setThemeMode(mode);
  };

  const handleBudgetBehaviorChange = async (next: BudgetBehaviorSettings) => {
    setBudgetBehavior(next);
    setBudgetBehaviorSettings(next);
    if (uid) {
      await updateUserBudgetBehavior(uid, next);
    }
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
      onAuthReady?.();
      if (currentUser) {
        const cached = loadSummaryCache(currentUser.uid);
        if (cached) {
          setCachedSummary(cached);
          setCurrency(cached.currency);
        }
      } else {
        setCachedSummary(null);
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!user) return;
    const timer = window.setTimeout(() => {
      void import('./components/LogEntryModal');
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [user]);

  const uid = user?.uid ?? null;

  // Recover stalled live listeners automatically when resuming from background or coming back online
  useEffect(() => {
    if (!uid) return;

    const triggerResync = (force: boolean) => {
      void wakeFirestoreNetwork();
      if (force || dataErrorRef.current !== null) {
        setResyncNonce((n) => n + 1);
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAtRef.current = Date.now();
        return;
      }
      const hiddenForMs = hiddenAtRef.current ? Date.now() - hiddenAtRef.current : 0;
      hiddenAtRef.current = null;
      if (hiddenForMs >= 45_000 || dataErrorRef.current !== null) {
        triggerResync(true);
      } else {
        void wakeFirestoreNetwork();
      }
    };

    const onOnline = () => triggerResync(true);
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) triggerResync(true);
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('online', onOnline);
    window.addEventListener('pageshow', onPageShow);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [uid]);

  useEffect(() => {
    if (!authReady || !uid) {
      prevUidRef.current = null;
      setAccounts([]);
      setEntries([]);
      setBudgets([]);
      setDataLoading(false);
      return;
    }

    let cancelled = false;
    const isInitialForUser = prevUidRef.current !== uid;
    prevUidRef.current = uid;

    if (isInitialForUser) {
      setDataLoading(true);
      setDataError(null);
      ensureUserPreferences(uid)
        .then((prefs) => {
          if (cancelled) return;
          setCurrency(prefs.currency);
          setSeededDemo(prefs.seededDemo);
          const nextBehavior: BudgetBehaviorSettings = {
            incomeRestoresBudget:
              prefs.incomeRestoresBudget ?? DEFAULT_BUDGET_BEHAVIOR.incomeRestoresBudget,
            adjustmentsAffectBudget:
              prefs.adjustmentsAffectBudget ?? DEFAULT_BUDGET_BEHAVIOR.adjustmentsAffectBudget,
          };
          setBudgetBehavior(nextBehavior);
          setBudgetBehaviorSettings(nextBehavior);
        })
        .catch((err) => {
          if (cancelled) return;
          setDataError(err instanceof Error ? err.message : 'Unable to load preferences.');
        });
    }

    let accountsLoaded = false;
    let entriesLoaded = false;
    const checkDone = () => {
      if (accountsLoaded && entriesLoaded && !cancelled) {
        setDataLoading(false);
        setDataError(null);
      }
    };

    const unsubAccounts = subscribeAccounts(
      uid,
      (list) => {
        if (cancelled) return;
        setAccounts(list);
        accountsLoaded = true;
        checkDone();
      },
      (err) => {
        if (cancelled) return;
        setDataError(err.message);
        setDataLoading(false);
      },
    );

    const unsubEntries = subscribeEntries(
      uid,
      (list) => {
        if (cancelled) return;
        setEntries(list);
        entriesLoaded = true;
        checkDone();
      },
      (err) => {
        if (cancelled) return;
        setDataError(err.message);
        setDataLoading(false);
      },
    );

    const unsubBudgets = subscribeBudgets(
      uid,
      (list) => {
        if (cancelled) return;
        setBudgets(list);
      },
      (err) => {
        if (cancelled) return;
        setDataError(err.message);
      },
    );

    return () => {
      cancelled = true;
      unsubAccounts();
      unsubEntries();
      unsubBudgets();
    };
  }, [authReady, uid, resyncNonce]);

  useEffect(() => {
    if (selectedAccountId !== 'all' && !accounts.some((a) => a.id === selectedAccountId)) {
      setSelectedAccountId('all');
    }
  }, [accounts, selectedAccountId]);

  const clearAccountFilter = useCallback(() => setSelectedAccountId('all'), []);

  const includedAccounts = useMemo(() => accounts.filter(isAccountIncluded), [accounts]);

  const includedTotalBalance = useMemo(() => {
    let sum = 0;
    for (const a of includedAccounts) sum += a.currentBalance;
    return sum;
  }, [includedAccounts]);

  const scopedAccounts = useMemo(() => {
    if (selectedAccountId !== 'all') {
      return accounts.filter((a) => a.id === selectedAccountId);
    }
    return includedAccounts;
  }, [accounts, includedAccounts, selectedAccountId]);

  const entriesByAccount = useMemo(() => {
    const map = new Map<string, LedgerEntry[]>();
    for (const e of entries) {
      const bucket = map.get(e.accountId);
      if (bucket) bucket.push(e);
      else map.set(e.accountId, [e]);
    }
    return map;
  }, [entries]);

  const summary = useMemo(() => {
    const totalCurrent = roundMoney(scopedAccounts.reduce((s, a) => s + a.currentBalance, 0));
    const totalStarting = roundMoney(
      scopedAccounts.reduce(
        (s, a) => s + (a.trackStartingTotal === false ? a.currentBalance : a.startingBalance),
        0,
      ),
    );
    const totalDelta = roundMoney(totalCurrent - totalStarting);
    const totalDeltaPct = totalStarting !== 0 ? (totalDelta / Math.abs(totalStarting)) * 100 : 0;

    let totalThresholdBudget = 0;
    let totalUsedAgainstThreshold = 0;
    let alertCount = 0;

    for (const acc of scopedAccounts) {
      const accEntries = entriesByAccount.get(acc.id) ?? [];
      const m = computeAccountMetrics(acc, accEntries);
      totalThresholdBudget = roundMoney(totalThresholdBudget + m.thresholdBudget);
      totalUsedAgainstThreshold = roundMoney(totalUsedAgainstThreshold + m.usedAmount);
      if (m.status === 'warning' || m.status === 'exceeded') {
        alertCount += 1;
      }
    }

    const totalThresholdPct =
      totalThresholdBudget > 0 ? (totalUsedAgainstThreshold / totalThresholdBudget) * 100 : 0;
    const totalSafeRemaining = roundMoney(totalThresholdBudget - totalUsedAgainstThreshold);

    return {
      totalCurrent,
      totalStarting,
      totalDelta,
      totalDeltaPct,
      totalThresholdBudget,
      totalUsedAgainstThreshold,
      totalThresholdPct,
      totalSafeRemaining,
      alertCount,
    };
  }, [scopedAccounts, entriesByAccount]);

  const activeBudget = useMemo(() => pickActiveBudget(budgets), [budgets]);

  const mostRecentBudget = useMemo(() => {
    if (budgets.length === 0) return null;
    let latest = budgets[0];
    let latestTime = latest.createdAt?.toMillis?.() ?? 0;
    for (let i = 1; i < budgets.length; i += 1) {
      const b = budgets[i];
      const t = b.createdAt?.toMillis?.() ?? 0;
      if (t > latestTime || (t === latestTime && b.endDate > latest.endDate)) {
        latest = b;
        latestTime = t;
      }
    }
    return latest;
  }, [budgets]);

  const activeBudgetProgress = useMemo(
    () =>
      activeBudget
        ? computeBudgetProgress(activeBudget, accounts, entries, undefined, budgetBehavior)
        : null,
    [activeBudget, accounts, entries, budgetBehavior],
  );

  useEffect(() => {
    if (!uid || dataLoading || selectedAccountId !== 'all') return;
    const nextCache: CachedCoverSummary = {
      currency,
      totalCurrent: summary.totalCurrent,
      totalStarting: summary.totalStarting,
      totalDelta: summary.totalDelta,
      totalDeltaPct: summary.totalDeltaPct,
      totalThresholdBudget: summary.totalThresholdBudget,
      totalUsedAgainstThreshold: summary.totalUsedAgainstThreshold,
      totalThresholdPct: summary.totalThresholdPct,
      totalSafeRemaining: summary.totalSafeRemaining,
      includedCount: includedAccounts.length,
      totalCount: accounts.length,
      activeBudget:
        activeBudget && activeBudgetProgress
          ? {
              id: activeBudget.id,
              name: activeBudget.name,
              amount: activeBudget.amount,
              spent: activeBudgetProgress.spent,
              remaining: activeBudgetProgress.remaining,
              pctUsed: activeBudgetProgress.pctUsed,
              startDate: activeBudget.startDate,
              endDate: activeBudget.endDate,
              stateLabel: activeBudgetProgress.stateLabel,
            }
          : null,
    };
    setCachedSummary(nextCache);
    saveSummaryCache(uid, nextCache);
  }, [
    uid,
    dataLoading,
    selectedAccountId,
    currency,
    summary,
    includedAccounts.length,
    accounts.length,
    activeBudget,
    activeBudgetProgress,
  ]);

  const handleSignIn = async () => {
    await signInWithPopup(auth, googleProvider);
  };

  const handleGuestSignIn = async () => {
    await signInAnonymously(auth);
  };

  const handleLinkGoogle = async () => {
    if (!auth.currentUser) return;
    try {
      await linkWithPopup(auth.currentUser, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('credential-already-in-use')) {
        throw new Error('That Google account already has saved data. Sign out and sign in with Google directly.');
      }
      throw err;
    }
  };

  const handleSignOut = async () => {
    if (uid) clearSummaryCache(uid);
    await signOut(auth);
    setCachedSummary(null);
    setActiveTab('home');
    setHomeMode('split');
    setSelectedAccountId('all');
  };

  const handleCurrencyChange = async (next: CurrencyCode) => {
    setCurrency(next);
    if (uid) await updateUserCurrency(uid, next);
  };

  const handleCreateAccount = async (input: CreateAccountInput) => {
    if (!uid) return;
    await createAccount(uid, input);
  };

  const handleUpdateAccount = async (accountId: string, input: UpdateAccountInput) => {
    if (!uid) return;
    await updateAccount(uid, accountId, input);
  };

  const handleToggleInclude = async (accountId: string, nextValue: boolean) => {
    if (!uid) return;
    await toggleAccountIncludeInTotal(uid, accountId, nextValue);
  };

  const handleDeleteAccount = async (accountId: string) => {
    if (!uid) return;
    await deleteAccountWithEntries(uid, accountId);
  };

  const showSavedToast = (saved: LoggedEntryResult) => {
    setLastSavedToast(saved);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setLastSavedToast(null);
    }, 5000);
  };

  const handleLogEntry = async (input: LogEntryInput) => {
    if (!uid) return;
    const targetAccount = accounts.find((a) => a.id === input.accountId);
    if (!targetAccount) throw new Error('Selected account no longer exists.');

    const { result, commit } = queueLogEntry(uid, input, {
      currentBalance: targetAccount.currentBalance,
      includeInTotal: targetAccount.includeInTotal,
    });

    const optimisticEntry: LedgerEntry = {
      id: result.id,
      userId: uid,
      accountId: result.accountId,
      kind: result.kind,
      amount: result.amount,
      previousBalance: result.previousBalance,
      resultingBalance: result.resultingBalance,
      category: result.category,
      note: result.note,
      entryDate: result.entryDate,
      ...(typeof result.affectsBudget === 'boolean' ? { affectsBudget: result.affectsBudget } : {}),
      createdAt: null as unknown as LedgerEntry['createdAt'],
    };

    setAccounts((prev) =>
      prev.map((a) =>
        a.id === input.accountId ? { ...a, currentBalance: result.resultingBalance } : a,
      ),
    );
    setEntries((prev) => {
      if (prev.some((e) => e.id === optimisticEntry.id)) return prev;
      const next = [optimisticEntry, ...prev];
      next.sort((a, b) => {
        const cmp = b.entryDate.localeCompare(a.entryDate);
        if (cmp !== 0) return cmp;
        if (a.id === optimisticEntry.id) return -1;
        if (b.id === optimisticEntry.id) return 1;
        return (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0);
      });
      return next;
    });
    showSavedToast(result);

    void commit.catch((err) => {
      setEntries((prev) => prev.filter((e) => e.id !== result.id));
      setLastSavedToast((prev) => (prev?.id === result.id ? null : prev));
      setDataError(err instanceof Error ? err.message : 'Could not save entry.');
      setResyncNonce((n) => n + 1);
    });
  };

  const handleTransfer = async (input: TransferInput) => {
    if (!uid) return;
    const fromAccount = accounts.find((a) => a.id === input.fromAccountId);
    const toAccount = accounts.find((a) => a.id === input.toAccountId);
    if (!fromAccount || !toAccount) throw new Error('Selected accounts no longer exist.');

    const { outEntry, inEntry, commit } = queueTransfer(uid, input, fromAccount, toAccount);
    const outOptimistic: LedgerEntry = {
      ...outEntry,
      userId: uid,
      createdAt: null as unknown as LedgerEntry['createdAt'],
    };
    const inOptimistic: LedgerEntry = {
      ...inEntry,
      userId: uid,
      createdAt: null as unknown as LedgerEntry['createdAt'],
    };

    setAccounts((prev) =>
      prev.map((a) => {
        if (a.id === fromAccount.id) return { ...a, currentBalance: outEntry.resultingBalance };
        if (a.id === toAccount.id) return { ...a, currentBalance: inEntry.resultingBalance };
        return a;
      }),
    );

    setEntries((prev) => {
      const next = [
        inOptimistic,
        outOptimistic,
        ...prev.filter((e) => e.id !== inOptimistic.id && e.id !== outOptimistic.id),
      ];
      next.sort((a, b) => {
        const cmp = b.entryDate.localeCompare(a.entryDate);
        if (cmp !== 0) return cmp;
        const aNew = a.id === inOptimistic.id || a.id === outOptimistic.id;
        const bNew = b.id === inOptimistic.id || b.id === outOptimistic.id;
        if (aNew && !bNew) return -1;
        if (!aNew && bNew) return 1;
        return (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0);
      });
      return next;
    });

    void commit.catch((err) => {
      setEntries((prev) =>
        prev.filter((e) => e.id !== outOptimistic.id && e.id !== inOptimistic.id),
      );
      setDataError(err instanceof Error ? err.message : 'Could not complete transfer.');
      setResyncNonce((n) => n + 1);
    });
  };

  const handleUndoLastSaved = async () => {
    if (!uid || !lastSavedToast) return;
    const target = lastSavedToast;
    setLastSavedToast(null);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    const existing = entries.find((e) => e.id === target.id);
    const entryToDelete: LedgerEntry = existing ?? {
      ...target,
      userId: uid,
      createdAt: null as unknown as LedgerEntry['createdAt'],
    };
    const accountExistsInCache = accounts.some((a) => a.id === entryToDelete.accountId);

    setEntries((prev) => prev.filter((e) => e.id !== entryToDelete.id));
    if (accountExistsInCache) {
      setAccounts((prev) =>
        prev.map((a) =>
          a.id === entryToDelete.accountId
            ? { ...a, currentBalance: roundMoney(a.currentBalance - entryToDelete.amount) }
            : a,
        ),
      );
    }

    const commit = existing
      ? queueDeleteEntryAndRevertBalance(uid, entryToDelete, accountExistsInCache)
      : deleteEntryAndRevertBalance(uid, entryToDelete, accountExistsInCache);

    void commit.catch((err) => {
      setDataError(err instanceof Error ? err.message : 'Could not undo entry.');
      setResyncNonce((n) => n + 1);
    });
  };

  const handleDirectBalance = async (input: SetBalanceDirectInput) => {
    if (!uid) return;
    const targetAccount = accounts.find((a) => a.id === input.accountId);
    if (!targetAccount) throw new Error('Account no longer exists.');
    const queued = queueAccountBalanceDirect(uid, input, {
      currentBalance: targetAccount.currentBalance,
      includeInTotal: targetAccount.includeInTotal,
    });
    if (!queued.changed || !queued.entryId) return;

    const optimisticEntry: LedgerEntry = {
      id: queued.entryId,
      userId: uid,
      accountId: input.accountId,
      kind: 'adjustment',
      amount: queued.delta,
      previousBalance: queued.previousBalance,
      resultingBalance: queued.newBalance,
      category: 'Balance Update',
      note: queued.note,
      entryDate: queued.entryDate,
      ...(typeof queued.affectsBudget === 'boolean' ? { affectsBudget: queued.affectsBudget } : {}),
      createdAt: null as unknown as LedgerEntry['createdAt'],
    };

    setAccounts((prev) =>
      prev.map((a) =>
        a.id === input.accountId ? { ...a, currentBalance: queued.newBalance } : a,
      ),
    );
    setEntries((prev) => {
      if (prev.some((e) => e.id === optimisticEntry.id)) return prev;
      const next = [optimisticEntry, ...prev];
      next.sort((a, b) => {
        const cmp = b.entryDate.localeCompare(a.entryDate);
        if (cmp !== 0) return cmp;
        if (a.id === optimisticEntry.id) return -1;
        if (b.id === optimisticEntry.id) return 1;
        return (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0);
      });
      return next;
    });

    void queued.commit.catch((err) => {
      setEntries((prev) => prev.filter((e) => e.id !== queued.entryId));
      setDataError(err instanceof Error ? err.message : 'Could not update balance.');
      setResyncNonce((n) => n + 1);
    });
  };

  const handleDeleteEntry = async (entry: LedgerEntry) => {
    if (!uid) return;
    const accountExistsInCache = accounts.some((a) => a.id === entry.accountId);

    setEntries((prev) => prev.filter((e) => e.id !== entry.id));
    if (accountExistsInCache) {
      setAccounts((prev) =>
        prev.map((a) =>
          a.id === entry.accountId
            ? { ...a, currentBalance: roundMoney(a.currentBalance - entry.amount) }
            : a,
        ),
      );
    }

    void queueDeleteEntryAndRevertBalance(uid, entry, accountExistsInCache).catch((err) => {
      setDataError(err instanceof Error ? err.message : 'Could not delete entry.');
      setResyncNonce((n) => n + 1);
    });
  };

  const handleEditEntry = async (oldEntry: LedgerEntry, input: EditEntryInput) => {
    if (!uid) return;
    const targetAccount = accounts.find((a) => a.id === input.accountId);
    if (!targetAccount) throw new Error('Selected account no longer exists.');
    const oldAccountExists = accounts.some((a) => a.id === oldEntry.accountId);
    const sameAccount = input.accountId === oldEntry.accountId;

    const { result, commit } = queueEditEntry(uid, oldEntry, input, {
      oldAccountExists,
      targetAccountCurrentBalance: targetAccount.currentBalance,
      targetAccountIncludeInTotal: targetAccount.includeInTotal,
    });

    setAccounts((prev) =>
      prev.map((a) => {
        if (sameAccount && a.id === input.accountId) {
          return { ...a, currentBalance: roundMoney(a.currentBalance + result.oldAccountDelta) };
        }
        if (!sameAccount && a.id === oldEntry.accountId) {
          return { ...a, currentBalance: roundMoney(a.currentBalance + result.oldAccountDelta) };
        }
        if (!sameAccount && a.id === input.accountId) {
          return { ...a, currentBalance: roundMoney(a.currentBalance + result.newAccountDelta) };
        }
        return a;
      }),
    );

    setEntries((prev) => {
      const next = prev.map((e) =>
        e.id === oldEntry.id ? { ...e, ...result.updatedFields } : e,
      );
      next.sort((a, b) => {
        const cmp = b.entryDate.localeCompare(a.entryDate);
        if (cmp !== 0) return cmp;
        return (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0);
      });
      return next;
    });

    void commit.catch((err) => {
      setDataError(err instanceof Error ? err.message : 'Could not update entry.');
      setResyncNonce((n) => n + 1);
    });
  };

  const handleSeedSample = async () => {
    if (!uid || seeding) return;
    setSeeding(true);
    try {
      await seedSampleBudgetData(uid);
      setSeededDemo(true);
    } finally {
      setSeeding(false);
    }
  };

  const handleCreateBudget = async (input: SaveBudgetInput) => {
    if (!uid) return;
    await createBudget(uid, input);
  };

  const handleUpdateBudget = async (budgetId: string, input: SaveBudgetInput) => {
    if (!uid) return;
    await updateBudget(uid, budgetId, input);
  };

  const handleSetBudgetStatus = async (budgetId: string, status: BudgetStatus) => {
    if (!uid) return;
    await setBudgetStatus(uid, budgetId, status);
  };

  const handleDeleteBudget = async (budgetId: string) => {
    if (!uid) return;
    await deleteBudget(uid, budgetId);
  };

  const handleResetAllData = async () => {
    if (!uid) return;
    await resetAllUserData(uid);
    clearSummaryCache(uid);
    clearLastUsedAccountId();
    setCachedSummary(null);
    setAccounts([]);
    setEntries([]);
    setBudgets([]);
    setSeededDemo(false);
    setSelectedAccountId('all');
    setLastSavedToast(null);
  };

  const openAddAccount = useCallback(() => {
    setEditingAccount(null);
    setAccountModalOpen(true);
  }, []);

  const openEditAccount = useCallback((acc: Account) => {
    setEditingAccount(acc);
    setAccountModalOpen(true);
  }, []);

  const openAddBudget = () => {
    setEditingBudget(null);
    setBudgetModalOpen(true);
  };

  const openEditBudget = (budget: TimeBudget) => {
    setEditingBudget(budget);
    setBudgetModalOpen(true);
  };

  const handleDuplicateBudget = async (budget: TimeBudget) => {
    if (!uid) return;
    const spanDays = Math.max(1, diffDaysIso(budget.startDate, budget.endDate) + 1);
    let nextStart = addDaysIso(budget.endDate, 1);
    let nextEnd = addDaysIso(nextStart, spanDays - 1);

    if (spanDays >= 27 && spanDays <= 32) {
      const [y, m] = budget.startDate.split('-').map(Number);
      const startDt = new Date(y, m || 1, 1);
      const endDt = new Date(startDt.getFullYear(), startDt.getMonth() + 1, 0);
      nextStart = `${startDt.getFullYear()}-${String(startDt.getMonth() + 1).padStart(2, '0')}-01`;
      nextEnd = `${endDt.getFullYear()}-${String(endDt.getMonth() + 1).padStart(2, '0')}-${String(endDt.getDate()).padStart(2, '0')}`;
    }

    const baseName = budget.name.replace(/\s*\(next\)$/i, '').slice(0, 50);
    await createBudget(uid, {
      name: baseName,
      amount: budget.amount,
      startDate: nextStart,
      endDate: nextEnd,
      accountId: budget.accountId,
      status: 'active',
    });
  };

  const openForecast = (budget?: TimeBudget | null) => {
    setForecastBudget(budget ?? mostRecentBudget ?? null);
    setForecastOpen(true);
  };

  const openLogWithKind = useCallback(
    (
      kind: 'purchase' | 'income' | 'transfer' | 'balance',
      accountId?: string,
      dateIso?: string | null,
    ) => {
      setEditingEntry(null);
      setLogDefaultKind(kind);
      const budgetScopedAcc =
        activeBudget &&
        activeBudget.accountId !== 'all' &&
        accounts.some((a) => a.id === activeBudget.accountId)
          ? activeBudget.accountId
          : null;
      setLogDefaultAccountId(
        accountId ??
          (selectedAccountId !== 'all'
            ? selectedAccountId
            : budgetScopedAcc ?? accounts[0]?.id ?? null),
      );
      setLogDefaultDate(dateIso ?? null);
      setLogModalOpen(true);
    },
    [activeBudget, accounts, selectedAccountId],
  );

  const openLogPurchase = useCallback(
    (accountId?: string, dateIso?: string | null) => openLogWithKind('purchase', accountId, dateIso),
    [openLogWithKind],
  );

  const openLogIncome = useCallback(
    (accountId?: string) => openLogWithKind('income', accountId),
    [openLogWithKind],
  );

  const openTransfer = useCallback(
    (fromAccountId?: string) => {
      if (accounts.length < 2) return;
      openLogWithKind('transfer', fromAccountId);
    },
    [accounts.length, openLogWithKind],
  );

  const openQuickComposer = useCallback(() => {
    triggerHaptic(8);
    setQuickActionOpen(true);
  }, []);

  const openEditEntry = useCallback((entry: LedgerEntry) => {
    setEditingEntry(entry);
    setLogDefaultKind(entry.kind === 'income' ? 'income' : 'purchase');
    setLogDefaultAccountId(entry.accountId);
    setLogDefaultDate(entry.entryDate);
    setLogModalOpen(true);
  }, []);

  // Desktop keyboard shortcut: press 'n' or '+' outside inputs to open Quick Action Sheet
  useEffect(() => {
    if (!uid || anyModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && target.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (e.key === 'n' || e.key === '+') {
        e.preventDefault();
        openQuickComposer();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [uid, anyModalOpen, openQuickComposer]);

  const openCalendarView = useCallback(() => {
    void loadCalendarView();
    setShowSettings(false);
    setShowBudgets(false);
    setShowCalendar(true);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  const openBudgetsView = useCallback(() => {
    void loadBudgetsTimelineView();
    setShowSettings(false);
    setShowCalendar(false);
    setShowBudgets(true);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  const openSettingsView = useCallback(() => {
    void loadSettingsPanel();
    setShowBudgets(false);
    setShowCalendar(false);
    setShowSettings(true);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  if (!authReady) {
    return <div className="min-h-[100dvh] bg-[var(--ll-bg)]" aria-hidden="true" />;
  }

  if (!user) {
    return (
      <Suspense fallback={<div className="min-h-[100dvh] bg-[var(--ll-bg)]" aria-hidden="true" />}>
        <AuthGate onSignIn={handleSignIn} onGuestSignIn={handleGuestSignIn} />
      </Suspense>
    );
  }

  const navItems: Array<{ id: NavTab; label: string; Icon: typeof Home }> = [
    { id: 'home', label: 'Home', Icon: Home },
    { id: 'insights', label: 'Insights', Icon: BarChart3 },
    { id: 'accounts', label: 'Accounts', Icon: Landmark },
    { id: 'activity', label: 'Activity', Icon: ReceiptText },
  ];

  const userInitials = (user.displayName || user.email || 'M')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0])
    .join('')
    .toUpperCase();

  const detailAccount = selectedDetailAccountId
    ? accounts.find((a) => a.id === selectedDetailAccountId) ?? null
    : null;

  const selectedAccount =
    selectedAccountId === 'all'
      ? null
      : accounts.find((a) => a.id === selectedAccountId) ?? null;

  const firstName = user.displayName ? user.displayName.trim().split(/\s+/)[0] : null;
  const coverCurrency = dataLoading && cachedSummary ? cachedSummary.currency : currency;
  const coverSummary = dataLoading && cachedSummary ? cachedSummary : summary;
  const coverIncludedCount =
    dataLoading && cachedSummary ? cachedSummary.includedCount : includedAccounts.length;
  const coverTotalCount =
    dataLoading && cachedSummary ? cachedSummary.totalCount : accounts.length;
  const coverActiveBudget =
    dataLoading && cachedSummary
      ? cachedSummary.activeBudget ?? null
      : activeBudget && activeBudgetProgress
        ? {
            id: activeBudget.id,
            name: activeBudget.name,
            amount: activeBudget.amount,
            spent: activeBudgetProgress.spent,
            remaining: activeBudgetProgress.remaining,
            pctUsed: activeBudgetProgress.pctUsed,
            startDate: activeBudget.startDate,
            endDate: activeBudget.endDate,
            stateLabel: activeBudgetProgress.stateLabel,
          }
        : null;

  const mobileHeaderDate = new Date().toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });

  const leftNav = navItems.slice(0, 2);
  const rightNav = navItems.slice(2, 4);

  return (
    <div className="min-h-[100dvh] flex bg-[var(--ll-bg)] text-[var(--ll-text)]">
      {/* Desktop Editorial Left Sidebar */}
      <aside className="hidden lg:flex flex-col w-60 shrink-0 sticky top-0 h-[100dvh] border-r border-[var(--ll-border-soft)] bg-[var(--ll-bg)]">
        <div className="px-6 pt-7 pb-5">
          <button
            type="button"
            onClick={() => handleNavTabSelect('home')}
            className="cursor-pointer outline-none"
            aria-label="MARGIN home"
          >
            <MarginLogo className="text-[16.5px] text-[var(--ll-text)]" />
          </button>
          <p className="text-[12px] text-[var(--ll-text-muted)] mt-1.5">
            Know what’s yours to spend.
          </p>
        </div>

        <div className="px-5 pb-5">
          <button
            type="button"
            onClick={openQuickComposer}
            className="ll-press margin-btn-lime w-full h-11 rounded-full text-[13.5px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" strokeWidth={2.5} />
            New entry
          </button>
        </div>

        <nav aria-label="Primary navigation" className="flex-1 px-3.5 space-y-0.5 overflow-y-auto">
          {navItems.map(({ id, label, Icon }) => {
            const active = !showSettings && !showBudgets && !showCalendar && activeTab === id;
            return (
              <button
                key={id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onPointerEnter={() => preloadNavTab(id)}
                onClick={() => handleNavTabSelect(id)}
                className={`ll-press w-full flex items-center gap-3 px-3.5 h-10 text-[14px] rounded-xl whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? 'bg-[var(--ll-surface-alt)] text-[var(--ll-text)] font-semibold'
                    : 'text-[var(--ll-text-secondary)] hover:bg-[var(--ll-surface-alt)]/60 hover:text-[var(--ll-text)] font-medium'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${active ? 'text-[var(--ll-accent)]' : ''}`}
                  strokeWidth={active ? 2.2 : 1.75}
                />
                <span>{label}</span>
              </button>
            );
          })}

          <div className="pt-4 mt-4 border-t border-[var(--ll-border-soft)] space-y-0.5">
            <button
              type="button"
              onClick={openCalendarView}
              className={`ll-press w-full flex items-center gap-3 px-3.5 h-10 text-[13.5px] rounded-xl whitespace-nowrap cursor-pointer transition-colors ${
                showCalendar && !showSettings
                  ? 'bg-[var(--ll-surface-alt)] text-[var(--ll-text)] font-semibold'
                  : 'text-[var(--ll-text-secondary)] hover:bg-[var(--ll-surface-alt)]/60 hover:text-[var(--ll-text)] font-medium'
              }`}
            >
              <Calendar className={`w-4 h-4 shrink-0 ${showCalendar ? 'text-[var(--ll-accent)]' : ''}`} strokeWidth={1.75} />
              <span>Calendar</span>
            </button>
            <button
              type="button"
              onClick={openBudgetsView}
              className={`ll-press w-full flex items-center gap-3 px-3.5 h-10 text-[13.5px] rounded-xl whitespace-nowrap cursor-pointer transition-colors ${
                showBudgets && !showSettings
                  ? 'bg-[var(--ll-surface-alt)] text-[var(--ll-text)] font-semibold'
                  : 'text-[var(--ll-text-secondary)] hover:bg-[var(--ll-surface-alt)]/60 hover:text-[var(--ll-text)] font-medium'
              }`}
            >
              <CalendarClock className={`w-4 h-4 shrink-0 ${showBudgets ? 'text-[var(--ll-accent)]' : ''}`} strokeWidth={1.75} />
              <span>Budgets</span>
            </button>
          </div>

          {accounts.length > 0 && (
            <div className="pt-5 px-1">
              <p className="px-2.5 mb-2 text-[11.5px] font-medium text-[var(--ll-text-faint)]">
                Accounts
              </p>
              <div className="space-y-0.5">
                {accounts.slice(0, 6).map((acc) => {
                  const isActive =
                    !showSettings && !showBudgets && activeTab === 'accounts' && selectedDetailAccountId === acc.id;
                  return (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={() => {
                        setShowSettings(false);
                        setShowBudgets(false);
                        setActiveTab('accounts');
                        setSelectedDetailAccountId(acc.id);
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-[12.5px] rounded-lg transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[var(--ll-surface-alt)] font-semibold text-[var(--ll-text)]'
                          : 'text-[var(--ll-text-secondary)] hover:bg-[var(--ll-surface-alt)]/60'
                      }`}
                    >
                      <span className="truncate">{acc.name}</span>
                      <span className="font-mono text-[11px] tabular-nums shrink-0 text-[var(--ll-text-muted)]">
                        {hideTotal
                          ? '•••'
                          : formatMoney(acc.currentBalance, currency, {
                              compact: Math.abs(acc.currentBalance) >= 100_000,
                            })}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </nav>

        {/* Bottom Profile Avatar Row → Opens Settings */}
        <div className="p-3.5 border-t border-[var(--ll-border-soft)]">
          <button
            type="button"
            onClick={openSettingsView}
            className={`ll-press w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-left transition-colors cursor-pointer ${
              showSettings
                ? 'bg-[var(--ll-surface-alt)]'
                : 'hover:bg-[var(--ll-surface-alt)]/65'
            }`}
            aria-label="Open profile and settings"
          >
            <span
              className="w-8 h-8 rounded-full bg-[#C8F169] text-[#10120F] inline-flex items-center justify-center font-editorial text-[13px] font-bold shrink-0"
              aria-hidden="true"
            >
              {userInitials}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-medium text-[var(--ll-text)] truncate">
                {user.isAnonymous ? 'Guest' : firstName || 'Profile'}
              </p>
              <p className="text-[11px] text-[var(--ll-text-muted)] truncate">Settings</p>
            </div>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Minimal Consistent Mobile Sticky Header (hidden on full-bleed Hero Home & dedicated sub-views) */}
        {!showSettings &&
          !showBudgets &&
          !showCalendar &&
          activeTab !== 'home' &&
          !(activeTab === 'accounts' && detailAccount) && (
            <header className="lg:hidden sticky top-0 z-30 margin-header-glass border-b border-[var(--ll-border-soft)] pt-[env(safe-area-inset-top)]">
              <div className="h-[52px] px-5 flex items-center justify-between gap-4">
                <button
                  type="button"
                  onClick={() => handleNavTabSelect('home')}
                  className="cursor-pointer outline-none whitespace-nowrap shrink-0"
                  aria-label="MARGIN home"
                >
                  <MarginLogo className="text-[15px] text-[var(--ll-text)]" />
                </button>

                <div className="flex items-center gap-3 shrink-0">
                  <span className="font-mono text-[11.5px] text-[var(--ll-text-muted)] tabular-nums">
                    {mobileHeaderDate}
                  </span>
                  <button
                    type="button"
                    onClick={openSettingsView}
                    aria-label="Open profile and settings"
                    className="ll-press w-9 h-9 rounded-full inline-flex items-center justify-center font-editorial text-[13.5px] font-bold cursor-pointer bg-[#C8F169] text-[#10120F]"
                  >
                    {userInitials}
                  </button>
                </div>
              </div>
            </header>
          )}

        {/* Data Error Banner */}
        {dataError && (
          <div
            role="alert"
            className="mx-5 sm:mx-8 mt-4 px-4 py-3 rounded-2xl border border-[var(--ll-negative)]/30 bg-[var(--ll-negative-soft)] text-[13px] text-[var(--ll-negative)] flex items-center justify-between gap-3"
          >
            <span className="min-w-0 truncate">{dataError}</span>
            <button
              type="button"
              onClick={() => setDataError(null)}
              className="text-xs font-semibold hover:underline shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Active View */}
        <main className="flex-1 pb-[calc(92px+env(safe-area-inset-bottom))] lg:pb-12">
          {showSettings ? (
            <Suspense fallback={<PanelSkeleton heightClass="h-72" />}>
              <SettingsPanel
                currency={currency}
                onChangeCurrency={handleCurrencyChange}
                homeMode={homeMode}
                onChangeHomeMode={setHomeMode}
                themeMode={themeMode}
                onChangeThemeMode={handleThemeModeChange}
                budgetBehavior={budgetBehavior}
                onChangeBudgetBehavior={handleBudgetBehaviorChange}
                userDisplayName={user.displayName}
                userEmail={user.email}
                isGuest={user.isAnonymous}
                onLinkGoogle={handleLinkGoogle}
                onSignOut={handleSignOut}
                onResetAllData={handleResetAllData}
                accounts={accounts}
                entries={entries}
                budgets={budgets}
                hideTotal={hideTotal}
                onToggleHideTotal={toggleHideTotal}
                onBack={() => setShowSettings(false)}
              />
            </Suspense>
          ) : showBudgets ? (
            <Suspense fallback={<PanelSkeleton heightClass="h-72" />}>
              <BudgetsTimelineView
                budgets={budgets}
                accounts={accounts}
                entries={entries}
                currency={currency}
                budgetBehavior={budgetBehavior}
                hideTotal={hideTotal}
                onBack={() => setShowBudgets(false)}
                onAddBudget={openAddBudget}
                onEditBudget={openEditBudget}
                onDuplicateBudget={(b) => void handleDuplicateBudget(b)}
                onForecast={(b) => openForecast(b)}
                onSetStatus={handleSetBudgetStatus}
                onDeleteBudget={handleDeleteBudget}
              />
            </Suspense>
          ) : showCalendar ? (
            <Suspense fallback={<PanelSkeleton heightClass="h-80" />}>
              <CalendarView
                accounts={accounts}
                entries={entries}
                currency={currency}
                selectedAccountId={selectedAccountId}
                hideTotal={hideTotal}
                onBack={() => setShowCalendar(false)}
                onLogForDate={(iso) => openLogPurchase(undefined, iso)}
                onEditEntry={openEditEntry}
              />
            </Suspense>
          ) : activeTab === 'home' ? (
            <MarginHomeView
              firstName={firstName}
              userInitials={userInitials}
              currency={coverCurrency}
              summary={coverSummary}
              includedCount={coverIncludedCount}
              totalCount={coverTotalCount}
              selectedAccount={selectedAccount}
              activeBudget={activeBudget}
              activeBudgetProgress={activeBudgetProgress}
              coverActiveBudget={coverActiveBudget}
              entries={entries}
              accounts={accounts}
              hideTotal={hideTotal}
              onToggleHideTotal={toggleHideTotal}
              onClearScope={clearAccountFilter}
              homeMode={homeMode}
              onToggleHomeMode={() => setHomeMode((m) => (m === 'split' ? 'expanded' : 'split'))}
              onOpenSettings={openSettingsView}
              onOpenCalendar={openCalendarView}
              onSelectDate={(iso) => setSelectedCalendarDate(iso)}
              onOpenQuickAction={openQuickComposer}
              onOpenActivity={() => handleNavTabSelect('activity')}
              onOpenBudgets={openBudgetsView}
              onOpenAccounts={() => handleNavTabSelect('accounts')}
              onOpenAccountDetail={(id) => {
                void loadAccountDetailView();
                setActiveTab('accounts');
                setSelectedDetailAccountId(id);
                window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
              }}
              onOpenInsights={() => handleNavTabSelect('insights')}
              onAddAccount={openAddAccount}
              onAddBudget={openAddBudget}
              onEditEntry={openEditEntry}
              onSeedSample={handleSeedSample}
              seeding={seeding}
            />
          ) : activeTab === 'insights' ? (
            <Suspense fallback={<PanelSkeleton heightClass="h-80" />}>
              <InsightsView
                accounts={accounts}
                entries={entries}
                currency={currency}
                selectedAccountId={selectedAccountId}
                onSelectAccount={setSelectedAccountId}
                activeBudget={activeBudget}
                activeBudgetProgress={activeBudgetProgress}
                onOpenForecast={() => openForecast()}
                onOpenBudgets={openBudgetsView}
              />
            </Suspense>
          ) : activeTab === 'accounts' ? (
            dataLoading ? (
              <PanelSkeleton heightClass="h-80" />
            ) : detailAccount ? (
              <Suspense fallback={<PanelSkeleton heightClass="h-80" />}>
                <AccountDetailView
                  account={detailAccount}
                  entries={entries}
                  currency={currency}
                  canTransfer={accounts.length >= 2}
                  hideTotal={hideTotal}
                  onBack={() => setSelectedDetailAccountId(null)}
                  onLogPurchase={(id) => openLogPurchase(id)}
                  onLogIncome={(id) => openLogIncome(id)}
                  onTransfer={(id) => openTransfer(id)}
                  onAdjustBalance={(acc) => setAdjustAccount(acc)}
                  onEditAccount={openEditAccount}
                  onToggleInclude={(acc) => handleToggleInclude(acc.id, !isAccountIncluded(acc))}
                  onDeleteAccount={handleDeleteAccount}
                  onEditEntry={openEditEntry}
                />
              </Suspense>
            ) : (
              <Suspense fallback={<PanelSkeleton heightClass="h-80" />}>
                <AccountsDeckView
                  accounts={accounts}
                  entries={entries}
                  currency={currency}
                  hideTotal={hideTotal}
                  onSelectAccountDetail={(id) => {
                    void loadAccountDetailView();
                    setSelectedDetailAccountId(id);
                    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
                  }}
                  onAddAccount={openAddAccount}
                />
              </Suspense>
            )
          ) : (
            <Suspense fallback={<PanelSkeleton heightClass="h-72" />}>
              <ActivityLedgerView
                accounts={accounts}
                entries={entries}
                currency={currency}
                selectedAccountId={selectedAccountId}
                hideTotal={hideTotal}
                onSelectAccount={setSelectedAccountId}
                onEditEntry={openEditEntry}
                onDeleteEntry={handleDeleteEntry}
                onOpenBudgets={openBudgetsView}
              />
            </Suspense>
          )}
        </main>
      </div>

      {/* Mobile Unified Floating Bottom Nav (4 destinations + integrated central Quick Action +) */}
      <nav
        aria-label="Primary navigation"
        className="lg:hidden fixed bottom-[max(12px,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-40 w-[calc(100%-24px)] max-w-[390px] rounded-full px-1.5 py-1 margin-dock-glass touch-manipulation select-none"
      >
        <div className="grid grid-cols-5 items-center h-[52px]">
          {leftNav.map(({ id, label, Icon }) => {
            const active = !showSettings && !showBudgets && !showCalendar && activeTab === id;
            return (
              <button
                key={id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onPointerDown={() => preloadNavTab(id)}
                onClick={() => handleNavTabSelect(id)}
                className={`ll-nav-btn h-full w-full flex flex-col items-center justify-center rounded-full gap-0.5 cursor-pointer transition-colors duration-150 ${
                  active
                    ? 'text-[var(--ll-accent)]'
                    : 'text-[var(--ll-text-muted)] hover:text-[var(--ll-text)]'
                }`}
              >
                <Icon className="w-[19px] h-[19px]" strokeWidth={active ? 2.25 : 1.75} />
                <span
                  className={`text-[10px] leading-none tracking-[-0.01em] whitespace-nowrap ${
                    active ? 'font-semibold text-[var(--ll-text)]' : 'font-medium'
                  }`}
                >
                  {label}
                </span>
              </button>
            );
          })}

          {/* Integrated Central Quick Action + Control */}
          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={openQuickComposer}
              aria-label="Record new transaction"
              className="ll-press margin-fab w-[46px] h-[46px] rounded-full inline-flex items-center justify-center cursor-pointer"
            >
              <Plus className="w-5 h-5" strokeWidth={2.5} />
            </button>
          </div>

          {rightNav.map(({ id, label, Icon }) => {
            const active = !showSettings && !showBudgets && !showCalendar && activeTab === id;
            return (
              <button
                key={id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onPointerDown={() => preloadNavTab(id)}
                onClick={() => handleNavTabSelect(id)}
                className={`ll-nav-btn h-full w-full flex flex-col items-center justify-center rounded-full gap-0.5 cursor-pointer transition-colors duration-150 ${
                  active
                    ? 'text-[var(--ll-accent)]'
                    : 'text-[var(--ll-text-muted)] hover:text-[var(--ll-text)]'
                }`}
              >
                <Icon className="w-[19px] h-[19px]" strokeWidth={active ? 2.25 : 1.75} />
                <span
                  className={`text-[10px] leading-none tracking-[-0.01em] whitespace-nowrap ${
                    active ? 'font-semibold text-[var(--ll-text)]' : 'font-medium'
                  }`}
                >
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Quick Action Bottom Sheet */}
      {quickActionOpen && (
        <Suspense fallback={null}>
          <QuickActionSheet
            open={quickActionOpen}
            accountCount={accounts.length}
            onClose={() => setQuickActionOpen(false)}
            onAddAccount={openAddAccount}
            onSelectAction={(kind) => {
              if (kind === 'balance') {
                const target =
                  (selectedAccountId !== 'all'
                    ? accounts.find((a) => a.id === selectedAccountId)
                    : null) ??
                  (selectedDetailAccountId
                    ? accounts.find((a) => a.id === selectedDetailAccountId)
                    : null) ??
                  accounts[0];
                if (target) {
                  setAdjustAccount(target);
                }
                return;
              }
              openLogWithKind(kind);
            }}
          />
        </Suspense>
      )}

      {/* Lazy Modals / Bottom Sheets */}

      {accountModalOpen && (
        <Suspense fallback={null}>
          <AccountModal
            open={accountModalOpen}
            currency={currency}
            editingAccount={editingAccount}
            adjustmentAffectsBudget={budgetBehavior.adjustmentsAffectBudget}
            onClose={() => setAccountModalOpen(false)}
            onCreate={handleCreateAccount}
            onUpdate={handleUpdateAccount}
          />
        </Suspense>
      )}

      {selectedCalendarDate && (
        <Suspense fallback={null}>
          <DaySpendingModal
            isoDate={selectedCalendarDate}
            accounts={accounts}
            entries={entries}
            currency={currency}
            selectedAccountId={selectedAccountId}
            onClose={() => setSelectedCalendarDate(null)}
            onLogForDate={(iso) => openLogPurchase(undefined, iso)}
            onEditEntry={openEditEntry}
            onDeleteEntry={handleDeleteEntry}
          />
        </Suspense>
      )}

      {budgetModalOpen && (
        <Suspense fallback={null}>
          <BudgetModal
            open={budgetModalOpen}
            currency={currency}
            accounts={accounts}
            editingBudget={editingBudget}
            onClose={() => setBudgetModalOpen(false)}
            onCreate={handleCreateBudget}
            onUpdate={handleUpdateBudget}
            onSetStatus={handleSetBudgetStatus}
            onDelete={handleDeleteBudget}
          />
        </Suspense>
      )}

      {forecastOpen && (
        <Suspense fallback={null}>
          <ForecastModal
            open={forecastOpen}
            currency={currency}
            accounts={accounts}
            entries={entries}
            budget={forecastBudget}
            budgetBehavior={budgetBehavior}
            fallbackAmount={Math.max(0, summary.totalCurrent)}
            onClose={() => setForecastOpen(false)}
          />
        </Suspense>
      )}

      {logModalOpen && (
        <Suspense fallback={null}>
          <LogEntryModal
            open={logModalOpen}
            currency={currency}
            accounts={accounts}
            entries={entries}
            defaultAccountId={logDefaultAccountId}
            defaultKind={logDefaultKind}
            defaultDate={logDefaultDate}
            editingEntry={editingEntry}
            activeBudget={activeBudget}
            activeBudgetProgress={activeBudgetProgress}
            budgetBehavior={budgetBehavior}
            onClose={() => {
              setLogModalOpen(false);
              setEditingEntry(null);
            }}
            onSubmit={handleLogEntry}
            onTransfer={handleTransfer}
            onUpdateEntry={handleEditEntry}
            onDeleteEntry={handleDeleteEntry}
            onSetBalance={handleDirectBalance}
          />
        </Suspense>
      )}

      {adjustAccount !== null && (
        <Suspense fallback={null}>
          <AdjustBalanceModal
            open={adjustAccount !== null}
            currency={currency}
            account={adjustAccount}
            budgetBehavior={budgetBehavior}
            onClose={() => setAdjustAccount(null)}
            onSubmit={handleDirectBalance}
          />
        </Suspense>
      )}

      {/* Non-blocking Saved Toast with Undo */}
      {lastSavedToast && (
        <div
          role="status"
          aria-live="polite"
          className="ll-toast fixed bottom-[calc(76px+env(safe-area-inset-bottom))] lg:bottom-5 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-24px)] max-w-sm rounded-2xl bg-[var(--ll-text)] text-[var(--ll-bg)] px-4 py-2.5 shadow-xl flex items-center justify-between gap-3"
        >
          <div className="min-w-0 text-[12px]">
            <p className="font-semibold truncate">
              Saved{' '}
              <span
                className={`font-mono tabular-nums ${
                  lastSavedToast.amount < 0 ? 'text-[#C8F169]' : 'text-[#27C879]'
                }`}
              >
                {formatMoney(lastSavedToast.amount, currency, { signed: true })}
              </span>
            </p>
            <p className="opacity-75 truncate">
              {lastSavedToast.note || lastSavedToast.category}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void handleUndoLastSaved()}
              className="px-2.5 h-8 text-[11.5px] font-semibold hover:opacity-80 rounded-lg cursor-pointer"
            >
              Undo
            </button>
            <button
              type="button"
              onClick={() => {
                const lastAcc = lastSavedToast.accountId;
                setLastSavedToast(null);
                openLogPurchase(lastAcc);
              }}
              className="px-2.5 h-8 text-[11.5px] font-bold text-[#10120F] bg-[#C8F169] hover:bg-[#B9F45A] rounded-lg whitespace-nowrap cursor-pointer"
            >
              + Another
            </button>
          </div>
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  const [splashReady, setSplashReady] = useState(false);
  const [splashVisible, setSplashVisible] = useState(true);

  useEffect(() => {
    const isEditable = (target: EventTarget | null): boolean => {
      if (!(target instanceof Element)) return false;
      return Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));
    };
    const blockLongPress = (e: Event) => {
      if (!isEditable(e.target)) {
        e.preventDefault();
      }
    };
    document.addEventListener('contextmenu', blockLongPress, { capture: true });
    document.addEventListener('selectstart', blockLongPress, { capture: true });
    return () => {
      document.removeEventListener('contextmenu', blockLongPress, { capture: true });
      document.removeEventListener('selectstart', blockLongPress, { capture: true });
    };
  }, []);

  return (
    <ErrorBoundary>
      <BudgetWorkspace onAuthReady={() => setSplashReady(true)} />
      {splashVisible && (
        <StartupSplash ready={splashReady} onDone={() => setSplashVisible(false)} />
      )}
    </ErrorBoundary>
  );
}

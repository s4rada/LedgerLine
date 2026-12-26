import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  linkWithPopup,
  onAuthStateChanged,
  signInAnonymously,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Calendar,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Home,
  Menu,
  Plus,
  Sparkles,
  Wallet,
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
  type UpdateAccountInput,
} from './lib/budgetService';
import {
  computeAccountMetrics,
  computeBudgetProgress,
  formatDateRangeShort,
  formatMoney,
  formatPercent,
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
import { AccountsCarousel } from './components/AccountsCarousel';
import { WeeklyCalendarStrip } from './components/WeeklyCalendarStrip';
import { LedgerlineLogo } from './components/LedgerlineLogo';
import coverIllustration from './assets/images/ledgerline_cover_faceless_1798250248337.jpg';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { StartupSplash } from './components/StartupSplash';
import { runNovaCircleReveal } from './lib/novaReveal';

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
const AccountsPopupModal = lazy(() =>
  import('./components/AccountsPopupModal').then((m) => ({ default: m.AccountsPopupModal })),
);
const SpendingCalendar = lazy(() =>
  import('./components/SpendingCalendar').then((m) => ({ default: m.SpendingCalendar })),
);
const DaySpendingModal = lazy(() =>
  import('./components/DaySpendingModal').then((m) => ({ default: m.DaySpendingModal })),
);
const loadAccountsDistributionCard = () =>
  import('./components/AccountsDistributionCard').then((m) => ({
    default: m.AccountsDistributionCard,
  }));
const loadWeeklyAnalyticsPanel = () =>
  import('./components/WeeklyAnalyticsPanel').then((m) => ({ default: m.WeeklyAnalyticsPanel }));
const loadChartsPanel = () =>
  import('./components/ChartsPanel').then((m) => ({ default: m.ChartsPanel }));
const loadThresholdOverview = () =>
  import('./components/ThresholdOverview').then((m) => ({ default: m.ThresholdOverview }));
const loadLedgerTable = () =>
  import('./components/LedgerTable').then((m) => ({ default: m.LedgerTable }));
const loadBudgetHistoryPanel = () =>
  import('./components/BudgetHistoryPanel').then((m) => ({ default: m.BudgetHistoryPanel }));
const loadSettingsPanel = () =>
  import('./components/SettingsPanel').then((m) => ({ default: m.SettingsPanel }));

const AccountsDistributionCard = lazy(loadAccountsDistributionCard);
const WeeklyAnalyticsPanel = lazy(loadWeeklyAnalyticsPanel);
const ChartsPanel = lazy(loadChartsPanel);
const ThresholdOverview = lazy(loadThresholdOverview);
const LedgerTable = lazy(loadLedgerTable);
const BudgetHistoryPanel = lazy(loadBudgetHistoryPanel);
const BudgetModal = lazy(() =>
  import('./components/BudgetModal').then((m) => ({ default: m.BudgetModal })),
);
const ForecastModal = lazy(() =>
  import('./components/ForecastModal').then((m) => ({ default: m.ForecastModal })),
);
const SettingsPanel = lazy(loadSettingsPanel);

function preloadNavTab(tab: NavTab): void {
  if (tab === 'analytics') {
    void loadAccountsDistributionCard();
    void loadWeeklyAnalyticsPanel();
    void loadChartsPanel();
    void loadLedgerTable();
    void loadBudgetHistoryPanel();
  } else if (tab === 'accounts') {
    void loadThresholdOverview();
  } else if (tab === 'settings') {
    void loadSettingsPanel();
  }
}

function PanelSkeleton({ heightClass = 'h-56' }: { heightClass?: string }) {
  return (
    <div
      className={`${heightClass} w-full bg-white border border-slate-200/80 rounded-2xl animate-pulse`}
      aria-hidden="true"
    />
  );
}

type NavTab = 'home' | 'analytics' | 'accounts' | 'settings';
type HomeMode = 'split' | 'expanded';

function BudgetWorkspace({ onAuthReady }: { onAuthReady?: () => void }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const [seededDemo, setSeededDemo] = useState(false);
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
  const [analyticsView, setAnalyticsView] = useState<'overview' | 'activity'>('overview');
  const [activityView, setActivityView] = useState<'entries' | 'budgets'>('entries');
  const [homeMode, setHomeMode] = useState<HomeMode>('split');
  const [selectedAccountId, setSelectedAccountId] = useState<string | 'all'>('all');
  const [seeding, setSeeding] = useState(false);

  // Gently preload lightweight tabs on idle (skipping heavy Recharts chunk until Analytics intent).
  useEffect(() => {
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (conn?.saveData) return;
    const warm = () => {
      void loadLedgerTable();
      void loadThresholdOverview();
      void loadSettingsPanel();
    };
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(warm, { timeout: 2500 });
      return () => w.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(warm, 1400);
    return () => window.clearTimeout(timer);
  }, []);

  const handleNavTabSelect = (nextTab: NavTab, originEl?: HTMLElement | null) => {
    preloadNavTab(nextTab);
    if (nextTab === activeTab) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    runNovaCircleReveal(originEl, () => {
      setActiveTab(nextTab);
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    });
  };

  // Modals / Mobile Bottom Sheets
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);

  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [editingBudget, setEditingBudget] = useState<TimeBudget | null>(null);

  const [logModalOpen, setLogModalOpen] = useState(false);
  const [logDefaultAccountId, setLogDefaultAccountId] = useState<string | null>(null);
  const [logDefaultDate, setLogDefaultDate] = useState<string | null>(null);
  const [editingEntry, setEditingEntry] = useState<LedgerEntry | null>(null);

  const [adjustAccount, setAdjustAccount] = useState<Account | null>(null);

  const [accountsPopupOpen, setAccountsPopupOpen] = useState(false);
  const [accountsPopupInitialId, setAccountsPopupInitialId] = useState<string | null>(null);

  const [forecastOpen, setForecastOpen] = useState(false);
  const [forecastBudget, setForecastBudget] = useState<TimeBudget | null>(null);
  const [selectedCalendarDate, setSelectedCalendarDate] = useState<string | null>(null);
  const homePagerRef = useRef<HTMLDivElement | null>(null);
  const [homePage, setHomePage] = useState<'main' | 'calendar'>('main');
  const bottomCardRef = useRef<HTMLDivElement | null>(null);
  const [bottomCardPage, setBottomCardPage] = useState<'budget' | 'total'>('budget');
  const [hideTotal, setHideTotalState] = useState<boolean>(() => getHideTotal());
  const [themeMode, setThemeModeState] = useState<ThemeMode>(() => getThemeMode());
  const [budgetBehavior, setBudgetBehavior] = useState<BudgetBehaviorSettings>(() =>
    getBudgetBehaviorSettings(),
  );
  const [cachedSummary, setCachedSummary] = useState<CachedCoverSummary | null>(null);
  const [lastSavedToast, setLastSavedToast] = useState<LoggedEntryResult | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const page1Ref = useRef<HTMLDivElement | null>(null);
  const homeMainRef = useRef<HTMLElement | null>(null);
  const lastNonZeroScrollAtRef = useRef<number>(0);

  // Shared-element morph refs & metrics across Cover (t=0) <-> Expanded Dashboard (t=1)
  interface RectBox {
    x: number;
    y: number;
    w: number;
    h: number;
  }
  interface LogoMetrics {
    x0: number;
    y0: number;
    w0: number;
    h0: number;
    coverArrowWidth: number;
    x1: number;
    y1: number;
    w1: number;
    h1: number;
    headerArrowWidth: number;
    scale1: number;
    headerH: number;
    halfH: number;
    coverCard: RectBox | null;
    homeCard: RectBox | null;
    coverWeek: RectBox | null;
    homeWeek: RectBox | null;
  }
  const coverHeaderShellRef = useRef<HTMLDivElement | null>(null);
  const coverHeaderTintRef = useRef<HTMLDivElement | null>(null);
  const coverArtLayerRef = useRef<HTMLDivElement | null>(null);
  const coverTopBarRef = useRef<HTMLDivElement | null>(null);
  const coverTopActionsRef = useRef<HTMLDivElement | null>(null);
  const headerTopActionsRef = useRef<HTMLDivElement | null>(null);
  const headerSpacerRef = useRef<HTMLDivElement | null>(null);
  const coverLogoBtnRef = useRef<HTMLButtonElement | null>(null);
  const coverLogoAnchorRef = useRef<HTMLDivElement | null>(null);
  const coverSubtitleAnchorRef = useRef<HTMLSpanElement | null>(null);
  const coverArrowAnchorRef = useRef<HTMLSpanElement | null>(null);
  const headerLogoAnchorRef = useRef<HTMLButtonElement | null>(null);
  const headerArrowAnchorRef = useRef<HTMLSpanElement | null>(null);
  const headerExtraRef = useRef<HTMLDivElement | null>(null);
  const morphLogoRef = useRef<HTMLDivElement | null>(null);
  const morphArrowRef = useRef<HTMLSpanElement | null>(null);
  const morphShaftRef = useRef<HTMLSpanElement | null>(null);
  const morphPathRef = useRef<SVGPathElement | null>(null);
  const morphSubtitleRef = useRef<HTMLSpanElement | null>(null);
  const bottomCardSectionRef = useRef<HTMLElement | null>(null);
  const homeExpandedLayerRef = useRef<HTMLDivElement | null>(null);
  const homeLowerContentRef = useRef<HTMLDivElement | null>(null);

  // Shared-element anchor & overlay refs (Budget/Total <-> Net Total card, Compact <-> Detailed week strip)
  const coverCardAnchorRef = useRef<HTMLDivElement | null>(null);
  const homeCardAnchorRef = useRef<HTMLElement | null>(null);
  const coverWeekAnchorRef = useRef<HTMLDivElement | null>(null);
  const homeWeekAnchorRef = useRef<HTMLDivElement | null>(null);
  const morphCardRef = useRef<HTMLDivElement | null>(null);
  const morphCardBgRef = useRef<HTMLDivElement | null>(null);
  const morphCardFromRef = useRef<HTMLDivElement | null>(null);
  const morphCardToRef = useRef<HTMLDivElement | null>(null);
  const morphWeekRef = useRef<HTMLDivElement | null>(null);
  const morphWeekTotalsRef = useRef<HTMLDivElement | null>(null);

  const logoMetricsRef = useRef<LogoMetrics | null>(null);
  const lastMorphRef = useRef<{
    morphTransform: string;
    morphWidth: string;
    arrowWidth: string;
    shaftHeight: string;
    strokeWidth: string;
    subOpacity: string;
    subTransform: string;
    staticHidden: boolean;
    modeState: 'split' | 'morph' | 'expanded' | '';
  }>({
    morphTransform: '',
    morphWidth: '',
    arrowWidth: '',
    shaftHeight: '',
    strokeWidth: '',
    subOpacity: '',
    subTransform: '',
    staticHidden: false,
    modeState: '',
  });

  const springPosRef = useRef<number>(0);
  const springVelRef = useRef<number>(0);
  const springTargetRef = useRef<number>(0);
  const springRafRef = useRef<number | null>(null);
  const isDraggingVerticalRef = useRef<boolean>(false);
  const wasShowingViewportRef = useRef<boolean>(false);

  const anyModalOpen =
    accountModalOpen ||
    budgetModalOpen ||
    logModalOpen ||
    adjustAccount !== null ||
    accountsPopupOpen ||
    forecastOpen ||
    selectedCalendarDate !== null;

  const getViewportHeight = () => {
    const h = page1Ref.current?.clientHeight;
    return h && h > 100 ? h : window.innerHeight;
  };

  const rubberBand = (offset: number, range: number) => {
    if (offset === 0 || range <= 0) return 0;
    const abs = Math.abs(offset);
    const damped = (abs * range) / (abs + range);
    return offset < 0 ? -damped : damped;
  };

  const toRelRect = (el: HTMLElement | null, pageRect: DOMRect, offsetY = 0): RectBox | null => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return null;
    return {
      x: r.left - pageRect.left,
      y: r.top - pageRect.top - offsetY,
      w: r.width,
      h: r.height,
    };
  };

  const measureLogoPositions = (): LogoMetrics | null => {
    const pageEl = page1Ref.current;
    const coverEl = coverLogoAnchorRef.current;
    const headerEl = headerLogoAnchorRef.current;
    if (!pageEl || !coverEl || !headerEl) return null;

    const pageRect = pageEl.getBoundingClientRect();
    if (pageRect.height === 0 || pageRect.width === 0) return null;

    const h = pageRect.height;
    const halfH = h * 0.5;
    const spacerRect = headerSpacerRef.current?.getBoundingClientRect();
    const headerH = spacerRect && spacerRect.height > 20 ? spacerRect.height : 48;

    // coverHeaderShellRef stays permanently welded to top: 0 when posPx >= 0.
    const posPx = springPosRef.current;
    const rawT = Math.max(0, Math.min(1, -posPx / h));
    const smoothT = rawT * rawT * (3 - 2 * rawT);
    const curShift = posPx > 0 ? 0 : -(halfH - headerH) * smoothT;
    const bottomShift = posPx > 0 ? posPx : 0;

    const coverRect = coverEl.getBoundingClientRect();
    const headerRect = headerEl.getBoundingClientRect();
    if (coverRect.height === 0 || headerRect.height === 0) return null;

    const coverArrowRect = coverArrowAnchorRef.current?.getBoundingClientRect();
    const headerArrowRect = headerArrowAnchorRef.current?.getBoundingClientRect();

    // Header top bar counter-translates so its screen position is always pinned at t=1.
    const x0 = coverRect.left - pageRect.left;
    const y0 = coverRect.top - pageRect.top - curShift;
    const w0 = coverRect.width;
    const h0 = coverRect.height;
    const coverArrowWidth = coverArrowRect ? coverArrowRect.width : 0;

    const x1 = headerRect.left - pageRect.left;
    const y1 = headerRect.top - pageRect.top;
    const w1 = headerRect.width;
    const h1 = headerRect.height;
    const headerArrowWidth = headerArrowRect ? headerArrowRect.width : 0;

    const scale1 = h0 > 0 ? h1 / h0 : 0.25;

    // Include homeMain scroll offset only when at top so anchors align when expanding/collapsing.
    const homeScroll = homeMainRef.current?.scrollTop ?? 0;
    const coverCard = toRelRect(coverCardAnchorRef.current, pageRect, bottomShift);
    const homeCard = toRelRect(homeCardAnchorRef.current, pageRect, -homeScroll);
    const coverWeek = toRelRect(coverWeekAnchorRef.current, pageRect, bottomShift);
    const homeWeek = toRelRect(homeWeekAnchorRef.current, pageRect, -homeScroll);

    const metrics: LogoMetrics = {
      x0,
      y0,
      w0,
      h0,
      coverArrowWidth,
      x1,
      y1,
      w1,
      h1,
      headerArrowWidth,
      scale1,
      headerH,
      halfH,
      coverCard,
      homeCard,
      coverWeek,
      homeWeek,
    };

    logoMetricsRef.current = metrics;
    lastMorphRef.current.morphTransform = '';

    if (morphLogoRef.current && w0 > 0) {
      const nextW = `${w0.toFixed(1)}px`;
      if (lastMorphRef.current.morphWidth !== nextW) {
        lastMorphRef.current.morphWidth = nextW;
        morphLogoRef.current.style.width = nextW;
      }
    }

    // Size shared-element morph layers ONCE during measurement (never inside rAF frames)
    if (morphCardRef.current && homeCard) {
      morphCardRef.current.style.width = `${Math.max(1, homeCard.w).toFixed(1)}px`;
      morphCardRef.current.style.height = `${Math.max(1, homeCard.h).toFixed(1)}px`;
    }
    if (morphCardBgRef.current && homeCard) {
      morphCardBgRef.current.style.width = `${Math.max(1, homeCard.w).toFixed(1)}px`;
      morphCardBgRef.current.style.height = `${Math.max(1, homeCard.h).toFixed(1)}px`;
    }
    if (morphWeekRef.current && homeWeek) {
      morphWeekRef.current.style.width = `${Math.max(1, homeWeek.w).toFixed(1)}px`;
      morphWeekRef.current.style.height = `${Math.max(1, homeWeek.h).toFixed(1)}px`;
    }

    return metrics;
  };

  const updateMorphLogo = (posPx: number) => {
    const morphEl = morphLogoRef.current;
    if (!morphEl) return;

    let metrics = logoMetricsRef.current;
    if (!metrics) {
      metrics = measureLogoPositions();
      if (!metrics) return;
    }

    const h = getViewportHeight();
    if (h <= 0) return;

    // t = 0 at Cover (posPx = 0), t = 1 at Home Dashboard (posPx = -h)
    const rawT = Math.max(0, Math.min(1, -posPx / h));
    // Hermite smoothstep for silky natural acceleration/deceleration
    const smoothT = rawT * rawT * (3 - 2 * rawT);
    const isMorphing = rawT > 0.002 && rawT < 0.998;
    const isExpandedRest = rawT >= 0.998;
    const isSplitRest = rawT <= 0.002;
    const nextState: 'split' | 'morph' | 'expanded' = isMorphing
      ? 'morph'
      : isExpandedRest
        ? 'expanded'
        : 'split';

    const cache = lastMorphRef.current;
    const { headerH, halfH } = metrics;

    // 1. Pinned Shrinking Orange Header Shell — ALWAYS welded to y=0 / notification bar (never drops down to reveal black)
    const headerShift = posPx > 0 ? 0 : -(halfH - headerH) * smoothT;
    const shellEl = coverHeaderShellRef.current;
    if (shellEl) {
      shellEl.style.transform = `translate3d(0, ${headerShift.toFixed(1)}px, 0)`;
    }
    if (coverTopBarRef.current) {
      coverTopBarRef.current.style.transform = `translate3d(0, ${(-headerShift).toFixed(1)}px, 0)`;
    }
    if (coverArtLayerRef.current) {
      const pullShift = posPx > 0 ? Math.min(28, posPx * 0.25) : 0;
      const artOp = Math.max(0, 1 - rawT * 1.65);
      coverArtLayerRef.current.style.opacity = artOp.toFixed(3);
      coverArtLayerRef.current.style.transform =
        posPx > 0
          ? `translate3d(0, ${pullShift.toFixed(1)}px, 0)`
          : `translate3d(0, ${(smoothT * 18).toFixed(1)}px, 0) scale(${(1 - smoothT * 0.05).toFixed(4)})`;
    }
    if (coverHeaderTintRef.current) {
      coverHeaderTintRef.current.style.opacity = Math.max(0, 1 - rawT * 1.35).toFixed(3);
    }
    if (coverTopActionsRef.current) {
      const op = Math.max(0, 1 - rawT * 2.4);
      coverTopActionsRef.current.style.opacity = op.toFixed(3);
      coverTopActionsRef.current.style.pointerEvents = rawT < 0.3 ? 'auto' : 'none';
      coverTopActionsRef.current.style.transform = `translate3d(0, ${(smoothT * -6).toFixed(1)}px, 0)`;
    }
    if (headerTopActionsRef.current) {
      const op = Math.max(0, Math.min(1, (rawT - 0.35) / 0.55));
      headerTopActionsRef.current.style.opacity = op.toFixed(3);
      headerTopActionsRef.current.style.pointerEvents = rawT > 0.6 ? 'auto' : 'none';
      headerTopActionsRef.current.style.transform = `translate3d(0, ${((1 - smoothT) * 6).toFixed(1)}px, 0)`;
    }
    if (coverLogoBtnRef.current) {
      coverLogoBtnRef.current.style.pointerEvents = rawT < 0.08 ? 'auto' : 'none';
    }

    // 2. Morphing Shared LEDGERLINE Logo (Cover bottom-left <-> Header top-left)
    let curX: number;
    let curY: number;
    let curScale: number;

    if (posPx > 0) {
      curX = metrics.x0;
      curY = metrics.y0 + Math.min(20, posPx * 0.18);
      curScale = 1;
    } else if (posPx < -h) {
      curX = metrics.x1;
      curY = metrics.y1;
      curScale = metrics.scale1;
    } else {
      curX = metrics.x0 + (metrics.x1 - metrics.x0) * smoothT;
      curY = metrics.y0 + (metrics.y1 - metrics.y0) * smoothT;
      curScale = 1 + (metrics.scale1 - 1) * smoothT;
    }

    const nextTransform = `translate3d(${curX.toFixed(1)}px, ${curY.toFixed(1)}px, 0) scale(${curScale.toFixed(4)})`;
    if (cache.morphTransform !== nextTransform) {
      cache.morphTransform = nextTransform;
      morphEl.style.transform = nextTransform;
    }

    if (!cache.staticHidden) {
      cache.staticHidden = true;
      morphEl.style.opacity = '1';
      if (coverLogoAnchorRef.current) {
        coverLogoAnchorRef.current.style.opacity = '0';
      }
      if (coverSubtitleAnchorRef.current) {
        coverSubtitleAnchorRef.current.style.opacity = '0';
      }
    }

    if (metrics.scale1 > 0 && metrics.w1 > 0 && metrics.w0 > 0) {
      const targetUnscaledLogoW = metrics.w1 / metrics.scale1;
      const curLogoW = metrics.w0 + (targetUnscaledLogoW - metrics.w0) * smoothT;
      const nextWidth = `${curLogoW.toFixed(1)}px`;
      if (cache.morphWidth !== nextWidth) {
        cache.morphWidth = nextWidth;
        morphEl.style.width = nextWidth;
      }
    }

    if (morphArrowRef.current && metrics.coverArrowWidth > 0 && metrics.headerArrowWidth > 0) {
      const targetUnscaledArrowW = metrics.headerArrowWidth / metrics.scale1;
      const curArrowW =
        metrics.coverArrowWidth + (targetUnscaledArrowW - metrics.coverArrowWidth) * smoothT;
      const nextArrowW = `${curArrowW.toFixed(1)}px`;
      if (cache.arrowWidth !== nextArrowW) {
        cache.arrowWidth = nextArrowW;
        morphArrowRef.current.style.width = nextArrowW;
      }
    }

    if (morphShaftRef.current) {
      const targetUnscaledShaftH = 1.85 / metrics.scale1;
      const curShaftH = 3.25 + (targetUnscaledShaftH - 3.25) * smoothT;
      const nextShaftH = `${curShaftH.toFixed(2)}px`;
      if (cache.shaftHeight !== nextShaftH) {
        cache.shaftHeight = nextShaftH;
        morphShaftRef.current.style.height = nextShaftH;
      }
    }
    if (morphPathRef.current) {
      const curStroke = 3.25 + (1.85 - 3.25) * smoothT;
      const nextStroke = curStroke.toFixed(2);
      if (cache.strokeWidth !== nextStroke) {
        cache.strokeWidth = nextStroke;
        morphPathRef.current.setAttribute('stroke-width', nextStroke);
      }
    }

    if (morphSubtitleRef.current) {
      const subOpacity = Math.max(0, 1 - rawT * 2.85).toFixed(3);
      const subTransform = `translate3d(0, ${(rawT * -8).toFixed(1)}px, 0)`;
      if (cache.subOpacity !== subOpacity) {
        cache.subOpacity = subOpacity;
        morphSubtitleRef.current.style.opacity = subOpacity;
      }
      if (cache.subTransform !== subTransform) {
        cache.subTransform = subTransform;
        morphSubtitleRef.current.style.transform = subTransform;
      }
    }

    // 3. Cover Resting Lower Half & Dashboard Scroll Layer visibility
    const bottomCardSection = bottomCardSectionRef.current;
    if (bottomCardSection) {
      const pullDown = posPx > 0 ? Math.min(24, posPx * 0.22) : 0;
      bottomCardSection.style.transform =
        pullDown > 0 ? `translate3d(0, ${pullDown.toFixed(1)}px, 0)` : 'none';
      const bgOp = isSplitRest ? 1 : isExpandedRest ? 0 : Math.max(0, 1 - rawT * 2.1);
      bottomCardSection.style.opacity = bgOp.toFixed(3);
      bottomCardSection.style.pointerEvents = isSplitRest ? 'auto' : 'none';
    }

    const homeLayer = homeExpandedLayerRef.current;
    if (homeLayer) {
      const homeOp = isExpandedRest ? 1 : isSplitRest || posPx >= 0 ? 0 : Math.min(1, rawT * 1.45);
      homeLayer.style.opacity = homeOp.toFixed(3);
      homeLayer.style.pointerEvents = isExpandedRest ? 'auto' : 'none';
    }

    // Lower dashboard sections (AccountsCarousel + compact 5-entry Activity) rise below the transforming week strip
    const lowerEl = homeLowerContentRef.current;
    if (lowerEl) {
      if (isExpandedRest) {
        lowerEl.style.opacity = '1';
        lowerEl.style.transform = 'none';
      } else if (isSplitRest) {
        lowerEl.style.opacity = '0';
        lowerEl.style.transform = 'translate3d(0, 56px, 0)';
      } else {
        const lowerT = Math.max(0, Math.min(1, (rawT - 0.16) / 0.72));
        const lowerSmooth = lowerT * lowerT * (3 - 2 * lowerT);
        lowerEl.style.opacity = lowerSmooth.toFixed(3);
        lowerEl.style.transform = `translate3d(0, ${((1 - lowerSmooth) * 56).toFixed(1)}px, 0)`;
      }
    }

    // 4. Shared-Element Morph: Cover Budget/Total Card <-> Dashboard Total Net Balance & Safe Buffer Card
    const hasCardMorph = Boolean(metrics.coverCard && metrics.homeCard);
    const hasWeekMorph = Boolean(metrics.coverWeek && metrics.homeWeek);
    const coverCardEl = coverCardAnchorRef.current;
    const homeCardEl = homeCardAnchorRef.current;
    const coverWeekEl = coverWeekAnchorRef.current;
    const homeWeekEl = homeWeekAnchorRef.current;
    const mCard = morphCardRef.current;
    const mCardBg = morphCardBgRef.current;
    const mWeek = morphWeekRef.current;

    if (cache.modeState !== nextState) {
      cache.modeState = nextState;
      if (coverCardEl) coverCardEl.style.opacity = isMorphing && hasCardMorph ? '0' : '1';
      if (homeCardEl) homeCardEl.style.opacity = isMorphing && hasCardMorph ? '0' : '1';
      if (coverWeekEl) coverWeekEl.style.opacity = isMorphing && hasWeekMorph ? '0' : '1';
      if (homeWeekEl) homeWeekEl.style.opacity = isMorphing && hasWeekMorph ? '0' : '1';
      if (mCard) {
        mCard.style.opacity = isMorphing && hasCardMorph ? '1' : '0';
      }
      if (mCardBg) {
        mCardBg.style.opacity = isMorphing && hasCardMorph ? '1' : '0';
      }
      if (mWeek) {
        mWeek.style.opacity = isMorphing && hasWeekMorph ? '1' : '0';
      }
    }

    // GPU-only transform + opacity (zero width/height/borderRadius/boxShadow layout thrash per frame)
    if (isMorphing && mCard && metrics.coverCard && metrics.homeCard) {
      const c0 = metrics.coverCard;
      const c1 = metrics.homeCard;
      const x = c0.x + (c1.x - c0.x) * smoothT;
      const y = c0.y + (c1.y - c0.y) * smoothT;

      if (mCardBg) {
        const sx = (c0.w + (c1.w - c0.w) * smoothT) / Math.max(1, c1.w);
        const sy = (c0.h + (c1.h - c0.h) * smoothT) / Math.max(1, c1.h);
        mCardBg.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
        mCardBg.style.opacity = Math.min(1, 0.4 + smoothT * 0.6).toFixed(3);
      }

      mCard.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;

      if (morphCardFromRef.current) {
        const fromOp = Math.max(0, 1 - rawT / 0.48);
        morphCardFromRef.current.style.opacity = fromOp.toFixed(3);
        morphCardFromRef.current.style.transform = `translate3d(0, ${(-smoothT * 10).toFixed(1)}px, 0)`;
      }
      if (morphCardToRef.current) {
        const toOp = Math.max(0, Math.min(1, (rawT - 0.16) / 0.6));
        const toScale = 0.96 + 0.04 * smoothT;
        morphCardToRef.current.style.opacity = toOp.toFixed(3);
        morphCardToRef.current.style.transform = `translate3d(0, ${((1 - smoothT) * 10).toFixed(1)}px, 0) scale(${toScale.toFixed(4)})`;
      }
    }

    // 5. Shared-Element Morph: Compact Week Strip <-> Detailed Week Strip (GPU transform only)
    if (isMorphing && mWeek && metrics.coverWeek && metrics.homeWeek) {
      const w0 = metrics.coverWeek;
      const w1 = metrics.homeWeek;
      const x = w0.x + (w1.x - w0.x) * smoothT;
      const y = w0.y + (w1.y - w0.y) * smoothT;
      const sx = (w0.w + (w1.w - w0.w) * smoothT) / Math.max(1, w1.w);
      const scaleUniform = 0.94 + 0.06 * smoothT;

      mWeek.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${Math.min(1.04, sx * 0.999).toFixed(4)}, ${scaleUniform.toFixed(4)})`;

      if (morphWeekTotalsRef.current) {
        const totOp = Math.max(0, Math.min(1, (rawT - 0.28) / 0.56));
        morphWeekTotalsRef.current.style.opacity = totOp.toFixed(3);
        morphWeekTotalsRef.current.style.transform = `translate3d(${((1 - smoothT) * 8).toFixed(1)}px, 0, 0)`;
      }
    }
  };

  const paintTrack = (posPx: number, _velPx: number) => {
    updateMorphLogo(posPx);
  };

  const stopSpring = () => {
    if (springRafRef.current !== null) {
      window.cancelAnimationFrame(springRafRef.current);
      springRafRef.current = null;
    }
  };

  const launchSpring = (targetPx: number) => {
    springTargetRef.current = targetPx;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      stopSpring();
      springPosRef.current = targetPx;
      springVelRef.current = 0;
      paintTrack(targetPx, 0);
      return;
    }
    if (springRafRef.current !== null) return;

    // Critically damped spring — crisp iOS snap with zero gap-creating bounce overshoot
    const STIFFNESS = 320;
    const DAMPING = 35;
    let lastTime = performance.now();

    const tick = (now: number) => {
      if (isDraggingVerticalRef.current) {
        springRafRef.current = null;
        return;
      }

      const rawDt = Math.min(0.032, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      // Two semi-implicit Euler sub-steps keep spring physics identical across 60Hz/120Hz displays
      const subDt = rawDt / 2;
      let pos = springPosRef.current;
      let vel = springVelRef.current;
      const target = springTargetRef.current;

      for (let i = 0; i < 2; i += 1) {
        const accel = -STIFFNESS * (pos - target) - DAMPING * vel;
        vel += accel * subDt;
        pos += vel * subDt;
      }

      springPosRef.current = pos;
      springVelRef.current = vel;
      paintTrack(pos, vel);

      if (Math.abs(pos - target) < 0.35 && Math.abs(vel) < 4) {
        springPosRef.current = target;
        springVelRef.current = 0;
        paintTrack(target, 0);
        springRafRef.current = null;
        return;
      }

      springRafRef.current = window.requestAnimationFrame(tick);
    };

    springRafRef.current = window.requestAnimationFrame(tick);
  };

  useEffect(() => {
    return () => stopSpring();
  }, []);

  const isHomeViewportVisible = activeTab === 'home' && (!dataLoading || cachedSummary !== null);

  useLayoutEffect(() => {
    if (!isHomeViewportVisible) {
      wasShowingViewportRef.current = false;
      logoMetricsRef.current = null;
      lastMorphRef.current.staticHidden = false;
      lastMorphRef.current.morphTransform = '';
      lastMorphRef.current.modeState = '';
      stopSpring();
      return;
    }

    measureLogoPositions();

    const h = getViewportHeight();
    const target = homeMode === 'expanded' ? -h : 0;

    if (!wasShowingViewportRef.current) {
      wasShowingViewportRef.current = true;
      stopSpring();
      springPosRef.current = target;
      springVelRef.current = 0;
      paintTrack(target, 0);
    } else {
      launchSpring(target);
    }

    const rafId = window.requestAnimationFrame(() => {
      measureLogoPositions();
      paintTrack(springPosRef.current, 0);
    });

    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
    let disposed = false;
    if (fonts?.ready) {
      void fonts.ready.then(() => {
        if (disposed) return;
        measureLogoPositions();
        paintTrack(springPosRef.current, 0);
      });
    }

    if (homeMode === 'expanded') {
      if (homeMainRef.current) {
        homeMainRef.current.scrollTop = 0;
      }
      return () => {
        disposed = true;
        window.cancelAnimationFrame(rafId);
      };
    }

    const timer = window.setTimeout(() => {
      if (homeMainRef.current) {
        homeMainRef.current.scrollTop = 0;
      }
    }, 480);
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      window.cancelAnimationFrame(rafId);
    };
  }, [homeMode, isHomeViewportVisible, accounts.length, bottomCardPage]);

  useEffect(() => {
    if (!isHomeViewportVisible || !page1Ref.current) return;
    const observer = new ResizeObserver(() => {
      measureLogoPositions();
      if (isDraggingVerticalRef.current || springRafRef.current !== null) return;
      const h = getViewportHeight();
      const target = homeMode === 'expanded' ? -h : 0;
      springPosRef.current = target;
      springTargetRef.current = target;
      paintTrack(target, 0);
    });
    observer.observe(page1Ref.current);
    return () => observer.disconnect();
  }, [isHomeViewportVisible, homeMode]);

  useEffect(() => {
    const isHomeMainActive =
      isHomeViewportVisible && homePage === 'main' && !anyModalOpen;

    if (!isHomeMainActive) return;

    let touchStartX = 0;
    let touchStartY = 0;
    let lastTouchY = 0;
    let lastTouchTime = 0;
    let instantVy = 0;
    let dragStartPos = 0;
    let touchAxis: 'horizontal' | 'vertical' | null = null;
    let eligibleForVerticalDrag = false;

    let wheelIdleTimer: number | null = null;
    let wheelGestureActive = false;
    let lastWheelTime = 0;
    let wheelVel = 0;

    const resetTouch = () => {
      touchAxis = null;
      eligibleForVerticalDrag = false;
      isDraggingVerticalRef.current = false;
    };

    const triggerSwitch = (nextMode: HomeMode, initialVelPxPerSec = 0) => {
      const h = getViewportHeight();
      const target = nextMode === 'expanded' ? -h : 0;
      if (initialVelPxPerSec !== 0) {
        springVelRef.current = initialVelPxPerSec;
      }
      if (nextMode === 'expanded' && homeMainRef.current) {
        homeMainRef.current.scrollTop = 0;
      }
      launchSpring(target);
      setHomeMode(nextMode);
    };

    const settleFromPosition = (velPxPerSec: number, isWheel: boolean) => {
      const h = getViewportHeight();
      const pos = springPosRef.current;
      const clampedVel = Math.max(-3200, Math.min(3200, velPxPerSec));
      springVelRef.current = clampedVel;

      const minDist = isWheel ? 28 : h * 0.22;
      const flickDist = isWheel ? 14 : 18;
      const flickVel = isWheel ? 220 : 260;

      if (homeMode === 'split') {
        if (pos <= -minDist || (pos <= -flickDist && clampedVel <= -flickVel)) {
          triggerSwitch('expanded', clampedVel);
        } else {
          launchSpring(0);
        }
      } else {
        if (pos >= -h + minDist || (pos >= -h + flickDist && clampedVel >= flickVel)) {
          triggerSwitch('split', clampedVel);
        } else {
          launchSpring(-h);
        }
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('[role="dialog"], nav')) return;

      if (wheelIdleTimer !== null) {
        window.clearTimeout(wheelIdleTimer);
        wheelIdleTimer = null;
      }
      wheelGestureActive = false;

      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
      lastTouchY = touchStartY;
      lastTouchTime = performance.now();
      instantVy = 0;
      touchAxis = null;

      if (homeMode === 'split') {
        eligibleForVerticalDrag = true;
      } else {
        const mainEl = homeMainRef.current;
        eligibleForVerticalDrag = !mainEl || mainEl.scrollTop <= 2;
      }

      if (eligibleForVerticalDrag) {
        stopSpring();
        measureLogoPositions();
        springVelRef.current = 0;
        dragStartPos = springPosRef.current;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!eligibleForVerticalDrag || e.touches.length !== 1) return;
      const now = performance.now();
      const clientX = e.touches[0].clientX;
      const clientY = e.touches[0].clientY;
      const dx = clientX - touchStartX;
      const dy = clientY - touchStartY;

      if (!touchAxis) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 6) return;
        touchAxis = Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical';
      }

      if (touchAxis !== 'vertical') return;

      const dt = Math.max(4, now - lastTouchTime);
      const sampleVy = ((clientY - lastTouchY) / dt) * 1000;
      instantVy = instantVy * 0.45 + sampleVy * 0.55;
      lastTouchY = clientY;
      lastTouchTime = now;

      const h = getViewportHeight();

      if (homeMode === 'expanded') {
        const mainEl = homeMainRef.current;
        if (mainEl && mainEl.scrollTop > 2 && !isDraggingVerticalRef.current) {
          resetTouch();
          return;
        }
        if (dy < 0 && !isDraggingVerticalRef.current && springPosRef.current <= -h + 1) {
          eligibleForVerticalDrag = false;
          return;
        }
      }

      if (e.cancelable) e.preventDefault();
      isDraggingVerticalRef.current = true;

      const rawPos = dragStartPos + dy;
      let nextPos = rawPos;
      if (rawPos > 0) {
        nextPos = rubberBand(rawPos, h * 0.36);
      } else if (rawPos < -h) {
        nextPos = -h + rubberBand(rawPos + h, h * 0.36);
      }

      springPosRef.current = nextPos;
      paintTrack(nextPos, 0);
    };

    const onTouchEnd = () => {
      if (!eligibleForVerticalDrag || touchAxis !== 'vertical' || !isDraggingVerticalRef.current) {
        resetTouch();
        return;
      }

      isDraggingVerticalRef.current = false;
      settleFromPosition(instantVy, false);
      resetTouch();
    };

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) return;
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('[role="dialog"], nav')) return;

      const now = Date.now();
      const h = getViewportHeight();
      const mainEl = homeMainRef.current;
      const atTop = !mainEl || mainEl.scrollTop <= 1;

      if (homeMode === 'expanded' && !wheelGestureActive) {
        if (!atTop || e.deltaY >= 0 || now - lastNonZeroScrollAtRef.current <= 140) {
          return;
        }
      }

      if (e.deltaY === 0) return;

      e.preventDefault();
      stopSpring();
      if (!wheelGestureActive) {
        measureLogoPositions();
      }
      wheelGestureActive = true;
      isDraggingVerticalRef.current = true;

      const perfNow = performance.now();
      const dt = Math.max(8, perfNow - lastWheelTime);
      const sampleVy = (-e.deltaY / dt) * 1000;
      wheelVel = lastWheelTime > 0 ? wheelVel * 0.45 + sampleVy * 0.55 : sampleVy;
      lastWheelTime = perfNow;

      const rawNext = springPosRef.current - e.deltaY;
      let nextPos = rawNext;
      if (rawNext > 0) {
        nextPos = rubberBand(rawNext, h * 0.32);
      } else if (rawNext < -h) {
        nextPos = -h + rubberBand(rawNext + h, h * 0.32);
      }

      springPosRef.current = nextPos;
      paintTrack(nextPos, 0);

      if (wheelIdleTimer !== null) window.clearTimeout(wheelIdleTimer);
      wheelIdleTimer = window.setTimeout(() => {
        wheelIdleTimer = null;
        wheelGestureActive = false;
        isDraggingVerticalRef.current = false;
        lastWheelTime = 0;
        settleFromPosition(wheelVel, true);
        wheelVel = 0;
      }, 115);
    };

    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchEnd, { passive: true });
    window.addEventListener('wheel', onWheel, { passive: false });

    return () => {
      if (wheelIdleTimer !== null) window.clearTimeout(wheelIdleTimer);
      isDraggingVerticalRef.current = false;
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
      window.removeEventListener('wheel', onWheel);
    };
  }, [isHomeViewportVisible, homeMode, homePage, anyModalOpen]);

  // iOS-style horizontal swipe navigation across non-Home tabs (instant, interruptible, respects inner scrollers & AccountDetail back-swipe)
  useEffect(() => {
    if (activeTab === 'home' || anyModalOpen || dataLoading) return;

    let startX = 0;
    let startY = 0;
    let startTime = 0;
    let tracking = false;

    const isInsideScrollableX = (node: HTMLElement | null): boolean => {
      let cur = node;
      while (cur && cur !== document.body) {
        if (cur.dataset.noPager === 'true') return true;
        if (cur.scrollWidth > cur.clientWidth + 4) {
          const style = window.getComputedStyle(cur);
          if (style.overflowX === 'auto' || style.overflowX === 'scroll') return true;
        }
        cur = cur.parentElement;
      }
      return false;
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [role="dialog"], nav')) return;
      if (isInsideScrollableX(target)) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      startTime = performance.now();
      tracking = true;
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (!tracking) return;
      tracking = false;
      const t = e.changedTouches[0];
      if (!t) return;
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;
      const elapsed = performance.now() - startTime;
      if (elapsed > 650 || Math.abs(dx) < 58 || Math.abs(dx) < Math.abs(dy) * 1.45) return;

      const order: NavTab[] = ['home', 'analytics', 'accounts', 'settings'];
      const curIdx = order.indexOf(activeTab);
      if (curIdx < 0) return;

      const nextIdx = dx > 0 ? curIdx - 1 : curIdx + 1;
      if (nextIdx < 0 || nextIdx >= order.length) return;
      const nextTab = order[nextIdx];
      preloadNavTab(nextTab);
      setActiveTab(nextTab);
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    };

    const onTouchCancel = () => {
      tracking = false;
    };

    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchCancel, { passive: true });
    return () => {
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchCancel);
    };
  }, [activeTab, anyModalOpen, dataLoading]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const goToHomePage = (page: 'main' | 'calendar') => {
    const el = homePagerRef.current;
    setHomePage(page);
    if (!el) return;
    el.scrollTo({
      left: page === 'calendar' ? el.clientWidth : 0,
      behavior: 'smooth',
    });
  };

  const syncHomePager = () => {
    const el = homePagerRef.current;
    if (!el || el.clientWidth === 0) return;
    const next: 'main' | 'calendar' = el.scrollLeft > el.clientWidth * 0.45 ? 'calendar' : 'main';
    setHomePage((prev) => (prev === next ? prev : next));
  };

  const goToBottomCard = (page: 'budget' | 'total') => {
    const el = bottomCardRef.current;
    setBottomCardPage(page);
    if (!el) return;
    el.scrollTo({
      left: page === 'total' ? el.clientWidth : 0,
      behavior: 'smooth',
    });
  };

  const syncBottomCard = () => {
    const el = bottomCardRef.current;
    if (!el || el.clientWidth === 0) return;
    const next: 'budget' | 'total' = el.scrollLeft > el.clientWidth * 0.45 ? 'total' : 'budget';
    setBottomCardPage((prev) => (prev === next ? prev : next));
  };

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

  // Preload LogEntryModal on idle so tapping "+ Log" opens instantaneously.
  useEffect(() => {
    if (!user) return;
    const timer = window.setTimeout(() => {
      void import('./components/LogEntryModal');
    }, 1200);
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
      // Re-attach live listeners if backgrounded >= 45s (prevents iOS Safari/PWA silent socket stalls)
      if (hiddenForMs >= 45_000 || dataErrorRef.current !== null) {
        triggerResync(true);
      } else {
        void wakeFirestoreNetwork();
      }
    };

    const onOnline = () => {
      triggerResync(true);
    };

    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        triggerResync(true);
      }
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
      if (bucket) {
        bucket.push(e);
      } else {
        map.set(e.accountId, [e]);
      }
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
    if (uid) {
      await updateUserCurrency(uid, next);
    }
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
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setLastSavedToast(null);
    }, 5000);
  };

  const handleLogEntry = async (input: LogEntryInput) => {
    if (!uid) return;
    const targetAccount = accounts.find((a) => a.id === input.accountId);
    if (!targetAccount) {
      throw new Error('Selected account no longer exists.');
    }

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

    // Instant local UI update before server acknowledgment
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

    // Sync to server in the background; surface error and resync to authoritative state if rejected
    void commit.catch((err) => {
      setEntries((prev) => prev.filter((e) => e.id !== result.id));
      setLastSavedToast((prev) => (prev?.id === result.id ? null : prev));
      setDataError(err instanceof Error ? err.message : 'Could not save entry.');
      setResyncNonce((n) => n + 1);
    });
  };

  const handleUndoLastSaved = async () => {
    if (!uid || !lastSavedToast) return;
    const target = lastSavedToast;
    setLastSavedToast(null);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    const existing = entries.find((e) => e.id === target.id);
    const entryToDelete: LedgerEntry = existing ?? {
      ...target,
      userId: uid,
      createdAt: null as unknown as LedgerEntry['createdAt'],
    };
    const accountExistsInCache = accounts.some((a) => a.id === entryToDelete.accountId);

    // Instant local revert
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
    if (!targetAccount) {
      throw new Error('Account no longer exists.');
    }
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
    if (!targetAccount) {
      throw new Error('Selected account no longer exists.');
    }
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
          return {
            ...a,
            currentBalance: roundMoney(a.currentBalance + result.oldAccountDelta),
          };
        }
        if (!sameAccount && a.id === oldEntry.accountId) {
          return {
            ...a,
            currentBalance: roundMoney(a.currentBalance + result.oldAccountDelta),
          };
        }
        if (!sameAccount && a.id === input.accountId) {
          return {
            ...a,
            currentBalance: roundMoney(a.currentBalance + result.newAccountDelta),
          };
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

  const openAddAccount = () => {
    setEditingAccount(null);
    setAccountModalOpen(true);
  };

  const openEditAccount = (acc: Account) => {
    setEditingAccount(acc);
    setAccountModalOpen(true);
  };

  const openAddBudget = () => {
    setEditingBudget(null);
    setBudgetModalOpen(true);
  };

  const openEditBudget = (budget: TimeBudget) => {
    setEditingBudget(budget);
    setBudgetModalOpen(true);
  };

  const openForecast = (budget?: TimeBudget | null) => {
    setForecastBudget(budget ?? mostRecentBudget ?? null);
    setForecastOpen(true);
  };

  const openLogPurchase = (accountId?: string, dateIso?: string | null) => {
    setEditingEntry(null);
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
  };

  const openEditEntry = useCallback((entry: LedgerEntry) => {
    setEditingEntry(entry);
    setLogDefaultAccountId(entry.accountId);
    setLogDefaultDate(entry.entryDate);
    setLogModalOpen(true);
  }, []);

  const openAccountsPopup = (initialAccountId: string | null = null) => {
    setAccountsPopupInitialId(initialAccountId);
    setAccountsPopupOpen(true);
  };

  const handleBrandClick = () => {
    setActiveTab('home');
    setHomeMode((prev) => (prev === 'split' ? 'expanded' : 'split'));
    goToHomePage('main');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (!authReady) {
    return <div className="min-h-screen bg-[#FF5500]" aria-hidden="true" />;
  }

  if (!user) {
    return (
      <Suspense fallback={<div className="min-h-screen bg-[#FF5500]" aria-hidden="true" />}>
        <AuthGate onSignIn={handleSignIn} onGuestSignIn={handleGuestSignIn} />
      </Suspense>
    );
  }

  const navItems: Array<{ id: NavTab; label: string; Icon: typeof Home }> = [
    { id: 'home', label: 'Home', Icon: Home },
    { id: 'analytics', label: 'Analytics', Icon: BarChart3 },
    { id: 'accounts', label: 'Accounts', Icon: Wallet },
    { id: 'settings', label: 'Settings', Icon: Menu },
  ];

  const selectedAccount =
    selectedAccountId === 'all'
      ? null
      : accounts.find((a) => a.id === selectedAccountId) ?? null;

  const scopeLabel = selectedAccount
    ? selectedAccount.name
    : `${includedAccounts.length} of ${accounts.length} included`;

  const weeklyScopeAccounts =
    selectedAccountId === 'all' ? includedAccounts : scopedAccounts;

  const showHomeViewport =
    activeTab === 'home' && (!dataLoading || cachedSummary !== null);
  const coverCurrency = dataLoading && cachedSummary ? cachedSummary.currency : currency;
  const coverSummary = dataLoading && cachedSummary ? cachedSummary : summary;
  const coverIncludedCount =
    dataLoading && cachedSummary ? cachedSummary.includedCount : includedAccounts.length;
  const coverTotalCount =
    dataLoading && cachedSummary ? cachedSummary.totalCount : accounts.length;
  const coverHasAccounts = coverTotalCount > 0;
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

  return (
    <div
      className={`bg-[#F6F7F9] flex ${
        showHomeViewport ? 'h-[100dvh] overflow-hidden' : 'min-h-[100dvh]'
      }`}
    >
      <div
        className="fixed top-0 inset-x-0 z-40 h-[max(env(safe-area-inset-top),4px)] bg-[#FF5500] pointer-events-none"
        aria-hidden="true"
      />
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex flex-col w-52 shrink-0 bg-white border-r border-slate-200 sticky top-0 h-[100dvh]">
        {/* Neon orange Ledgerline brand header — clicking toggles 2/3 split vs expanded */}
        <button
          type="button"
          onClick={handleBrandClick}
          title={homeMode === 'split' ? 'Expand Home dashboard' : 'Return to 3/4 Ledgerline cover'}
          className="px-4 py-3.5 bg-[#FF5500] hover:bg-[#E64D00] transition-colors text-left cursor-pointer"
        >
          <LedgerlineLogo strokePx={1.85} className="text-white text-[17px]" />
        </button>

        <nav className="flex-1 px-2.5 py-3 space-y-0.5 overflow-y-auto">
          {navItems.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onPointerEnter={() => preloadNavTab(id)}
              onClick={() => {
                handleNavTabSelect(id);
              }}
              className={`ll-press w-full flex items-center gap-2.5 px-2.5 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap cursor-pointer ${
                activeTab === id
                  ? 'bg-[#FFF2EB] text-[#C2410C]'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{label}</span>
            </button>
          ))}

          {accounts.length > 0 && (
            <div className="pt-4">
              <div className="px-2.5 mb-1.5 flex items-center justify-between">
                <p className="text-[11px] font-medium text-slate-400">Scope total</p>
                <button
                  type="button"
                  onClick={() => openAccountsPopup(null)}
                  className="text-[10px] font-semibold text-[#C2410C] hover:underline cursor-pointer"
                >
                  Pop-up
                </button>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAccountId('all')}
                className={`w-full flex items-center justify-between px-2.5 py-1 text-[11px] rounded-lg transition-colors cursor-pointer ${
                  selectedAccountId === 'all'
                    ? 'bg-[#FFF2EB] font-semibold text-[#C2410C]'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <span className="truncate">Included ({includedAccounts.length})</span>
                <span className="font-mono tabular-nums text-slate-500">
                  {hideTotal
                    ? '••••'
                    : formatMoney(includedTotalBalance, currency, { compact: true })}
                </span>
              </button>
              <div className="mt-0.5 space-y-0.5 max-h-56 overflow-y-auto">
                {accounts.map((acc) => {
                  const inc = isAccountIncluded(acc);
                  return (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={() => setSelectedAccountId(acc.id)}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 h-8 text-xs rounded-lg transition-colors cursor-pointer ${
                        selectedAccountId === acc.id
                          ? 'bg-[#FFF2EB] font-semibold text-[#C2410C]'
                          : inc
                            ? 'text-slate-700 font-medium hover:bg-slate-50'
                            : 'text-slate-400 hover:bg-slate-50'
                      }`}
                    >
                      <span className="truncate">{acc.name}</span>
                      <span className="font-mono tabular-nums shrink-0 text-[11px] text-slate-500">
                        {formatMoney(acc.currentBalance, currency, { compact: true })}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </nav>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* HOME: Full-screen horizontal swipe pager (Left = Cover/Home stack, Swipe Right = Dedicated Calendar Screen) */}
        {showHomeViewport ? (
          <div
            ref={homePagerRef}
            onScroll={syncHomePager}
            className="flex overflow-x-auto snap-x snap-mandatory no-scrollbar w-full h-[100dvh] overflow-y-hidden"
          >
            {/* PAGE 1: Unified Morphing Surface (Cover <-> Expanded Dashboard) */}
            <div
              ref={page1Ref}
              className="snap-start shrink-0 w-full h-full overflow-hidden min-w-0 relative touch-pan-x"
              style={{
                background: 'linear-gradient(to bottom, #FF5500 0, #FF5500 56%, var(--ll-bg) 56%)',
              }}
            >
              {/* Morphing Shared Logo: continuous transform between Cover & Header */}
              <div
                ref={morphLogoRef}
                onClick={handleBrandClick}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleBrandClick();
                  }
                }}
                title={homeMode === 'split' ? 'Expand Home dashboard' : 'Return to Ledgerline cover'}
                className="absolute top-0 left-0 z-30 cursor-pointer select-none text-white pointer-events-auto flex flex-col items-start"
                style={{
                  transformOrigin: 'top left',
                  willChange: 'transform',
                  opacity: 0,
                }}
              >
                <LedgerlineLogo
                  fullWidth
                  strokePx={3.25}
                  arrowRef={morphArrowRef}
                  shaftRef={morphShaftRef}
                  pathRef={morphPathRef}
                  className="text-white"
                  style={{
                    fontSize: 'clamp(2.05rem, 9.6vw, 7.2rem)',
                  }}
                />
                <span
                  ref={morphSubtitleRef}
                  className="mt-2.5 text-[10px] font-medium uppercase no-underline text-white/90 tracking-wide pointer-events-none"
                  style={{ willChange: 'opacity, transform' }}
                >
                  Track your finances
                </span>
              </div>

              {/* Permanent #FF5500 ceiling bleed extending above y=0 behind the phone notification bar */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 -top-40 h-[calc(160px+52%)] bg-[#FF5500] z-[5]"
              />

              {/* SHARED-ELEMENT MORPH CARD BACKDROP (GPU scale/translate only — zero borderRadius/boxShadow churn) */}
              <div
                ref={morphCardBgRef}
                aria-hidden="true"
                className="pointer-events-none select-none absolute top-0 left-0 z-[24] bg-white border border-slate-200 rounded-2xl origin-top-left"
                style={{
                  opacity: 0,
                  contain: 'layout style paint',
                  willChange: 'transform, opacity',
                }}
              />

              {/* SHARED-ELEMENT MORPH LAYER: Budget/Total Card <-> Net Total & Safe Buffer Card (un-stretched text) */}
              <div
                ref={morphCardRef}
                aria-hidden="true"
                className="pointer-events-none select-none absolute top-0 left-0 z-[25] overflow-hidden origin-top-left"
                style={{
                  opacity: 0,
                  contain: 'layout style paint',
                  willChange: 'transform, opacity',
                }}
              >
                {/* FROM: Active Cover slide snapshot (Budget or Total) */}
                <div
                  ref={morphCardFromRef}
                  className="absolute inset-0 px-3 sm:px-8 py-1.5 flex items-center"
                  style={{ willChange: 'opacity, transform' }}
                >
                  <div className="w-full max-w-[1220px] mx-auto flex items-center justify-between gap-2.5 sm:gap-5">
                    {bottomCardPage === 'budget' && coverActiveBudget ? (
                      <div className="min-w-0 flex-1 max-w-md">
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#C2410C] truncate">
                          <CalendarClock className="w-3 h-3 shrink-0" />
                          <span className="truncate">
                            {coverActiveBudget.name} · {coverActiveBudget.stateLabel}
                          </span>
                        </span>
                        <p
                          className={`font-mono text-xl sm:text-3xl lg:text-4xl font-semibold tabular-nums mt-0.5 leading-tight truncate ${
                            coverActiveBudget.remaining >= 0 ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {coverActiveBudget.remaining >= 0
                            ? formatMoney(coverActiveBudget.remaining, coverCurrency)
                            : `-${formatMoney(Math.abs(coverActiveBudget.remaining), coverCurrency)}`}
                        </p>
                      </div>
                    ) : (
                      <div className="min-w-0">
                        <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[#C2410C]">
                          {selectedAccount
                            ? `${selectedAccount.name} total`
                            : `Total · ${coverIncludedCount}/${coverTotalCount}`}
                        </span>
                        <p className="font-mono text-xl sm:text-3xl lg:text-4xl font-semibold text-slate-900 tabular-nums mt-0.5 leading-tight truncate">
                          {hideTotal
                            ? '••••••'
                            : formatMoney(coverSummary.totalCurrent, coverCurrency)}
                        </p>
                      </div>
                    )}
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-1 sm:gap-2 shrink-0">
                      <span className="sm:order-2 inline-flex items-center justify-center gap-1 px-3.5 sm:px-4 h-8 sm:h-9 text-xs font-semibold text-white bg-[#FF5500] rounded-lg whitespace-nowrap">
                        <Plus className="w-3.5 h-3.5" />
                        Log
                      </span>
                      <span className="sm:order-1 inline-flex items-center justify-center gap-1 px-2.5 sm:px-3.5 h-7.5 sm:h-9 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg whitespace-nowrap">
                        <Wallet className="w-3.5 h-3.5" />
                        Accounts
                      </span>
                    </div>
                  </div>
                </div>

                {/* TO: Dashboard Total Net Balance & Safe Buffer snapshot */}
                <div
                  ref={morphCardToRef}
                  className="absolute inset-0 p-5 sm:p-6 lg:p-7 flex flex-col justify-center"
                  style={{ opacity: 0, willChange: 'opacity, transform' }}
                >
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 sm:gap-6">
                    <div className="min-w-0">
                      <span className="inline-flex items-center gap-0.5 text-xs sm:text-[13px] font-semibold text-[#C2410C]">
                        {selectedAccount
                          ? `${selectedAccount.name} total`
                          : `Included total (${includedAccounts.length} of ${accounts.length})`}
                        <ChevronRight className="w-3.5 h-3.5" />
                      </span>
                      <p className="font-mono text-4xl sm:text-5xl lg:text-[52px] font-bold text-slate-900 tabular-nums tracking-tight leading-none mt-2">
                        {hideTotal ? '••••••' : formatMoney(summary.totalCurrent, currency)}
                      </p>
                      {!hideTotal && (
                        <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm">
                          <span
                            className={`inline-flex items-center gap-0.5 font-mono font-semibold tabular-nums ${
                              summary.totalDelta > 0.004
                                ? 'text-emerald-700'
                                : summary.totalDelta < -0.004
                                  ? 'text-red-700'
                                  : 'text-slate-500'
                            }`}
                          >
                            {formatMoney(summary.totalDelta, currency, { signed: true })} (
                            {formatPercent(summary.totalDeltaPct, true)})
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-500 font-mono tabular-nums">
                            Start {formatMoney(summary.totalStarting, currency)}
                          </span>
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap items-end justify-between sm:justify-end gap-4 sm:gap-6 pt-3 sm:pt-0 border-t sm:border-t-0 border-slate-100 shrink-0">
                      <div className="grid grid-cols-2 gap-5 sm:gap-7">
                        <div>
                          <p className="text-xs text-slate-500">Threshold used</p>
                          <p className="font-mono text-lg sm:text-2xl font-bold text-slate-900 tabular-nums mt-0.5">
                            {summary.totalThresholdBudget > 0
                              ? `${summary.totalThresholdPct.toFixed(1)}%`
                              : '—'}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-slate-500">Safe buffer</p>
                          <p
                            className={`font-mono text-lg sm:text-2xl font-bold tabular-nums mt-0.5 ${
                              summary.totalThresholdBudget <= 0
                                ? 'text-slate-900'
                                : summary.totalSafeRemaining >= 0
                                  ? 'text-emerald-700'
                                  : 'text-red-700'
                            }`}
                          >
                            {summary.totalThresholdBudget > 0
                              ? formatMoney(summary.totalSafeRemaining, currency, {
                                  compact: Math.abs(summary.totalSafeRemaining) >= 100000,
                                })
                              : '—'}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="inline-flex items-center justify-center gap-1.5 px-3.5 h-10 text-xs sm:text-sm font-semibold text-[#C2410C] bg-[#FFF2EB] border border-[#FFD0B8] rounded-xl whitespace-nowrap">
                          <Sparkles className="w-4 h-4" />
                          Forecast
                        </span>
                        <span className="inline-flex items-center justify-center gap-1.5 px-4 h-10 text-xs sm:text-sm font-semibold text-white bg-[#FF5500] rounded-xl whitespace-nowrap">
                          <Plus className="w-4 h-4" />
                          Log
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* SHARED-ELEMENT MORPH LAYER: Compact Week Calendar <-> Detailed Week Calendar */}
              <div
                ref={morphWeekRef}
                aria-hidden="true"
                className="pointer-events-none select-none absolute top-0 left-0 z-[25] overflow-hidden origin-top-left"
                style={{
                  opacity: 0,
                  contain: 'layout style paint',
                  willChange: 'transform, opacity',
                }}
              >
                <WeeklyCalendarStrip
                  variant="morph"
                  totalsRef={morphWeekTotalsRef}
                  accounts={accounts}
                  entries={entries}
                  currency={currency}
                  selectedAccountId={selectedAccountId}
                  onSelectDate={(iso) => setSelectedCalendarDate(iso)}
                />
              </div>

              {/* PINNED SHRINKING ORANGE HEADER (50% Cover -> Compact Top Header Bar) */}
              <div
                ref={coverHeaderShellRef}
                className="absolute inset-x-0 top-0 h-[50%] bg-[#FF5500] flex flex-col overflow-hidden z-20"
                style={{ willChange: 'transform' }}
              >
                {/* Burnt-orange gradient overlay that softens to solid #FF5500 in header mode */}
                <div
                  ref={coverHeaderTintRef}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#FF5500] to-[#E64300] z-0"
                  style={{ willChange: 'opacity' }}
                />

                {/* Faceless editorial illustration + lightweight edge fades (zero CSS mask-image lag) */}
                <div
                  ref={coverArtLayerRef}
                  aria-hidden="true"
                  className="pointer-events-none select-none absolute inset-0 z-0"
                  style={{ contain: 'layout style paint', willChange: 'opacity, transform' }}
                >
                  <div className="absolute inset-x-0 bottom-0 h-[97%]">
                    <img
                      src={coverIllustration}
                      alt=""
                      className="w-full h-full object-cover object-[42%_12%] sm:object-contain sm:object-bottom sm:translate-x-[4%]"
                    />
                  </div>
                  {/* Soft top orange fade merging seamlessly into notification bar */}
                  <div className="pointer-events-none absolute inset-x-0 top-0 h-[16%] bg-gradient-to-b from-[#FF5500] via-[#FF5500]/65 to-transparent" />
                  {/* Lightweight side fades for wide desktop screens */}
                  <div className="hidden sm:block pointer-events-none absolute inset-y-0 left-0 w-[14%] bg-gradient-to-r from-[#FF5500] to-transparent" />
                  <div className="hidden sm:block pointer-events-none absolute inset-y-0 right-0 w-[14%] bg-gradient-to-l from-[#FF5500] to-transparent" />
                  {/* Subtle bottom dark-espresso tint for crisp white logo legibility over the figure */}
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[46%] bg-gradient-to-t from-[#2B130B]/48 via-[#2B130B]/14 to-transparent" />
                </div>

                {/* Top Bar (counter-translates so controls remain pinned at top: 0) */}
                <div
                  ref={coverTopBarRef}
                  className="relative z-10 pt-[env(safe-area-inset-top)] px-3 sm:px-6 shrink-0"
                  style={{ willChange: 'transform' }}
                >
                  <div className="h-11 sm:h-12 flex items-center justify-between gap-2.5 relative">
                    <div className="flex items-center gap-2 min-w-0">
                      <button
                        ref={headerLogoAnchorRef}
                        type="button"
                        onClick={handleBrandClick}
                        title="Return to Ledgerline cover"
                        className="opacity-0 pointer-events-none text-white shrink-0 select-none"
                        aria-hidden="true"
                      >
                        <LedgerlineLogo
                          strokePx={1.85}
                          arrowRef={headerArrowAnchorRef}
                          className="text-[15px] sm:text-[17px]"
                        />
                      </button>
                    </div>

                    {/* Cover-state top-right actions */}
                    <div
                      ref={coverTopActionsRef}
                      className="absolute right-0 inset-y-0 flex items-center gap-2 shrink-0"
                      style={{ willChange: 'opacity, transform' }}
                    >
                      <PWAInstallButton variant="cover" />
                      <button
                        type="button"
                        onClick={() => goToHomePage('calendar')}
                        aria-label="Calendar"
                        title="Calendar"
                        className="inline-flex items-center justify-center w-8 h-8 text-white bg-[#2B130B]/25 border border-white/25 rounded-lg hover:bg-[#2B130B]/40 transition-colors cursor-pointer"
                      >
                        <Calendar className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Header-state top-right actions */}
                    <div
                      ref={headerTopActionsRef}
                      className="flex items-center gap-1.5 shrink-0"
                      style={{ opacity: 0, pointerEvents: 'none', willChange: 'opacity, transform' }}
                    >
                      <PWAInstallButton variant="header" />
                      <button
                        type="button"
                        onClick={() => goToHomePage('calendar')}
                        className="inline-flex items-center gap-1 px-2 h-7 text-[11px] font-semibold text-white bg-white/15 border border-white/30 rounded-md hover:bg-white/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Calendar className="w-3 h-3" />
                        <span className="hidden sm:inline">Calendar</span>
                        <ChevronRight className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setHomeMode('split')}
                        className="hidden sm:inline-flex items-center px-2.5 h-7 text-[11px] font-semibold text-white bg-transparent border border-white/40 rounded-md hover:bg-white/15 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Cover
                      </button>
                    </div>
                  </div>
                </div>

                {/* Clickable Cover Wordmark Anchor */}
                <button
                  ref={coverLogoBtnRef}
                  type="button"
                  onClick={() => setHomeMode('expanded')}
                  className="relative z-10 flex-1 min-h-0 w-full overflow-hidden hover:bg-[#2B130B]/8 active:bg-[#2B130B]/15 transition-colors flex flex-col items-start justify-end px-5 sm:px-10 pb-4 sm:pb-7 text-left cursor-pointer select-none"
                >
                  <div
                    ref={coverLogoAnchorRef}
                    className="pointer-events-none w-full"
                    aria-hidden="true"
                  >
                    <LedgerlineLogo
                      fullWidth
                      strokePx={3.25}
                      arrowRef={coverArrowAnchorRef}
                      className="text-white"
                      style={{
                        fontSize: 'clamp(2.05rem, 9.6vw, 7.2rem)',
                      }}
                    />
                  </div>
                  <span
                    ref={coverSubtitleAnchorRef}
                    className="pointer-events-none mt-2 text-[10px] font-medium uppercase no-underline text-white/95 tracking-wide"
                  >
                    Track your finances
                  </span>
                </button>
              </div>

              {/* RESTING COVER LOWER 1/2: 1/4 Budget/Total Card + 1/4 Compact Current Week Calendar */}
              <section
                ref={bottomCardSectionRef}
                className="absolute inset-x-0 bottom-0 h-[50%] min-h-0 w-full bg-white border-t border-slate-200 flex flex-col overflow-hidden z-10 pb-[calc(68px+env(safe-area-inset-bottom))] lg:pb-0"
                style={{
                  willChange: 'transform, opacity',
                }}
              >
                {/* MIDDLE 1/4: Horizontally scrollable card (Default = Budget, Swipe Right = Total) */}
                <div
                  ref={coverCardAnchorRef}
                  className="flex-1 min-h-0 w-full flex flex-col justify-center overflow-hidden"
                >
                    {dataError && (
                      <div className="mx-4 sm:mx-10 mt-1.5 bg-red-50 border border-red-200 rounded-lg px-3 py-1 text-[11px] text-red-800 truncate shrink-0">
                        {dataError.toLowerCase().includes('quota exceeded')
                          ? 'Daily database quota exceeded. It resets at midnight Pacific time.'
                          : 'Unable to sync data right now.'}
                      </div>
                    )}

                    {!coverHasAccounts ? (
                      <div className="w-full max-w-[1220px] mx-auto px-3 sm:px-8 py-2 flex items-center justify-between gap-2.5">
                        <div className="min-w-0">
                          <p className="text-[11px] text-slate-500">Budget & total</p>
                          <h1 className="text-sm sm:text-xl font-semibold text-slate-900 leading-tight truncate">
                            Add your first account
                          </h1>
                          <p className="hidden sm:block text-[11px] text-slate-500 mt-0.5 truncate">
                            Set a starting total, threshold %, and optional goal target.
                          </p>
                        </div>
                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-1.5 sm:gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={openAddAccount}
                            className="inline-flex items-center justify-center gap-1 px-3 h-8 sm:h-9 text-xs font-semibold text-white bg-[#FF5500] rounded-lg hover:bg-[#E64D00] transition-colors whitespace-nowrap cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Add account
                          </button>
                          {!seededDemo && (
                            <button
                              type="button"
                              disabled={seeding}
                              onClick={handleSeedSample}
                              className="px-3 h-7.5 sm:h-9 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
                            >
                              {seeding ? 'Loading...' : 'Sample'}
                            </button>
                          )}
                        </div>
                      </div>
                    ) : (
                      <>
                        <div
                          ref={bottomCardRef}
                          onScroll={syncBottomCard}
                          data-no-pager="true"
                          className="flex-1 min-h-0 w-full flex overflow-x-auto snap-x snap-mandatory no-scrollbar"
                        >
                          {/* SLIDE 1 (DEFAULT): BUDGET */}
                          <div className="snap-start shrink-0 w-full h-full px-3 sm:px-8 py-1.5 flex items-center">
                            <div className="w-full max-w-[1220px] mx-auto flex items-center justify-between gap-2.5 sm:gap-5">
                              {coverActiveBudget ? (
                                <div className="min-w-0 flex-1 max-w-md">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const full = budgets.find((b) => b.id === coverActiveBudget.id);
                                        if (full) openEditBudget(full);
                                        else openAddBudget();
                                      }}
                                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#C2410C] hover:underline cursor-pointer max-w-full"
                                    >
                                      <CalendarClock className="w-3 h-3 shrink-0" />
                                      <span className="truncate">
                                        {coverActiveBudget.name} · {coverActiveBudget.stateLabel}
                                      </span>
                                      <ChevronRight className="w-3 h-3 shrink-0" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const full = budgets.find((b) => b.id === coverActiveBudget.id) ?? null;
                                        openForecast(full);
                                      }}
                                      className="ll-press inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold text-[#C2410C] bg-[#FFF2EB] border border-[#FFD0B8] rounded hover:bg-[#FFE6D8] whitespace-nowrap cursor-pointer"
                                    >
                                      <Sparkles className="w-2.5 h-2.5" />
                                      Forecast
                                    </button>
                                  </div>

                                  <p
                                    className={`font-mono text-xl sm:text-3xl lg:text-4xl font-semibold tabular-nums mt-0.5 leading-tight truncate ${
                                      coverActiveBudget.remaining >= 0
                                        ? 'text-emerald-700'
                                        : 'text-red-700'
                                    }`}
                                  >
                                    {coverActiveBudget.remaining >= 0
                                      ? formatMoney(coverActiveBudget.remaining, coverCurrency)
                                      : `-${formatMoney(Math.abs(coverActiveBudget.remaining), coverCurrency)}`}
                                  </p>

                                  <div className="mt-1 flex items-center gap-2 max-w-[270px]">
                                    <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                      <div
                                        className="h-full rounded-full transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                                        style={{
                                          width: `${Math.min(100, Math.max(0, coverActiveBudget.pctUsed))}%`,
                                          backgroundColor:
                                            coverActiveBudget.remaining < -0.004 ||
                                            coverActiveBudget.pctUsed >= 100
                                              ? '#DC2626'
                                              : coverActiveBudget.pctUsed >= 80
                                                ? '#D97706'
                                                : '#FF5500',
                                        }}
                                      />
                                    </div>
                                    <span className="font-mono text-[10px] text-slate-600 tabular-nums shrink-0">
                                      {formatMoney(coverActiveBudget.amount, coverCurrency, {
                                        compact: coverActiveBudget.amount >= 10000,
                                      })}{' '}
                                      · {formatDateRangeShort(coverActiveBudget.startDate, coverActiveBudget.endDate)}
                                    </span>
                                  </div>
                                </div>
                              ) : (
                                <div className="min-w-0 flex-1 max-w-md">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="text-[11px] font-medium text-[#C2410C]">
                                      Budget
                                    </span>
                                    <button
                                      type="button"
                                      onClick={openAddBudget}
                                      className="ll-press inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold text-[#C2410C] bg-[#FFF2EB] border border-[#FFD0B8] rounded hover:bg-[#FFE6D8] whitespace-nowrap cursor-pointer"
                                    >
                                      <CalendarClock className="w-2.5 h-2.5" />
                                      + Set
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => openForecast()}
                                      className="ll-press inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 bg-slate-50 border border-slate-200 rounded hover:bg-slate-100 whitespace-nowrap cursor-pointer"
                                    >
                                      <Sparkles className="w-2.5 h-2.5 text-[#FF5500]" />
                                      Forecast
                                    </button>
                                  </div>

                                  <p className="font-mono text-xl sm:text-3xl lg:text-4xl font-semibold text-slate-400 tabular-nums mt-0.5 leading-tight tracking-wider">
                                    ---
                                  </p>

                                  <p className="mt-0.5 text-[10px] text-slate-500 truncate">
                                    No active budget set
                                  </p>
                                </div>
                              )}

                              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-1 sm:gap-2 shrink-0">
                                <button
                                  type="button"
                                  disabled={dataLoading && accounts.length === 0}
                                  onClick={() => openLogPurchase()}
                                  className="ll-press sm:order-2 inline-flex items-center justify-center gap-1 px-3.5 sm:px-4 h-8 sm:h-9 text-xs font-semibold text-white bg-[#FF5500] rounded-lg hover:bg-[#E64D00] disabled:opacity-60 whitespace-nowrap cursor-pointer"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  Log
                                </button>
                                <button
                                  type="button"
                                  disabled={dataLoading && accounts.length === 0}
                                  onClick={() => openAccountsPopup(null)}
                                  className="ll-press sm:order-1 inline-flex items-center justify-center gap-1 px-2.5 sm:px-3.5 h-7.5 sm:h-9 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 disabled:opacity-60 whitespace-nowrap cursor-pointer"
                                >
                                  <Wallet className="w-3.5 h-3.5" />
                                  Accounts
                                </button>
                              </div>
                            </div>
                          </div>

                          {/* SLIDE 2 (SWIPE RIGHT): TOTAL */}
                          <div className="snap-start shrink-0 w-full h-full px-3 sm:px-8 py-1.5 flex items-center">
                            <div className="w-full max-w-[1220px] mx-auto flex items-center justify-between gap-2.5 sm:gap-5">
                              <div className="min-w-0">
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => openAccountsPopup(selectedAccount ? selectedAccount.id : null)}
                                    className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[#C2410C] hover:underline cursor-pointer max-w-full"
                                  >
                                    <span className="truncate">
                                      {selectedAccount
                                        ? `${selectedAccount.name} total`
                                        : `Total · ${coverIncludedCount}/${coverTotalCount}`}
                                    </span>
                                    <ChevronRight className="w-3 h-3 shrink-0" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={toggleHideTotal}
                                    aria-label={hideTotal ? 'Show total value' : 'Hide total value'}
                                    title={hideTotal ? 'Show total' : 'Hide total'}
                                    className="p-0.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded transition-colors cursor-pointer shrink-0"
                                  >
                                    {hideTotal ? (
                                      <Eye className="w-3.5 h-3.5" />
                                    ) : (
                                      <EyeOff className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                </div>

                                <p className="font-mono text-xl sm:text-3xl lg:text-4xl font-semibold text-slate-900 tabular-nums mt-0.5 leading-tight truncate">
                                  {hideTotal
                                    ? '••••••'
                                    : formatMoney(coverSummary.totalCurrent, coverCurrency)}
                                </p>

                                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] sm:text-[11px]">
                                  {hideTotal ? (
                                    <span className="font-mono text-slate-400 tabular-nums">
                                      Total hidden
                                    </span>
                                  ) : (
                                    <>
                                      <span
                                        className={`inline-flex items-center gap-0.5 font-mono font-medium tabular-nums ${
                                          coverSummary.totalDelta > 0.004
                                            ? 'text-emerald-700'
                                            : coverSummary.totalDelta < -0.004
                                              ? 'text-red-700'
                                              : 'text-slate-500'
                                        }`}
                                      >
                                        {coverSummary.totalDelta > 0.004 ? (
                                          <ArrowUpRight className="w-3 h-3 shrink-0" />
                                        ) : coverSummary.totalDelta < -0.004 ? (
                                          <ArrowDownRight className="w-3 h-3 shrink-0" />
                                        ) : null}
                                        {formatMoney(coverSummary.totalDelta, coverCurrency, { signed: true })} (
                                        {formatPercent(coverSummary.totalDeltaPct, true)})
                                      </span>
                                      <span className="hidden sm:inline text-slate-300">·</span>
                                      <span className="hidden sm:inline font-mono text-slate-500 tabular-nums">
                                        Start {formatMoney(coverSummary.totalStarting, coverCurrency)}
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>

                              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-1 sm:gap-2 shrink-0">
                                <button
                                  type="button"
                                  disabled={dataLoading && accounts.length === 0}
                                  onClick={() => openLogPurchase()}
                                  className="ll-press sm:order-2 inline-flex items-center justify-center gap-1 px-3.5 sm:px-4 h-8 sm:h-9 text-xs font-semibold text-white bg-[#FF5500] rounded-lg hover:bg-[#E64D00] disabled:opacity-60 whitespace-nowrap cursor-pointer"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  Log
                                </button>
                                <button
                                  type="button"
                                  disabled={dataLoading && accounts.length === 0}
                                  onClick={() => openAccountsPopup(null)}
                                  className="ll-press sm:order-1 inline-flex items-center justify-center gap-1 px-2.5 sm:px-3.5 h-7.5 sm:h-9 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 disabled:opacity-60 whitespace-nowrap cursor-pointer"
                                >
                                  <Wallet className="w-3.5 h-3.5" />
                                  Accounts
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Subtle clickable Budget | Total switcher strip */}
                        <div className="shrink-0 pb-1 flex items-center justify-center gap-3">
                          <button
                            type="button"
                            onClick={() => goToBottomCard('budget')}
                            className={`inline-flex items-center gap-1 text-[10px] font-semibold tracking-wide transition-colors cursor-pointer ${
                              bottomCardPage === 'budget'
                                ? 'text-[#C2410C]'
                                : 'text-slate-400 hover:text-slate-600'
                            }`}
                          >
                            <span
                              className={`h-1 rounded-full transition-[width,background-color] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                                bottomCardPage === 'budget' ? 'w-3.5 bg-[#FF5500]' : 'w-1 bg-slate-300'
                              }`}
                            />
                            Budget
                          </button>
                          <button
                            type="button"
                            onClick={() => goToBottomCard('total')}
                            className={`inline-flex items-center gap-1 text-[10px] font-semibold tracking-wide transition-colors cursor-pointer ${
                              bottomCardPage === 'total'
                                ? 'text-[#C2410C]'
                                : 'text-slate-400 hover:text-slate-600'
                            }`}
                          >
                            <span
                              className={`h-1 rounded-full transition-[width,background-color] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                                bottomCardPage === 'total' ? 'w-3.5 bg-[#FF5500]' : 'w-1 bg-slate-300'
                              }`}
                            />
                            Total
                          </button>
                        </div>
                      </>
                    )}
                    </div>

                    {/* BOTTOM 1/4: Compact Current Week Calendar (Red / Green overview, borderless) */}
                    <div
                      ref={coverWeekAnchorRef}
                      className="flex-1 min-h-0 w-full overflow-hidden"
                    >
                      <WeeklyCalendarStrip
                        variant="compact"
                        accounts={accounts}
                        entries={entries}
                        currency={coverCurrency}
                        selectedAccountId={selectedAccountId}
                        onSelectDate={(iso) => setSelectedCalendarDate(iso)}
                      />
                    </div>
                  </section>

              {/* RESTING EXPANDED DASHBOARD LAYER (shares top pinned shrinking orange header) */}
              <div
                ref={homeExpandedLayerRef}
                className="absolute inset-0 flex flex-col overflow-hidden bg-[#F6F7F9] z-10"
                style={{ opacity: 0, pointerEvents: 'none', willChange: 'opacity' }}
              >
                {/* Exact header height spacer so scrollable dashboard starts cleanly below pinned orange header */}
                <div
                  ref={headerSpacerRef}
                  aria-hidden="true"
                  className="pt-[env(safe-area-inset-top)] shrink-0 pointer-events-none"
                >
                  <div className="h-11 sm:h-12" />
                </div>

                <main
                  ref={homeMainRef}
                  onScroll={(e) => {
                    if (e.currentTarget.scrollTop > 2) {
                      lastNonZeroScrollAtRef.current = Date.now();
                    }
                  }}
                  className="flex-1 min-h-0 overflow-y-auto overscroll-y-none w-full"
                >
                    <div className="w-full max-w-[1220px] mx-auto px-3 sm:px-6 pt-2.5 sm:pt-3.5 pb-[calc(86px+env(safe-area-inset-bottom))] lg:pb-6 space-y-3">
                    {dataError && (
                      <div className="bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-xs text-red-800">
                        {dataError.toLowerCase().includes('quota exceeded')
                          ? 'Daily database quota exceeded. It resets at midnight Pacific time.'
                          : 'Unable to sync data right now. Please refresh and check your connection.'}
                      </div>
                    )}

                    {dataLoading && accounts.length === 0 ? (
                      <div className="space-y-3 animate-pulse">
                        <div className="h-24 bg-white border border-slate-200 rounded-xl" />
                        <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                          <div className="h-44 bg-white border border-slate-200 rounded-xl" />
                          <div className="h-44 bg-white border border-slate-200 rounded-xl" />
                        </div>
                      </div>
                    ) : accounts.length === 0 ? (
                      <section className="bg-white border border-slate-200 rounded-xl p-6 sm:p-10 text-center max-w-lg mx-auto mt-4">
                        <Wallet className="w-7 h-7 text-slate-400 mx-auto mb-3" />
                        <h1 className="text-lg font-semibold text-slate-900 mb-1.5">
                          Add your first bank account
                        </h1>
                        <p className="text-xs text-slate-600 leading-relaxed mb-5">
                          Set a starting balance, loss/spend threshold percentage, and optional goal
                          target. Choose which accounts count toward your total, log entries, or
                          update balances directly.
                        </p>
                        <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5">
                          <button
                            type="button"
                            onClick={openAddAccount}
                            className="w-full sm:w-auto h-9 inline-flex items-center justify-center gap-1.5 px-4 text-xs font-semibold text-white bg-[#FF5500] rounded-lg hover:bg-[#E64D00] transition-colors cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Add account
                          </button>
                          {!seededDemo && (
                            <button
                              type="button"
                              disabled={seeding}
                              onClick={handleSeedSample}
                              className="w-full sm:w-auto h-9 px-4 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors cursor-pointer"
                            >
                              {seeding ? 'Loading sample...' : 'Load sample accounts'}
                            </button>
                          )}
                        </div>
                      </section>
                    ) : (
                      <>
                        <section
                          ref={homeCardAnchorRef}
                          className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 lg:p-7"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-5 sm:gap-6">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <button
                                  type="button"
                                  onClick={() =>
                                    openAccountsPopup(selectedAccount ? selectedAccount.id : null)
                                  }
                                  className="inline-flex items-center gap-0.5 text-xs sm:text-[13px] font-semibold text-[#C2410C] hover:underline cursor-pointer"
                                >
                                  <span>
                                    {selectedAccount
                                      ? `${selectedAccount.name} total`
                                      : `Included total (${includedAccounts.length} of ${accounts.length})`}
                                  </span>
                                  <ChevronRight className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={toggleHideTotal}
                                  aria-label={hideTotal ? 'Show total value' : 'Hide total value'}
                                  title={hideTotal ? 'Show total' : 'Hide total'}
                                  className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                                >
                                  {hideTotal ? (
                                    <Eye className="w-4 h-4" />
                                  ) : (
                                    <EyeOff className="w-4 h-4" />
                                  )}
                                </button>
                                {selectedAccount && (
                                  <button
                                    type="button"
                                    onClick={() => setSelectedAccountId('all')}
                                    className="text-xs font-medium text-slate-600 underline hover:text-slate-900 cursor-pointer"
                                  >
                                    Show included
                                  </button>
                                )}
                              </div>
                              <p className="font-mono text-4xl sm:text-5xl lg:text-[52px] font-bold text-slate-900 tabular-nums tracking-tight leading-none mt-2">
                                {hideTotal ? '••••••' : formatMoney(summary.totalCurrent, currency)}
                              </p>
                              <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm">
                                {hideTotal ? (
                                  <span className="font-mono text-slate-400 tabular-nums">
                                    Total hidden
                                  </span>
                                ) : (
                                  <>
                                    <span
                                      className={`inline-flex items-center gap-0.5 font-mono font-semibold tabular-nums ${
                                        summary.totalDelta > 0.004
                                          ? 'text-emerald-700'
                                          : summary.totalDelta < -0.004
                                            ? 'text-red-700'
                                            : 'text-slate-500'
                                      }`}
                                    >
                                      {summary.totalDelta > 0.004 ? (
                                        <ArrowUpRight className="w-3.5 h-3.5" />
                                      ) : summary.totalDelta < -0.004 ? (
                                        <ArrowDownRight className="w-3.5 h-3.5" />
                                      ) : null}
                                      {formatMoney(summary.totalDelta, currency, { signed: true })} (
                                      {formatPercent(summary.totalDeltaPct, true)})
                                    </span>
                                    <span className="text-slate-400">·</span>
                                    <span className="text-slate-500 font-mono tabular-nums">
                                      Start {formatMoney(summary.totalStarting, currency)}
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-end justify-between sm:justify-end gap-4 sm:gap-6 pt-4 sm:pt-0 border-t sm:border-t-0 border-slate-100 shrink-0">
                              <div className="grid grid-cols-2 gap-5 sm:gap-7">
                                <div>
                                  <p className="text-xs text-slate-500">Threshold used</p>
                                  <p className="font-mono text-lg sm:text-2xl font-bold text-slate-900 tabular-nums mt-0.5">
                                    {summary.totalThresholdBudget > 0
                                      ? `${summary.totalThresholdPct.toFixed(1)}%`
                                      : '—'}
                                  </p>
                                </div>
                                <div>
                                  <p className="text-xs text-slate-500">Safe buffer</p>
                                  <p
                                    className={`font-mono text-lg sm:text-2xl font-bold tabular-nums mt-0.5 ${
                                      summary.totalThresholdBudget <= 0
                                        ? 'text-slate-900'
                                        : summary.totalSafeRemaining >= 0
                                          ? 'text-emerald-700'
                                          : 'text-red-700'
                                    }`}
                                  >
                                    {summary.totalThresholdBudget > 0
                                      ? formatMoney(summary.totalSafeRemaining, currency, {
                                          compact: Math.abs(summary.totalSafeRemaining) >= 100000,
                                        })
                                      : '—'}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => openForecast()}
                                  className="ll-press inline-flex items-center justify-center gap-1.5 px-3.5 h-10 text-xs sm:text-sm font-semibold text-[#C2410C] bg-[#FFF2EB] border border-[#FFD0B8] rounded-xl hover:bg-[#FFE6D8] whitespace-nowrap shrink-0 cursor-pointer"
                                >
                                  <Sparkles className="w-4 h-4" />
                                  Forecast
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openLogPurchase()}
                                  className="ll-press inline-flex items-center justify-center gap-1.5 px-4 h-10 text-xs sm:text-sm font-semibold text-white bg-[#FF5500] rounded-xl hover:bg-[#E64D00] whitespace-nowrap shrink-0 cursor-pointer"
                                >
                                  <Plus className="w-4 h-4" />
                                  Log
                                </button>
                              </div>
                            </div>
                          </div>

                          {scopedAccounts.length === 0 && (
                            <p className="mt-4 pt-4 border-t border-slate-100 text-xs text-amber-700 font-medium">
                              No accounts are included in your total yet. Toggle “In total” on an
                              account below to include it.
                            </p>
                          )}
                        </section>

                        <div ref={homeWeekAnchorRef}>
                          <WeeklyCalendarStrip
                            variant="detailed"
                            accounts={accounts}
                            entries={entries}
                            currency={currency}
                            selectedAccountId={selectedAccountId}
                            onSelectDate={(iso) => setSelectedCalendarDate(iso)}
                          />
                        </div>

                        <div
                          ref={homeLowerContentRef}
                          className="space-y-3"
                          style={{ willChange: 'opacity, transform' }}
                        >
                          <AccountsCarousel
                            accounts={accounts}
                            entries={entries}
                            currency={currency}
                            selectedAccountId={selectedAccountId}
                            onOpenPopup={openAccountsPopup}
                            onToggleInclude={handleToggleInclude}
                            onAddAccount={openAddAccount}
                          />

                          <Suspense fallback={<PanelSkeleton heightClass="h-56" />}>
                            <LedgerTable
                              accounts={accounts}
                              entries={entries}
                              currency={currency}
                              selectedAccountId={selectedAccountId}
                              onEditEntry={openEditEntry}
                              onDeleteEntry={handleDeleteEntry}
                              onClearAccountFilter={clearAccountFilter}
                              maxEntries={5}
                              onViewAll={() => {
                                setAnalyticsView('activity');
                                setActivityView('entries');
                                handleNavTabSelect('analytics');
                              }}
                            />
                          </Suspense>
                        </div>
                      </>
                    )}
                    </div>
                  </main>
              </div>
            </div>

            {/* PAGE 2 (Swipe Right from Home Screen): Dedicated Full-Screen Glassy Calendar */}
            <div className="snap-start shrink-0 w-full flex flex-col ll-top-orange-bg h-full overflow-y-auto">
              <header className="sticky top-0 z-30 bg-[#FF5500] pt-[env(safe-area-inset-top)] px-3 sm:px-6 shrink-0 ll-elastic-header">
                <div className="h-11 sm:h-12 flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => goToHomePage('main')}
                      className="inline-flex items-center gap-1 px-2 h-7 text-[11px] font-semibold text-white bg-white/15 border border-white/30 rounded-md hover:bg-white/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      Home
                    </button>
                    <h1 className="font-display text-sm sm:text-base font-bold tracking-tight text-white truncate">
                      Calendar
                    </h1>
                  </div>

                  <button
                    type="button"
                    disabled={accounts.length === 0}
                    onClick={() => openLogPurchase()}
                    className="inline-flex items-center gap-1 px-2.5 h-7 text-[11px] font-semibold text-slate-900 bg-white rounded-md hover:bg-slate-50 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Log
                  </button>
                </div>
              </header>

              <main className="calendar-glass-bg flex-1 shrink-0 w-full flex flex-col px-2.5 sm:px-5 pt-2 sm:pt-2.5 pb-[calc(76px+env(safe-area-inset-bottom))] lg:pb-3 gap-1.5">
                <p className="text-[11px] font-medium text-[#C2410C] truncate shrink-0 px-1">
                  {scopeLabel} · Tap any date to view spending or add a purchase
                </p>

                <Suspense fallback={<PanelSkeleton heightClass="flex-1 min-h-80" />}>
                  <SpendingCalendar
                    accounts={accounts}
                    entries={entries}
                    currency={currency}
                    selectedAccountId={selectedAccountId}
                    onSelectDate={(iso) => setSelectedCalendarDate(iso)}
                  />
                </Suspense>
              </main>
            </div>
          </div>
        ) : (
          <>
            {/* Standard Neon Orange Ledgerline Header for other tabs */}
            <header className="sticky top-0 z-30 bg-[#FF5500] pt-[env(safe-area-inset-top)] px-3 sm:px-6 shrink-0 ll-elastic-header">
              <div className="h-11 sm:h-12 flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={handleBrandClick}
                    title="Return to 3/4 Ledgerline cover"
                    className="text-white hover:text-white/90 transition-colors shrink-0 cursor-pointer"
                  >
                    <LedgerlineLogo strokePx={1.85} className="text-[15px] sm:text-[17px]" />
                  </button>
                  <span className="hidden sm:inline text-white/50">/</span>
                  <span className="hidden sm:inline text-[11px] font-medium text-white/90 truncate whitespace-nowrap capitalize">
                    {activeTab}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <PWAInstallButton variant="header" />
                  {accounts.length > 0 && activeTab !== 'settings' && (
                    <button
                      type="button"
                      onClick={() => openLogPurchase()}
                      className="inline-flex items-center gap-1 px-2.5 h-7 text-[11px] font-semibold text-[#C2410C] bg-white rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      Log
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={openAddAccount}
                    className="hidden sm:inline-flex items-center gap-1 px-2.5 h-7 text-[11px] font-semibold text-white bg-white/15 border border-white/30 rounded-md hover:bg-white/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    Add account
                  </button>
                </div>
              </div>
            </header>

            <main key={activeTab} className="ll-view flex-1 w-full max-w-[1220px] mx-auto px-3 sm:px-6 pt-2.5 sm:pt-3.5 pb-[calc(86px+env(safe-area-inset-bottom))] lg:pb-5 space-y-3">
              {dataError && (
                <div className="bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-xs text-red-800">
                  {dataError.toLowerCase().includes('quota exceeded')
                    ? 'Daily database quota exceeded. It resets at midnight Pacific time.'
                    : 'Unable to sync data right now. Please refresh and check your connection.'}
                </div>
              )}

              {dataLoading ? (
                <div className="space-y-3 animate-pulse">
                  <div className="h-24 bg-white border border-slate-200 rounded-xl" />
                  <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                    <div className="h-44 bg-white border border-slate-200 rounded-xl" />
                    <div className="h-44 bg-white border border-slate-200 rounded-xl" />
                  </div>
                  <div className="h-60 bg-white border border-slate-200 rounded-xl" />
                </div>
              ) : activeTab === 'settings' ? (
                <Suspense fallback={<PanelSkeleton heightClass="h-64" />}>
                  <SettingsPanel
                    currency={currency}
                    onChangeCurrency={handleCurrencyChange}
                    homeMode={homeMode}
                    onChangeHomeMode={(mode) => {
                      setHomeMode(mode);
                      setActiveTab('home');
                      setHomePage('main');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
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
                  />
                </Suspense>
              ) : accounts.length === 0 ? (
                <section className="bg-white border border-slate-200 rounded-xl p-6 sm:p-10 text-center max-w-lg mx-auto mt-4">
                  <Wallet className="w-7 h-7 text-slate-400 mx-auto mb-3" />
                  <h1 className="text-lg font-semibold text-slate-900 mb-1.5">
                    Add your first bank account
                  </h1>
                  <p className="text-xs text-slate-600 leading-relaxed mb-5">
                    Set a starting balance, loss/spend threshold percentage, and optional goal
                    target. Choose which accounts count toward your total, log entries, or update
                    balances directly.
                  </p>
                  <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={openAddAccount}
                      className="w-full sm:w-auto h-9 inline-flex items-center justify-center gap-1.5 px-4 text-xs font-semibold text-white bg-[#FF5500] rounded-lg hover:bg-[#E64D00] transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add account
                    </button>
                    {!seededDemo && (
                      <button
                        type="button"
                        disabled={seeding}
                        onClick={handleSeedSample}
                        className="w-full sm:w-auto h-9 px-4 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors cursor-pointer"
                      >
                        {seeding ? 'Loading sample...' : 'Load sample accounts'}
                      </button>
                    )}
                  </div>
                </section>
              ) : (
                <>
                  {activeTab === 'analytics' && (
                    <div className="space-y-3.5">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="inline-flex items-center gap-0.5 p-1 bg-slate-200/70 rounded-xl">
                          <button
                            type="button"
                            onClick={() => setAnalyticsView('overview')}
                            className={`ll-press px-3 h-7.5 text-xs font-medium rounded-lg whitespace-nowrap cursor-pointer transition-colors ${
                              analyticsView === 'overview'
                                ? 'bg-white text-slate-900 shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            Overview
                          </button>
                          <button
                            type="button"
                            onClick={() => setAnalyticsView('activity')}
                            className={`ll-press px-3 h-7.5 text-xs font-medium rounded-lg whitespace-nowrap cursor-pointer transition-colors ${
                              analyticsView === 'activity'
                                ? 'bg-white text-slate-900 shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            Activity ({entries.length})
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => openForecast()}
                          className="ll-press inline-flex items-center gap-1.5 px-3 h-9 text-xs font-semibold text-[#C2410C] bg-[#FFF2EB] border border-[#FFD0B8] rounded-xl hover:bg-[#FFE6D8] whitespace-nowrap cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          Forecast
                        </button>
                      </div>

                      {analyticsView === 'overview' ? (
                        <div key="analytics-overview" className="ll-view space-y-3.5">
                          <Suspense fallback={<PanelSkeleton heightClass="h-64" />}>
                            <AccountsDistributionCard
                              accounts={accounts}
                              currency={currency}
                              selectedAccountId={selectedAccountId}
                              onSelectAccount={setSelectedAccountId}
                            />
                          </Suspense>
                          <Suspense fallback={<PanelSkeleton heightClass="h-52" />}>
                            <WeeklyAnalyticsPanel
                              scopedAccounts={weeklyScopeAccounts}
                              entries={entries}
                              currency={currency}
                              scopeLabel={scopeLabel}
                            />
                          </Suspense>
                          <Suspense fallback={<PanelSkeleton heightClass="h-60" />}>
                            <ChartsPanel
                              accounts={accounts}
                              entries={entries}
                              currency={currency}
                              selectedAccountId={selectedAccountId}
                              onSelectAccount={setSelectedAccountId}
                            />
                          </Suspense>
                        </div>
                      ) : (
                        <div key="analytics-activity" className="ll-view space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <div className="inline-flex items-center gap-0.5 p-1 bg-slate-200/70 rounded-xl">
                              <button
                                type="button"
                                onClick={() => setActivityView('entries')}
                                className={`ll-press px-3 h-7.5 text-xs font-medium rounded-lg whitespace-nowrap cursor-pointer transition-colors ${
                                  activityView === 'entries'
                                    ? 'bg-white text-slate-900 shadow-xs'
                                    : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                Entries ({entries.length})
                              </button>
                              <button
                                type="button"
                                onClick={() => setActivityView('budgets')}
                                className={`ll-press px-3 h-7.5 text-xs font-medium rounded-lg whitespace-nowrap cursor-pointer transition-colors ${
                                  activityView === 'budgets'
                                    ? 'bg-white text-slate-900 shadow-xs'
                                    : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                Budgets ({budgets.length})
                              </button>
                            </div>

                            {activityView === 'entries' && (
                              <button
                                type="button"
                                onClick={openAddBudget}
                                className="ll-press inline-flex items-center gap-1.5 px-3 h-9 text-xs font-semibold text-[#C2410C] bg-[#FFF2EB] border border-[#FFD0B8] rounded-xl hover:bg-[#FFE6D8] whitespace-nowrap cursor-pointer"
                              >
                                <CalendarClock className="w-3.5 h-3.5" />
                                <span className="hidden sm:inline">Set time budget</span>
                                <span className="sm:hidden">Budget</span>
                              </button>
                            )}
                          </div>

                          <div key={activityView} className="ll-view">
                            {activityView === 'entries' ? (
                              <Suspense fallback={<PanelSkeleton heightClass="h-72" />}>
                                <LedgerTable
                                  accounts={accounts}
                                  entries={entries}
                                  currency={currency}
                                  selectedAccountId={selectedAccountId}
                                  onEditEntry={openEditEntry}
                                  onDeleteEntry={handleDeleteEntry}
                                  onClearAccountFilter={clearAccountFilter}
                                />
                              </Suspense>
                            ) : (
                              <Suspense fallback={<PanelSkeleton heightClass="h-64" />}>
                                <BudgetHistoryPanel
                                  budgets={budgets}
                                  accounts={accounts}
                                  entries={entries}
                                  currency={currency}
                                  budgetBehavior={budgetBehavior}
                                  onAddBudget={openAddBudget}
                                  onEditBudget={openEditBudget}
                                  onForecast={(b) => openForecast(b)}
                                  onSetStatus={handleSetBudgetStatus}
                                  onDeleteBudget={handleDeleteBudget}
                                />
                              </Suspense>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {activeTab === 'accounts' && (
                    <Suspense fallback={<PanelSkeleton heightClass="h-64" />}>
                      <ThresholdOverview
                        accounts={accounts}
                        entries={entries}
                        currency={currency}
                        selectedAccountId={selectedAccountId}
                        onSelectAccount={setSelectedAccountId}
                        onToggleInclude={handleToggleInclude}
                        onLogPurchase={(id) => openLogPurchase(id)}
                        onAdjustBalance={(acc) => setAdjustAccount(acc)}
                        onEditAccount={openEditAccount}
                        onDeleteAccount={handleDeleteAccount}
                        onEditEntry={openEditEntry}
                        onDeleteEntry={handleDeleteEntry}
                      />
                    </Suspense>
                  )}
                </>
              )}
            </main>
          </>
        )}

        {/* Home Screen Page Indicator Dots (when on Home) */}
        {activeTab === 'home' && !dataLoading && (
          <div className="hidden lg:flex fixed bottom-4 right-5 z-30 items-center gap-1.5 bg-white/90 backdrop-blur-xs border border-slate-200 rounded-full px-3 py-1.5 shadow-xs">
            <button
              type="button"
              onClick={() => goToHomePage('main')}
              className={`h-2 rounded-full transition-[width,background-color] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer ${
                homePage === 'main' ? 'w-5 bg-[#FF5500]' : 'w-2 bg-slate-300 hover:bg-slate-400'
              }`}
              aria-label="Home screen"
            />
            <button
              type="button"
              onClick={() => goToHomePage('calendar')}
              className={`h-2 rounded-full transition-[width,background-color] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer ${
                homePage === 'calendar' ? 'w-5 bg-[#FF5500]' : 'w-2 bg-slate-300 hover:bg-slate-400'
              }`}
              aria-label="Calendar screen"
            />
          </div>
        )}
      </div>

      {/* Floating Apple-Style Transparent Glass Pill Mobile Navigation Bar */}
      <nav
        aria-label="Primary navigation"
        className="lg:hidden fixed bottom-[max(12px,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-40 w-[calc(100%-28px)] max-w-[372px] rounded-full p-1 ll-glass-nav ll-nova-nav-pinned touch-manipulation select-none"
      >
        <div className="grid grid-cols-4 h-[54px] gap-0.5">
          {navItems.map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onPointerDown={() => preloadNavTab(id)}
                onClick={(e) => handleNavTabSelect(id, e.currentTarget)}
                className={`group ll-nav-btn h-full w-full flex flex-col items-center justify-center rounded-full gap-0.5 cursor-pointer touch-manipulation select-none transition-[color,background-color,box-shadow] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  active
                    ? 'll-glass-nav-active text-[#FF5500]'
                    : 'text-slate-600/90 dark:text-slate-300/80 [@media(hover:hover)]:hover:text-slate-900 dark:[@media(hover:hover)]:hover:text-white'
                }`}
              >
                <span className="pointer-events-none flex flex-col items-center justify-center gap-0.5 transition-transform duration-100 ease-[cubic-bezier(0.2,0.8,0.2,1)] group-active:scale-92">
                  <Icon
                    className={`relative z-10 w-[19px] h-[19px] transition-transform duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      active ? 'scale-105' : 'scale-100'
                    }`}
                    strokeWidth={active ? 2.25 : 1.8}
                  />
                  <span
                    className={`relative z-10 text-[10px] leading-none tracking-tight ${
                      active ? 'font-semibold text-[#C2410C]' : 'font-medium'
                    }`}
                  >
                    {label}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modals / Mobile Bottom Sheets (mounted & loaded lazily only when opened) */}
      {accountsPopupOpen && (
        <Suspense fallback={null}>
          <AccountsPopupModal
            open={accountsPopupOpen}
            initialAccountId={accountsPopupInitialId}
            accounts={accounts}
            entries={entries}
            currency={currency}
            selectedAccountId={selectedAccountId}
            onClose={() => setAccountsPopupOpen(false)}
            onSelectScope={setSelectedAccountId}
            onToggleInclude={handleToggleInclude}
            onLogPurchase={(id) => openLogPurchase(id)}
            onAdjustBalance={(acc) => setAdjustAccount(acc)}
            onEditAccount={openEditAccount}
            onDeleteAccount={handleDeleteAccount}
            onAddAccount={openAddAccount}
          />
        </Suspense>
      )}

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

      {/* Non-blocking Saved Toast with Undo + Log Another */}
      {lastSavedToast && (
        <div
          role="status"
          aria-live="polite"
          className="ll-toast fixed bottom-[calc(76px+env(safe-area-inset-bottom))] lg:bottom-4 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-24px)] max-w-sm bg-slate-900 text-white rounded-xl px-3.5 py-2 shadow-lg flex items-center justify-between gap-2.5"
        >
          <div className="min-w-0 text-[11px]">
            <p className="font-semibold truncate">
              Saved{' '}
              <span
                className={`font-mono tabular-nums ${
                  lastSavedToast.amount < 0 ? 'text-[#FF8C52]' : 'text-emerald-400'
                }`}
              >
                {formatMoney(lastSavedToast.amount, currency, { signed: true })}
              </span>
            </p>
            <p className="text-slate-300 truncate">
              {lastSavedToast.note || lastSavedToast.category}
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => void handleUndoLastSaved()}
              className="px-2 h-7 text-[11px] font-semibold text-slate-200 hover:bg-white/10 rounded-md transition-colors cursor-pointer"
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
              className="px-2 h-7 text-[11px] font-semibold text-white bg-[#FF5500] hover:bg-[#E64D00] rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              + Another
            </button>
          </div>
        </div>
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
            onUpdateEntry={handleEditEntry}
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
      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  const [splashReady, setSplashReady] = useState(false);
  const [splashVisible, setSplashVisible] = useState(true);

  return (
    <ErrorBoundary>
      <BudgetWorkspace onAuthReady={() => setSplashReady(true)} />
      {splashVisible && (
        <StartupSplash ready={splashReady} onDone={() => setSplashVisible(false)} />
      )}
    </ErrorBoundary>
  );
}

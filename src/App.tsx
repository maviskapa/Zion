import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import {
  Compass,
  Radio,
  ShoppingBag,
  Camera,
  Wallet,
  Menu,
  Building2,
  Shield,
  LogOut,
  WifiOff,
  Download,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Heart,
  X,
  Maximize2,
  ChevronDown,
  Send,
  Wifi,
} from 'lucide-react';
import { AppWorkspace, BootstrapResponse, Language, ShopperTab, UserProfile } from './types';
import { COPY } from './i18n';
import { ZoinLogoMark } from './components/ArtworkMotifs';
import { AuthSheet } from './components/AuthSheet';
import { DiscoverTab } from './components/DiscoverTab';
import { RadioControllerHandle, RadioPlaybackSnapshot, RadioTab } from './components/RadioTab';
import { useOnlineStatus, usePWAInstall } from './hooks/usePWAInstall';
import { isSlowConnection } from './utils/zambiaPhone';

const ShopTab = lazy(() => import('./components/ShopTab').then((m) => ({ default: m.ShopTab })));
const ScanTab = lazy(() => import('./components/ScanTab').then((m) => ({ default: m.ScanTab })));
const WalletTab = lazy(() => import('./components/WalletTab').then((m) => ({ default: m.WalletTab })));
const MoreTab = lazy(() => import('./components/MoreTab').then((m) => ({ default: m.MoreTab })));
const BrandPortal = lazy(() => import('./components/BrandPortal').then((m) => ({ default: m.BrandPortal })));
const AdminPortal = lazy(() => import('./components/AdminPortal').then((m) => ({ default: m.AdminPortal })));

const AUTH_TOKEN_KEY = 'zoin_auth_token';
const WORKSPACE_KEY = 'zoin_workspace';
const LOW_DATA_PREF_KEY = 'zoin_low_data_pref';

const TabSkeleton: React.FC = () => (
  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 py-2">
    <div className="h-44 rounded-3xl bg-white/5 animate-pulse" />
    <div className="h-44 rounded-3xl bg-white/5 animate-pulse" />
  </div>
);

export default function App() {
  const [token, setToken] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(AUTH_TOKEN_KEY);
    } catch {
      return null;
    }
  });
  const [data, setData] = useState<BootstrapResponse | null>(null);
  const [tab, setTab] = useState<ShopperTab>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('guestInvite') ? 'radio' : 'discover';
    } catch {
      return 'discover';
    }
  });
  const [workspace, setWorkspace] = useState<AppWorkspace>('shopper');
  const [visitedViews, setVisitedViews] = useState<Record<string, boolean>>({ discover: true, radio: true });
  const [lang, setLang] = useState<Language>('en');
  const [lowData, setLowData] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem(LOW_DATA_PREF_KEY);
      if (saved === '1') return true;
      if (saved === '0') return false;
      return isSlowConnection();
    } catch {
      return false;
    }
  });
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'verify_phone' | 'admin'>('login');
  const [loadError, setLoadError] = useState<string | null>(null);

  const radioRef = useRef<RadioControllerHandle | null>(null);
  const [radioSnapshot, setRadioSnapshot] = useState<RadioPlaybackSnapshot>({
    isPlaying: false,
    title: 'Zoin Live Music Mix',
    stationName: 'Zoin Radio',
    hostsLabel: 'Chipo Bwalya',
    coverImageUrl: '',
    channelId: null,
    accentColor: '#FB923C',
    isPodcast: false,
    liked: false,
    likesCount: 0,
  });
  const [radioPopupOpen, setRadioPopupOpen] = useState(false);
  const [popupShoutout, setPopupShoutout] = useState('');
  const [popupFeedback, setPopupFeedback] = useState<string | null>(null);

  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, install } = usePWAInstall();

  const markViewVisited = useCallback((key: string) => {
    setVisitedViews((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
  }, []);

  const selectWorkspace = useCallback(
    (next: AppWorkspace) => {
      setWorkspace(next);
      markViewVisited(next);
      try {
        window.localStorage.setItem(WORKSPACE_KEY, next);
      } catch {
        // ignore storage errors
      }
    },
    [markViewVisited]
  );

  const selectTab = useCallback(
    (next: ShopperTab) => {
      setTab(next);
      markViewVisited(next);
    },
    [markViewVisited]
  );

  const fetchBootstrap = useCallback(async (activeToken: string | null) => {
    try {
      const headers: Record<string, string> = {};
      if (activeToken) headers.Authorization = `Bearer ${activeToken}`;
      try {
        let clientId = window.localStorage.getItem('zoin_radio_client_id');
        if (!clientId) {
          clientId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
          window.localStorage.setItem('zoin_radio_client_id', clientId);
        }
        headers['x-radio-client-id'] = clientId;
      } catch {
        // ignore storage errors
      }
      const res = await fetch('/api/bootstrap', { headers, cache: 'no-store' });
      if (!res.ok) throw new Error('Unable to load zoin');
      const json = (await res.json()) as BootstrapResponse;

      if (activeToken && !json.userData?.user) {
        try {
          window.localStorage.removeItem(AUTH_TOKEN_KEY);
        } catch {
          // ignore
        }
        setToken(null);
      }

      setData(json);
      if (json.userData?.user) {
        setLang(json.userData.user.language || 'en');
        try {
          if (window.localStorage.getItem(LOW_DATA_PREF_KEY) === null) {
            setLowData(Boolean(json.userData.user.low_data_mode) || isSlowConnection());
          }
          const savedWs = window.localStorage.getItem(WORKSPACE_KEY) as AppWorkspace | null;
          if (savedWs === 'admin' && json.userData.user.role === 'admin') {
            setWorkspace('admin');
            setVisitedViews((prev) => ({ ...prev, admin: true }));
          } else if (savedWs === 'brand' && json.userData.user.role === 'brand') {
            setWorkspace('brand');
            setVisitedViews((prev) => ({ ...prev, brand: true }));
          }
        } catch {
          setLowData(Boolean(json.userData.user.low_data_mode));
        }
      }
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Connection error');
    }
  }, []);

  useEffect(() => {
    void fetchBootstrap(token);
  }, [fetchBootstrap, token]);

  const user = data?.userData?.user || null;

  const openAuth = (mode: 'login' | 'register' | 'verify_phone' | 'admin') => {
    setAuthMode(mode);
    setAuthOpen(true);
  };

  const handleAuthenticated = (newToken: string, authedUser: UserProfile) => {
    try {
      window.localStorage.setItem(AUTH_TOKEN_KEY, newToken);
    } catch {
      // ignore storage errors
    }
    setToken(newToken);
    if (authedUser.role === 'admin') selectWorkspace('admin');
    else if (authedUser.role === 'brand') selectWorkspace('brand');
    else selectWorkspace('shopper');
    void fetchBootstrap(newToken);
  };

  const handleLogout = async () => {
    if (token) {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
    try {
      window.localStorage.removeItem(AUTH_TOKEN_KEY);
      window.localStorage.removeItem(WORKSPACE_KEY);
    } catch {
      // ignore
    }
    setToken(null);
    setWorkspace('shopper');
    void fetchBootstrap(null);
  };

  const handleChangeLang = async (nextLang: Language) => {
    setLang(nextLang);
    if (token) {
      await fetch('/api/auth/preferences', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ language: nextLang }),
      }).catch(() => {});
    }
  };

  const handleToggleLowData = async () => {
    const next = !lowData;
    setLowData(next);
    try {
      window.localStorage.setItem(LOW_DATA_PREF_KEY, next ? '1' : '0');
    } catch {
      // ignore
    }
    if (token) {
      await fetch('/api/auth/preferences', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ lowDataMode: next }),
      }).catch(() => {});
    }
  };

  const handleSnapshotChange = useCallback((snap: RadioPlaybackSnapshot) => {
    setRadioSnapshot(snap);
  }, []);

  const handlePopupShoutout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!popupShoutout.trim() || !radioRef.current) return;
    const ok = await radioRef.current.sendQuickShoutout(popupShoutout);
    if (ok) {
      setPopupShoutout('');
      setPopupFeedback('Shout-out sent to live DJ!');
      window.setTimeout(() => setPopupFeedback(null), 3000);
    }
  };

  const t = COPY[lang];

  const mainTabs: Array<{ id: ShopperTab; label: string; icon: React.FC<{ className?: string }> }> = [
    { id: 'discover', label: t.tabs.discover, icon: Compass },
    { id: 'radio', label: t.tabs.radio, icon: Radio },
    { id: 'shop', label: t.tabs.shop, icon: ShoppingBag },
    { id: 'scan', label: t.tabs.scan, icon: Camera },
    { id: 'wallet', label: t.tabs.wallet, icon: Wallet },
  ];

  const isLeavingFullRadio = tab !== 'radio' || workspace !== 'shopper';
  const showFloatingRadio = isLeavingFullRadio && (radioSnapshot.isPlaying || radioPopupOpen);

  return (
    <div className={`min-h-screen flex flex-col ${lowData ? 'bg-[#09090D]' : 'aurora-bg'}`}>
      {/* Top Bar: 3-zone iOS frosted header */}
      <header className="sticky top-0 z-30 h-14 border-b border-white/10 bg-[#09090D]/80 backdrop-blur-2xl">
        <div className="mx-auto max-w-7xl h-full px-4 sm:px-6 flex items-center justify-between gap-4 sm:gap-8">
          <button
            type="button"
            onClick={() => {
              selectWorkspace('shopper');
              selectTab('discover');
            }}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 text-left ios-press focus-visible:outline-2 focus-visible:outline-emerald-400 rounded-lg"
          >
            <ZoinLogoMark size="sm" />
            <span className="font-display text-lg font-extrabold tracking-tight text-white">zoin</span>
          </button>

          {/* Desktop Center Nav — iOS Translucent Track */}
          {workspace === 'shopper' ? (
            <nav className="hidden md:flex items-center gap-1 p-1 rounded-2xl ios-segmented">
              {[...mainTabs, { id: 'more' as ShopperTab, label: t.tabs.more, icon: Menu }].map((item) => {
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectTab(item.id)}
                    className={`whitespace-nowrap shrink-0 px-3.5 py-1.5 rounded-xl text-xs font-semibold ios-press ${
                      active
                        ? 'bg-[#2A2A35] text-white shadow-sm'
                        : 'text-white/65 hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </nav>
          ) : (
            <div className="hidden md:flex items-center gap-6 text-sm font-medium text-white/80">
              <span className="whitespace-nowrap">
                {workspace === 'brand' ? 'Brand Portal' : 'Admin Console'}
              </span>
            </div>
          )}

          {/* Right Action Zone */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleToggleLowData()}
              className={`hidden sm:flex min-h-[36px] px-2.5 rounded-xl border text-[11px] font-semibold items-center gap-1 whitespace-nowrap shrink-0 ios-press ${
                lowData
                  ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-white/10 bg-white/5 text-white/70 hover:text-white'
              }`}
              title="Toggle low-bandwidth 20k data saver mode"
            >
              <Wifi className="h-3.5 w-3.5" />
              <span>{lowData ? 'Data Saver' : 'HQ'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                selectWorkspace('shopper');
                selectTab('more');
              }}
              className="md:hidden min-h-[40px] min-w-[40px] px-2.5 rounded-xl bg-white/8 border border-white/10 text-xs font-semibold text-white/90 flex items-center gap-1 whitespace-nowrap shrink-0 ios-press"
              aria-label="More menu"
            >
              <Menu className="h-4 w-4" />
              <span>{t.tabs.more}</span>
            </button>

            {user ? (
              <button
                type="button"
                onClick={handleLogout}
                className="min-h-[40px] px-3.5 rounded-xl border border-white/12 bg-white/8 text-xs font-semibold text-white hover:bg-white/12 flex items-center gap-1.5 whitespace-nowrap shrink-0 ios-press"
              >
                <span className="max-w-[90px] truncate">{user.display_name.split(' ')[0]}</span>
                <LogOut className="h-3.5 w-3.5 text-white/70" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openAuth('login')}
                className="min-h-[40px] px-4 rounded-xl bg-white text-xs font-bold text-zinc-950 hover:bg-zinc-100 whitespace-nowrap shrink-0 ios-press shadow-sm"
              >
                Sign in
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 mx-auto w-full max-w-7xl px-3.5 sm:px-6 pt-4 pb-24 md:pb-12 space-y-6">
        {/* Role / Workspace Switcher Bar (Scrollable, not sticky) */}
        <div className="flex items-center justify-between gap-3 overflow-x-auto no-scrollbar pb-1">
          <div className="inline-flex items-center gap-1 p-1 rounded-2xl ios-segmented shrink-0">
            <button
              type="button"
              onClick={() => selectWorkspace('shopper')}
              className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 ios-press ${
                workspace === 'shopper' ? 'bg-[#2A2A35] text-white shadow-sm' : 'text-white/60 hover:text-white'
              }`}
            >
              Shopper App
            </button>
            <button
              type="button"
              onClick={() => selectWorkspace('brand')}
              className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 ios-press ${
                workspace === 'brand' ? 'bg-emerald-500/20 text-emerald-300' : 'text-white/60 hover:text-white'
              }`}
            >
              <Building2 className="h-3.5 w-3.5" />
              <span>Brand Portal</span>
            </button>
            {user?.role === 'admin' && (
              <button
                type="button"
                onClick={() => selectWorkspace('admin')}
                className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 ios-press ${
                  workspace === 'admin' ? 'bg-amber-400/20 text-amber-300' : 'text-white/60 hover:text-white'
                }`}
              >
                <Shield className="h-3.5 w-3.5" />
                <span>Admin</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-3 text-xs text-[#A1A1AA] shrink-0">
            <span className="hidden sm:inline font-mono-num">
              {data?.settings.gbuzz_per_kwacha || '10'} GBuzz = K1.00
            </span>
            {!isInstalled && isInstallable && (
              <button
                type="button"
                onClick={() => void install()}
                className="min-h-[36px] px-3.5 rounded-xl bg-white/8 border border-white/10 text-white font-semibold flex items-center gap-1.5 hover:bg-white/15 whitespace-nowrap ios-press"
              >
                <Download className="h-3.5 w-3.5 text-emerald-400" />
                <span>Install app</span>
              </button>
            )}
          </div>
        </div>

        {loadError && (
          <div className="rounded-2xl border border-rose-400/30 bg-rose-500/15 p-4 text-sm text-rose-200 flex items-center justify-between gap-3">
            <span>{loadError}</span>
            <button
              type="button"
              onClick={() => void fetchBootstrap(token)}
              className="px-3 py-1.5 rounded-xl bg-rose-500/30 text-xs font-bold text-white"
            >
              Retry
            </button>
          </div>
        )}

        {!data ? (
          <TabSkeleton />
        ) : (
          <>
            <div className={workspace === 'shopper' && tab === 'discover' ? 'block' : 'hidden'}>
              <DiscoverTab
                data={data}
                lang={lang}
                lowData={lowData}
                onNavigate={selectTab}
                onOpenAuth={(m) => openAuth(m)}
              />
            </div>

            {/* RadioTab stays mounted across tab/workspace switches so background audio never interrupts */}
            <div className={workspace === 'shopper' && tab === 'radio' ? 'block' : 'hidden'}>
              <RadioTab
                ref={radioRef}
                data={data}
                token={token}
                lowData={lowData}
                onToggleLowData={() => void handleToggleLowData()}
                onRefresh={() => void fetchBootstrap(token)}
                onOpenAuth={(m) => openAuth(m)}
                onBack={() => {
                  selectTab('discover');
                  setRadioPopupOpen(true);
                }}
                onSnapshotChange={handleSnapshotChange}
              />
            </div>

            {visitedViews.shop && (
              <div className={workspace === 'shopper' && tab === 'shop' ? 'block' : 'hidden'}>
                <Suspense fallback={<TabSkeleton />}>
                  <ShopTab
                    data={data}
                    token={token}
                    lowData={lowData}
                    onRefresh={() => void fetchBootstrap(token)}
                    onOpenAuth={(m) => openAuth(m)}
                  />
                </Suspense>
              </div>
            )}

            {visitedViews.scan && (
              <div className={workspace === 'shopper' && tab === 'scan' ? 'block' : 'hidden'}>
                <Suspense fallback={<TabSkeleton />}>
                  <ScanTab
                    data={data}
                    token={token}
                    lowData={lowData}
                    onRefresh={() => void fetchBootstrap(token)}
                    onOpenAuth={(m) => openAuth(m)}
                  />
                </Suspense>
              </div>
            )}

            {visitedViews.wallet && (
              <div className={workspace === 'shopper' && tab === 'wallet' ? 'block' : 'hidden'}>
                <Suspense fallback={<TabSkeleton />}>
                  <WalletTab
                    data={data}
                    token={token}
                    lowData={lowData}
                    onRefresh={() => void fetchBootstrap(token)}
                    onOpenAuth={(m) => openAuth(m)}
                  />
                </Suspense>
              </div>
            )}

            {visitedViews.more && (
              <div className={workspace === 'shopper' && tab === 'more' ? 'block' : 'hidden'}>
                <Suspense fallback={<TabSkeleton />}>
                  <MoreTab
                    data={data}
                    token={token}
                    lang={lang}
                    lowData={lowData}
                    onChangeLang={(l) => void handleChangeLang(l)}
                    onToggleLowData={() => void handleToggleLowData()}
                    onRefresh={() => void fetchBootstrap(token)}
                    onOpenAuth={(m) => openAuth(m)}
                  />
                </Suspense>
              </div>
            )}

            {visitedViews.brand && (
              <div className={workspace === 'brand' ? 'block' : 'hidden'}>
                <Suspense fallback={<TabSkeleton />}>
                  <BrandPortal
                    token={token}
                    user={user}
                    settings={data.settings}
                    onOpenAuth={(m) => openAuth(m)}
                    onRefreshGlobal={() => void fetchBootstrap(token)}
                  />
                </Suspense>
              </div>
            )}

            {visitedViews.admin && (
              <div className={workspace === 'admin' ? 'block' : 'hidden'}>
                <Suspense fallback={<TabSkeleton />}>
                  <AdminPortal
                    token={token}
                    user={user}
                    onOpenAuth={(m) => openAuth(m)}
                    onRefreshGlobal={() => void fetchBootstrap(token)}
                  />
                </Suspense>
              </div>
            )}
          </>
        )}
      </main>

      {/* Interactive Floating Pop-Up Radio Studio OR Compact Persistent Mini-Dock */}
      {showFloatingRadio && (
        radioPopupOpen ? (
          <div
            role="dialog"
            aria-label="Zoin Radio interactive pop-up player"
            className="fixed bottom-16 md:bottom-5 left-3.5 right-3.5 sm:left-auto sm:right-6 sm:w-[390px] z-50 rounded-[26px] bg-[#161422]/95 backdrop-blur-2xl border border-white/20 p-4 shadow-[0_24px_60px_rgba(0,0,0,0.75)] text-white space-y-3.5 animate-fade-in"
          >
            {/* Pop-Up Header */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                    radioSnapshot.isPlaying ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                  }`}
                />
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-300 truncate">
                  {radioSnapshot.isPlaying ? 'Live Background Audio' : 'Radio Paused'}
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleToggleLowData()}
                  className={`h-8 px-2 rounded-lg border text-[10px] font-bold flex items-center gap-1 ${
                    lowData
                      ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                      : 'bg-white/5 border-white/15 text-white/75'
                  }`}
                >
                  <Wifi className="h-3 w-3" />
                  <span>{lowData ? '20k' : '64k'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRadioPopupOpen(false);
                    selectWorkspace('shopper');
                    selectTab('radio');
                  }}
                  title="Expand full-screen studio"
                  className="h-8 px-2 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-1"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                  <span>Full</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRadioPopupOpen(false)}
                  aria-label="Minimize pop-up to dock"
                  className="h-8 w-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center"
                >
                  <ChevronDown className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    radioRef.current?.stopAll();
                    setRadioPopupOpen(false);
                  }}
                  aria-label="Stop radio and close"
                  className="h-8 w-8 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 text-rose-200 flex items-center justify-center"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Now Playing Card inside Pop-Up */}
            <div className="flex items-center gap-3 rounded-2xl bg-white/[0.05] border border-white/10 p-2.5">
              {!lowData && radioSnapshot.coverImageUrl ? (
                <img
                  src={radioSnapshot.coverImageUrl}
                  alt={radioSnapshot.title}
                  referrerPolicy="no-referrer"
                  className="h-14 w-14 rounded-xl object-cover shrink-0 border border-white/15"
                />
              ) : (
                <div
                  className="h-14 w-14 rounded-xl flex items-center justify-center shrink-0"
                  style={{ background: `${radioSnapshot.accentColor}30` }}
                >
                  <Radio className="h-6 w-6 text-amber-300" />
                </div>
              )}

              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-semibold text-amber-300 truncate">{radioSnapshot.stationName}</div>
                <div className="font-display text-sm font-bold text-white truncate">{radioSnapshot.title}</div>
                <div className="text-[11px] text-white/65 truncate">{radioSnapshot.hostsLabel}</div>
              </div>

              <button
                type="button"
                onClick={() => radioRef.current?.toggleLike()}
                className={`h-10 px-2.5 rounded-xl border text-xs font-bold flex items-center gap-1 shrink-0 ${
                  radioSnapshot.liked
                    ? 'bg-rose-500/30 border-rose-400/60 text-rose-100'
                    : 'bg-white/5 border-white/15 text-white/80'
                }`}
                aria-label="Like current radio session"
              >
                <Heart className={`h-3.5 w-3.5 ${radioSnapshot.liked ? 'fill-rose-400 text-rose-400' : ''}`} />
                <span className="font-mono-num">{radioSnapshot.likesCount}</span>
              </button>
            </div>

            {/* Quick Channel Switcher Pills */}
            {data?.radio.channels && data.radio.channels.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {data.radio.channels.map((ch) => {
                  const active = ch.id === radioSnapshot.channelId;
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => radioRef.current?.selectChannelId(ch.id)}
                      className={`h-8 px-2.5 rounded-xl text-[11px] font-semibold whitespace-nowrap shrink-0 border transition-all ${
                        active
                          ? 'bg-amber-400 text-slate-950 border-amber-300 font-bold'
                          : 'bg-white/5 border-white/10 text-white/75 hover:text-white'
                      }`}
                    >
                      {ch.name}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Pop-Up Transport Controls */}
            <div className="flex items-center justify-center gap-4">
              <button
                type="button"
                onClick={() => radioRef.current?.prevItem()}
                className="h-10 w-10 rounded-xl bg-white/8 hover:bg-white/15 flex items-center justify-center text-white/85"
                aria-label={radioSnapshot.isPodcast ? 'Previous topic' : 'Previous track'}
              >
                <SkipBack className="h-4 w-4 fill-current" />
              </button>
              <button
                type="button"
                onClick={() => radioRef.current?.togglePlay()}
                className="h-12 w-12 rounded-full bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950 flex items-center justify-center shadow-lg hover:scale-105 active:scale-95 transition-transform"
                aria-label={radioSnapshot.isPlaying ? 'Pause radio' : 'Play radio'}
              >
                {radioSnapshot.isPlaying ? (
                  <Pause className="h-5 w-5 fill-current" />
                ) : (
                  <Play className="h-5 w-5 fill-current ml-0.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => radioRef.current?.nextItem()}
                className="h-10 w-10 rounded-xl bg-white/8 hover:bg-white/15 flex items-center justify-center text-white/85"
                aria-label={radioSnapshot.isPodcast ? 'Next topic' : 'Next track'}
              >
                <SkipForward className="h-4 w-4 fill-current" />
              </button>
            </div>

            {/* Quick Live Shout-out Input inside Pop-up */}
            <form onSubmit={(e) => void handlePopupShoutout(e)} className="flex gap-1.5">
              <input
                type="text"
                value={popupShoutout}
                onChange={(e) => setPopupShoutout(e.target.value)}
                placeholder="Send live shout-out to hosts..."
                className="flex-1 min-h-[38px] rounded-xl bg-black/40 border border-white/15 px-3 text-xs text-white placeholder:text-white/40"
              />
              <button
                type="submit"
                className="min-h-[38px] px-3 rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs flex items-center gap-1 hover:bg-emerald-400"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Send</span>
              </button>
            </form>
            {popupFeedback && (
              <div className="text-[11px] text-emerald-300 text-center font-medium">{popupFeedback}</div>
            )}
          </div>
        ) : (
          <div className="fixed bottom-16 md:bottom-4 left-3.5 right-3.5 md:left-auto md:right-6 md:w-[410px] z-40 rounded-2xl bg-[#171722]/95 backdrop-blur-2xl border border-white/15 p-3 shadow-2xl flex items-center justify-between gap-2.5 text-white animate-fade-in">
            <button
              type="button"
              onClick={() => setRadioPopupOpen(true)}
              className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
            >
              <div className="relative h-10 w-10 rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center shrink-0 shadow">
                <Radio className="h-4 w-4 text-slate-950 animate-pulse" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[10px] text-emerald-400 font-bold uppercase tracking-wider truncate">
                  Live · {radioSnapshot.stationName}
                </div>
                <div className="font-display text-xs font-bold text-white truncate">{radioSnapshot.title}</div>
              </div>
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => radioRef.current?.togglePlay()}
                aria-label={radioSnapshot.isPlaying ? 'Pause radio' : 'Play radio'}
                className="h-9 w-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center"
              >
                {radioSnapshot.isPlaying ? (
                  <Pause className="h-4 w-4 fill-current" />
                ) : (
                  <Play className="h-4 w-4 fill-current ml-0.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => radioRef.current?.nextItem()}
                aria-label="Next item"
                className="h-9 w-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center"
              >
                <SkipForward className="h-4 w-4 fill-current" />
              </button>
              <button
                type="button"
                onClick={() => setRadioPopupOpen(true)}
                className="min-h-[36px] px-3 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1 shadow hover:bg-amber-300"
              >
                <span>Pop-up</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  radioRef.current?.stopAll();
                  setRadioPopupOpen(false);
                }}
                aria-label="Stop background radio"
                className="h-9 w-9 rounded-xl bg-white/5 hover:bg-rose-500/25 text-white/70 hover:text-rose-200 flex items-center justify-center"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )
      )}

      {/* Mobile Fixed Bottom Tab Bar (5 main tabs — compact iOS frosted dock) */}
      {workspace === 'shopper' && (
        <nav
          aria-label="Primary mobile navigation"
          className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#121218]/88 backdrop-blur-2xl border-t border-white/10 pb-safe"
        >
          <div className="grid grid-cols-5 h-14 items-center">
            {mainTabs.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectTab(item.id)}
                  className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 ios-press ${
                    active ? 'text-emerald-400' : 'text-white/55 hover:text-white'
                  }`}
                >
                  <Icon className={`h-5 w-5 transition-transform duration-150 ${active ? 'scale-110' : ''}`} />
                  <span className="text-[10px] font-semibold tracking-tight whitespace-nowrap">{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {!isOnline && (
        <div className="fixed bottom-20 left-4 z-50 flex items-center gap-2 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 shadow-lg">
          <WifiOff className="h-3.5 w-3.5" />
          <span>Offline mode — cached view active</span>
        </div>
      )}

      <AuthSheet
        open={authOpen}
        initialMode={authMode}
        user={user}
        token={token}
        onClose={() => setAuthOpen(false)}
        onAuthenticated={handleAuthenticated}
        onUserUpdated={() => void fetchBootstrap(token)}
      />
    </div>
  );
}

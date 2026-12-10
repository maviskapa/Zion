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
  Download,
  Play,
  Pause,
  SkipForward,
  Heart,
  X,
  Maximize2,
  ChevronDown,
  Send,
  Wifi,
  ChevronRight,
  Tv,
} from 'lucide-react';
import { AppWorkspace, BootstrapResponse, BrandLiveStream, Language, ShopperTab, UserProfile } from './types';
import { COPY } from './i18n';
import { ZoinLogoMark } from './components/ArtworkMotifs';
import { AuthSheet } from './components/AuthSheet';
import { DiscoverTab } from './components/DiscoverTab';
import { LiveStreamWatchOverlay } from './components/LiveStreamWatchOverlay';
import { NetworkOverlay } from './components/NetworkOverlay';
import { RadioControllerHandle, RadioPlaybackSnapshot, RadioTab } from './components/RadioTab';
import { useNetworkMonitor, usePWAInstall } from './hooks/usePWAInstall';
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
    try { return window.localStorage.getItem(AUTH_TOKEN_KEY); } catch { return null; }
  });
  const [data, setData] = useState<BootstrapResponse | null>(null);
  const [tab, setTab] = useState<ShopperTab>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('guestInvite') ? 'radio' : 'discover';
    } catch { return 'discover'; }
  });
  const [workspace, setWorkspace] = useState<AppWorkspace>('shopper');
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [visitedViews, setVisitedViews] = useState<Record<string, boolean>>({ discover: true, radio: true });
  const [lang, setLang] = useState<Language>('en');
  const [lowData, setLowData] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem(LOW_DATA_PREF_KEY);
      if (saved === '1') return true;
      if (saved === '0') return false;
      return isSlowConnection();
    } catch { return false; }
  });
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'verify_phone' | 'admin'>('login');
  const [loadError, setLoadError] = useState<string | null>(null);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);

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
  const [liveOverlayOpen, setLiveOverlayOpen] = useState(false);
  const [watchingStreamId, setWatchingStreamId] = useState<number | null>(null);

  const networkMonitor = useNetworkMonitor();
  const { isInstallable, isInstalled, install } = usePWAInstall();

  const lastNonRadioTabRef = useRef<ShopperTab>('discover');
  const tabRef = useRef<ShopperTab>(tab);
  tabRef.current = tab;

  const markViewVisited = useCallback((key: string) => {
    setVisitedViews((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
  }, []);

  const selectWorkspace = useCallback((next: AppWorkspace) => {
    setWorkspace(next);
    markViewVisited(next);
    setAccountMenuOpen(false);
    try { window.localStorage.setItem(WORKSPACE_KEY, next); } catch {}
  }, [markViewVisited]);

  const selectTab = useCallback((next: ShopperTab) => {
    const current = tabRef.current;
    if (current !== 'radio') {
      lastNonRadioTabRef.current = current;
    }
    if (next === 'radio' && current !== 'radio') {
      try {
        if (window.history.state?.zoinTab !== 'radio') {
          window.history.pushState({ zoinTab: 'radio', prevTab: current }, '');
        }
      } catch {}
    }
    setTab(next);
    markViewVisited(next);
  }, [markViewVisited]);

  const handleExitRadio = useCallback(() => {
    const target = lastNonRadioTabRef.current || 'discover';
    setWorkspace('shopper');
    setTab(target);
    markViewVisited(target);
    setRadioPopupOpen(false);
    try {
      if (window.history.state?.zoinTab === 'radio') {
        window.history.replaceState({ zoinTab: target }, '');
      }
    } catch {}
  }, [markViewVisited]);

  useEffect(() => {
    if (tab !== 'radio') {
      lastNonRadioTabRef.current = tab;
    }
  }, [tab]);

  useEffect(() => {
    const onPopState = () => {
      if (tabRef.current === 'radio') {
        const target = lastNonRadioTabRef.current || 'discover';
        markViewVisited(target);
        setTab(target);
        setRadioPopupOpen(false);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [markViewVisited]);

  const bootstrapReqRef = useRef(0);

  const fetchBootstrap = useCallback(async (activeToken: string | null) => {
    const reqId = ++bootstrapReqRef.current;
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
      } catch {}

      const res = await fetch('/api/bootstrap', { headers, cache: 'no-store' });
      if (!res.ok) throw new Error('Unable to load zoin');
      const json = (await res.json()) as BootstrapResponse;
      if (reqId !== bootstrapReqRef.current) return;

      if (activeToken && !json.userData?.user) {
        try { window.localStorage.removeItem(AUTH_TOKEN_KEY); } catch {}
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
        } catch { setLowData(Boolean(json.userData.user.low_data_mode)); }
      }
      setLoadError(null);
    } catch (err) {
      if (reqId !== bootstrapReqRef.current) return;
      setLoadError(err instanceof Error ? err.message : 'Connection error');
    }
  }, []);

  useEffect(() => { void fetchBootstrap(token); }, [fetchBootstrap, token]);

  const user = data?.userData?.user || null;
  const openAuth = (mode: 'login' | 'register' | 'verify_phone' | 'admin') => {
    setAuthMode(mode);
    setAuthOpen(true);
  };

  const handleAuthenticated = (newToken: string, authedUser: UserProfile) => {
    try { window.localStorage.setItem(AUTH_TOKEN_KEY, newToken); } catch {}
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
      window.sessionStorage.removeItem('zoin_admin_tab');
      window.sessionStorage.removeItem('zoin_radio_admin_section');
    } catch {}
    setAccountMenuOpen(false);
    setToken(null);
    setWorkspace('shopper');
    void fetchBootstrap(null);
  };

  const handleToggleLowData = async () => {
    const next = !lowData;
    setLowData(next);
    try { window.localStorage.setItem(LOW_DATA_PREF_KEY, next ? '1' : '0'); } catch {}
    if (token) {
      await fetch('/api/auth/preferences', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ lowDataMode: next }),
      }).catch(() => {});
    }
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

  useEffect(() => {
    if (!accountMenuOpen && !radioPopupOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAccountMenuOpen(false);
        setRadioPopupOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [accountMenuOpen, radioPopupOpen]);

  const handleSnapshotChange = useCallback((snap: RadioPlaybackSnapshot) => setRadioSnapshot(snap), []);
  const t = COPY[lang];

  const mainTabs: Array<{ id: ShopperTab; label: string; icon: React.FC<{ className?: string }> }> = [
    { id: 'discover', label: t.tabs.discover, icon: Compass },
    { id: 'radio', label: t.tabs.radio, icon: Radio },
    { id: 'shop', label: t.tabs.shop, icon: ShoppingBag },
    { id: 'scan', label: t.tabs.scan, icon: Camera },
    { id: 'wallet', label: t.tabs.wallet, icon: Wallet },
  ];

  const showFloatingRadio = workspace === 'shopper' && tab !== 'radio' && radioSnapshot.isPlaying;
  const isFullScreenLanding = workspace === 'shopper' && tab === 'discover' && Boolean(data) && !loadError;

  return (
    <div className={`min-h-screen flex flex-col ${lowData ? 'bg-[#09090D]' : 'aurora-bg'}`}>
      <header className="sticky top-0 z-30 h-14 border-b border-white/10 bg-[#09090D]/95 backdrop-blur-2xl">
        <div className="mx-auto max-w-7xl h-full px-4 sm:px-6 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => { selectWorkspace('shopper'); selectTab('discover'); }}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 text-left ios-press"
          >
            <ZoinLogoMark size="sm" />
            <span className="font-display text-lg font-extrabold tracking-tight text-white">zoin</span>
          </button>

          {workspace === 'shopper' ? (
            <nav className="hidden md:flex items-center gap-1 p-1 rounded-2xl ios-segmented" aria-label="Primary navigation">
              {[...mainTabs, { id: 'more' as ShopperTab, label: t.tabs.more, icon: Menu }].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectTab(item.id)}
                  aria-current={tab === item.id ? 'page' : undefined}
                  className={`min-h-[36px] whitespace-nowrap shrink-0 px-3.5 rounded-xl text-xs font-semibold ios-press ${
                    tab === item.id ? 'bg-[#2A2A35] text-white shadow-sm' : 'text-[#D4D4D8] hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </nav>
          ) : (
            <div className="hidden md:flex items-center text-sm font-semibold text-[#F4F4F5] whitespace-nowrap shrink-0">
              {workspace === 'brand' ? 'Brand Portal' : 'Admin Console'}
            </div>
          )}

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {isInstallable && !isInstalled && (
              <button
                type="button"
                onClick={() => void install()}
                className="hidden sm:flex min-h-[36px] px-3 rounded-xl border border-amber-400/40 bg-amber-400/15 text-amber-200 text-xs font-semibold items-center gap-1.5 whitespace-nowrap shrink-0 ios-press"
                aria-label="Install zoin app"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Install</span>
              </button>
            )}

            {data?.liveStreams && data.liveStreams.length > 0 && workspace === 'shopper' && (
              <button
                type="button"
                onClick={() => {
                  const preferred = data.liveStreams?.find((s) => s.status === 'live') || data.liveStreams?.[0];
                  if (preferred) {
                    setWatchingStreamId(preferred.id);
                    setLiveOverlayOpen(true);
                  }
                }}
                className="flex min-h-[36px] px-2.5 sm:px-3 rounded-xl border border-rose-400/45 bg-rose-500/15 text-rose-100 text-xs font-semibold items-center gap-1.5 whitespace-nowrap shrink-0 ios-press"
                aria-label="Open Brand Live Video Streams"
              >
                <Tv className="h-3.5 w-3.5 text-rose-400" />
                <span className="hidden sm:inline">Live TV</span>
                <span className="font-mono-num text-[11px] text-rose-200">
                  {data.liveStreams.filter((s) => s.status === 'live').length || data.liveStreams.length}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleToggleLowData()}
              className={`flex min-h-[36px] px-2.5 sm:px-3 rounded-xl border text-xs font-semibold items-center gap-1.5 whitespace-nowrap shrink-0 ios-press ${
                lowData ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200' : 'border-white/15 bg-white/5 text-[#E4E4E7]'
              }`}
              aria-pressed={lowData}
              aria-label="Toggle data saver mode"
            >
              <Wifi className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              <span className="hidden sm:inline">{lowData ? 'Data Saver' : 'HQ'}</span>
              <span className="sm:hidden">{lowData ? '20k' : '64k'}</span>
            </button>

            <button
              type="button"
              onClick={() => { selectWorkspace('shopper'); selectTab('more'); }}
              className={`md:hidden min-h-[36px] min-w-[36px] px-2 rounded-xl border flex items-center justify-center shrink-0 ios-press ${
                workspace === 'shopper' && tab === 'more'
                  ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
                  : 'border-white/15 bg-white/5 text-[#E4E4E7]'
              }`}
              aria-label={t.tabs.more}
              title="Artists, Playlists & Settings"
            >
              <Menu className="h-4 w-4" />
            </button>

            {user ? (
              <div className="relative" ref={accountMenuRef}>
                <button
                  type="button"
                  onClick={() => setAccountMenuOpen((open) => !open)}
                  aria-expanded={accountMenuOpen}
                  aria-haspopup="dialog"
                  className="min-h-[40px] px-3.5 rounded-xl border border-white/15 bg-white/8 text-sm font-semibold text-white flex items-center gap-2 whitespace-nowrap shrink-0 ios-press"
                >
                  <span className="max-w-[90px] truncate">{user.display_name.split(' ')[0]}</span>
                  <ChevronDown className="h-4 w-4 text-[#D4D4D8]" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => selectWorkspace(workspace === 'brand' ? 'shopper' : 'brand')}
                  className="hidden sm:flex min-h-[40px] px-3 rounded-xl border border-white/15 bg-white/5 text-xs font-semibold text-[#E4E4E7] hover:text-white items-center gap-1.5 whitespace-nowrap shrink-0 ios-press"
                >
                  <Building2 className="h-3.5 w-3.5 text-emerald-400" />
                  <span>{workspace === 'brand' ? 'Shopper' : 'Brands'}</span>
                </button>
                <button type="button" onClick={() => openAuth('login')} className="min-h-[40px] px-4 rounded-xl bg-white text-sm font-bold text-zinc-950 whitespace-nowrap shrink-0 ios-press">
                  Sign in
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className={isFullScreenLanding ? 'flex-1 w-full pb-24 md:pb-12' : 'flex-1 mx-auto w-full max-w-7xl px-3.5 sm:px-6 pt-4 pb-24 md:pb-12 space-y-6'}>
        {loadError && (
          <div className="rounded-2xl border border-rose-400/30 bg-rose-500/15 p-4 text-sm text-rose-100 flex items-center justify-between gap-3">
            <span>{loadError}</span>
            <button type="button" onClick={() => void fetchBootstrap(token)} className="min-h-[44px] px-4 rounded-xl bg-rose-500/30 text-sm font-bold text-white">Retry</button>
          </div>
        )}

        {!data ? <TabSkeleton /> : (
          <>
            <div className={workspace === 'shopper' && tab === 'discover' ? 'block' : 'hidden'}>
              <DiscoverTab
                data={data}
                lang={lang}
                lowData={lowData}
                onToggleLowData={() => void handleToggleLowData()}
                onNavigate={selectTab}
                onOpenAuth={(m) => openAuth(m)}
                onOpenWorkspace={selectWorkspace}
                onWatchLiveStream={(stream: BrandLiveStream) => {
                  setWatchingStreamId(stream.id);
                  setLiveOverlayOpen(true);
                }}
              />
            </div>

            <div className={workspace === 'shopper' && tab === 'radio' ? 'block' : 'hidden'}>
              <RadioTab ref={radioRef} data={data} token={token} lowData={lowData} onToggleLowData={() => void handleToggleLowData()} onRefresh={() => void fetchBootstrap(token)} onOpenAuth={(m) => openAuth(m)} onBack={handleExitRadio} onSnapshotChange={handleSnapshotChange} />
            </div>

            {visitedViews.shop && <div className={workspace === 'shopper' && tab === 'shop' ? 'block' : 'hidden'}><Suspense fallback={<TabSkeleton />}><ShopTab data={data} token={token} lowData={lowData} onRefresh={() => void fetchBootstrap(token)} onOpenAuth={(m) => openAuth(m)} /></Suspense></div>}
            {visitedViews.scan && <div className={workspace === 'shopper' && tab === 'scan' ? 'block' : 'hidden'}><Suspense fallback={<TabSkeleton />}><ScanTab data={data} token={token} lowData={lowData} onRefresh={() => void fetchBootstrap(token)} onOpenAuth={(m) => openAuth(m)} /></Suspense></div>}
            {visitedViews.wallet && <div className={workspace === 'shopper' && tab === 'wallet' ? 'block' : 'hidden'}><Suspense fallback={<TabSkeleton />}><WalletTab data={data} token={token} lowData={lowData} onRefresh={() => void fetchBootstrap(token)} onOpenAuth={(m) => openAuth(m)} /></Suspense></div>}
            {visitedViews.more && <div className={workspace === 'shopper' && tab === 'more' ? 'block' : 'hidden'}><Suspense fallback={<TabSkeleton />}><MoreTab data={data} token={token} lang={lang} lowData={lowData} onChangeLang={(l) => void handleChangeLang(l)} onToggleLowData={() => void handleToggleLowData()} onRefresh={() => void fetchBootstrap(token)} onOpenAuth={(m) => openAuth(m)} /></Suspense></div>}

            {visitedViews.brand && <div className={workspace === 'brand' ? 'block' : 'hidden'}><Suspense fallback={<TabSkeleton />}><BrandPortal token={token} user={user} settings={data.settings} onOpenAuth={(m) => openAuth(m)} onRefreshGlobal={() => void fetchBootstrap(token)} /></Suspense></div>}
            {visitedViews.admin && <div className={workspace === 'admin' ? 'block' : 'hidden'}><Suspense fallback={<TabSkeleton />}><AdminPortal token={token} user={user} onOpenAuth={(m) => openAuth(m)} onRefreshGlobal={() => void fetchBootstrap(token)} /></Suspense></div>}
          </>
        )}
      </main>

      {showFloatingRadio && (
        <div className="fixed bottom-16 md:bottom-4 left-3.5 right-3.5 md:left-auto md:right-6 md:w-[410px] z-40 rounded-2xl bg-[#171722]/95 backdrop-blur-2xl border border-white/15 p-3 flex items-center gap-3 shadow-2xl">
          <button type="button" onClick={() => setRadioPopupOpen(true)} className="min-w-0 flex-1 text-left">
            <div className="text-xs text-emerald-300 font-bold">Live · {radioSnapshot.stationName}</div>
            <div className="text-sm font-bold text-white truncate">{radioSnapshot.title}</div>
          </button>
          <button type="button" onClick={() => radioRef.current?.togglePlay()} className="h-11 w-11 rounded-xl bg-white/10 flex items-center justify-center" aria-label={radioSnapshot.isPlaying ? 'Pause radio' : 'Play radio'}>{radioSnapshot.isPlaying ? <Pause className="h-5 w-5 fill-current" /> : <Play className="h-5 w-5 fill-current" />}</button>
          <button type="button" onClick={() => radioRef.current?.nextItem()} className="h-11 w-11 rounded-xl bg-white/10 flex items-center justify-center" aria-label="Next radio item"><SkipForward className="h-5 w-5" /></button>
          <button type="button" onClick={() => { radioRef.current?.stopAll(); setRadioPopupOpen(false); }} className="h-11 w-11 rounded-xl bg-white/5 text-[#E4E4E7] flex items-center justify-center" aria-label="Stop radio"><X className="h-5 w-5" /></button>
        </div>
      )}

      {showFloatingRadio && radioPopupOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Zoin Radio quick player"
          className="fixed inset-0 z-[75] bg-[#090811]/98 backdrop-blur-2xl flex flex-col justify-between text-white overflow-y-auto"
        >
          <div className="w-full max-w-3xl mx-auto px-5 pt-5 pb-3 flex items-center justify-between gap-3 border-b border-white/10">
            <div className="text-xs font-bold uppercase tracking-wider text-emerald-300">
              Live · {radioSnapshot.stationName}
            </div>
            <button
              type="button"
              onClick={() => setRadioPopupOpen(false)}
              className="min-h-[44px] px-3.5 rounded-2xl bg-white/10 hover:bg-white/20 text-xs font-bold flex items-center gap-1.5"
              aria-label="Close radio overlay"
            >
              <X className="h-4 w-4" />
              <span>Close</span>
            </button>
          </div>
          <div className="flex-1 w-full max-w-md mx-auto px-6 py-8 flex flex-col items-center justify-center text-center space-y-6">
            {radioSnapshot.coverImageUrl && (
              <img
                src={radioSnapshot.coverImageUrl}
                alt={radioSnapshot.title}
                referrerPolicy="no-referrer"
                className="w-56 h-56 rounded-3xl object-cover border border-white/15 shadow-2xl"
              />
            )}
            <div className="space-y-1">
              <div className="text-xs font-semibold text-amber-300">{radioSnapshot.hostsLabel}</div>
              <h3 className="font-display text-2xl font-extrabold text-white">{radioSnapshot.title}</h3>
            </div>
            <div className="flex items-center justify-center gap-4">
              <button type="button" onClick={() => radioRef.current?.toggleLike()} className="h-12 px-4 rounded-2xl border border-white/15 bg-white/5 text-sm font-bold text-white flex items-center gap-2"><Heart className={`h-4 w-4 ${radioSnapshot.liked ? 'fill-rose-400 text-rose-400' : ''}`} />{radioSnapshot.likesCount}</button>
              <button type="button" onClick={() => radioRef.current?.togglePlay()} className="h-16 w-16 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center shadow-lg" aria-label={radioSnapshot.isPlaying ? 'Pause radio' : 'Play radio'}>{radioSnapshot.isPlaying ? <Pause className="h-7 w-7 fill-current" /> : <Play className="h-7 w-7 fill-current ml-0.5" />}</button>
              <button type="button" onClick={() => radioRef.current?.nextItem()} className="h-12 w-12 rounded-2xl bg-white/10 flex items-center justify-center" aria-label="Next radio item"><SkipForward className="h-5 w-5" /></button>
            </div>
            <div className="w-full grid grid-cols-2 gap-3 pt-2">
              <button type="button" onClick={() => void handleToggleLowData()} className="min-h-[46px] rounded-2xl bg-white/10 text-xs font-bold text-white">{lowData ? '20k Data Saver' : '64k HQ Audio'}</button>
              <button type="button" onClick={() => { setRadioPopupOpen(false); selectWorkspace('shopper'); selectTab('radio'); }} className="min-h-[46px] rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-1.5"><Maximize2 className="h-4 w-4" /><span>Open Full Studio</span></button>
            </div>
          </div>
          <div className="w-full max-w-3xl mx-auto px-5 pb-6" />
        </div>
      )}

      {user && accountMenuOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Account and workspace menu"
          className="fixed inset-0 z-[75] bg-[#090811]/98 backdrop-blur-2xl flex flex-col justify-between text-white overflow-y-auto"
        >
          <div className="w-full max-w-3xl mx-auto px-5 pt-5 pb-3 flex items-center justify-between gap-3 border-b border-white/10">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-emerald-300">Signed In</div>
              <div className="font-display text-lg font-extrabold text-white">{user.display_name}</div>
            </div>
            <button
              type="button"
              onClick={() => setAccountMenuOpen(false)}
              className="min-h-[44px] px-3.5 rounded-2xl bg-white/10 hover:bg-white/20 text-xs font-bold flex items-center gap-1.5"
              aria-label="Close account menu"
            >
              <X className="h-4 w-4" />
              <span>Close</span>
            </button>
          </div>
          <div className="flex-1 w-full max-w-md mx-auto px-5 py-6 flex flex-col justify-center space-y-2.5">
            {user.role === 'brand' && (
              <button type="button" onClick={() => selectWorkspace('brand')} className="w-full min-h-[52px] px-4 rounded-2xl border border-white/15 bg-white/5 text-left text-sm font-bold text-white hover:bg-white/10 flex items-center gap-3">
                <Building2 className="h-5 w-5 text-emerald-400" /> Brand Portal
              </button>
            )}
            {user.role === 'admin' && (
              <button type="button" onClick={() => selectWorkspace('admin')} className="w-full min-h-[52px] px-4 rounded-2xl border border-white/15 bg-white/5 text-left text-sm font-bold text-white hover:bg-white/10 flex items-center gap-3">
                <Shield className="h-5 w-5 text-amber-300" /> Admin Console
              </button>
            )}
            {workspace !== 'shopper' && (
              <button type="button" onClick={() => selectWorkspace('shopper')} className="w-full min-h-[52px] px-4 rounded-2xl border border-white/15 bg-white/5 text-left text-sm font-bold text-white hover:bg-white/10 flex items-center gap-3">
                <ChevronRight className="h-5 w-5 text-emerald-400" /> Shopper App
              </button>
            )}
            <button type="button" onClick={() => { selectWorkspace('shopper'); selectTab('more'); setAccountMenuOpen(false); }} className="w-full min-h-[52px] px-4 rounded-2xl border border-white/15 bg-white/5 text-left text-sm font-bold text-white hover:bg-white/10 flex items-center gap-3">
              <Menu className="h-5 w-5 text-orange-300" /> Artists &amp; Settings
            </button>
            <button type="button" onClick={() => void handleLogout()} className="w-full min-h-[52px] px-4 rounded-2xl border border-rose-400/35 bg-rose-500/10 text-left text-sm font-bold text-rose-200 hover:bg-rose-500/20 flex items-center gap-3">
              <LogOut className="h-5 w-5" /> Sign out
            </button>
          </div>
          <div className="w-full max-w-3xl mx-auto px-5 pb-6" />
        </div>
      )}

      {workspace === 'shopper' && (
        <nav aria-label="Primary mobile navigation" className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#121218]/95 backdrop-blur-2xl border-t border-white/10 pb-safe">
          <div className="grid grid-cols-5 h-16 items-center">
            {mainTabs.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button key={item.id} type="button" onClick={() => selectTab(item.id)} aria-current={active ? 'page' : undefined} className={`min-h-[52px] flex flex-col items-center justify-center gap-1 ios-press ${active ? 'text-emerald-400' : 'text-[#D4D4D8]'}`}>
                  <Icon className={`h-5 w-5 ${active ? 'scale-110' : ''}`} />
                  <span className="text-xs font-semibold">{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      <NetworkOverlay
        open={networkMonitor.showOverlay}
        disruption={networkMonitor.disruption}
        lowData={lowData}
        checking={networkMonitor.checking}
        onRetry={() => void networkMonitor.probeHealth(true)}
        onEnableLowData={() => {
          if (!lowData) void handleToggleLowData();
        }}
        onDismiss={networkMonitor.dismissOverlay}
      />

      <LiveStreamWatchOverlay
        open={liveOverlayOpen}
        streams={data?.liveStreams || []}
        activeStreamId={watchingStreamId}
        user={user}
        token={token}
        onSelectStream={(id) => setWatchingStreamId(id)}
        onClose={() => setLiveOverlayOpen(false)}
        onOpenAuth={(m) => openAuth(m)}
        onRefresh={() => void fetchBootstrap(token)}
      />

      <AuthSheet open={authOpen} initialMode={authMode} user={user} token={token} onClose={() => setAuthOpen(false)} onAuthenticated={handleAuthenticated} onUserUpdated={() => void fetchBootstrap(token)} />
    </div>
  );
}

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
  SkipForward,
  Heart,
  X,
  Maximize2,
  ChevronDown,
  Send,
  Wifi,
  ChevronRight,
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

  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, install } = usePWAInstall();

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
    setTab(next);
    markViewVisited(next);
  }, [markViewVisited]);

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
      } catch {}

      const res = await fetch('/api/bootstrap', { headers, cache: 'no-store' });
      if (!res.ok) throw new Error('Unable to load zoin');
      const json = (await res.json()) as BootstrapResponse;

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
                  className={`min-h-[36px] whitespace-nowrap px-3.5 rounded-xl text-xs font-semibold ios-press ${
                    tab === item.id ? 'bg-[#2A2A35] text-white shadow-sm' : 'text-[#D4D4D8] hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </nav>
          ) : (
            <div className="hidden md:flex items-center text-sm font-semibold text-[#F4F4F5]">
              {workspace === 'brand' ? 'Brand Portal' : 'Admin Console'}
            </div>
          )}

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleToggleLowData()}
              className={`hidden sm:flex min-h-[36px] px-3 rounded-xl border text-xs font-semibold items-center gap-1.5 whitespace-nowrap ios-press ${
                lowData ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200' : 'border-white/15 bg-white/5 text-[#E4E4E7]'
              }`}
              aria-pressed={lowData}
            >
              <Wifi className="h-4 w-4" />
              <span>{lowData ? 'Data Saver' : 'HQ'}</span>
            </button>

            {user ? (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setAccountMenuOpen((open) => !open)}
                  aria-expanded={accountMenuOpen}
                  aria-haspopup="menu"
                  className="min-h-[40px] px-3.5 rounded-xl border border-white/15 bg-white/8 text-sm font-semibold text-white flex items-center gap-2 ios-press"
                >
                  <span className="max-w-[90px] truncate">{user.display_name.split(' ')[0]}</span>
                  <ChevronDown className="h-4 w-4 text-[#D4D4D8]" />
                </button>
                {accountMenuOpen && (
                  <div role="menu" className="absolute right-0 mt-2 w-52 rounded-2xl border border-white/15 bg-[#17171D] p-2 shadow-2xl">
                    {user.role === 'brand' && (
                      <button role="menuitem" type="button" onClick={() => selectWorkspace('brand')} className="w-full min-h-[44px] px-3 rounded-xl text-left text-sm font-semibold text-white hover:bg-white/10 flex items-center gap-2">
                        <Building2 className="h-4 w-4 text-emerald-400" /> Brand Portal
                      </button>
                    )}
                    {user.role === 'admin' && (
                      <button role="menuitem" type="button" onClick={() => selectWorkspace('admin')} className="w-full min-h-[44px] px-3 rounded-xl text-left text-sm font-semibold text-white hover:bg-white/10 flex items-center gap-2">
                        <Shield className="h-4 w-4 text-amber-300" /> Admin Console
                      </button>
                    )}
                    {workspace !== 'shopper' && (
                      <button role="menuitem" type="button" onClick={() => selectWorkspace('shopper')} className="w-full min-h-[44px] px-3 rounded-xl text-left text-sm font-semibold text-white hover:bg-white/10 flex items-center gap-2">
                        <ChevronRight className="h-4 w-4 text-emerald-400" /> Shopper App
                      </button>
                    )}
                    <button role="menuitem" type="button" onClick={() => void handleLogout()} className="w-full min-h-[44px] px-3 rounded-xl text-left text-sm font-semibold text-rose-200 hover:bg-rose-500/10 flex items-center gap-2">
                      <LogOut className="h-4 w-4" /> Sign out
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <button type="button" onClick={() => openAuth('login')} className="min-h-[40px] px-4 rounded-xl bg-white text-sm font-bold text-zinc-950 ios-press">
                Sign in
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-7xl px-3.5 sm:px-6 pt-4 pb-24 md:pb-12 space-y-6">
        {loadError && (
          <div className="rounded-2xl border border-rose-400/30 bg-rose-500/15 p-4 text-sm text-rose-100 flex items-center justify-between gap-3">
            <span>{loadError}</span>
            <button type="button" onClick={() => void fetchBootstrap(token)} className="min-h-[44px] px-4 rounded-xl bg-rose-500/30 text-sm font-bold text-white">Retry</button>
          </div>
        )}

        {!data ? <TabSkeleton /> : (
          <>
            <div className={workspace === 'shopper' && tab === 'discover' ? 'block' : 'hidden'}>
              <DiscoverTab data={data} lang={lang} lowData={lowData} onNavigate={selectTab} onOpenAuth={(m) => openAuth(m)} />
            </div>

            <div className={workspace === 'shopper' && tab === 'radio' ? 'block' : 'hidden'}>
              <RadioTab ref={radioRef} data={data} token={token} lowData={lowData} onToggleLowData={() => void handleToggleLowData()} onRefresh={() => void fetchBootstrap(token)} onOpenAuth={(m) => openAuth(m)} onBack={() => setRadioPopupOpen(true)} onSnapshotChange={handleSnapshotChange} />
            </div>

            {visitedViews.shop && <div className={workspace === 'shopper' && tab === 'shop' ? 'block' : 'hidden'}><Suspense fallback={<TabSkeleton />}><ShopTab data={data} token={token} lowData={lowData} onRefresh={() => void fetchBootstrap(token)} onOpenAuth={(m) => openAuth(m)} /></Suspense></div>}
            {visitedViews.scan && <div className={workspace === 'shopper' && tab === 'scan' ? 'block' : 'hidden'}><Suspense fallback={<TabSkeleton />}><ScanTab data={data} token={token} lowData={lowData} onRefresh={() => void fetchBootstrap(token)} onOpenAuth={(m) => openAuth(m)} /></Suspense></div>}
            {visitedViews.wallet && <div className={workspace === 'shopper' && tab === 'wallet' ? 'block' : 'hidden'}><Suspense fallback={<TabSkeleton />}><WalletTab data={data} token={token} lowData={lowData} onRefresh={() => void fetchBootstrap(token)} onOpenAuth={(m) => openAuth(m)} /></Suspense></div>}
            {visitedViews.more && <div className={workspace === 'shopper' && tab === 'more' ? 'block' : 'hidden'}><Suspense fallback={<TabSkeleton />}><MoreTab data={data} token={token} lang={lang} lowData={lowData} onChangeLang={() => {}} onToggleLowData={() => void handleToggleLowData()} onRefresh={() => void fetchBootstrap(token)} onOpenAuth={(m) => openAuth(m)} /></Suspense></div>}

            {visitedViews.brand && <div className={workspace === 'brand' ? 'block' : 'hidden'}><Suspense fallback={<TabSkeleton />}><BrandPortal token={token} user={user} settings={data.settings} onOpenAuth={(m) => openAuth(m)} onRefreshGlobal={() => void fetchBootstrap(token)} /></Suspense></div>}
            {visitedViews.admin && <div className={workspace === 'admin' ? 'block' : 'hidden'}><Suspense fallback={<TabSkeleton />}><AdminPortal token={token} user={user} onOpenAuth={(m) => openAuth(m)} onRefreshGlobal={() => void fetchBootstrap(token)} /></Suspense></div>}
          </>
        )}
      </main>

      {showFloatingRadio && (
        radioPopupOpen ? (
          <div role="dialog" aria-label="Zoin Radio player" className="fixed bottom-16 md:bottom-5 left-3.5 right-3.5 sm:left-auto sm:right-6 sm:w-[390px] z-50 rounded-3xl bg-[#161422]/95 backdrop-blur-2xl border border-white/20 p-4 shadow-2xl space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-bold text-emerald-300">Live · {radioSnapshot.stationName}</div>
                <div className="text-sm font-bold text-white truncate">{radioSnapshot.title}</div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button type="button" onClick={() => void handleToggleLowData()} className="h-10 px-3 rounded-xl bg-white/10 text-xs font-bold text-white">{lowData ? '20k' : '64k'}</button>
                <button type="button" onClick={() => { setRadioPopupOpen(false); selectWorkspace('shopper'); selectTab('radio'); }} className="h-10 w-10 rounded-xl bg-white/10 flex items-center justify-center" aria-label="Open full radio player"><Maximize2 className="h-4 w-4" /></button>
                <button type="button" onClick={() => setRadioPopupOpen(false)} className="h-10 w-10 rounded-xl bg-white/10 flex items-center justify-center" aria-label="Minimize radio"><ChevronDown className="h-4 w-4" /></button>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2">
              <button type="button" onClick={() => radioRef.current?.toggleLike()} className="h-11 px-3 rounded-xl border border-white/15 bg-white/5 text-sm font-bold text-white flex items-center gap-2"><Heart className={`h-4 w-4 ${radioSnapshot.liked ? 'fill-rose-400 text-rose-400' : ''}`} />{radioSnapshot.likesCount}</button>
              <button type="button" onClick={() => radioRef.current?.togglePlay()} className="h-14 w-14 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center" aria-label={radioSnapshot.isPlaying ? 'Pause radio' : 'Play radio'}>{radioSnapshot.isPlaying ? <Pause className="h-6 w-6 fill-current" /> : <Play className="h-6 w-6 fill-current" />}</button>
              <button type="button" onClick={() => radioRef.current?.nextItem()} className="h-11 w-11 rounded-xl bg-white/10 flex items-center justify-center" aria-label="Next radio item"><SkipForward className="h-5 w-5" /></button>
            </div>
          </div>
        ) : (
          <div className="fixed bottom-16 md:bottom-4 left-3.5 right-3.5 md:left-auto md:right-6 md:w-[410px] z-40 rounded-2xl bg-[#171722]/95 backdrop-blur-2xl border border-white/15 p-3 flex items-center gap-3 shadow-2xl">
            <button type="button" onClick={() => setRadioPopupOpen(true)} className="min-w-0 flex-1 text-left">
              <div className="text-xs text-emerald-300 font-bold">Live · {radioSnapshot.stationName}</div>
              <div className="text-sm font-bold text-white truncate">{radioSnapshot.title}</div>
            </button>
            <button type="button" onClick={() => radioRef.current?.togglePlay()} className="h-11 w-11 rounded-xl bg-white/10 flex items-center justify-center" aria-label={radioSnapshot.isPlaying ? 'Pause radio' : 'Play radio'}>{radioSnapshot.isPlaying ? <Pause className="h-5 w-5 fill-current" /> : <Play className="h-5 w-5 fill-current" />}</button>
            <button type="button" onClick={() => radioRef.current?.nextItem()} className="h-11 w-11 rounded-xl bg-white/10 flex items-center justify-center" aria-label="Next radio item"><SkipForward className="h-5 w-5" /></button>
            <button type="button" onClick={() => { radioRef.current?.stopAll(); setRadioPopupOpen(false); }} className="h-11 w-11 rounded-xl bg-white/5 text-[#E4E4E7] flex items-center justify-center" aria-label="Stop radio"><X className="h-5 w-5" /></button>
          </div>
        )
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

      {!isOnline && <div className="fixed bottom-20 left-4 z-50 flex items-center gap-2 rounded-xl bg-amber-500 px-3 py-2 text-sm font-bold text-slate-950"><WifiOff className="h-4 w-4" />Offline view</div>}

      <AuthSheet open={authOpen} initialMode={authMode} user={user} token={token} onClose={() => setAuthOpen(false)} onAuthenticated={handleAuthenticated} onUserUpdated={() => void fetchBootstrap(token)} />
    </div>
  );
}

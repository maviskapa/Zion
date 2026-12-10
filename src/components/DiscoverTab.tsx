import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Radio,
  ArrowRight,
  ArrowUpRight,
  Wallet,
  ShoppingBag,
  ChevronLeft,
  ChevronRight,
  Wifi,
  Image as ImageIcon,
  Headphones,
  CheckCircle2,
  Tv,
  Users,
  Video,
} from 'lucide-react';
import { AppWorkspace, BootstrapResponse, BrandLiveStream, Language, ShopperTab } from '../types';
import { formatKwacha } from '../i18n';
import { ProductMotifArt } from './ArtworkMotifs';

import shoppingHeroWebp from '../assets/images/hero_zoin_shopping_1796557701707.webp';
import shoppingHeroJpg from '../assets/images/hero_zoin_shopping_1796557701707.jpg';
import studioHeroWebp from '../assets/images/hero_zoin_studio_1796729932343.webp';
import studioHeroJpg from '../assets/images/hero_zoin_studio_1796729932343.jpg';
import rewardsHeroWebp from '../assets/images/hero_zoin_rewards_1796557701740.webp';
import rewardsHeroJpg from '../assets/images/hero_zoin_rewards_1796557701740.jpg';

interface DiscoverTabProps {
  data: BootstrapResponse;
  lang: Language;
  lowData: boolean;
  onToggleLowData?: () => void;
  onNavigate: (tab: ShopperTab) => void;
  onOpenAuth: (mode: 'login' | 'verify_phone') => void;
  onOpenWorkspace?: (ws: AppWorkspace) => void;
  onWatchLiveStream?: (stream: BrandLiveStream) => void;
}

type HeroChapter = 'scan' | 'radio' | 'rewards' | 'live';

interface SceneConfig {
  id: HeroChapter;
  tabLabel: string;
  kicker: string;
  guestHeadline: string;
  summary: string;
  ctaLabel: string;
  secondaryLabel: string;
  webp: string;
  jpg: string;
  alt: string;
  approxKb: number;
}

const SPEND_PRESETS = [50, 150, 350, 750];

const HeroVectorGraphic: React.FC<{ chapter: HeroChapter }> = ({ chapter }) => {
  return (
    <svg
      viewBox="0 0 1440 900"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full select-none"
    >
      <defs>
        <radialGradient id="zoin-glow-amber" cx="22%" cy="28%" r="55%">
          <stop offset="0%" stopColor="#FFB020" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#09090D" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="zoin-glow-emerald" cx="78%" cy="62%" r="52%">
          <stop offset="0%" stopColor="#30D158" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#09090D" stopOpacity="0" />
        </radialGradient>
        <pattern id="zoin-grid" width="48" height="48" patternUnits="userSpaceOnUse">
          <path d="M 48 0 L 0 0 0 48" fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="1" />
        </pattern>
      </defs>

      <rect width="1440" height="900" fill="#09090D" />
      <rect width="1440" height="900" fill="url(#zoin-grid)" />
      <rect width="1440" height="900" fill="url(#zoin-glow-amber)" />
      <rect width="1440" height="900" fill="url(#zoin-glow-emerald)" />

      {chapter === 'scan' && (
        <g opacity="0.6">
          <circle cx="1060" cy="420" r="280" fill="none" stroke="rgba(255,176,32,0.2)" strokeWidth="1.5" strokeDasharray="6 10" />
          <circle cx="1060" cy="420" r="190" fill="none" stroke="rgba(48,209,88,0.22)" strokeWidth="1.5" />
          <path d="M940 260 h240 v310 l-20 -14 l-20 14 l-20 -14 l-20 14 l-20 -14 l-20 14 l-20 -14 l-20 14 l-20 -14 l-20 14 l-20 -14 l-20 14 z" fill="rgba(255,255,255,0.03)" stroke="rgba(255,255,255,0.18)" strokeWidth="1.5" />
          <line x1="975" y1="320" x2="1145" y2="320" stroke="rgba(255,255,255,0.25)" strokeWidth="2" />
          <line x1="975" y1="360" x2="1115" y2="360" stroke="rgba(255,255,255,0.18)" strokeWidth="2" />
          <line x1="975" y1="400" x2="1135" y2="400" stroke="rgba(255,255,255,0.18)" strokeWidth="2" />
          <line x1="975" y1="450" x2="1145" y2="450" stroke="rgba(48,209,88,0.7)" strokeWidth="2" />
        </g>
      )}

      {chapter === 'radio' && (
        <g opacity="0.62">
          <path d="M 0 500 Q 260 340 520 480 T 1040 450 T 1440 420" fill="none" stroke="rgba(48,209,88,0.32)" strokeWidth="2" />
          <path d="M 0 550 Q 310 650 620 490 T 1180 540 T 1440 475" fill="none" stroke="rgba(255,176,32,0.28)" strokeWidth="1.8" />
          <circle cx="1090" cy="430" r="300" fill="none" stroke="rgba(48,209,88,0.16)" strokeWidth="1.2" />
          <circle cx="1090" cy="430" r="220" fill="none" stroke="rgba(48,209,88,0.24)" strokeWidth="1.4" strokeDasharray="4 8" />
        </g>
      )}

      {chapter === 'rewards' && (
        <g opacity="0.6">
          <polygon points="1080,200 1280,310 1280,540 1080,650 880,540 880,310" fill="none" stroke="rgba(255,176,32,0.22)" strokeWidth="1.8" />
          <polygon points="1080,260 1230,345 1230,510 1080,595 930,510 930,345" fill="rgba(48,209,88,0.04)" stroke="rgba(48,209,88,0.25)" strokeWidth="1.8" />
          <circle cx="1080" cy="427" r="85" fill="none" stroke="rgba(255,255,255,0.25)" strokeWidth="1.8" />
        </g>
      )}

      {chapter === 'live' && (
        <g opacity="0.6">
          <rect x="840" y="220" width="480" height="380" rx="24" fill="rgba(244,63,94,0.08)" stroke="rgba(244,63,94,0.35)" strokeWidth="2" />
          <circle cx="1080" cy="410" r="50" fill="rgba(244,63,94,0.25)" stroke="rgba(244,63,94,0.6)" strokeWidth="2" />
          <path d="M1065 395 L1105 410 L1065 425 Z" fill="#fff" />
        </g>
      )}
    </svg>
  );
};

export const DiscoverTab: React.FC<DiscoverTabProps> = ({
  data,
  lowData,
  onToggleLowData,
  onNavigate,
  onOpenAuth,
  onOpenWorkspace,
  onWatchLiveStream,
}) => {
  const SCENES = useMemo<SceneConfig[]>(() => {
    const sScanH = data.settings?.landing_scan_headline;
    const sScanU = data.settings?.landing_scan_hero_url;
    const sRadH = data.settings?.landing_radio_headline;
    const sRadU = data.settings?.landing_radio_hero_url;
    const sRewH = data.settings?.landing_rewards_headline;
    const sRewU = data.settings?.landing_rewards_hero_url;
    const sLivH = data.settings?.landing_live_headline;
    const sLivU = data.settings?.landing_live_hero_url;

    return [
      {
        id: 'scan',
        tabLabel: '01. Scan Receipts',
        kicker: 'Retail receipts · Zambia supermarkets · instant verification',
        guestHeadline: sScanH || 'Turn everyday till slips into radio credit.',
        summary: 'Photograph receipts from participating Zambian stores to build Juzzup credit tied directly to local brand campaigns.',
        ctaLabel: 'Scan receipt',
        secondaryLabel: 'Browse campaigns',
        webp: sScanU || shoppingHeroWebp,
        jpg: sScanU || shoppingHeroJpg,
        alt: 'Zambian shopper scanning a supermarket receipt with a smartphone',
        approxKb: 61,
      },
      {
        id: 'radio',
        tabLabel: '02. Zoin Radio',
        kicker: '20 kbps data-saver audio · live music · Lusaka talk shows',
        guestHeadline: sRadH || 'Stream Zambian radio and earn every minute.',
        summary: 'Listen to live Zambian music rotation and scheduled shows at full quality or 20 kbps ultra-low bandwidth mode.',
        ctaLabel: 'Tune in live',
        secondaryLabel: 'Artist uploads',
        webp: sRadU || studioHeroWebp,
        jpg: sRadU || studioHeroJpg,
        alt: 'Broadcast presenter inside Zoin Radio studio overlooking Lusaka at sunset',
        approxKb: 60,
      },
      {
        id: 'rewards',
        tabLabel: '03. Win & Cash Out',
        kicker: 'Sealed-bid drops · MTN MoMo · Airtel Money +260',
        guestHeadline: sRewH || 'Bid on real hardware or cash out to mobile money.',
        summary: 'Spend GBuzz in transparent sealed-bid auctions for smartphones and pantry hampers, or settle straight to +260 MoMo.',
        ctaLabel: 'Open marketplace',
        secondaryLabel: 'View wallet',
        webp: sRewU || rewardsHeroWebp,
        jpg: sRewU || rewardsHeroJpg,
        alt: 'Smartphone and wireless earbuds resting on dark stone surface',
        approxKb: 28,
      },
      {
        id: 'live',
        tabLabel: '04. Brand Live TV',
        kicker: 'Watch-to-earn GBuzz · Multi-company streams · Live chat',
        guestHeadline: sLivH || 'Watch live brand streams and earn instant GBuzz.',
        summary: 'Tune into live video streams from top Zambian brands, chat with hosts, and earn watch-minute rewards atomically.',
        ctaLabel: 'Open Live TV',
        secondaryLabel: 'View schedules',
        webp: sLivU || studioHeroWebp,
        jpg: sLivU || studioHeroJpg,
        alt: 'Brand live streaming studio setup',
        approxKb: 60,
      },
    ];
  }, [data.settings]);

  const gbuzzPerKwacha = Number(data.settings.gbuzz_per_kwacha || 10);
  const radioGbuzzPerMin = Number(data.settings.radio_gbuzz_per_min || 2);
  const campaigns = data.campaigns;
  const channels = data.radio.channels || [];
  const drops = data.marketplaceItems || [];
  const liveStreams = data.liveStreams || [];
  const liveNowStreams = useMemo(() => liveStreams.filter((s) => s.status === 'live'), [liveStreams]);
  const user = data.userData?.user || null;
  const campaignBalances = data.userData?.campaignBalances || [];
  const totalActiveJuzzup = campaignBalances.reduce((sum, balance) => sum + balance.juzzup_balance, 0);
  const totalCampaignGbuzz = campaignBalances.reduce((sum, balance) => sum + balance.gbuzz_balance, 0);
  const totalWalletGbuzz = (user?.main_gbuzz_balance || 0) + totalCampaignGbuzz;
  const totalPoolRemaining = useMemo(
    () => campaigns.reduce((sum, c) => sum + Number(c.pool_gbuzz_remaining || 0), 0),
    [campaigns]
  );

  const [chapterIndex, setChapterIndex] = useState(0);
  const [allowPhotoInLowData, setAllowPhotoInLowData] = useState(false);
  const [loadedPhotos, setLoadedPhotos] = useState<Record<string, boolean>>({});
  const [failedPhotos, setFailedPhotos] = useState<Record<string, boolean>>({});

  // Interactive workbench states
  const [simulatedSpend, setSimulatedSpend] = useState<number>(150);
  const [selectedChannelIndex, setSelectedChannelIndex] = useState<number>(0);
  const [selectedDropIndex, setSelectedDropIndex] = useState<number>(0);

  const activeScene = SCENES[chapterIndex] || SCENES[0];
  const shouldLoadScenePhoto = (!lowData || allowPhotoInLowData) && !failedPhotos[activeScene.id];
  const scenePhotoReady = Boolean(loadedPhotos[activeScene.id]);

  useEffect(() => {
    if (lowData) setAllowPhotoInLowData(false);
  }, [lowData]);

  const activeChannel = channels[selectedChannelIndex] || channels[0] || null;
  const activeDrop = drops[selectedDropIndex] || drops[0] || null;

  const simJuzzup = Math.max(1, Math.round(simulatedSpend / 25));
  const simGbuzzEarned = simJuzzup * radioGbuzzPerMin;
  const simKwachaValue = formatKwacha(simGbuzzEarned, gbuzzPerKwacha);

  const handlePrimaryCta = () => {
    if (activeScene.id === 'scan') {
      if (user) onNavigate('scan');
      else onOpenAuth('login');
      return;
    }
    if (activeScene.id === 'radio') {
      onNavigate('radio');
      return;
    }
    if (activeScene.id === 'rewards') {
      onNavigate('shop');
      return;
    }
    if (activeScene.id === 'live' && liveStreams.length > 0 && onWatchLiveStream) {
      onWatchLiveStream(liveNowStreams[0] || liveStreams[0]);
      return;
    }
    onNavigate('shop');
  };

  const handleSecondaryCta = () => {
    if (activeScene.id === 'scan') {
      const el = document.getElementById('zoin-campaigns-section');
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (activeScene.id === 'radio') {
      onNavigate('more');
      return;
    }
    if (user) onNavigate('wallet');
    else onOpenAuth('login');
  };

  const stepChapter = (dir: -1 | 1) => {
    setChapterIndex((prev) => (prev + dir + SCENES.length) % SCENES.length);
  };

  const cardSurface = lowData ? 'glass-card-lowdata' : 'glass-card';

  return (
    <div className="w-full space-y-0">
      {/* FULL-SCREEN SCROLLABLE GRAPHICAL HERO CAROUSEL / SECTIONS */}
      <div className="w-full">
        {SCENES.map((scene, idx) => {
          const isSelected = idx === chapterIndex;
          const isPhotoLoaded = Boolean(loadedPhotos[scene.id]);
          const shouldLoad = (!lowData || allowPhotoInLowData) && !failedPhotos[scene.id];

          return (
            <section
              key={scene.id}
              id={`scene-${scene.id}`}
              className="relative w-full min-h-[100svH] flex flex-col justify-between overflow-hidden border-b border-white/15"
            >
              {/* Graphical Vector Background */}
              <HeroVectorGraphic chapter={scene.id} />

              {/* Progressive WebP / JPEG Image Layer */}
              {shouldLoad && (
                <div
                  className={`pointer-events-none absolute inset-0 transition-opacity duration-500 ease-out ${
                    isPhotoLoaded ? 'opacity-100' : 'opacity-0'
                  }`}
                >
                  <picture className="block h-full w-full">
                    <source srcSet={scene.webp} type="image/webp" />
                    <img
                      src={scene.jpg}
                      alt={scene.alt}
                      loading={idx === 0 ? 'eager' : 'lazy'}
                      decoding="async"
                      fetchPriority={idx === 0 ? 'high' : 'low'}
                      referrerPolicy="no-referrer"
                      onLoad={() => setLoadedPhotos((p) => ({ ...p, [scene.id]: true }))}
                      onError={() => setFailedPhotos((p) => ({ ...p, [scene.id]: true }))}
                      className="h-full w-full object-cover object-center scale-105"
                    />
                  </picture>
                </div>
              )}

              {/* Measured Scrims */}
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/95 via-black/80 to-black/50" />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black via-black/40 to-black/70" />

              <div className="relative z-10 mx-auto w-full max-w-7xl flex-1 flex flex-col justify-between px-4 sm:px-6 py-6 sm:py-10 gap-8">
                {/* Top Scene Chapter Nav Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-black/70 backdrop-blur-xl border border-white/15 overflow-x-auto no-scrollbar max-w-full">
                    {SCENES.map((s, sIdx) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          setChapterIndex(sIdx);
                          const el = document.getElementById(`scene-${s.id}`);
                          el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }}
                        className={`min-h-[40px] px-4 rounded-xl text-xs font-bold whitespace-nowrap transition-all ios-press ${
                          sIdx === chapterIndex
                            ? 'bg-gradient-to-r from-amber-400 to-emerald-400 text-zinc-950 shadow-lg scale-105'
                            : 'text-white/70 hover:text-white bg-white/5'
                        }`}
                      >
                        {s.tabLabel}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-2">
                    {lowData && !allowPhotoInLowData && (
                      <button
                        type="button"
                        onClick={() => setAllowPhotoInLowData(true)}
                        className="min-h-[40px] px-3.5 rounded-xl border border-emerald-400/40 bg-emerald-500/15 text-emerald-200 text-xs font-bold flex items-center gap-1.5 ios-press"
                      >
                        <ImageIcon className="h-4 w-4" />
                        <span>Load photo ({scene.approxKb} KB)</span>
                      </button>
                    )}
                    {onToggleLowData && (
                      <button
                        type="button"
                        onClick={onToggleLowData}
                        className="min-h-[40px] px-3.5 rounded-xl border border-white/15 bg-black/70 text-xs font-bold text-white flex items-center gap-1.5 ios-press"
                      >
                        <Wifi className="h-4 w-4 text-emerald-400" />
                        <span>{lowData ? 'Vector Lite' : 'WebP HD'}</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Main Hero Content Grid */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center my-auto">
                  {/* Left Column: Bold Graphical Typography & CTA */}
                  <div className="lg:col-span-7 space-y-6">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 backdrop-blur-md border border-white/15 text-xs font-bold text-amber-300">
                      <span>{scene.kicker}</span>
                    </div>

                    <h1 className="font-display font-black tracking-tight text-white leading-[1.05] [text-wrap:balance] text-[clamp(2.5rem,5vw,4.25rem)] drop-shadow-lg">
                      {user && scene.id === 'scan'
                        ? `Welcome back, ${user.display_name.split(' ')[0]}. Turn receipts into rewards.`
                        : scene.guestHeadline}
                    </h1>

                    <p className="text-base sm:text-lg text-white/90 leading-relaxed max-w-xl font-medium drop-shadow">
                      {scene.summary}
                    </p>

                    <div className="flex flex-wrap items-center gap-3.5 pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          setChapterIndex(idx);
                          handlePrimaryCta();
                        }}
                        className="min-h-[52px] px-7 rounded-2xl bg-gradient-to-r from-amber-400 via-orange-400 to-emerald-400 text-zinc-950 font-black text-sm sm:text-base flex items-center gap-2.5 shadow-xl hover:scale-105 transition ios-press"
                      >
                        <span>{scene.ctaLabel}</span>
                        <ArrowUpRight className="h-5 w-5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setChapterIndex(idx);
                          handleSecondaryCta();
                        }}
                        className="min-h-[52px] px-6 rounded-2xl border border-white/25 bg-black/60 backdrop-blur-md text-white font-bold text-sm sm:text-base flex items-center gap-2.5 hover:bg-white/15 transition ios-press"
                      >
                        <span>{scene.secondaryLabel}</span>
                        <ArrowRight className="h-4 w-4" />
                      </button>

                      {scene.id === 'live' && liveStreams.length > 0 && onWatchLiveStream && (
                        <button
                          type="button"
                          onClick={() => onWatchLiveStream(liveNowStreams[0] || liveStreams[0])}
                          className="min-h-[52px] px-6 rounded-2xl border border-rose-400/50 bg-rose-500/20 text-rose-100 font-bold text-sm sm:text-base flex items-center gap-2.5 hover:bg-rose-500/30 transition ios-press animate-pulse"
                        >
                          <Tv className="h-5 w-5 text-rose-400" />
                          <span>Watch Live Stream Now</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Right Column: Interactive Graphical Workbench / Card */}
                  <div className="lg:col-span-5">
                    <div className="glass-card rounded-3xl p-6 sm:p-7 space-y-6 shadow-2xl border border-white/20 bg-black/75 backdrop-blur-2xl">
                      {scene.id === 'scan' && (
                        <div className="space-y-4">
                          <div className="flex items-center justify-between">
                            <h2 className="font-display text-lg font-extrabold text-white">Receipt Reward Estimator</h2>
                            <span className="font-mono-num text-xs text-amber-300">K{simulatedSpend} Till Slip</span>
                          </div>
                          <div className="rounded-2xl border border-white/15 bg-black/60 p-4 space-y-3">
                            <div className="grid grid-cols-3 gap-3 text-center">
                              <div className="rounded-xl bg-white/5 p-3">
                                <div className="text-[11px] text-white/60">Credit</div>
                                <div className="font-mono-num text-base font-extrabold text-amber-300">{simJuzzup} Juzzup</div>
                              </div>
                              <div className="rounded-xl bg-white/5 p-3">
                                <div className="text-[11px] text-white/60">Radio Earn</div>
                                <div className="font-mono-num text-base font-extrabold text-emerald-300">{simGbuzzEarned} GBuzz</div>
                              </div>
                              <div className="rounded-xl bg-white/5 p-3">
                                <div className="text-[11px] text-white/60">Value</div>
                                <div className="font-mono-num text-base font-extrabold text-white">{simKwachaValue}</div>
                              </div>
                            </div>
                          </div>
                          <div className="space-y-2">
                            <label htmlFor="spend-slider" className="text-xs text-white/70 flex justify-between">
                              <span>Adjust spend amount</span>
                              <span className="font-mono-num font-bold text-white">K{simulatedSpend}</span>
                            </label>
                            <input
                              id="spend-slider"
                              type="range"
                              min={25}
                              max={1000}
                              step={25}
                              value={simulatedSpend}
                              onChange={(e) => setSimulatedSpend(Number(e.target.value))}
                              className="w-full accent-amber-400 cursor-pointer"
                            />
                            <div className="grid grid-cols-4 gap-2">
                              {SPEND_PRESETS.map((amt) => (
                                <button
                                  key={amt}
                                  type="button"
                                  onClick={() => setSimulatedSpend(amt)}
                                  className={`min-h-[38px] rounded-xl border text-xs font-mono-num font-bold ios-press ${
                                    simulatedSpend === amt
                                      ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                                      : 'border-white/15 bg-white/5 text-white/80'
                                  }`}
                                >
                                  K{amt}
                                </button>
                              ))}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => (user ? onNavigate('scan') : onOpenAuth('login'))}
                            className="min-h-[48px] w-full rounded-2xl bg-gradient-to-r from-orange-500 to-amber-500 text-zinc-950 font-extrabold text-sm flex items-center justify-center gap-2 ios-press"
                          >
                            <Camera className="h-4 w-4" />
                            <span>Scan Receipt Photo</span>
                          </button>
                        </div>
                      )}

                      {scene.id === 'radio' && (
                        <div className="space-y-4">
                          <div className="flex items-center justify-between">
                            <h2 className="font-display text-lg font-extrabold text-white">Zoin Radio Live Feed</h2>
                            <span className="font-mono-num text-xs text-emerald-300">{channels.length} Channels</span>
                          </div>
                          <div className="rounded-2xl border border-white/15 bg-black/60 p-4 space-y-3">
                            <div className="flex items-center justify-between">
                              <div>
                                <div className="text-xs font-bold text-emerald-300">{activeChannel?.name || 'Zoin Live Mix'}</div>
                                <div className="text-sm font-extrabold text-white mt-0.5">{activeChannel?.category || 'Music & Culture'}</div>
                              </div>
                              <Headphones className="h-6 w-6 text-emerald-400 animate-pulse" />
                            </div>
                          </div>
                          <div className="space-y-1.5 max-h-[180px] overflow-y-auto pr-1">
                            {channels.slice(0, 3).map((ch, cIdx) => (
                              <button
                                key={ch.id}
                                type="button"
                                onClick={() => setSelectedChannelIndex(cIdx)}
                                className={`w-full min-h-[42px] rounded-xl border px-3 py-2 text-left flex items-center justify-between gap-2 ${
                                  cIdx === selectedChannelIndex
                                    ? 'border-emerald-400 bg-emerald-500/20 text-white font-bold'
                                    : 'border-white/10 bg-white/5 text-white/70'
                                }`}
                              >
                                <span className="text-xs truncate">{ch.name}</span>
                                <span className="font-mono-num text-[11px] text-emerald-300">ID: {ch.id}</span>
                              </button>
                            ))}
                          </div>
                          <button
                            type="button"
                            onClick={() => onNavigate('radio')}
                            className="min-h-[48px] w-full rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 text-zinc-950 font-extrabold text-sm flex items-center justify-center gap-2 ios-press"
                          >
                            <Radio className="h-4 w-4" />
                            <span>Tune In & Earn GBuzz</span>
                          </button>
                        </div>
                      )}

                      {scene.id === 'rewards' && (
                        <div className="space-y-4">
                          <div className="flex items-center justify-between">
                            <h2 className="font-display text-lg font-extrabold text-white">Marketplace Drops</h2>
                            <span className="font-mono-num text-xs text-amber-300">{gbuzzPerKwacha} GBuzz = K1</span>
                          </div>
                          {activeDrop && (
                            <div className="rounded-2xl border border-white/15 bg-black/60 p-4 space-y-3">
                              <div className="flex items-center gap-3">
                                <ProductMotifArt motif={activeDrop.imageMotif} title={activeDrop.title} lowData={lowData} className="h-14 w-14 shrink-0" />
                                <div className="min-w-0 flex-1">
                                  <div className="text-xs font-bold text-amber-300">Reserve: {activeDrop.reserveGbuzz.toLocaleString()} GBuzz</div>
                                  <div className="font-display text-sm font-extrabold text-white truncate">{activeDrop.title}</div>
                                </div>
                              </div>
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={() => onNavigate('shop')}
                            className="min-h-[48px] w-full rounded-2xl bg-white text-zinc-950 font-extrabold text-sm flex items-center justify-center gap-2 ios-press hover:bg-zinc-100"
                          >
                            <ShoppingBag className="h-4 w-4" />
                            <span>Browse Marketplace Drops</span>
                          </button>
                        </div>
                      )}

                      {scene.id === 'live' && (
                        <div className="space-y-4">
                          <div className="flex items-center justify-between">
                            <h2 className="font-display text-lg font-extrabold text-white">Brand Live Video TV</h2>
                            <span className="font-mono-num text-xs text-rose-300">{liveStreams.length} Live Streams</span>
                          </div>
                          <div className="rounded-2xl border border-rose-400/30 bg-rose-500/10 p-4 space-y-3">
                            <div className="text-xs text-rose-200 font-bold">Watch live streams from Trade Kings, Zambeef, Zanaco &amp; more to earn watch-minute GBuzz!</div>
                          </div>
                          {liveStreams[0] && onWatchLiveStream && (
                            <button
                              type="button"
                              onClick={() => onWatchLiveStream(liveStreams[0])}
                              className="min-h-[48px] w-full rounded-2xl bg-gradient-to-r from-rose-500 to-pink-500 text-white font-extrabold text-sm flex items-center justify-center gap-2 ios-press shadow-lg"
                            >
                              <Tv className="h-4 w-4" />
                              <span>Watch {liveStreams[0].brand_name} Live</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Bottom Quantitative Summary Ribbon */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 border-t border-white/15 pt-5 text-white">
                  <div>
                    <div className="text-xs text-white/60">Active campaigns</div>
                    <div className="font-mono-num text-lg font-bold text-white">{campaigns.length} brands</div>
                  </div>
                  <div>
                    <div className="text-xs text-white/60">Live reward pool</div>
                    <div className="font-mono-num text-lg font-bold text-emerald-300">{totalPoolRemaining.toLocaleString()} GBuzz</div>
                  </div>
                  <div>
                    <div className="text-xs text-white/60">Radio channels</div>
                    <div className="font-mono-num text-lg font-bold text-white">{channels.length} live feeds</div>
                  </div>
                  <div>
                    <div className="text-xs text-white/60">Mobile money payout</div>
                    <div className="font-mono-num text-lg font-bold text-amber-300">{gbuzzPerKwacha} GBuzz = K1</div>
                  </div>
                </div>
              </div>
            </section>
          );
        })}
      </div>

      {/* BELOW-THE-FOLD SECTIONS: LIVE STREAMS, CAMPAIGNS, MARKETPLACE DROPS */}
      <div className="mx-auto max-w-7xl px-4 sm:px-6 py-12 space-y-12">
        {liveStreams.length > 0 && onWatchLiveStream && (
          <section id="zoin-live-streams-section" className="space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-white flex items-center gap-2.5">
                  <Tv className="h-6 w-6 text-rose-400 shrink-0" />
                  <span>Brand Live Video &amp; Watch-to-Earn GBuzz</span>
                </h2>
                <p className="mt-1 text-sm text-[#D4D4D8]">
                  Watch live product showcases from multiple Zambian companies and earn GBuzz every minute.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {liveStreams.map((stream) => (
                <article key={stream.id} className={`${cardSurface} rounded-3xl overflow-hidden flex flex-col justify-between`}>
                  <button
                    type="button"
                    onClick={() => onWatchLiveStream(stream)}
                    className="relative aspect-video w-full overflow-hidden bg-gradient-to-br from-[#1B182C] to-[#0B1F19] text-left group"
                  >
                    {stream.thumbnail_url && !failedPhotos[`stream_${stream.id}`] ? (
                      <img
                        src={stream.thumbnail_url}
                        alt={stream.title}
                        referrerPolicy="no-referrer"
                        onError={() => setFailedPhotos((p) => ({ ...p, [`stream_${stream.id}`]: true }))}
                        className="h-full w-full object-cover opacity-85 group-hover:scale-105 transition duration-300"
                      />
                    ) : (
                      <div className="h-full w-full flex items-center justify-center">
                        <Tv className="h-10 w-10 text-white/30" />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent" />
                    <div className="absolute top-3 left-3 right-3 flex items-center justify-between text-[11px] font-bold">
                      <span className="px-2.5 py-1 rounded-lg bg-rose-600 text-white uppercase animate-pulse">
                        {stream.status}
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-black/70 text-emerald-300 font-mono-num">
                        +{stream.gbuzz_per_min} GBuzz/min
                      </span>
                    </div>
                    <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-xs text-white">
                      <span className="font-bold text-amber-300 truncate">{stream.brand_name}</span>
                      <span className="font-mono-num flex items-center gap-1">
                        <Users className="h-3.5 w-3.5 text-emerald-300" />
                        {stream.viewer_count}
                      </span>
                    </div>
                  </button>

                  <div className="p-5 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <div className="text-xs font-semibold text-emerald-300">
                        {stream.category} · +{stream.join_bonus_gbuzz} join bonus
                      </div>
                      <h3 className="mt-1 font-display text-lg font-bold text-white line-clamp-2">{stream.title}</h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => onWatchLiveStream(stream)}
                      className="min-h-[44px] w-full rounded-xl bg-white text-zinc-950 font-bold text-sm flex items-center justify-center gap-2 ios-press hover:bg-zinc-100"
                    >
                      <Tv className="h-4 w-4" />
                      <span>Watch Live &amp; Earn GBuzz</span>
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {/* Footer */}
        <footer className="pt-8 border-t border-white/15 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-sm text-[#D4D4D8]">
          <div>
            <strong className="font-display text-white">zoin</strong> · Zambia retail rewards, internet radio, and live video TV
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <button type="button" onClick={() => onNavigate('radio')} className="min-h-[44px] hover:text-white">Radio</button>
            <button type="button" onClick={() => onNavigate('shop')} className="min-h-[44px] hover:text-white">Marketplace</button>
            <button type="button" onClick={() => (user ? onNavigate('scan') : onOpenAuth('login'))} className="min-h-[44px] hover:text-white">Scan</button>
            {onOpenWorkspace && (
              <>
                <button type="button" onClick={() => onOpenWorkspace('brand')} className="min-h-[44px] text-emerald-300 font-semibold">Brand Portal</button>
                <button type="button" onClick={() => onOpenWorkspace('admin')} className="min-h-[44px] text-amber-300 font-semibold">Admin Console</button>
              </>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
};

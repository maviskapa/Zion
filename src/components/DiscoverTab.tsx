import React, { useMemo, useState } from 'react';
import {
  Camera,
  Radio,
  ArrowRight,
  ArrowUpRight,
  ShieldAlert,
  Clock,
  ChevronLeft,
  ChevronRight,
  Lock,
  Unlock,
  Plus,
  Minus,
  Headphones,
  Wallet,
  ShoppingBag,
  CheckCircle2,
  SlidersHorizontal,
  Share2,
} from 'lucide-react';
import { BootstrapResponse, Language, ShopperTab } from '../types';
import { COPY, formatKwacha } from '../i18n';
import { ProductMotifArt } from './ArtworkMotifs';
import { buildWhatsAppShareHref } from '../utils/zambiaPhone';

import heroShoppingImg from '../assets/images/hero_zoin_shopping_1796557701707.jpg';
import heroRadioImg from '../assets/images/hero_zoin_radio_1796557703315.jpg';
import heroRewardsImg from '../assets/images/hero_zoin_rewards_1796557701740.jpg';
import advertBoomImg from '../assets/images/advert_boom_detergent_1796492243783.jpg';
import advertZambeefImg from '../assets/images/advert_zambeef_fresh_1796492244747.jpg';
import chFinanceImg from '../assets/images/channel_finance_markets_1796551098895.jpg';
import chAgriImg from '../assets/images/channel_agribusiness_harvest_1796551097337.jpg';
import chGreenImg from '../assets/images/channel_green_economy_1796551098156.jpg';
import chGrowImg from '../assets/images/channel_grow_zambia_1796551099717.jpg';
import chTechImg from '../assets/images/channel_tech_startups_1796551098623.jpg';
import chWellnessImg from '../assets/images/channel_wellness_hustle_1796551100047.jpg';
import chMusicImg from '../assets/images/album_cairo_sunset_1796492241983.jpg';
import dropPhoneImg from '../assets/images/drop_smartphone_gear_1796557702962.jpg';

interface DiscoverTabProps {
  data: BootstrapResponse;
  lang: Language;
  lowData: boolean;
  onNavigate: (tab: ShopperTab) => void;
  onOpenAuth: (mode: 'login' | 'verify_phone') => void;
}

function formatCountdown(endsAtIso: string): string {
  const ms = new Date(endsAtIso).getTime() - Date.now();
  if (ms <= 0) return 'Settling';
  const h = Math.floor(ms / 3600_000);
  const m = Math.floor((ms % 3600_000) / 60_000);
  return `${h}h ${m}m left`;
}

function pickCampaignPhoto(brandName: string, title: string): string {
  const hay = `${brandName} ${title}`.toLowerCase();
  if (hay.includes('zambeef') || hay.includes('fresh') || hay.includes('meat') || hay.includes('dairy')) {
    return advertZambeefImg;
  }
  if (hay.includes('boom') || hay.includes('trade kings') || hay.includes('clean') || hay.includes('detergent')) {
    return advertBoomImg;
  }
  return heroShoppingImg;
}

function pickChannelFallbackPhoto(slug: string): string {
  const map: Record<string, string> = {
    'zoin-music': chMusicImg,
    finance: chFinanceImg,
    agribusiness: chAgriImg,
    'green-economy': chGreenImg,
    'copper-energy': chGreenImg,
    'grow-zambia': chGrowImg,
    'campus-youth': chGrowImg,
    'tech-startups': chTechImg,
    'wellness-hustle': chWellnessImg,
  };
  return map[slug] || chGrowImg;
}

export const DiscoverTab: React.FC<DiscoverTabProps> = ({
  data,
  lang,
  lowData,
  onNavigate,
  onOpenAuth,
}) => {
  const t = COPY[lang];
  const gbuzzPerKwacha = Number(data.settings.gbuzz_per_kwacha || 10);
  const radioGbuzzPerMin = Number(data.settings.radio_gbuzz_per_min || 2);
  const campaigns = data.campaigns;
  const channels = data.radio.channels || [];

  const [heroSlideIdx, setHeroSlideIdx] = useState(0);
  const [selectedCampId, setSelectedCampId] = useState<number>(campaigns[0]?.id || 0);
  const [simProductIdx, setSimProductIdx] = useState(0);
  const [simUnits, setSimUnits] = useState(2);
  const [inspectedItemId, setInspectedItemId] = useState<number | null>(null);
  const [selectedChannelId, setSelectedChannelId] = useState<number>(channels[0]?.id || 0);
  const [activeWalkthroughIdx, setActiveWalkthroughIdx] = useState(0);

  const selectedCampaign = useMemo(
    () => campaigns.find((c) => c.id === selectedCampId) || campaigns[0] || null,
    [campaigns, selectedCampId]
  );

  const selectedChannel = useMemo(
    () => channels.find((c) => c.id === selectedChannelId) || channels[0] || null,
    [channels, selectedChannelId]
  );

  const user = data.userData?.user || null;
  const campaignBalances = data.userData?.campaignBalances || [];
  const totalActiveJuzzup = campaignBalances.reduce((s, b) => s + b.juzzup_balance, 0);
  const totalCampaignGbuzz = campaignBalances.reduce((s, b) => s + b.gbuzz_balance, 0);
  const mainGbuzz = user?.main_gbuzz_balance || 0;
  const totalWalletGbuzz = mainGbuzz + totalCampaignGbuzz;
  const cardSurface = lowData ? 'glass-card-lowdata' : 'glass-card';

  const heroScenes = useMemo(
    () => [
      {
        id: 'scan',
        tabLabel: '01. Scan',
        kicker: `${campaigns.length} active brand pools`,
        title: 'Turn till slips into Juzzup in seconds',
        caption:
          'Snap your Shoprite, Pick n Pay, or Choppies receipt. Verified items unlock paid listening and brand pools.',
        image: heroShoppingImg,
        actionLabel: 'Open receipt scanner',
        targetTab: 'scan' as ShopperTab,
      },
      {
        id: 'radio',
        tabLabel: '02. Radio',
        kicker: `${channels.length || 10} live AI channels`,
        title: 'Listen to Zambian music & talk shows',
        caption:
          'Earn GBuzz every qualifying minute while DJs spin local playlists and dual-host podcasts across Lusaka and the Copperbelt.',
        image: heroRadioImg,
        actionLabel: 'Tune in to Zoin Radio',
        targetTab: 'radio' as ShopperTab,
      },
      {
        id: 'rewards',
        tabLabel: '03. Rewards',
        kicker: `${data.marketplaceItems.length} live sealed-bid drops`,
        title: 'Bid on gear or cash out to mobile money',
        caption:
          'Place private sealed bids on smartphones and solar packs, or cash out Main GBuzz straight to MTN MoMo and Airtel Money.',
        image: heroRewardsImg,
        actionLabel: 'Explore marketplace',
        targetTab: 'shop' as ShopperTab,
      },
    ],
    [campaigns.length, channels.length, data.marketplaceItems.length]
  );

  const activeHero = heroScenes[heroSlideIdx] || heroScenes[0];

  const simProducts = selectedCampaign?.products || [];
  const activeSimProduct = simProducts[simProductIdx % Math.max(1, simProducts.length)] || null;
  const simJuzzup = simUnits * (activeSimProduct?.juzzupPerUnit || 1);
  const simEstGbuzz = simJuzzup * radioGbuzzPerMin;

  const walkthroughSteps = useMemo(
    () => [
      {
        num: '01.',
        title: 'Shop participating everyday Zambian brands',
        detail:
          'Pick up participating essentials like detergent, mealie meal, beverages, or fresh groceries at partner stores.',
        cta: 'View active brands',
        action: () => {
          const el = document.getElementById('discover-brands');
          el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        },
        image: heroShoppingImg,
        metric: `${campaigns.length} live campaigns`,
      },
      {
        num: '02.',
        title: 'Photograph your receipt to verify units',
        detail:
          'Our receipt reader checks store, date, receipt number integrity, and matches participating lines for instant Juzzup.',
        cta: 'Scan a receipt',
        action: () => (user ? onNavigate('scan') : onOpenAuth('login')),
        image: advertBoomImg,
        metric: '1 unit = 1 Juzzup',
      },
      {
        num: '03.',
        title: 'Spend Juzzup while streaming Zoin Radio',
        detail:
          'Tune into Zone Live Music Mix or Finance, Agri-Business, and Green Economy podcasts to convert Juzzup into GBuzz.',
        cta: 'Open Zoin Radio',
        action: () => onNavigate('radio'),
        image: heroRadioImg,
        metric: `+${radioGbuzzPerMin} GBuzz / min`,
      },
      {
        num: '04.',
        title: 'Win sealed-bid drops or cash out via MoMo',
        detail:
          'Compete in blind rounds for phones and hampers, or withdraw Main GBuzz directly to MTN MoMo or Airtel Money (+260).',
        cta: 'Open Wallet & Shop',
        action: () => onNavigate('shop'),
        image: dropPhoneImg,
        metric: `${gbuzzPerKwacha} GBuzz = K1.00`,
      },
    ],
    [campaigns.length, gbuzzPerKwacha, onNavigate, onOpenAuth, radioGbuzzPerMin, user]
  );

  const activeStep = walkthroughSteps[activeWalkthroughIdx] || walkthroughSteps[0];

  // Ring progress for Active Juzzup gate (cap visual scale at 20 for tactile gauge fill)
  const gateProgress = Math.min(1, totalActiveJuzzup / 20);
  const ringRadius = 38;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - (totalActiveJuzzup > 0 ? Math.max(0.12, gateProgress) : 0));

  return (
    <div className="space-y-10 pb-4">
      {/* Unverified phone prompt */}
      {user && user.phone_verified !== 1 && (
        <div className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs sm:text-sm text-amber-100">
            <ShieldAlert className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
            <span>{t.verifyPhoneBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => onOpenAuth('verify_phone')}
            className="min-h-[44px] px-4 rounded-xl bg-amber-400 text-xs font-bold text-zinc-950 whitespace-nowrap shrink-0 ios-press"
          >
            Verify +260 phone
          </button>
        </div>
      )}

      {/* SECTION 1: Hero Landing Showcase (Balanced 2-column Split) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Hero Narrative + Wallet Widget */}
        <div className="lg:col-span-6 flex flex-col justify-between gap-6 py-1">
          <div className="space-y-4">
            <div className="text-xs font-medium text-[#A1A1AA] tracking-wide">
              Zambia Retail Rewards · AI Radio · Mobile Money
            </div>

            <h1
              className="font-display font-extrabold tracking-tight text-white leading-[1.05]"
              style={{ fontSize: 'clamp(2.25rem, 3.8vw, 3.5rem)', textWrap: 'balance' }}
            >
              {user
                ? `${t.greeting}, ${user.display_name.split(' ')[0]}. Turn receipts into rewards.`
                : 'Shop Zambian brands. Tune in. Cash out.'}
            </h1>

            <p className="text-sm sm:text-base text-[#A1A1AA] leading-relaxed max-w-xl">
              {t.subtitle} Photograph participating supermarket slips for Juzzup, earn GBuzz on 10 live radio channels, and redeem for gear or Kwacha.
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-1">
              <button
                type="button"
                onClick={() =>
                  totalActiveJuzzup > 0
                    ? onNavigate('radio')
                    : user
                    ? onNavigate('scan')
                    : onOpenAuth('login')
                }
                className="min-h-[48px] px-6 rounded-2xl bg-white text-zinc-950 font-bold text-sm flex items-center gap-2 hover:bg-zinc-100 whitespace-nowrap ios-press shadow-lg shadow-black/25"
              >
                {totalActiveJuzzup > 0 ? (
                  <>
                    <Radio className="h-4 w-4 text-emerald-600" />
                    <span>Listen & earn GBuzz</span>
                  </>
                ) : (
                  <>
                    <Camera className="h-4 w-4 text-orange-600" />
                    <span>{user ? t.scanAction : 'Get started — Sign in'}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => onNavigate('shop')}
                className="min-h-[44px] px-2 text-sm font-semibold text-white/85 hover:text-white flex items-center gap-1.5 whitespace-nowrap ios-press"
              >
                <span>Browse marketplace drops</span>
                <ArrowRight className="h-4 w-4 text-emerald-400" />
              </button>
            </div>
          </div>

          {/* Interactive iOS Wallet Quick-Card */}
          <button
            type="button"
            onClick={() => (user ? onNavigate('wallet') : onOpenAuth('login'))}
            className={`${cardSurface} rounded-[24px] p-4 sm:p-5 text-left flex items-center justify-between gap-4 hover:border-white/25 ios-press group`}
          >
            <div className="flex items-center gap-4 min-w-0">
              <div className="h-12 w-12 rounded-2xl bg-emerald-500/15 border border-emerald-400/25 flex items-center justify-center shrink-0">
                <Wallet className="h-5 w-5 text-emerald-400" />
              </div>
              <div className="min-w-0">
                <div className="text-xs text-[#A1A1AA]">{t.walletSummary}</div>
                <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                  <span className="font-mono-num text-xl sm:text-2xl font-extrabold text-white">
                    {totalWalletGbuzz.toLocaleString()} GBuzz
                  </span>
                  <span className="font-mono-num text-xs font-semibold text-emerald-400">
                    {formatKwacha(totalWalletGbuzz, gbuzzPerKwacha)}
                  </span>
                  <span className="text-xs text-[#A1A1AA]">· {totalActiveJuzzup} Juzzup</span>
                </div>
              </div>
            </div>
            <ChevronRight className="h-5 w-5 text-white/50 group-hover:text-white group-hover:translate-x-0.5 transition-all shrink-0" />
          </button>
        </div>

        {/* Right Hero Interactive Photography Deck */}
        <div className="lg:col-span-6 flex flex-col">
          <div className="relative flex-1 min-h-[340px] sm:min-h-[420px] lg:h-full rounded-[28px] overflow-hidden border border-white/12 bg-[#14141A] group shadow-2xl shadow-black/50">
            {!lowData && (
              <img
                src={activeHero.image}
                alt={activeHero.title}
                decoding="async"
                referrerPolicy="no-referrer"
                className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.03]"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/92 via-black/40 to-black/30" />

            {/* Top Interactive Controls: iOS Scene Switcher + Prev/Next */}
            <div className="relative z-10 p-4 flex items-center justify-between gap-3">
              <div className="inline-flex items-center gap-1 p-1 rounded-2xl bg-black/55 backdrop-blur-xl border border-white/15">
                {heroScenes.map((scene, idx) => (
                  <button
                    key={scene.id}
                    type="button"
                    onClick={() => setHeroSlideIdx(idx)}
                    className={`min-h-[34px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap ios-press ${
                      heroSlideIdx === idx
                        ? 'bg-white text-zinc-950 shadow-sm'
                        : 'text-white/80 hover:text-white'
                    }`}
                  >
                    {scene.tabLabel}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Previous highlight"
                  onClick={() => setHeroSlideIdx((i) => (i - 1 + heroScenes.length) % heroScenes.length)}
                  className="h-10 w-10 rounded-full bg-black/55 backdrop-blur-xl border border-white/15 text-white flex items-center justify-center hover:bg-black/75 ios-press"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="Next highlight"
                  onClick={() => setHeroSlideIdx((i) => (i + 1) % heroScenes.length)}
                  className="h-10 w-10 rounded-full bg-black/55 backdrop-blur-xl border border-white/15 text-white flex items-center justify-center hover:bg-black/75 ios-press"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Bottom Frosted Story Overlay + Action */}
            <div className="relative z-10 mt-auto h-full flex flex-col justify-end p-5 sm:p-6 pointer-events-none">
              <div className="pointer-events-auto rounded-2xl bg-black/55 backdrop-blur-2xl border border-white/15 p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs text-zinc-300">
                  <span>{activeHero.kicker}</span>
                  <span className="font-mono-num text-white/60">
                    {heroSlideIdx + 1} / {heroScenes.length}
                  </span>
                </div>
                <div>
                  <h2 className="font-display text-lg sm:text-xl font-bold text-white leading-snug">
                    {activeHero.title}
                  </h2>
                  <p className="mt-1 text-xs sm:text-sm text-zinc-200/90 leading-relaxed">
                    {activeHero.caption}
                  </p>
                </div>
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      activeHero.targetTab === 'scan' && !user
                        ? onOpenAuth('login')
                        : onNavigate(activeHero.targetTab)
                    }
                    className="min-h-[42px] px-4 rounded-xl bg-emerald-500 text-zinc-950 font-bold text-xs inline-flex items-center gap-1.5 hover:bg-emerald-400 whitespace-nowrap ios-press"
                  >
                    <span>{activeHero.actionLabel}</span>
                    <ArrowUpRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 2: Interactive Brand Campaigns + Earning Gate & Live Radio Bento */}
      <section id="discover-brands" className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left: Interactive Brand Campaign Showcase + Product Reward Simulator */}
        <div className="lg:col-span-7 flex flex-col gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-xl font-bold text-white">Active Zambian campaigns</h2>
              <p className="text-xs text-[#A1A1AA]">Select a brand and tap products to estimate Juzzup & listening value</p>
            </div>
            <span className="font-mono-num text-xs text-emerald-400 shrink-0">
              {campaigns.length} active pools
            </span>
          </div>

          {/* Horizontal iOS Segmented Campaign Selector */}
          <div className="flex items-center gap-1.5 p-1 rounded-2xl ios-segmented overflow-x-auto no-scrollbar">
            {campaigns.map((c) => {
              const active = selectedCampaign?.id === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setSelectedCampId(c.id);
                    setSimProductIdx(0);
                  }}
                  className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 ios-press ${
                    active ? 'bg-[#2A2A35] text-white shadow-sm' : 'text-white/65 hover:text-white'
                  }`}
                >
                  {c.brand_name} · {c.title}
                </button>
              );
            })}
          </div>

          {selectedCampaign && (
            <div className={`${cardSurface} rounded-[26px] overflow-hidden flex-1 flex flex-col justify-between`}>
              {/* Visual Campaign Photography Header */}
              <div className={`relative ${lowData ? 'h-28' : 'h-44 sm:h-48'} w-full overflow-hidden bg-zinc-900`}>
                {!lowData && (
                  <img
                    src={pickCampaignPhoto(selectedCampaign.brand_name, selectedCampaign.title)}
                    alt={`${selectedCampaign.brand_name} ${selectedCampaign.title}`}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#14141A] via-black/45 to-transparent" />
                <div className="absolute bottom-3.5 left-5 right-5 flex items-end justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs text-zinc-300">
                      {selectedCampaign.brand_name} · {selectedCampaign.verified_receipts_count} verified sales
                    </div>
                    <h3 className="font-display text-xl font-bold text-white truncate">
                      {selectedCampaign.title}
                    </h3>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <a
                      href={buildWhatsAppShareHref(
                        `Earn Juzzup & GBuzz with ${selectedCampaign.brand_name} (${selectedCampaign.title}) on zoin! Scan your Zambian supermarket slip to cash out via MTN MoMo or Airtel Money.`
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Share campaign on WhatsApp"
                      aria-label="Share campaign on WhatsApp"
                      className="min-h-[40px] min-w-[40px] rounded-xl bg-black/60 border border-white/20 text-emerald-300 flex items-center justify-center hover:bg-black/80"
                    >
                      <Share2 className="h-4 w-4" />
                    </a>
                    <button
                      type="button"
                      onClick={() => (user ? onNavigate('scan') : onOpenAuth('login'))}
                      className="min-h-[40px] px-3.5 rounded-xl bg-orange-500 text-zinc-950 font-bold text-xs flex items-center gap-1.5 hover:bg-orange-400 whitespace-nowrap shrink-0 ios-press"
                    >
                      <Camera className="h-3.5 w-3.5" />
                      <span>Scan slip</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="p-5 space-y-4 flex-1 flex flex-col justify-between">
                <p className="text-sm text-[#A1A1AA] leading-relaxed">{selectedCampaign.description}</p>

                {/* Interactive Product Reward Simulator */}
                <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <SlidersHorizontal className="h-3.5 w-3.5 text-orange-400" />
                      Interactive reward estimator
                    </span>
                    <span className="font-mono-num text-[11px] text-[#A1A1AA]">1 unit = 1 Juzzup</span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {selectedCampaign.products.map((p, idx) => {
                      const isSel = idx === simProductIdx % Math.max(1, selectedCampaign.products.length);
                      return (
                        <button
                          key={p.productName}
                          type="button"
                          onClick={() => setSimProductIdx(idx)}
                          className={`min-h-[34px] px-3 rounded-xl text-xs font-medium border ios-press ${
                            isSel
                              ? 'bg-orange-500/20 border-orange-400/50 text-orange-200'
                              : 'bg-white/5 border-white/10 text-white/75 hover:text-white'
                          }`}
                        >
                          {p.productName}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 border-t border-white/10">
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-[#A1A1AA]">Units bought:</span>
                      <div className="inline-flex items-center gap-1 bg-white/5 border border-white/10 rounded-xl p-0.5">
                        <button
                          type="button"
                          aria-label="Decrease units"
                          onClick={() => setSimUnits((u) => Math.max(1, u - 1))}
                          className="h-8 w-8 rounded-lg flex items-center justify-center text-white hover:bg-white/10 ios-press"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="font-mono-num text-sm font-bold text-white w-7 text-center">{simUnits}</span>
                        <button
                          type="button"
                          aria-label="Increase units"
                          onClick={() => setSimUnits((u) => Math.min(20, u + 1))}
                          className="h-8 w-8 rounded-lg flex items-center justify-center text-white hover:bg-white/10 ios-press"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="font-mono-num text-xs text-right">
                      <span className="text-orange-400 font-bold">+{simJuzzup} Juzzup</span>
                      <span className="text-white/40 mx-1.5">→</span>
                      <span className="text-emerald-400 font-bold">
                        +{simEstGbuzz} GBuzz ({formatKwacha(simEstGbuzz, gbuzzPerKwacha)})
                      </span>
                    </div>
                  </div>
                </div>

                {/* Pool Metrics Footer */}
                <div className="grid grid-cols-2 gap-4 pt-3 border-t border-white/10">
                  <div>
                    <div className="text-xs text-[#A1A1AA]">Pool remaining</div>
                    <div className="mt-0.5 font-mono-num text-base font-bold text-emerald-400">
                      {selectedCampaign.pool_gbuzz_remaining.toLocaleString()} GBuzz
                    </div>
                    <div className="font-mono-num text-xs text-white/60">
                      {formatKwacha(selectedCampaign.pool_gbuzz_remaining, gbuzzPerKwacha)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[#A1A1AA]">Juzzup slots left</div>
                    <div className="mt-0.5 font-mono-num text-base font-bold text-orange-400">
                      {selectedCampaign.juzzup_remaining.toLocaleString()} / {selectedCampaign.juzzup_purchased.toLocaleString()}
                    </div>
                    <div className="text-xs text-white/60">Verified purchase capacity</div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right: iOS Earning Gate Ring + Interactive Radio Mini-Switcher */}
        <div className="lg:col-span-5 flex flex-col gap-4">
          {/* Earning Gate Gauge Card */}
          <div className={`${cardSurface} rounded-[26px] p-5 flex flex-col justify-between gap-4`}>
            <div className="flex items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="text-xs text-[#A1A1AA]">{t.earningGateTitle}</div>
                <div className="flex items-center gap-2">
                  {totalActiveJuzzup > 0 ? (
                    <Unlock className="h-4 w-4 text-emerald-400 shrink-0" />
                  ) : (
                    <Lock className="h-4 w-4 text-white/50 shrink-0" />
                  )}
                  <span className={`text-sm font-bold ${totalActiveJuzzup > 0 ? 'text-emerald-400' : 'text-white/75'}`}>
                    {totalActiveJuzzup > 0 ? 'Earning gate unlocked' : 'Gate locked — scan to unlock'}
                  </span>
                </div>
              </div>

              {/* Custom SVG Ring Gauge */}
              <div className="relative h-22 w-22 shrink-0 flex items-center justify-center">
                <svg className="h-22 w-22 -rotate-90" viewBox="0 0 92 92" aria-hidden="true">
                  <circle cx="46" cy="46" r={ringRadius} fill="none" stroke="rgba(255,255,255,0.09)" strokeWidth="7" />
                  <circle
                    cx="46"
                    cy="46"
                    r={ringRadius}
                    fill="none"
                    stroke={totalActiveJuzzup > 0 ? '#FF9F0A' : 'rgba(255,255,255,0.25)'}
                    strokeWidth="7"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringOffset}
                    className="transition-all duration-300"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-mono-num text-xl font-extrabold text-white">{totalActiveJuzzup}</span>
                  <span className="text-[10px] text-[#A1A1AA]">Juzzup</span>
                </div>
              </div>
            </div>

            <p className="text-xs sm:text-sm text-[#A1A1AA] leading-relaxed">
              {totalActiveJuzzup > 0 ? t.earningGateActive : t.earningGateEmpty}
            </p>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => (user ? onNavigate('scan') : onOpenAuth('login'))}
                className="min-h-[46px] rounded-2xl bg-orange-500 text-zinc-950 font-bold text-xs sm:text-sm px-3 flex items-center justify-center gap-2 hover:bg-orange-400 whitespace-nowrap ios-press"
              >
                <Camera className="h-4 w-4 shrink-0" />
                <span>{t.scanAction}</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('radio')}
                className="min-h-[46px] rounded-2xl bg-emerald-500 text-zinc-950 font-bold text-xs sm:text-sm px-3 flex items-center justify-center gap-2 hover:bg-emerald-400 whitespace-nowrap ios-press"
              >
                <Radio className="h-4 w-4 shrink-0" />
                <span>{t.listenAction}</span>
              </button>
            </div>
          </div>

          {/* Interactive Live Channel Visual Preview Widget */}
          <div className={`${cardSurface} rounded-[26px] p-5 flex-1 flex flex-col justify-between gap-4`}>
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-bold text-white">On air across Zoin Radio</h3>
                <p className="text-xs text-[#A1A1AA]">Tap a station card to preview its live show</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('radio')}
                className="text-xs font-semibold text-emerald-400 hover:text-emerald-300 whitespace-nowrap"
              >
                All {channels.length || 10} channels
              </button>
            </div>

            {selectedChannel && (
              <div className="flex items-center gap-3.5 rounded-2xl bg-white/[0.04] border border-white/10 p-3">
                {!lowData ? (
                  <img
                    src={selectedChannel.coverImageUrl || pickChannelFallbackPhoto(selectedChannel.slug)}
                    alt={selectedChannel.name}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="h-16 w-16 rounded-xl object-cover border border-white/10 shrink-0"
                  />
                ) : (
                  <div className="h-14 w-14 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
                    <Radio className="h-6 w-6 text-emerald-400" />
                  </div>
                )}
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="text-[11px] text-emerald-400 font-semibold truncate">
                    {selectedChannel.format === 'music_mix' ? 'Live Music Mix' : 'Dual-Host Podcast'} · {selectedChannel.activeListeners || 18} listening
                  </div>
                  <div className="font-display text-sm font-bold text-white truncate">{selectedChannel.name}</div>
                  <div className="text-xs text-[#A1A1AA] truncate">
                    {selectedChannel.activeTopic?.title || selectedChannel.currentEpisode?.title || selectedChannel.description}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('radio')}
                  aria-label={`Tune in to ${selectedChannel.name}`}
                  className="h-11 w-11 rounded-xl bg-white text-zinc-950 flex items-center justify-center shrink-0 hover:bg-zinc-100 ios-press"
                >
                  <Headphones className="h-4 w-4" />
                </button>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              {channels.slice(0, 4).map((ch) => {
                const active = selectedChannel?.id === ch.id;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => setSelectedChannelId(ch.id)}
                    className={`min-h-[42px] px-3 py-2 rounded-xl border text-left flex items-center gap-2 ios-press ${
                      active
                        ? 'bg-[#2A2A35] border-white/25 text-white'
                        : 'bg-white/[0.03] border-white/10 text-white/75 hover:text-white'
                    }`}
                  >
                    {!lowData && (
                      <img
                        src={ch.coverImageUrl || pickChannelFallbackPhoto(ch.slug)}
                        alt={ch.name}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="h-7 w-7 rounded-lg object-cover shrink-0"
                      />
                    )}
                    <span className="text-xs font-semibold truncate">{ch.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 3: Marketplace Drops Gallery with Studio Product Photography */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-bold text-white">{t.endingSoon}</h2>
            <p className="text-xs text-[#A1A1AA]">Sealed-bid rounds — tap Quick details or jump straight in to bid</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('shop')}
            className="min-h-[40px] px-3 rounded-xl bg-white/[0.06] border border-white/10 text-xs font-semibold text-white hover:bg-white/10 flex items-center gap-1.5 whitespace-nowrap ios-press"
          >
            <span>View all drops</span>
            <ArrowRight className="h-3.5 w-3.5 text-emerald-400" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {data.marketplaceItems.slice(0, 3).map((item) => {
            const expanded = inspectedItemId === item.id;
            return (
              <div
                key={item.id}
                className={`${cardSurface} rounded-[26px] p-4 flex flex-col justify-between gap-3 group hover:border-white/20 transition-colors`}
              >
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={() => onNavigate('shop')}
                    className="block w-full text-left overflow-hidden rounded-2xl focus-visible:outline-2 focus-visible:outline-emerald-400"
                  >
                    <ProductMotifArt motif={item.imageMotif} title={item.title} lowData={lowData} className="h-44 w-full" />
                  </button>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs text-[#A1A1AA]">
                      <span className="truncate">
                        {item.brandName} · Qty {item.quantity}
                      </span>
                      <span className="font-mono-num text-amber-300 flex items-center gap-1 shrink-0">
                        <Clock className="h-3 w-3" /> {formatCountdown(item.roundEndsAt)}
                      </span>
                    </div>
                    <h3 className="font-display text-lg font-bold text-white truncate">{item.title}</h3>
                    <div className="flex items-center justify-between pt-0.5 text-xs">
                      <span className="font-mono-num font-bold text-emerald-400">
                        Reserve {item.reserveGbuzz} GBuzz ({formatKwacha(item.reserveGbuzz, gbuzzPerKwacha)})
                      </span>
                      <span className="font-mono-num text-white/75">{item.bidderCount} bidders</span>
                    </div>
                  </div>

                  {expanded && (
                    <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3 text-xs space-y-1.5 text-[#A1A1AA]">
                      <p className="text-white/85 leading-relaxed">{item.description}</p>
                      <div className="flex items-center justify-between pt-1 border-t border-white/10">
                        <span>Round {item.roundNumber} status</span>
                        <span className="font-mono-num text-white">
                          {item.isHighDemand ? 'High demand' : 'Open'}
                          {item.lastWinMinGbuzz !== null ? ` · Prev win ${item.lastWinMinGbuzz}–${item.lastWinMaxGbuzz}` : ''}
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setInspectedItemId(expanded ? null : item.id)}
                    className="min-h-[42px] px-3.5 rounded-xl bg-white/[0.06] border border-white/10 text-xs font-semibold text-white/85 hover:text-white ios-press"
                  >
                    {expanded ? 'Hide info' : 'Quick info'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('shop')}
                    className="flex-1 min-h-[42px] px-4 rounded-xl bg-white text-zinc-950 font-bold text-xs flex items-center justify-center gap-1.5 hover:bg-zinc-100 whitespace-nowrap ios-press"
                  >
                    <ShoppingBag className="h-3.5 w-3.5" />
                    <span>Place sealed bid</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* SECTION 4: Interactive 10-Channel Visual Lookbook + 4-Step Walkthrough */}
      {channels.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-bold text-white">Zoin 10-channel broadcast network</h2>
              <p className="text-xs text-[#A1A1AA]">Tap any station artwork card to open its studio show</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('radio')}
              className="text-xs font-semibold text-emerald-400 hover:text-emerald-300 flex items-center gap-1 whitespace-nowrap"
            >
              <span>Open Radio</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex gap-3.5 overflow-x-auto no-scrollbar snap-x snap-mandatory pb-1">
            {channels.map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={() => onNavigate('radio')}
                className="snap-start shrink-0 w-60 sm:w-64 rounded-[24px] overflow-hidden border border-white/10 bg-[#14141A] text-left group hover:border-white/25 ios-press"
              >
                <div className={`relative ${lowData ? 'h-20' : 'h-36'} w-full overflow-hidden`}>
                  {!lowData && (
                    <img
                      src={ch.coverImageUrl || pickChannelFallbackPhoto(ch.slug)}
                      alt={ch.name}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-105"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent" />
                  <div className="absolute bottom-2.5 left-3 right-3">
                    <div className="text-[11px] text-zinc-300 truncate">
                      {ch.category} · {ch.format === 'music_mix' ? 'Music Mix' : 'Podcast'}
                    </div>
                    <div className="font-display text-sm font-bold text-white truncate">{ch.name}</div>
                  </div>
                </div>
                <div className="p-3.5 space-y-1">
                  <div className="text-xs font-medium text-white/90 truncate">
                    {ch.hostOneName}
                    {ch.hostTwoName ? ` & ${ch.hostTwoName}` : ''}
                  </div>
                  <div className="text-[11px] text-[#A1A1AA] line-clamp-2 leading-relaxed">
                    {ch.activeTopic?.title || ch.description}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Interactive 4-Step Walkthrough */}
      <section className={`${cardSurface} rounded-[28px] p-5 sm:p-7 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch`}>
        <div className="lg:col-span-6 space-y-4 flex flex-col justify-between">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
              How zoin turns daily shopping into cash-out value
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-[#A1A1AA]">
              Tap any step to inspect how rewards flow from till slips to mobile money.
            </p>
          </div>

          <div className="space-y-2">
            {walkthroughSteps.map((step, idx) => {
              const isCurrent = idx === activeWalkthroughIdx;
              return (
                <button
                  key={step.num}
                  type="button"
                  onClick={() => setActiveWalkthroughIdx(idx)}
                  className={`w-full text-left rounded-2xl p-3.5 border ios-press ${
                    isCurrent
                      ? 'bg-[#2A2A35] border-white/20 text-white'
                      : 'bg-white/[0.03] border-white/8 text-white/75 hover:bg-white/[0.06]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-sm font-bold">
                      {step.num} {step.title}
                    </span>
                    {isCurrent && <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />}
                  </div>
                  {isCurrent && (
                    <p className="mt-1.5 text-xs text-zinc-300 leading-relaxed">{step.detail}</p>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-6 flex flex-col">
          <div className="relative flex-1 min-h-[260px] rounded-[22px] overflow-hidden border border-white/10 bg-[#14141A]">
            {!lowData && (
              <img
                src={activeStep.image}
                alt={activeStep.title}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                className="absolute inset-0 h-full w-full object-cover"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/35 to-transparent" />
            <div className="relative z-10 h-full flex flex-col justify-end p-5 space-y-3">
              <div className="text-xs font-mono-num text-emerald-300 font-semibold">{activeStep.metric}</div>
              <div className="font-display text-lg font-bold text-white">{activeStep.title}</div>
              <div>
                <button
                  type="button"
                  onClick={activeStep.action}
                  className="min-h-[42px] px-4 rounded-xl bg-white text-zinc-950 font-bold text-xs inline-flex items-center gap-1.5 hover:bg-zinc-100 ios-press"
                >
                  <span>{activeStep.cta}</span>
                  <ArrowUpRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Grounded Footer */}
      <footer className="pt-4 border-t border-white/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#A1A1AA]">
        <div className="flex items-center gap-3">
          <span className="font-display font-bold text-white text-sm">zoin</span>
          <span>Zambia Online Interactions · Verified Receipts · MTN MoMo & Airtel Money</span>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <button type="button" onClick={() => onNavigate('radio')} className="hover:text-white">Radio</button>
          <button type="button" onClick={() => onNavigate('shop')} className="hover:text-white">Marketplace</button>
          <button type="button" onClick={() => (user ? onNavigate('scan') : onOpenAuth('login'))} className="hover:text-white">Scan</button>
          <button type="button" onClick={() => onNavigate('more')} className="hover:text-white">Artists & Guide</button>
        </div>
      </footer>
    </div>
  );
};

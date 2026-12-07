import React, { useMemo, useState } from 'react';
import { Camera, Radio, ArrowRight, ArrowUpRight, Wallet, ShoppingBag, CheckCircle2 } from 'lucide-react';
import { BootstrapResponse, Language, ShopperTab } from '../types';
import { COPY, formatKwacha } from '../i18n';

interface DiscoverTabProps {
  data: BootstrapResponse;
  lang: Language;
  lowData: boolean;
  onNavigate: (tab: ShopperTab) => void;
  onOpenAuth: (mode: 'login' | 'verify_phone') => void;
}

export const DiscoverTab: React.FC<DiscoverTabProps> = ({ data, lang, lowData, onNavigate, onOpenAuth }) => {
  const t = COPY[lang];
  const gbuzzPerKwacha = Number(data.settings.gbuzz_per_kwacha || 10);
  const radioGbuzzPerMin = Number(data.settings.radio_gbuzz_per_min || 2);
  const campaigns = data.campaigns;
  const user = data.userData?.user || null;
  const campaignBalances = data.userData?.campaignBalances || [];
  const totalActiveJuzzup = campaignBalances.reduce((sum, balance) => sum + balance.juzzup_balance, 0);
  const totalCampaignGbuzz = campaignBalances.reduce((sum, balance) => sum + balance.gbuzz_balance, 0);
  const totalWalletGbuzz = (user?.main_gbuzz_balance || 0) + totalCampaignGbuzz;
  const cardSurface = lowData ? 'glass-card-lowdata' : 'glass-card';

  const [activeQuickAction, setActiveQuickAction] = useState<'scan' | 'radio'>('scan');

  const featuredCampaign = useMemo(() => campaigns[0] || null, [campaigns]);
  const featuredChannel = useMemo(() => (data.radio.channels || [])[0] || null, [data.radio.channels]);

  const explanation = activeQuickAction === 'scan'
    ? 'Photograph a participating till receipt. Verified purchases unlock Juzzup so you can earn GBuzz.'
    : 'Stream Zambian music or talk channels. One minute of active listening earns GBuzz while Juzzup is available.';

  return (
    <div className="space-y-6 pb-4">
      {user && user.phone_verified !== 1 && (
        <section className="rounded-2xl border border-amber-400/40 bg-amber-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3" aria-label="Phone verification">
          <div>
            <div className="font-bold text-amber-100">Verify your +260 phone number</div>
            <p className="mt-1 text-sm text-amber-100/80">Verification unlocks radio rewards and cash-outs.</p>
          </div>
          <button type="button" onClick={() => onOpenAuth('verify_phone')} className="min-h-[44px] px-4 rounded-xl bg-amber-400 text-sm font-bold text-zinc-950 ios-press">Verify phone</button>
        </section>
      )}

      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-7 flex flex-col justify-between gap-6 py-2">
          <div className="space-y-4 max-w-2xl">
            <div className="text-sm font-semibold text-[#D4D4D8]">Zambia rewards · radio · mobile money</div>
            <h1 className="font-display font-extrabold tracking-tight text-white leading-[1.05] text-[clamp(2.25rem,5vw,4rem)]">
              {user ? `Welcome, ${user.display_name.split(' ')[0]}. What would you like to do?` : 'Turn everyday shopping into real rewards.'}
            </h1>
            <p className="text-base sm:text-lg text-[#D4D4D8] leading-relaxed">
              Scan a participating receipt or listen to Zoin Radio. Choose one action below to get started.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                onClick={() => user ? onNavigate('scan') : onOpenAuth('login')}
                className="min-h-[56px] px-5 rounded-2xl bg-white text-zinc-950 font-bold text-base flex items-center justify-between gap-3 ios-press"
              >
                <span className="flex items-center gap-2"><Camera className="h-5 w-5 text-orange-600" />Scan receipt</span>
                <ArrowUpRight className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('radio')}
                className="min-h-[56px] px-5 rounded-2xl bg-emerald-500 text-zinc-950 font-bold text-base flex items-center justify-between gap-3 hover:bg-emerald-400 ios-press"
              >
                <span className="flex items-center gap-2"><Radio className="h-5 w-5" />Listen & earn</span>
                <ArrowUpRight className="h-5 w-5" />
              </button>
            </div>
          </div>

          <button type="button" onClick={() => user ? onNavigate('wallet') : onOpenAuth('login')} className={`${cardSurface} rounded-3xl p-5 text-left flex items-center justify-between gap-4 hover:border-white/30 ios-press`}>
            <div className="flex items-center gap-4 min-w-0">
              <div className="h-14 w-14 rounded-2xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center shrink-0"><Wallet className="h-6 w-6 text-emerald-400" /></div>
              <div className="min-w-0">
                <div className="text-sm text-[#D4D4D8]">Your rewards</div>
                <div className="mt-1 flex flex-wrap items-baseline gap-x-3"><span className="font-mono-num text-2xl font-extrabold text-white">{totalWalletGbuzz.toLocaleString()} GBuzz</span><span className="text-base font-bold text-orange-300">{totalActiveJuzzup} Juzzup</span></div>
                <div className="mt-1 text-sm font-semibold text-emerald-300">Worth {formatKwacha(totalWalletGbuzz, gbuzzPerKwacha)} · {radioGbuzzPerMin} GBuzz per active radio minute</div>
              </div>
            </div>
            <ArrowRight className="h-5 w-5 text-[#E4E4E7] shrink-0" />
          </button>
        </div>

        <div className="lg:col-span-5">
          <div className={`${cardSurface} h-full min-h-[360px] rounded-3xl p-5 sm:p-6 flex flex-col justify-between`}>
            <div>
              <div className="flex items-center gap-2 text-sm font-bold text-emerald-300"><span className="h-2 w-2 rounded-full bg-emerald-400" />How it works</div>
              <div className="mt-5 grid grid-cols-2 gap-2" role="tablist" aria-label="Reward action explanation">
                <button type="button" role="tab" aria-selected={activeQuickAction === 'scan'} onClick={() => setActiveQuickAction('scan')} className={`min-h-[48px] rounded-xl border text-sm font-bold ios-press ${activeQuickAction === 'scan' ? 'bg-white text-zinc-950 border-white' : 'bg-white/5 border-white/15 text-white'}`}><Camera className="inline h-4 w-4 mr-2" />Scan</button>
                <button type="button" role="tab" aria-selected={activeQuickAction === 'radio'} onClick={() => setActiveQuickAction('radio')} className={`min-h-[48px] rounded-xl border text-sm font-bold ios-press ${activeQuickAction === 'radio' ? 'bg-emerald-500 text-zinc-950 border-emerald-400' : 'bg-white/5 border-white/15 text-white'}`}><Radio className="inline h-4 w-4 mr-2" />Listen</button>
              </div>
              <p className="mt-5 text-base text-[#E4E4E7] leading-relaxed">{explanation}</p>
            </div>

            <div className="mt-6 space-y-3">
              {featuredCampaign && <button type="button" onClick={() => user ? onNavigate('scan') : onOpenAuth('login')} className="w-full rounded-2xl border border-white/12 bg-white/[0.04] p-4 text-left hover:border-white/25"><div class="text-sm font-bold text-orange-300">Featured campaign</div><div className="mt-1 text-lg font-bold text-white">{featuredCampaign.brand_name}</div><div className="mt-1 text-sm text-[#D4D4D8]">{featuredCampaign.title}</div></button>}
              {featuredChannel && <button type="button" onClick={() => onNavigate('radio')} className="w-full rounded-2xl border border-white/12 bg-white/[0.04] p-4 text-left hover:border-white/25"><div className="text-sm font-bold text-emerald-300">On air now</div><div className="mt-1 text-lg font-bold text-white">{featuredChannel.name}</div><div className="mt-1 text-sm text-[#D4D4D8] truncate">{featuredChannel.activeTopic?.title || featuredChannel.description}</div></button>}
            </div>
          </div>
        </div>
      </section>

      {campaigns.length > 0 && (
        <section className="space-y-3">
          <div class="flex items-end justify-between gap-3"><div><h2 className="font-display text-2xl font-bold text-white">Active campaigns</h2><p className="mt-1 text-sm text-[#D4D4D8]">Participating brands and the reward pool currently available.</p></div><button type="button" onClick={() => onNavigate('shop')} className="min-h-[44px] px-4 rounded-xl border border-white/15 text-sm font-semibold text-white flex items-center gap-2">Marketplace <ArrowRight className="h-4 w-4" /></button></div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {campaigns.slice(0, 4).map((campaign) => (
              <article key={campaign.id} className={`${cardSurface} rounded-3xl p-5`}><div className="text-sm font-bold text-orange-300">{campaign.brand_name}</div><h3 className="mt-1 font-display text-xl font-bold text-white">{campaign.title}</h3><p className="mt-2 text-sm text-[#D4D4D8] line-clamp-2">{campaign.description}</p><div className="mt-4 flex items-center justify-between gap-3 border-t border-white/10 pt-4"><span className="text-sm text-[#D4D4D8]"><strong className="font-mono-num text-emerald-300">{campaign.pool_gbuzz_remaining.toLocaleString()}</strong> GBuzz left</span><button type="button" onClick={() => user ? onNavigate('scan') : onOpenAuth('login')} className="min-h-[44px] px-4 rounded-xl bg-orange-500 text-sm font-bold text-zinc-950">Scan receipt</button></div></article>
            ))}
          </div>
        </section>
      )}

      {data.marketplaceItems.length > 0 && (
        <section className="space-y-3"><div><h2 className="font-display text-2xl font-bold text-white">Marketplace drops</h2><p className="mt-1 text-sm text-[#D4D4D8]">Sealed-bid rewards ending soon.</p></div><div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">{data.marketplaceItems.slice(0, 3).map((item) => <article key={item.id} className={`${cardSurface} rounded-3xl p-5`}><div className="text-sm font-semibold text-emerald-300">Reserve {item.reserveGbuzz} GBuzz</div><h3 className="mt-2 font-display text-xl font-bold text-white">{item.title}</h3><p className="mt-2 text-sm text-[#D4D4D8] line-clamp-2">{item.description}</p><button type="button" onClick={() => onNavigate('shop')} className="mt-4 min-h-[44px] w-full rounded-xl bg-white text-sm font-bold text-zinc-950 flex items-center justify-center gap-2"><ShoppingBag class="h-4 w-4" />Place sealed bid</button></article>)}</div></section>
      )}

      <footer className="pt-5 border-t border-white/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-sm text-[#D4D4D8]"><div><strong className="font-display text-white">zoin</strong> · Zambia rewards, radio, and mobile money</div><div className="flex flex-wrap items-center gap-5"><button type="button" onClick={() => onNavigate('radio')} className="min-h-[44px] hover:text-white">Radio</button><button type="button" onClick={() => onNavigate('shop')} className="min-h-[44px] hover:text-white">Marketplace</button><button type="button" onClick={() => user ? onNavigate('scan') : onOpenAuth('login')} className="min-h-[44px] hover:text-white">Scan</button></div></footer>
    </div>
  );
};

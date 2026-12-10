import React, { useState } from 'react';
import { Clock, Flame, Lock, CheckCircle2, RotateCcw, Gavel, Share2 } from 'lucide-react';
import { BootstrapResponse, MarketplaceItem } from '../types';
import { formatKwacha } from '../i18n';
import { ProductMotifArt } from './ArtworkMotifs';
import { buildWhatsAppShareHref } from '../utils/zambiaPhone';

interface ShopTabProps {
  data: BootstrapResponse;
  token: string | null;
  lowData: boolean;
  onRefresh: () => void;
  onOpenAuth: (mode: 'login' | 'verify_phone') => void;
}

function formatTimeLeft(iso: string): string {
  const diff = new Date(iso).getTime() - Date.now();
  if (diff <= 0) return 'Closing soon';
  const hrs = Math.floor(diff / 3600_000);
  const mins = Math.floor((diff % 3600_000) / 60_000);
  return `${hrs}h ${mins}m left`;
}

export const ShopTab: React.FC<ShopTabProps> = ({ data, token, lowData, onRefresh, onOpenAuth }) => {
  const [subTab, setSubTab] = useState<'rounds' | 'my_bids'>('rounds');
  const [activeItem, setActiveItem] = useState<MarketplaceItem | null>(null);
  const [bidAmount, setBidAmount] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const gbuzzPerKwacha = Number(data.settings.gbuzz_per_kwacha || 10);
  const user = data.userData?.user || null;
  const totalCampGbuzz = (data.userData?.campaignBalances || []).reduce((s, b) => s + b.gbuzz_balance, 0);
  const totalAvailableGbuzz = (user?.main_gbuzz_balance || 0) + totalCampGbuzz;
  const cardSurface = lowData ? 'glass-card-lowdata' : 'glass-card';

  const openBidSheet = (item: MarketplaceItem) => {
    if (!user || !token) {
      onOpenAuth('login');
      return;
    }
    if (user.phone_verified !== 1) {
      onOpenAuth('verify_phone');
      return;
    }
    setError(null);
    const minNext = item.myBid ? item.myBid.amount_gbuzz + 5 : item.reserveGbuzz;
    setBidAmount(String(minNext));
    setActiveItem(item);
  };

  const handlePlaceBid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeItem || !token) return;
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/marketplace/bid', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          itemId: activeItem.id,
          amountGbuzz: Number(bidAmount),
        }),
      });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error || 'Bid failed');
      setActiveItem(null);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bid failed');
    } finally {
      setBusy(false);
    }
  };

  const myBids = data.userData?.myBids || [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-white">Sealed-bid marketplace</h1>
          <p className="text-xs text-[#B9AECB] mt-0.5">
            Place one sealed bid per item. Top N bids win at round close; losers refund automatically.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl ios-segmented w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setSubTab('rounds')}
            className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold ios-press ${
              subTab === 'rounds' ? 'bg-[#2A2A35] text-white shadow-sm' : 'text-white/60 hover:text-white'
            }`}
          >
            Live rounds ({data.marketplaceItems.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('my_bids')}
            className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold ios-press ${
              subTab === 'my_bids' ? 'bg-[#2A2A35] text-white shadow-sm' : 'text-white/60 hover:text-white'
            }`}
          >
            My bids ({myBids.length})
          </button>
        </div>
      </div>

      {subTab === 'rounds' ? (
        data.marketplaceItems.length === 0 ? (
          <div className={`${cardSurface} rounded-3xl p-8 text-center text-sm text-[#A1A1AA]`}>
            No open marketplace rounds right now. Check back shortly!
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {data.marketplaceItems.map((item) => (
              <div key={item.id} className={`${cardSurface} rounded-[26px] p-4 flex flex-col justify-between gap-4 group hover:border-white/20 transition-colors`}>
                <div className="space-y-3">
                  <ProductMotifArt motif={item.imageMotif} title={item.title} lowData={lowData} className="h-40 w-full" />

                  <div className="flex items-center justify-between text-xs text-[#B9AECB]">
                    <span>Round {item.roundNumber} · Qty {item.quantity}</span>
                    <span className="font-mono-num text-amber-300 flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" /> {formatTimeLeft(item.roundEndsAt)}
                    </span>
                  </div>

                  <div>
                    <h3 className="font-display text-lg font-bold text-white">{item.title}</h3>
                    <p className="mt-1 text-xs text-[#B9AECB] leading-relaxed">{item.description}</p>
                  </div>

                  <div className="space-y-1 pt-2 border-t border-white/10 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[#B9AECB]">Reserve price</span>
                      <span className="font-mono-num font-bold text-emerald-400">
                        {item.reserveGbuzz} GBuzz ({formatKwacha(item.reserveGbuzz, gbuzzPerKwacha)})
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[#B9AECB]">Demand</span>
                      <span className="font-semibold text-white flex items-center gap-1.5">
                        {item.isHighDemand && (
                          <span className="text-orange-400 flex items-center gap-0.5">
                            <Flame className="h-3.5 w-3.5" /> High demand
                          </span>
                        )}
                        <span className="font-mono-num">{item.bidderCount} sealed bids</span>
                      </span>
                    </div>
                    {item.lastWinMinGbuzz !== null && item.lastWinMaxGbuzz !== null && (
                      <div className="flex items-center justify-between">
                        <span className="text-[#B9AECB]">Last round winning range</span>
                        <span className="font-mono-num text-white/80">
                          {item.lastWinMinGbuzz}–{item.lastWinMaxGbuzz} GBuzz
                        </span>
                      </div>
                    )}
                    {item.myBid && (
                      <div className="flex items-center justify-between text-emerald-300 font-semibold pt-1">
                        <span>Your sealed bid</span>
                        <span className="font-mono-num">{item.myBid.amount_gbuzz} GBuzz</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openBidSheet(item)}
                    className="flex-1 min-h-[46px] rounded-2xl bg-gradient-to-r from-orange-500 to-emerald-500 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 hover:opacity-95"
                  >
                    <Gavel className="h-4 w-4" />
                    <span>{item.myBid ? 'Raise sealed bid' : 'Place sealed bid'}</span>
                  </button>
                  <a
                    href={buildWhatsAppShareHref(
                      `Sealed-bid drop on zoin: ${item.title} (${item.brandName}) starting at ${item.reserveGbuzz} GBuzz (${formatKwacha(item.reserveGbuzz, gbuzzPerKwacha)}). Join now!`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Share drop on WhatsApp"
                    aria-label={`Share ${item.title} on WhatsApp`}
                    className="min-h-[46px] min-w-[46px] rounded-2xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 flex items-center justify-center hover:bg-emerald-500/25"
                  >
                    <Share2 className="h-4 w-4" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        )
      ) : (
        <div className="space-y-3">
          {!user ? (
            <div className={`${cardSurface} rounded-3xl p-6 text-center space-y-3`}>
              <p className="text-sm text-[#B9AECB]">Sign in to track your active, won, and refunded sealed bids.</p>
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="min-h-[44px] px-5 rounded-xl bg-emerald-500 text-slate-950 text-sm font-bold"
              >
                Sign in
              </button>
            </div>
          ) : myBids.length === 0 ? (
            <div className={`${cardSurface} rounded-3xl p-6 text-center text-sm text-[#B9AECB]`}>
              You have not placed any sealed bids yet.
            </div>
          ) : (
            myBids.map((b) => (
              <div key={b.id} className={`${cardSurface} rounded-2xl p-4 space-y-2`}>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs text-[#B9AECB]">Round {b.round_number}</div>
                    <div className="font-display text-base font-bold text-white">{b.item_title}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono-num text-sm font-bold text-emerald-400">
                      {b.amount_gbuzz} GBuzz ({formatKwacha(b.amount_gbuzz, gbuzzPerKwacha)})
                    </div>
                    <div className="text-xs font-semibold flex items-center justify-end gap-1 mt-0.5">
                      {b.status === 'won' ? (
                        <span className="text-emerald-400 flex items-center gap-1"><CheckCircle2 className="h-3.5 w-3.5" /> Won</span>
                      ) : b.status === 'lost_refunded' ? (
                        <span className="text-amber-300 flex items-center gap-1"><RotateCcw className="h-3.5 w-3.5" /> Refunded</span>
                      ) : (
                        <span className="text-white/80 flex items-center gap-1"><Lock className="h-3.5 w-3.5" /> Active in escrow</span>
                      )}
                    </div>
                  </div>
                </div>
                {b.status === 'won' && (
                  <div className="rounded-xl bg-emerald-500/10 border border-emerald-400/25 p-3 text-xs text-emerald-100 space-y-1">
                    <div className="font-mono-num font-bold">Collection code: {b.collection_code}</div>
                    <div>{b.collection_instructions}</div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* Full-Screen Sealed Bid Overlay */}
      {activeItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={activeItem.myBid ? 'Raise sealed bid' : 'Place sealed bid'}
          className="fixed inset-0 z-[75] bg-[#0B0A12]/97 backdrop-blur-2xl flex flex-col justify-between overflow-y-auto text-white"
        >
          <div className="w-full max-w-3xl mx-auto px-5 pt-5 pb-3 flex items-center justify-between gap-3 border-b border-white/10 shrink-0">
            <h3 className="font-display text-xl font-extrabold text-white">
              {activeItem.myBid ? 'Raise sealed bid' : 'Place sealed bid'}
            </h3>
            <button
              type="button"
              onClick={() => setActiveItem(null)}
              className="min-h-[44px] px-3.5 rounded-2xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white ios-press"
            >
              Close
            </button>
          </div>
          <div className="flex-1 w-full max-w-md mx-auto px-5 py-6 flex flex-col justify-center">
          <form
            onSubmit={handlePlaceBid}
            className="w-full rounded-[28px] bg-[#16161E]/95 border border-white/15 p-5 sm:p-6 space-y-4 shadow-2xl"
          >

            <div className="text-xs text-[#B9AECB] space-y-1">
              <div className="font-semibold text-white text-sm">{activeItem.title}</div>
              <div>
                Minimum {activeItem.myBid ? `raise above ${activeItem.myBid.amount_gbuzz}` : `reserve ${activeItem.reserveGbuzz}`} GBuzz.
                Available balance: <span className="font-mono-num text-emerald-400 font-bold">{totalAvailableGbuzz} GBuzz</span>
              </div>
              <div className="text-white/60">
                Escrow spends Campaign GBuzz first, then Main wallet. Ties break by earliest bid.
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-rose-400/30 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
                {error}
              </div>
            )}

            <div>
              <label className="block text-xs text-white/70 mb-1">Your sealed bid (GBuzz)</label>
              <input
                type="number"
                required
                min={activeItem.myBid ? activeItem.myBid.amount_gbuzz + 1 : activeItem.reserveGbuzz}
                value={bidAmount}
                onChange={(e) => setBidAmount(e.target.value)}
                className="w-full min-h-[48px] rounded-xl bg-white/5 border border-white/15 px-3.5 text-lg font-mono-num font-bold text-white"
              />
              <div className="mt-1 font-mono-num text-xs text-emerald-300">
                Equivalent: {formatKwacha(Number(bidAmount || 0), gbuzzPerKwacha)}
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[48px] rounded-2xl bg-gradient-to-r from-orange-500 to-emerald-500 text-slate-950 font-bold text-sm"
            >
              {busy ? 'Locking in escrow...' : 'Confirm sealed bid'}
            </button>
          </form>
          </div>
          <div className="w-full max-w-3xl mx-auto px-5 pb-6 shrink-0" />
        </div>
      )}
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import { Building2, Plus, CreditCard, Download, BarChart3, Trash2, CheckCircle2, Radio } from 'lucide-react';
import { AdBookingRecord, CampaignBundlePackage, StandardSpotRateTier, UserProfile } from '../types';
import { formatKwacha } from '../i18n';

interface BrandPortalProps {
  token: string | null;
  user: UserProfile | null;
  settings: Record<string, string>;
  onOpenAuth: (mode: 'login' | 'register') => void;
  onRefreshGlobal: () => void;
}

interface BrandCampaign {
  id: number;
  title: string;
  brand_name: string;
  description: string;
  status: string;
  budget_kwacha: number;
  management_fee_pct: number;
  management_fee_kwacha: number;
  reward_pool_kwacha: number;
  pool_gbuzz_total: number;
  pool_gbuzz_used: number;
  pool_gbuzz_remaining: number;
  juzzup_purchased: number;
  juzzup_issued: number;
  payment_ref: string | null;
  verifiedByStore: Array<{ store: string; day: string; receipts: number; units: number; spend_kwacha: number }>;
  underReviewCount: number;
  listeningMinutes: number;
  marketplaceResults: Array<{ id: number; title: string; round_number: number; last_win_min_gbuzz: number | null; last_win_max_gbuzz: number | null; items_won: number }>;
  products: Array<{ productName: string; aliases: string[] }>;
}

export const BrandPortal: React.FC<BrandPortalProps> = ({
  token,
  user,
  settings,
  onOpenAuth,
  onRefreshGlobal,
}) => {
  const [campaigns, setCampaigns] = useState<BrandCampaign[]>([]);
  const [showBuilder, setShowBuilder] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [budgetKwacha, setBudgetKwacha] = useState('1000');
  const [juzzupPurchased, setJuzzupPurchased] = useState('250');
  const [startsAt, setStartsAt] = useState(new Date().toISOString().slice(0, 10));
  const [endsAt, setEndsAt] = useState(new Date(Date.now() + 21 * 86400_000).toISOString().slice(0, 10));
  const [products, setProducts] = useState<Array<{ productName: string; aliases: string }>>([
    { productName: '', aliases: '' },
  ]);
  const [sponsorSlideTitle, setSponsorSlideTitle] = useState('');
  const [sponsorSlideBody, setSponsorSlideBody] = useState('');
  const [sponsorAudioCopy, setSponsorAudioCopy] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [adBookings, setAdBookings] = useState<AdBookingRecord[]>([]);
  const [ratePackages, setRatePackages] = useState<CampaignBundlePackage[]>([]);
  const [rateTiers, setRateTiers] = useState<StandardSpotRateTier[]>([]);
  const [selectedPkgCode, setSelectedPkgCode] = useState('sme_starter_boost');
  const [bookCtaType, setBookCtaType] = useState<'USSD' | 'WHATSAPP' | 'MOMO_PAY'>('USSD');
  const [bookCtaValue, setBookCtaValue] = useState('*115#');
  const [bookingAd, setBookingAd] = useState(false);

  const feePct = Number(settings.management_fee_pct || 20);
  const gbuzzPerKwacha = Number(settings.gbuzz_per_kwacha || 10);

  const loadDashboard = async () => {
    if (!token || !user || (user.role !== 'brand' && user.role !== 'admin')) return;
    try {
      setError(null);
      const res = await fetch('/api/brand/dashboard', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || 'Could not load Brand Portal dashboard');
      }
      const d = await res.json();
      setCampaigns(d.campaigns || []);
      setAdBookings(d.adBookings || []);
      setRatePackages(d.rateCard?.packages || []);
      setRateTiers(d.rateCard?.standardRates || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Network error loading brand dashboard');
    }
  };

  useEffect(() => {
    void loadDashboard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, user?.id, user?.role]);

  if (!user || (user.role !== 'brand' && user.role !== 'admin')) {
    return (
      <div className="glass-card rounded-3xl p-8 text-center space-y-4 max-w-lg mx-auto">
        <Building2 className="h-10 w-10 text-emerald-400 mx-auto" />
        <h1 className="font-display text-2xl font-bold text-white">zoin Brand Portal</h1>
        <p className="text-sm text-[#B9AECB]">
          Launch purchase-verified campaigns, track real store-level sales in Zambia, and fund GBuzz & marketplace pools.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={() => onOpenAuth('register')}
            className="min-h-[46px] px-5 rounded-xl bg-emerald-500 text-slate-950 font-bold text-sm"
          >
            Brand sign-up
          </button>
          <button
            type="button"
            onClick={() => onOpenAuth('login')}
            className="min-h-[46px] px-5 rounded-xl border border-white/15 bg-white/5 text-white font-semibold text-sm"
          >
            Sign in (or Demo Brand)
          </button>
        </div>
      </div>
    );
  }

  const numBudget = Math.max(0, Number(budgetKwacha || 0));
  const estFee = (numBudget * feePct) / 100;
  const estPool = numBudget - estFee;
  const estGbuzz = Math.floor(estPool * gbuzzPerKwacha);

  const handleCreateCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setError(null);
    setBusy(true);
    try {
      const cleanProducts = products
        .filter((p) => p.productName.trim())
        .map((p) => ({
          productName: p.productName.trim(),
          aliases: p.aliases
            .split(',')
            .map((a) => a.trim())
            .filter(Boolean),
        }));
      const res = await fetch('/api/brand/campaigns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          title,
          description,
          budgetKwacha: Number(budgetKwacha),
          juzzupPurchased: Number(juzzupPurchased),
          startsAt: new Date(startsAt).toISOString(),
          endsAt: new Date(endsAt).toISOString(),
          products: cleanProducts,
          sponsorSlideTitle,
          sponsorSlideBody,
          sponsorAudioCopy,
        }),
      });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error || 'Could not create campaign');
      setShowBuilder(false);
      setTitle('');
      setDescription('');
      setStatusMsg('Campaign draft created. Complete Lovable Payments checkout to submit for Admin approval.');
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Creation failed');
    } finally {
      setBusy(false);
    }
  };

  const handlePayCampaign = async (campaignId: number) => {
    if (!token) return;
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/brand/campaigns/${campaignId}/pay`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error || 'Payment failed');
      setStatusMsg(`Paid via Lovable Payments (${out.paymentRef}). Pending admin approval to go live.`);
      await loadDashboard();
      onRefreshGlobal();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment failed');
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsv = async (campaignId: number) => {
    if (!token) return;
    const res = await fetch(`/api/brand/campaigns/${campaignId}/export.csv`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `zoin-campaign-${campaignId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-white">
            {user.company_name || user.display_name} · Brand Portal
          </h1>
          <p className="text-xs text-[#B9AECB]">
            Verified retail unit analytics, reward pool accounting ({feePct}% fee / {100 - feePct}% pool), and CSV exports.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowBuilder(!showBuilder)}
          className="min-h-[46px] px-4 rounded-xl bg-gradient-to-r from-orange-500 to-emerald-500 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          <span>{showBuilder ? 'Close builder' : 'New campaign'}</span>
        </button>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-400/30 bg-rose-500/15 p-3.5 text-xs text-rose-200">{error}</div>
      )}
      {statusMsg && (
        <div className="rounded-2xl border border-emerald-400/30 bg-emerald-500/15 p-3.5 text-xs text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {showBuilder && (
        <form onSubmit={handleCreateCampaign} className="glass-card rounded-3xl p-5 sm:p-6 space-y-4">
          <h2 className="font-display text-lg font-bold text-white">Campaign builder</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-white/70 mb-1">Campaign title</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Zambeef Festive Pack"
                className="w-full min-h-[44px] rounded-xl bg-white/5 border border-white/15 px-3 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-white/70 mb-1">Juzzup quantity to purchase</label>
              <input
                type="number"
                required
                min={10}
                value={juzzupPurchased}
                onChange={(e) => setJuzzupPurchased(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-white/5 border border-white/15 px-3 text-sm font-mono-num text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-white/70 mb-1">Description</label>
            <textarea
              required
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Tell shoppers which products qualify and how to earn."
              className="w-full rounded-xl bg-white/5 border border-white/15 p-3 text-sm text-white"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs text-white/70 mb-1">Budget (Kwacha / ZMW)</label>
              <input
                type="number"
                required
                min={50}
                value={budgetKwacha}
                onChange={(e) => setBudgetKwacha(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-white/5 border border-white/15 px-3 text-sm font-mono-num text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-white/70 mb-1">Start date</label>
              <input
                type="date"
                required
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-white/5 border border-white/15 px-3 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-white/70 mb-1">End date</label>
              <input
                type="date"
                required
                value={endsAt}
                onChange={(e) => setEndsAt(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-white/5 border border-white/15 px-3 text-sm text-white"
              />
            </div>
          </div>

          <div className="rounded-2xl bg-white/5 border border-white/10 p-3.5 text-xs flex flex-wrap gap-4 font-mono-num">
            <span>Management fee ({feePct}%): <strong className="text-white">K{estFee.toFixed(2)}</strong></span>
            <span>Reward pool ({100 - feePct}%): <strong className="text-emerald-400">K{estPool.toFixed(2)} ({estGbuzz.toLocaleString()} GBuzz)</strong></span>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white">Products to track & receipt aliases</span>
              <button
                type="button"
                onClick={() => setProducts((p) => [...p, { productName: '', aliases: '' }])}
                className="text-xs text-emerald-400 font-semibold"
              >
                + Add product
              </button>
            </div>
            {products.map((prod, idx) => (
              <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  type="text"
                  required
                  value={prod.productName}
                  onChange={(e) =>
                    setProducts((prev) => prev.map((r, i) => (i === idx ? { ...r, productName: e.target.value } : r)))
                  }
                  placeholder="Product name (e.g. Boom 2kg)"
                  className="sm:col-span-5 min-h-[42px] rounded-xl bg-white/5 border border-white/15 px-3 text-xs text-white"
                />
                <input
                  type="text"
                  value={prod.aliases}
                  onChange={(e) =>
                    setProducts((prev) => prev.map((r, i) => (i === idx ? { ...r, aliases: e.target.value } : r)))
                  }
                  placeholder="Till aliases comma-separated (BOOM 2KG, BOOM FORCE)"
                  className="sm:col-span-6 min-h-[42px] rounded-xl bg-white/5 border border-white/15 px-3 text-xs text-white"
                />
                {products.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setProducts((prev) => prev.filter((_, i) => i !== idx))}
                    className="sm:col-span-1 min-h-[42px] rounded-xl bg-white/5 text-rose-300 flex items-center justify-center"
                    aria-label="Remove product"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-white/10">
            <input
              type="text"
              value={sponsorSlideTitle}
              onChange={(e) => setSponsorSlideTitle(e.target.value)}
              placeholder="Optional radio slide headline"
              className="min-h-[42px] rounded-xl bg-white/5 border border-white/15 px-3 text-xs text-white"
            />
            <input
              type="text"
              value={sponsorSlideBody}
              onChange={(e) => setSponsorSlideBody(e.target.value)}
              placeholder="Optional slide subcopy"
              className="min-h-[42px] rounded-xl bg-white/5 border border-white/15 px-3 text-xs text-white"
            />
            <input
              type="text"
              value={sponsorAudioCopy}
              onChange={(e) => setSponsorAudioCopy(e.target.value)}
              placeholder="Optional DJ Mwape radio ad copy"
              className="min-h-[42px] rounded-xl bg-white/5 border border-white/15 px-3 text-xs text-white"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="min-h-[48px] px-6 rounded-xl bg-emerald-500 text-slate-950 font-bold text-sm"
          >
            Save campaign draft
          </button>
        </form>
      )}

      {/* Campaign Analytics List */}
      <div className="space-y-4">
        {campaigns.map((c) => (
          <div key={c.id} className="glass-card rounded-3xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-xs text-[#B9AECB]">
                  {c.brand_name} · Status: <span className="font-semibold text-white uppercase">{c.status.replace(/_/g, ' ')}</span>
                  {c.payment_ref && <span className="font-mono-num ml-2">Ref: {c.payment_ref}</span>}
                </div>
                <h3 className="font-display text-xl font-bold text-white mt-0.5">{c.title}</h3>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {c.status === 'draft' && (
                  <button
                    type="button"
                    onClick={() => handlePayCampaign(c.id)}
                    disabled={busy}
                    className="min-h-[42px] px-4 rounded-xl bg-orange-500 text-slate-950 font-bold text-xs flex items-center gap-1.5"
                  >
                    <CreditCard className="h-4 w-4" />
                    Pay K{c.budget_kwacha.toFixed(2)} (Lovable Payments)
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleExportCsv(c.id)}
                  className="min-h-[42px] px-4 rounded-xl border border-white/15 bg-white/5 text-xs font-semibold text-white flex items-center gap-1.5 hover:bg-white/10"
                >
                  <Download className="h-4 w-4" /> Export CSV
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs bg-white/5 rounded-2xl p-3.5">
              <div>
                <div className="text-white/55">Pool remaining</div>
                <div className="font-mono-num font-bold text-emerald-400 text-sm">
                  {c.pool_gbuzz_remaining.toLocaleString()} GBuzz
                </div>
                <div className="font-mono-num text-[11px] text-white/60">
                  {formatKwacha(c.pool_gbuzz_remaining, gbuzzPerKwacha)} of K{c.reward_pool_kwacha.toFixed(0)}
                </div>
              </div>
              <div>
                <div className="text-white/55">Juzzup issued</div>
                <div className="font-mono-num font-bold text-orange-400 text-sm">
                  {c.juzzup_issued} / {c.juzzup_purchased}
                </div>
              </div>
              <div>
                <div className="text-white/55">Verified receipts</div>
                <div className="font-mono-num font-bold text-white text-sm">
                  {c.verifiedByStore.reduce((s, r) => s + r.receipts, 0)}
                </div>
              </div>
              <div>
                <div className="text-white/55">Under review (separate)</div>
                <div className="font-mono-num font-bold text-amber-300 text-sm">{c.underReviewCount}</div>
              </div>
              <div>
                <div className="text-white/55">Radio listening</div>
                <div className="font-mono-num font-bold text-white text-sm">{c.listeningMinutes} min</div>
              </div>
            </div>

            {c.verifiedByStore.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-semibold text-white/80 flex items-center gap-1.5">
                  <BarChart3 className="h-3.5 w-3.5 text-emerald-400" />
                  Verified units & spend by store and date
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-white/10 text-white/55">
                        <th className="py-1.5 pr-3">Store</th>
                        <th className="py-1.5 pr-3">Date</th>
                        <th className="py-1.5 pr-3">Verified units</th>
                        <th className="py-1.5">Verified spend</th>
                      </tr>
                    </thead>
                    <tbody>
                      {c.verifiedByStore.map((row, idx) => (
                        <tr key={idx} className="border-b border-white/5">
                          <td className="py-1.5 pr-3 text-white">{row.store}</td>
                          <td className="py-1.5 pr-3 font-mono-num text-white/75">{row.day}</td>
                          <td className="py-1.5 pr-3 font-mono-num text-orange-300">{row.units}</td>
                          <td className="py-1.5 font-mono-num text-emerald-400">K{Number(row.spend_kwacha).toFixed(2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {c.marketplaceResults.length > 0 && (
              <div className="text-xs text-[#B9AECB] pt-1">
                Marketplace goods:{' '}
                {c.marketplaceResults
                  .map(
                    (m) =>
                      `${m.title} (${m.items_won} won${
                        m.last_win_min_gbuzz ? `, winning range ${m.last_win_min_gbuzz}–${m.last_win_max_gbuzz} GBuzz` : ''
                      })`
                  )
                  .join(' · ')}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Zoi 10-Channel Radio Commercial Rate Card & DAI Booking */}
      <div className="glass-card rounded-3xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Radio className="h-4 w-4 text-amber-400" />
              <span>Zoi Network Commercial Rate Card (ZMW) & DAI Ad Booking</span>
            </h2>
            <p className="text-xs text-[#B9AECB]">
              Book 15s/30s/60s AI voice spots, Paid Live Guest Spotlights, or Channel Naming Rights with clickable USSD & WhatsApp CTAs.
            </p>
          </div>
          <span className="text-xs font-mono-num text-emerald-300 font-semibold">
            {adBookings.length} Active Booking(s)
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {ratePackages.map((pkg) => (
              <div
                key={pkg.code}
                onClick={() => setSelectedPkgCode(pkg.code)}
                className={`rounded-2xl border p-3 text-xs space-y-1 cursor-pointer transition ${
                  selectedPkgCode === pkg.code
                    ? 'border-amber-400 bg-amber-400/10'
                    : 'border-white/10 bg-white/5 hover:border-white/25'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-white">{pkg.name}</span>
                  <span className="font-mono-num font-bold text-amber-300 shrink-0">
                    K{pkg.rateZmw.toLocaleString()}
                  </span>
                </div>
                <div className="text-[11px] text-[#B9AECB]">{pkg.deliverables}</div>
              </div>
            ))}
          </div>

          <div className="lg:col-span-5 rounded-2xl bg-black/30 border border-white/10 p-4 space-y-3 h-fit">
            <div className="text-xs font-bold text-white">Book Selected Commercial Package</div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <select
                value={bookCtaType}
                onChange={(e) => setBookCtaType(e.target.value as 'USSD' | 'WHATSAPP' | 'MOMO_PAY')}
                className="min-h-[38px] rounded-xl bg-[#120924] border border-white/15 px-2.5 text-white"
              >
                <option value="USSD">USSD Shortcode</option>
                <option value="WHATSAPP">WhatsApp Click</option>
                <option value="MOMO_PAY">Mobile Money Pay</option>
              </select>
              <input
                type="text"
                value={bookCtaValue}
                onChange={(e) => setBookCtaValue(e.target.value)}
                placeholder="*115# or wa.me link"
                className="min-h-[38px] rounded-xl bg-white/5 border border-white/15 px-2.5 text-white"
              />
            </div>
            <button
              type="button"
              disabled={bookingAd || !token}
              onClick={async () => {
                if (!token) return;
                setBookingAd(true);
                setError(null);
                try {
                  const res = await fetch('/api/brand/ad-bookings', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                    body: JSON.stringify({
                      packageCode: selectedPkgCode,
                      ctaType: bookCtaType,
                      ctaValue: bookCtaValue,
                    }),
                  });
                  const out = await res.json();
                  if (!res.ok) throw new Error(out.error || 'Booking failed');
                  setStatusMsg(`Commercial booking activated (Ref ${out.paymentRef} · K${Number(out.priceZmw).toLocaleString()} ZMW).`);
                  await loadDashboard();
                  onRefreshGlobal();
                } catch (e) {
                  setError(e instanceof Error ? e.message : 'Booking failed');
                } finally {
                  setBookingAd(false);
                }
              }}
              className="w-full min-h-[42px] rounded-xl bg-gradient-to-r from-orange-500 to-amber-400 text-slate-950 font-bold text-xs disabled:opacity-50"
            >
              {bookingAd ? 'Activating DAI Campaign...' : 'Book DAI Radio Campaign'}
            </button>

            {rateTiers.length > 0 && (
              <div className="text-[11px] text-white/60 pt-1 border-t border-white/10">
                Single 30s spots start at K{rateTiers[0].spot30Zmw} (Off-Peak) up to K{rateTiers[rateTiers.length - 1].spot30Zmw} (Evening Drive).
              </div>
            )}

            {adBookings.length > 0 && (
              <div className="space-y-1.5 pt-1 border-t border-white/10 max-h-[160px] overflow-y-auto">
                {adBookings.map((ab) => (
                  <div key={ab.id} className="text-[11px] flex items-center justify-between gap-2 text-white/80">
                    <span className="truncate">
                      {ab.package_code || 'Spot'} · {ab.spot_count} spots
                    </span>
                    <span className="font-mono-num text-emerald-300 shrink-0">
                      K{Number(ab.price_zmw).toLocaleString()} ({ab.status})
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

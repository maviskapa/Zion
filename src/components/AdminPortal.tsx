import React, { useEffect, useState } from 'react';
import {
  Shield,
  Check,
  X,
  Bot,
  Radio,
  Settings,
  FileSearch,
  DollarSign,
  PackagePlus,
  AlertOctagon,
  Layers,
  Sliders,
  Tv,
} from 'lucide-react';
import {
  AdBookingRecord,
  BrandAccountSummary,
  BrandLiveStream,
  CatClockSnapshot,
  HourlyBroadcastScriptBlock,
  LiveGuestBooking,
  LiveMusicScheduleState,
  LiveStreamSettings,
  RadioRateCard,
  SixtyMinClockSegment,
  StudioEpisodeItem,
  UserProfile,
  VerifiedFactBullet,
} from '../types';
import { BroadcastControlPanel } from './BroadcastControlPanel';
import { AdminLiveStreamsPanel } from './AdminLiveStreamsPanel';
import { StudioSuitePanel } from './StudioSuitePanel';
import {
  AdminAdvertItem,
  AdminChannelItem,
  AdminTrackItem,
  RadioAdminWorkspace,
} from './RadioAdminWorkspace';

interface AdminPortalProps {
  token: string | null;
  user: UserProfile | null;
  onOpenAuth: (mode: 'admin') => void;
  onRefreshGlobal: () => void;
}

interface AdminOverview {
  liability: {
    totalBackedPoolKwacha: number;
    paidCashoutsKwacha: number;
    pendingCashoutsKwacha: number;
    availableLiabilityKwacha: number;
  };
  campaigns: Array<Record<string, unknown>>;
  receiptQueue: Array<{
    id: number;
    shopper_name: string;
    shopper_phone: string;
    merchant_name: string | null;
    receipt_date: string | null;
    receipt_time?: string | null;
    cashier_name?: string | null;
    receipt_number: string | null;
    total_kwacha: number | null;
    extracted_json: string;
    matched_campaign_id: number | null;
    matched_units: number;
    status?: string;
    review_reason: string | null;
    is_torn_or_damaged?: number;
    is_receipt_number_incomplete?: number;
    security_flag_reason?: string | null;
    matched_similar_receipt_id?: number | null;
    created_at: string;
  }>;
  cashoutQueue: Array<{
    id: number;
    shopper_name: string;
    provider: string;
    phone: string;
    gbuzz_amount: number;
    kwacha_amount: number;
    status: string;
    payout_ref: string | null;
    created_at: string;
  }>;
  settings: Array<{ key: string; value: string; description: string }>;
  auditLogs: Array<{ id: number; actor_role: string; action: string; target_type: string; target_id: string; details_json: string; created_at: string }>;
  fraudFlags: Array<{ id: number; display_name: string; phone: string | null; reason: string; severity: string; created_at: string }>;
  marketplaceItems: Array<{ id: number; title: string; quantity: number; round_number: number; status: string; round_ends_at: string }>;
  adverts?: AdminAdvertItem[];
  tracks?: AdminTrackItem[];
  unlinkedAudioCount?: number;
  radioPresenters?: Array<{ name: string; voice: string; tagline: string }>;
  catClock?: CatClockSnapshot;
  broadcast24h?: {
    packDate: string;
    currentCatHour: number;
    shortHourStr: string;
    catHourOverride: number | null;
    verbatimMode: boolean;
    currentHourBlock: HourlyBroadcastScriptBlock;
    sixtyMinClock: SixtyMinClockSegment[];
    verifiedFacts: VerifiedFactBullet[];
    hours: HourlyBroadcastScriptBlock[];
  };
  rateCard?: RadioRateCard;
  guestBookings?: LiveGuestBooking[];
  adBookings?: AdBookingRecord[];
  studioEpisodes?: StudioEpisodeItem[];
  channels?: AdminChannelItem[];
  musicSchedule?: LiveMusicScheduleState;
  liveStreams?: BrandLiveStream[];
  brandAccounts?: BrandAccountSummary[];
  liveStreamSettings?: LiveStreamSettings;
  radioModeration: {
    shoutouts: Array<{ id: number; display_name: string; message: string; status: string }>;
    playlists: Array<{ id: number; display_name: string; title: string; radio_status: string; cover_image_url?: string | null }>;
    comments: Array<{ id: number; display_name: string; body: string; is_hidden: number }>;
  };
}

export const AdminPortal: React.FC<AdminPortalProps> = ({ token, user, onOpenAuth, onRefreshGlobal }) => {
  const [tab, setTabState] = useState<'campaigns' | 'receipts' | 'cashouts' | 'radio' | 'live_streams' | 'broadcast' | 'studio' | 'settings' | 'ai' | 'landing'>(() => {
    try {
      const saved = window.sessionStorage.getItem('zoin_admin_tab');
      if (saved === 'campaigns' || saved === 'receipts' || saved === 'cashouts' || saved === 'radio' || saved === 'live_streams' || saved === 'broadcast' || saved === 'studio' || saved === 'settings' || saved === 'ai' || saved === 'landing') {
        return saved;
      }
    } catch {}
    return 'campaigns';
  });
  const setTab = (nextTab: 'campaigns' | 'receipts' | 'cashouts' | 'radio' | 'live_streams' | 'broadcast' | 'studio' | 'settings' | 'ai' | 'landing') => {
    setTabState(nextTab);
    try {
      window.sessionStorage.setItem('zoin_admin_tab', nextTab);
    } catch {}
  };
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [receiptImages, setReceiptImages] = useState<Record<number, string>>({});
  const [invCampId, setInvCampId] = useState('');
  const [invTitle, setInvTitle] = useState('');
  const [invQty, setInvQty] = useState('2');
  const [invReserve, setInvReserve] = useState('45');
  const [invCost, setInvCost] = useState('1500');

  const [aiMessage, setAiMessage] = useState('');
  const [aiHistory, setAiHistory] = useState<Array<{ role: 'admin' | 'ai'; text: string; actions?: Array<{ name: string; result: unknown }> }>>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadOverview = async () => {
    if (!token || user?.role !== 'admin') return;
    try {
      setErr(null);
      const res = await fetch('/api/admin/overview', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || 'Could not load admin console data');
      }
      const d = (await res.json()) as AdminOverview;
      setOverview(d);
      if (!invCampId && d.campaigns.length) {
        const active = d.campaigns.find((c) => c.status === 'active') || d.campaigns[0];
        if (active) setInvCampId(String(active.id));
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Network error loading admin data');
    }
  };

  useEffect(() => {
    if (!token || user?.role !== 'admin') {
      setOverview(null);
      setErr(null);
      return;
    }
    void loadOverview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, user?.role]);

  if (!user || user.role !== 'admin') {
    return (
      <div className="glass-card rounded-3xl p-8 text-center space-y-4 max-w-md mx-auto">
        <Shield className="h-10 w-10 text-amber-400 mx-auto" />
        <h1 className="font-display text-2xl font-bold text-white">zoin Admin Console</h1>
        <p className="text-sm text-[#B9AECB]">
          Sign in or claim first-run Admin access to approve campaigns, review receipts, process payouts, and run AI operations.
        </p>
        <button
          type="button"
          onClick={() => onOpenAuth('admin')}
          className="min-h-[46px] px-6 rounded-xl bg-amber-400 text-slate-950 font-bold text-sm"
        >
          Open Admin Sign-In
        </button>
      </div>
    );
  }

  const callAdmin = async (url: string, method = 'POST', body?: unknown, successText?: string) => {
    setErr(null);
    setMsg(null);
    setBusy(true);
    try {
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error || 'Action failed');
      if (successText) setMsg(successText);
      await loadOverview();
      onRefreshGlobal();
      return out;
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  };

  const loadReceiptImage = async (receiptId: number) => {
    if (!token) return;
    const res = await fetch(`/api/receipts/${receiptId}/image`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      const d = await res.json();
      setReceiptImages((prev) => ({ ...prev, [receiptId]: d.imageDataUrl }));
    }
  };

  const handleBuyInventory = async (e: React.FormEvent) => {
    e.preventDefault();
    await callAdmin(
      '/api/admin/inventory',
      'POST',
      {
        campaignId: Number(invCampId),
        title: invTitle,
        description: `Reward item funded by campaign #${invCampId}`,
        category: 'Goods',
        imageMotif: 'smartphone',
        quantity: Number(invQty),
        reserveGbuzz: Number(invReserve),
        costGbuzzFromPool: Number(invCost),
        collectionInstructions: 'Collect at zoin Lusaka Hub with SMS-verified ID',
      },
      'Inventory purchased against campaign reward pool and listed in Marketplace.'
    );
    setInvTitle('');
  };

  const handleAssistantSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiMessage.trim() || !token) return;
    const prompt = aiMessage.trim();
    setAiMessage('');
    setAiHistory((prev) => [...prev, { role: 'admin', text: prompt }]);
    setBusy(true);
    try {
      const res = await fetch('/api/admin/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ message: prompt }),
      });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error || 'Assistant failed');
      setAiHistory((prev) => [...prev, { role: 'ai', text: out.reply, actions: out.actionsExecuted }]);
      await loadOverview();
      onRefreshGlobal();
    } catch (e) {
      setAiHistory((prev) => [...prev, { role: 'ai', text: e instanceof Error ? e.message : 'Error' }]);
    } finally {
      setBusy(false);
    }
  };

  if (!overview) {
    return (
      <div className="glass-card rounded-3xl p-8 text-center space-y-3 text-sm text-[#B9AECB]">
        {err ? (
          <>
            <div className="text-rose-300 font-semibold">{err}</div>
            <button
              type="button"
              onClick={() => void loadOverview()}
              className="min-h-[40px] px-4 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs"
            >
              Retry
            </button>
          </>
        ) : (
          <div>Loading admin console...</div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Liability & KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="glass-card rounded-2xl p-4">
          <div className="text-xs text-[#B9AECB]">Backed pool total</div>
          <div className="font-mono-num text-xl font-bold text-white mt-0.5">
            K{overview.liability.totalBackedPoolKwacha.toFixed(2)}
          </div>
        </div>
        <div className="glass-card rounded-2xl p-4">
          <div className="text-xs text-[#B9AECB]">Available liability</div>
          <div className="font-mono-num text-xl font-bold text-emerald-400 mt-0.5">
            K{overview.liability.availableLiabilityKwacha.toFixed(2)}
          </div>
        </div>
        <div className="glass-card rounded-2xl p-4">
          <div className="text-xs text-[#B9AECB]">Pending receipts</div>
          <div className="font-mono-num text-xl font-bold text-orange-400 mt-0.5">
            {overview.receiptQueue.length}
          </div>
        </div>
        <div className="glass-card rounded-2xl p-4">
          <div className="text-xs text-[#B9AECB]">Pending cash-outs</div>
          <div className="font-mono-num text-xl font-bold text-amber-300 mt-0.5">
            {overview.cashoutQueue.filter((c) => c.status === 'pending').length}
          </div>
        </div>
      </div>

      {/* Admin Nav */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {[
          ['campaigns', 'Campaigns & Rounds', PackagePlus],
          ['receipts', `Receipts (${overview.receiptQueue.length})`, FileSearch],
          ['cashouts', 'Cash-outs', DollarSign],
          ['live_streams', `Live Video (${overview.liveStreams?.filter((s) => s.status === 'live').length || 0})`, Tv],
          ['landing', 'Landing Page', Shield],
          ['radio', 'Radio & Mod', Radio],
          ['broadcast', 'Broadcast Center', Layers],
          ['studio', 'Studio Suite', Sliders],
          ['settings', 'Settings & Audit', Settings],
          ['ai', 'AI Ops Assistant', Bot],
        ].map(([id, label, Icon]) => {
          const Comp = Icon as React.FC<{ className?: string }>;
          return (
            <button
              key={String(id)}
              type="button"
              onClick={() => setTab(id as typeof tab)}
              className={`min-h-[42px] px-3.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                tab === id ? 'border-amber-400 bg-amber-400/15 text-white' : 'border-white/10 bg-white/5 text-white/70'
              }`}
            >
              <Comp className="h-3.5 w-3.5" />
              <span>{String(label)}</span>
            </button>
          );
        })}
      </div>

      {err && <div className="rounded-2xl border border-rose-400/35 bg-rose-500/15 p-3 text-xs text-rose-200">{err}</div>}
      {msg && <div className="rounded-2xl border border-emerald-400/35 bg-emerald-500/15 p-3 text-xs text-emerald-200">{msg}</div>}

      {tab === 'campaigns' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 space-y-3">
            <div className="glass-card rounded-3xl p-5 space-y-3">
              <h2 className="font-display text-base font-bold text-white">Campaigns</h2>
              {overview.campaigns.map((c) => (
                <div key={String(c.id)} className="border-b border-white/10 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-semibold text-white text-sm">{String(c.title)}</div>
                    <div className="text-[#B9AECB]">
                      {String(c.brand_name)} · Status: <span className="text-white uppercase">{String(c.status)}</span> · Pool {Number(c.pool_gbuzz_issued) + Number(c.pool_gbuzz_inventory_spent)}/{Number(c.pool_gbuzz_total)} GBuzz
                    </div>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    {c.status === 'paid_pending_approval' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => callAdmin(`/api/admin/campaigns/${c.id}/approve`, 'POST', {}, 'Campaign approved and now live!')}
                        className="min-h-[38px] px-3 rounded-xl bg-emerald-500 text-slate-950 font-bold"
                      >
                        Approve live
                      </button>
                    )}
                    {c.status === 'active' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => callAdmin(`/api/admin/campaigns/${c.id}/settle`, 'POST', {}, 'Campaign settled; remaining GBuzz moved to Main wallets.')}
                        className="min-h-[38px] px-3 rounded-xl bg-white/10 text-white font-semibold hover:bg-white/20"
                      >
                        Settle campaign
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="glass-card rounded-3xl p-5 space-y-3">
              <h2 className="font-display text-base font-bold text-white">Marketplace rounds</h2>
              {overview.marketplaceItems.map((m) => (
                <div key={m.id} className="border-b border-white/10 pb-2.5 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-semibold text-white">{m.title}</div>
                    <div className="text-[#B9AECB]">Round {m.round_number} · Qty {m.quantity} · {m.status}</div>
                  </div>
                  {m.status === 'open' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => callAdmin(`/api/admin/marketplace/${m.id}/close-round`, 'POST', {}, 'Round settled & winners/refunds processed.')}
                      className="min-h-[38px] px-3 rounded-xl bg-orange-500 text-slate-950 font-bold shrink-0"
                    >
                      Settle round now
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <form onSubmit={handleBuyInventory} className="lg:col-span-5 glass-card rounded-3xl p-5 space-y-3 h-fit">
            <h2 className="font-display text-base font-bold text-white">Buy inventory against pool</h2>
            <p className="text-xs text-[#B9AECB]">Blocked automatically if cost exceeds campaign remaining reward pool.</p>
            <select
              value={invCampId}
              onChange={(e) => setInvCampId(e.target.value)}
              className="w-full min-h-[42px] rounded-xl bg-[#120924] border border-white/15 px-3 text-xs text-white"
            >
              {overview.campaigns.filter((c) => c.status === 'active').map((c) => (
                <option key={String(c.id)} value={String(c.id)}>
                  #{String(c.id)} {String(c.title)}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={invTitle}
              onChange={(e) => setInvTitle(e.target.value)}
              placeholder="Item title (e.g. Tecno Spark Smartphone)"
              className="w-full min-h-[42px] rounded-xl bg-white/5 border border-white/15 px-3 text-xs text-white"
            />
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[11px] text-white/60">Qty</label>
                <input type="number" min={1} value={invQty} onChange={(e) => setInvQty(e.target.value)} className="w-full min-h-[40px] rounded-xl bg-white/5 border border-white/15 px-2.5 text-xs font-mono-num text-white" />
              </div>
              <div>
                <label className="text-[11px] text-white/60">Reserve GBuzz</label>
                <input type="number" min={5} value={invReserve} onChange={(e) => setInvReserve(e.target.value)} className="w-full min-h-[40px] rounded-xl bg-white/5 border border-white/15 px-2.5 text-xs font-mono-num text-white" />
              </div>
              <div>
                <label className="text-[11px] text-white/60">Pool cost GBuzz</label>
                <input type="number" min={10} value={invCost} onChange={(e) => setInvCost(e.target.value)} className="w-full min-h-[40px] rounded-xl bg-white/5 border border-white/15 px-2.5 text-xs font-mono-num text-white" />
              </div>
            </div>
            <button type="submit" disabled={busy} className="w-full min-h-[44px] rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs">
              Purchase & list item
            </button>
          </form>
        </div>
      )}

      {tab === 'receipts' && (
        <div className="space-y-3">
          {overview.receiptQueue.length === 0 ? (
            <div className="glass-card rounded-3xl p-8 text-center text-sm text-[#B9AECB]">Receipt review queue is clear.</div>
          ) : (
            overview.receiptQueue.map((r) => {
              const isSecurityLocked =
                r.status === 'rejected' ||
                Boolean(r.matched_similar_receipt_id) ||
                r.is_receipt_number_incomplete === 1;
              return (
                <div
                  key={r.id}
                  className={`glass-card rounded-3xl p-5 space-y-3 ${
                    r.security_flag_reason ? 'border border-rose-400/35' : ''
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#B9AECB]">
                        <span>{r.shopper_name} · {r.shopper_phone}</span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                            r.status === 'rejected'
                              ? 'bg-rose-500/20 text-rose-200 border border-rose-400/35'
                              : 'bg-amber-500/20 text-amber-200 border border-amber-400/35'
                          }`}
                        >
                          {r.status === 'rejected' ? 'Flagged & Rejected' : 'Under Review'}
                        </span>
                        {r.is_torn_or_damaged === 1 && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-500/20 text-rose-200">
                            Torn / Damaged
                          </span>
                        )}
                        {r.is_receipt_number_incomplete === 1 && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-500/20 text-rose-200">
                            Incomplete Receipt #
                          </span>
                        )}
                      </div>
                      <div className="font-display text-base font-bold text-white">
                        {r.merchant_name || 'Unknown store'} · #{r.receipt_number || 'Missing'} · K{r.total_kwacha?.toFixed(2) || '0.00'}
                      </div>
                      <div className="text-[11px] font-mono-num text-white/65">
                        Date: {r.receipt_date || 'N/A'}
                        {r.receipt_time ? ` · Print time: ${r.receipt_time}` : ''}
                        {r.cashier_name ? ` · Cashier: ${r.cashier_name}` : ''}
                        {r.matched_similar_receipt_id ? ` · Matched DB Receipt #${r.matched_similar_receipt_id}` : ''}
                      </div>
                      {(r.security_flag_reason || r.review_reason) && (
                        <div className={`text-xs mt-1 ${r.security_flag_reason ? 'text-rose-300 font-medium' : 'text-amber-300'}`}>
                          {r.security_flag_reason || r.review_reason}
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => loadReceiptImage(r.id)}
                        className="min-h-[38px] px-3 rounded-xl bg-white/10 text-xs font-semibold text-white"
                      >
                        View private photo
                      </button>
                      {!isSecurityLocked && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            callAdmin(
                              `/api/admin/receipts/${r.id}/review`,
                              'POST',
                              {
                                decision: 'approved',
                                campaignId: r.matched_campaign_id || Number(overview.campaigns.find((c) => c.status === 'active')?.id || 1),
                                units: Math.max(1, r.matched_units),
                              },
                              `Receipt #${r.id} approved.`
                            )
                          }
                          className="min-h-[38px] px-3 rounded-xl bg-emerald-500 text-slate-950 text-xs font-bold flex items-center gap-1"
                        >
                          <Check className="h-3.5 w-3.5" /> Approve
                        </button>
                      )}
                      {r.status !== 'rejected' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => callAdmin(`/api/admin/receipts/${r.id}/review`, 'POST', { decision: 'rejected', reason: r.security_flag_reason || 'Unverified or tampered receipt' }, `Receipt #${r.id} rejected.`)}
                          className="min-h-[38px] px-3 rounded-xl bg-rose-500/20 border border-rose-400/40 text-rose-200 text-xs font-bold flex items-center gap-1"
                        >
                          <X className="h-3.5 w-3.5" /> Reject
                        </button>
                      )}
                    </div>
                  </div>
                  {receiptImages[r.id] && (
                    <img src={receiptImages[r.id]} alt={`Receipt ${r.id}`} className="max-h-60 rounded-2xl border border-white/10" />
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {tab === 'cashouts' && (
        <div className="glass-card rounded-3xl p-5 space-y-3">
          <h2 className="font-display text-base font-bold text-white">Mobile money cash-out queue</h2>
          {overview.cashoutQueue.length === 0 ? (
            <p className="text-xs text-[#B9AECB]">No cash-out requests yet.</p>
          ) : (
            overview.cashoutQueue.map((c) => (
              <div key={c.id} className="border-b border-white/10 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <div className="font-semibold text-white">
                    {c.shopper_name} · {c.provider} <span className="font-mono-num">{c.phone}</span>
                  </div>
                  <div className="font-mono-num text-emerald-400 font-bold">
                    {c.gbuzz_amount} GBuzz → K{c.kwacha_amount.toFixed(2)} · Status: <span className="uppercase text-white">{c.status}</span>
                  </div>
                </div>
                <div className="flex gap-2">
                  {c.status === 'pending' && (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => callAdmin(`/api/admin/cashouts/${c.id}/process`, 'POST', { action: 'approve' }, 'Cash-out approved.')}
                        className="min-h-[38px] px-3 rounded-xl bg-emerald-500 text-slate-950 font-bold"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => callAdmin(`/api/admin/cashouts/${c.id}/process`, 'POST', { action: 'reject' }, 'Rejected & refunded.')}
                        className="min-h-[38px] px-3 rounded-xl bg-rose-500/20 text-rose-200 font-bold"
                      >
                        Reject & refund
                      </button>
                    </>
                  )}
                  {(c.status === 'pending' || c.status === 'approved') && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => callAdmin(`/api/admin/cashouts/${c.id}/process`, 'POST', { action: 'mark_paid' }, 'Marked paid.')}
                      className="min-h-[38px] px-3 rounded-xl bg-amber-400 text-slate-950 font-bold"
                    >
                      Mark paid
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'radio' && token && (
        <RadioAdminWorkspace
          token={token}
          overview={overview}
          busy={busy}
          callAdmin={callAdmin}
          onReloadOverview={loadOverview}
          onRefreshGlobal={onRefreshGlobal}
          onReportMessage={setMsg}
          onReportError={setErr}
        />
      )}

      {tab === 'landing' && overview && (
        <div className="glass-card rounded-3xl p-6 space-y-6 text-white max-w-4xl mx-auto">
          <div>
            <h2 className="font-display text-xl font-extrabold">Landing Page Customizer & Full-Screen Visuals</h2>
            <p className="text-xs text-[#B9AECB] mt-1">
              Customize the full-screen hero image URLs and headlines displayed on the shopper discovery landing page.
            </p>
          </div>

          <div className="space-y-6">
            {[
              {
                keyPrefix: 'landing_scan',
                title: 'Scene 01: Scan Receipts',
                defaultHeadline: 'Turn everyday till slips into radio credit.',
              },
              {
                keyPrefix: 'landing_radio',
                title: 'Scene 02: Zoin Radio',
                defaultHeadline: 'Stream Zambian radio and earn every minute.',
              },
              {
                keyPrefix: 'landing_rewards',
                title: 'Scene 03: Win & Cash Out',
                defaultHeadline: 'Bid on real hardware or cash out to mobile money.',
              },
              {
                keyPrefix: 'landing_live',
                title: 'Scene 04: Brand Live TV',
                defaultHeadline: 'Watch live brand streams and earn instant GBuzz.',
              },
            ].map((scene) => {
              const headlineSetting = overview.settings.find((s) => s.key === `${scene.keyPrefix}_headline`);
              const urlSetting = overview.settings.find((s) => s.key === `${scene.keyPrefix}_hero_url`);
              return (
                <div key={scene.keyPrefix} className="rounded-2xl border border-white/10 bg-black/40 p-5 space-y-3">
                  <h3 className="font-display text-sm font-bold text-amber-300">{scene.title}</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs text-[#B9AECB] mb-1">Custom Headline</label>
                      <input
                        type="text"
                        defaultValue={headlineSetting?.value || scene.defaultHeadline}
                        onBlur={(e) => {
                          void callAdmin('/api/admin/settings', 'PUT', { key: `${scene.keyPrefix}_headline`, value: e.target.value }, `Updated ${scene.keyPrefix} headline`);
                        }}
                        className="w-full min-h-[42px] rounded-xl bg-white/5 border border-white/15 px-3 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-[#B9AECB] mb-1">Full-Screen Hero Image / WebP URL</label>
                      <input
                        type="url"
                        placeholder="https://... (Leave blank for default WebP)"
                        defaultValue={urlSetting?.value || ''}
                        onBlur={(e) => {
                          void callAdmin('/api/admin/settings', 'PUT', { key: `${scene.keyPrefix}_hero_url`, value: e.target.value }, `Updated ${scene.keyPrefix} hero URL`);
                        }}
                        className="w-full min-h-[42px] rounded-xl bg-white/5 border border-white/15 px-3 text-xs text-emerald-300 font-mono-num"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="pt-3 flex items-center justify-end">
            <button
              type="button"
              onClick={loadOverview}
              className="min-h-[44px] px-6 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold text-xs"
            >
              Reload Landing Configuration
            </button>
          </div>
        </div>
      )}

      {tab === 'settings' && overview && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-6 glass-card rounded-3xl p-5 space-y-3">
            <h2 className="font-display text-base font-bold text-white">Configurable platform settings</h2>
            <div className="space-y-2.5 max-h-[440px] overflow-y-auto pr-1">
              {overview.settings.map((s) => (
                <div key={s.key} className="border-b border-white/10 pb-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-mono-num font-semibold text-white">{s.key}</div>
                    <div className="text-[#B9AECB] text-[11px]">{s.description}</div>
                  </div>
                  <input
                    type="text"
                    defaultValue={s.value}
                    onBlur={(e) => {
                      if (e.target.value !== s.value) {
                        void callAdmin('/api/admin/settings', 'PUT', { key: s.key, value: e.target.value }, `Updated ${s.key}`);
                      }
                    }}
                    className="w-28 min-h-[38px] rounded-xl bg-white/5 border border-white/15 px-2.5 text-xs font-mono-num text-emerald-300 text-right shrink-0"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-6 space-y-4">
            {overview.fraudFlags.length > 0 && (
              <div className="glass-card rounded-3xl p-5 space-y-2">
                <h3 className="font-display text-base font-bold text-rose-300 flex items-center gap-1.5">
                  <AlertOctagon className="h-4 w-4" /> Fraud & cap flags
                </h3>
                {overview.fraudFlags.map((f) => (
                  <div key={f.id} className="text-xs border-b border-white/10 pb-2 flex items-start justify-between gap-2">
                    <div>
                      <span className="font-semibold text-white">{f.display_name}</span>: {f.reason}
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase shrink-0 ${
                        f.severity === 'high'
                          ? 'bg-rose-500/25 text-rose-200'
                          : 'bg-amber-500/20 text-amber-200'
                      }`}
                    >
                      {f.severity}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="glass-card rounded-3xl p-5 space-y-2">
              <h3 className="font-display text-base font-bold text-white">Audit log</h3>
              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {overview.auditLogs.map((a) => (
                  <div key={a.id} className="text-xs border-b border-white/10 pb-2">
                    <div className="flex justify-between text-white">
                      <span className="font-mono-num font-semibold">{a.action}</span>
                      <span className="text-white/50 font-mono-num">{a.created_at.slice(0, 16)}</span>
                    </div>
                    <div className="text-[11px] text-[#B9AECB]">
                      {a.actor_role} · {a.target_type} #{a.target_id}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'ai' && (
        <div className="glass-card rounded-3xl p-5 space-y-4 max-w-3xl">
          <div>
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <Bot className="h-5 w-5 text-emerald-400" /> Admin AI Operations Assistant
            </h2>
            <p className="text-xs text-[#B9AECB]">
              Searches online FIRST for related album cover image URLs and pastes them onto tracks/playlists (generating AI artwork only if no verified online URL exists), creates web-grounded image adverts, and runs platform admin tools.
            </p>
          </div>

          <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
            {aiHistory.length === 0 && (
              <div className="text-xs text-white/75 bg-white/5 rounded-2xl p-4 space-y-2.5">
                <div>Try one-click AI Ops commands (online cover URL search runs first before AI generation):</div>
                <div className="flex flex-wrap gap-2">
                  {[
                    'Search online for related album cover image URLs for all tracks missing covers and paste them',
                    'Find a related image URL online for Cairo Road Sunset and update its album cover',
                    'Give me a platform summary',
                  ].map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => setAiMessage(sample)}
                      className="text-left px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-[11px] text-amber-200"
                    >
                      {sample}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {aiHistory.map((m, i) => (
              <div
                key={i}
                className={`rounded-2xl p-3.5 text-xs ${
                  m.role === 'admin'
                    ? 'bg-orange-500/15 border border-orange-400/25 text-white ml-8'
                    : 'bg-white/5 border border-white/10 text-white/90 mr-8'
                }`}
              >
                <div className="font-semibold mb-1">{m.role === 'admin' ? 'You' : 'zoin AI Ops'}</div>
                <div className="whitespace-pre-wrap leading-relaxed">{m.text}</div>
                {m.actions && m.actions.length > 0 && (
                  <div className="mt-2.5 pt-2 border-t border-white/10 space-y-2">
                    <div className="font-mono-num text-[11px] text-emerald-300">
                      Executed & logged: {m.actions.map((a) => a.name).join(', ')}
                    </div>
                    {m.actions.map((a, idx) => {
                      const resObj = (a.result || {}) as {
                        coverUrl?: string;
                        title?: string;
                        sourceType?: 'web_url' | 'ai_generated';
                        updated?: Array<{ title: string; coverUrl: string; sourceType: 'web_url' | 'ai_generated' }>;
                      };
                      const previewList = resObj.coverUrl
                        ? [{ title: resObj.title || 'Album Cover', coverUrl: resObj.coverUrl, sourceType: resObj.sourceType }]
                        : Array.isArray(resObj.updated)
                        ? resObj.updated
                        : [];
                      if (previewList.length === 0) return null;
                      return (
                        <div key={idx} className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                          {previewList.map((item, pIdx) => (
                            <div
                              key={pIdx}
                              className="flex items-center gap-2.5 rounded-xl bg-black/35 border border-white/10 p-2"
                            >
                              <img
                                src={item.coverUrl}
                                alt={item.title}
                                referrerPolicy="no-referrer"
                                className="h-12 w-12 rounded-lg object-cover border border-white/15 shrink-0"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="font-semibold text-white truncate">{item.title}</div>
                                <div className="text-[10px] text-emerald-300 font-semibold">
                                  {item.sourceType === 'web_url' ? 'Pasted Online Image URL' : 'AI Generated Fallback'}
                                </div>
                                <div className="text-[10px] text-white/60 truncate" title={item.coverUrl}>
                                  {item.coverUrl}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>

          <form onSubmit={handleAssistantSubmit} className="flex gap-2">
            <input
              type="text"
              value={aiMessage}
              onChange={(e) => setAiMessage(e.target.value)}
              placeholder="Ask AI Ops to search online for album cover URLs, check liability, or approve a campaign..."
              className="flex-1 min-h-[46px] rounded-xl bg-white/5 border border-white/15 px-3.5 text-sm text-white"
            />
            <button
              type="submit"
              disabled={busy}
              className="min-h-[46px] px-5 rounded-xl bg-emerald-500 text-slate-950 font-bold text-sm"
            >
              {busy ? 'Running...' : 'Send'}
            </button>
          </form>
        </div>
      )}

      {tab === 'broadcast' && token && (
        <BroadcastControlPanel
          token={token}
          catClock={overview.catClock}
          broadcast24h={overview.broadcast24h}
          rateCard={overview.rateCard}
          channels={overview.channels || []}
          guestBookings={overview.guestBookings || []}
          adBookings={overview.adBookings || []}
          campaigns={overview.campaigns}
          onRefresh={loadOverview}
          onRefreshGlobal={onRefreshGlobal}
        />
      )}

      {tab === 'live_streams' && token && (
        <AdminLiveStreamsPanel
          token={token}
          streams={overview.liveStreams || []}
          brandAccounts={overview.brandAccounts || []}
          liveStreamSettings={
            overview.liveStreamSettings || {
              gbuzzPerMin: 2,
              joinBonusGbuzz: 2,
              dailyMinutesCap: 60,
              requirePhoneVerified: false,
              youtubeDefaultChannelUrl: '',
              rtmpIngestBase: 'rtmp://a.rtmp.youtube.com/live2',
            }
          }
          campaigns={overview.campaigns}
          onRefresh={loadOverview}
          onRefreshGlobal={onRefreshGlobal}
        />
      )}

      {tab === 'studio' && token && (
        <StudioSuitePanel
          token={token}
          studioEpisodes={overview.studioEpisodes || []}
          rateCard={overview.rateCard}
          campaigns={overview.campaigns}
          onRefresh={loadOverview}
          onRefreshGlobal={onRefreshGlobal}
        />
      )}
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import {
  Clock,
  Radio,
  Globe2,
  Users,
  Mic,
  PhoneCall,
  DollarSign,
  Copy,
  Check,
  Sparkles,
  Volume2,
  VolumeX,
  Pause,
  Play,
  Trash2,
} from 'lucide-react';
import {
  AdBookingRecord,
  CatClockSnapshot,
  LiveGuestBooking,
  RadioRateCard,
} from '../types';

export interface BroadcastChannelSummary {
  id: number;
  slug: string;
  name: string;
  category: string;
  description: string;
  format: 'music_mix' | 'podcast_talk';
  interaction_mode?: 'ai_dual' | 'ai_live_interview';
  dual_host: number;
  host_one_name: string;
  host_one_voice: string;
  host_two_name: string | null;
  host_two_voice: string | null;
  sponsor_name?: string | null;
  language_focus?: string | null;
  active_listeners?: number | null;
  accent_color: string;
  cover_image_url: string | null;
  is_active: number;
}

interface BroadcastControlPanelProps {
  token: string;
  catClock?: CatClockSnapshot;
  rateCard?: RadioRateCard;
  channels: BroadcastChannelSummary[];
  guestBookings: LiveGuestBooking[];
  adBookings: AdBookingRecord[];
  campaigns: Array<Record<string, unknown>>;
  onRefresh: () => Promise<void> | void;
  onRefreshGlobal: () => void;
}

async function parseJsonSafe(res: Response): Promise<Record<string, unknown>> {
  const txt = await res.text();
  try {
    return (txt ? JSON.parse(txt) : {}) as Record<string, unknown>;
  } catch {
    return { error: res.ok ? 'Invalid response' : `HTTP ${res.status}` };
  }
}

export const BroadcastControlPanel: React.FC<BroadcastControlPanelProps> = ({
  token,
  catClock,
  rateCard,
  channels,
  guestBookings,
  adBookings,
  campaigns,
  onRefresh,
  onRefreshGlobal,
}) => {
  const [showClockDrawer, setShowClockDrawer] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Sponsor naming rights & language quick edit
  const [sponsorDrafts, setSponsorDrafts] = useState<Record<number, string>>({});
  const [savingChannelId, setSavingChannelId] = useState<number | null>(null);

  // Topic Injection Queue state
  const [injChannelId, setInjChannelId] = useState<string>(() => {
    const pod = channels.find((c) => c.format === 'podcast_talk') || channels[0];
    return pod ? String(pod.id) : '';
  });
  const [injLanguage, setInjLanguage] = useState<string>('English');
  const [injMode, setInjMode] = useState<'' | 'ai_dual' | 'ai_live_interview'>('');
  const [injTitle, setInjTitle] = useState('');
  const [injUrl, setInjUrl] = useState('');
  const [injBrief, setInjBrief] = useState('');
  const [injCustomScript, setInjCustomScript] = useState('');
  const [injecting, setInjecting] = useState(false);

  // Live Guest Booking state
  const [guestChannelId, setGuestChannelId] = useState<string>(() => {
    const pod = channels.find((c) => c.format === 'podcast_talk') || channels[0];
    return pod ? String(pod.id) : '';
  });
  const [guestName, setGuestName] = useState('');
  const [guestRole, setGuestRole] = useState('');
  const [guestTopic, setGuestTopic] = useState('');
  const [guestWindow, setGuestWindow] = useState('12:00–14:00 CAT');
  const [bookingGuest, setBookingGuest] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // DAI ZMW Ad Booking calculator state
  const [adBrandName, setAdBrandName] = useState('');
  const [adPackageCode, setAdPackageCode] = useState<string>('sme_starter_boost');
  const [adChannelId, setAdChannelId] = useState<string>('');
  const [adDaypartTier, setAdDaypartTier] = useState<'off_peak' | 'standard' | 'lunch_peak' | 'morning_peak' | 'evening_peak'>('morning_peak');
  const [adDurationSec, setAdDurationSec] = useState<15 | 30 | 60>(30);
  const [adSpotCount, setAdSpotCount] = useState('30');
  const [adCtaType, setAdCtaType] = useState<'USSD' | 'WHATSAPP' | 'MOMO_PAY' | 'CODE'>('USSD');
  const [adCtaValue, setAdCtaValue] = useState('*115*2026#');
  const [adApplyNaming, setAdApplyNaming] = useState(false);
  const [adCampaignId, setAdCampaignId] = useState('');
  const [savingBooking, setSavingBooking] = useState(false);

  const estimatedBookingZmw = useMemo(() => {
    if (adPackageCode && rateCard?.packages) {
      const pkg = rateCard.packages.find((p) => p.code === adPackageCode);
      if (pkg) return pkg.rateZmw;
    }
    const tier = rateCard?.standardRates.find((t) => t.tierKey === adDaypartTier);
    const unit =
      adDurationSec <= 15
        ? tier?.spot15Zmw || 75
        : adDurationSec <= 30
        ? tier?.spot30Zmw || 120
        : tier?.spot60Zmw || 200;
    return unit * Math.max(1, Number(adSpotCount || 1));
  }, [adPackageCode, adDaypartTier, adDurationSec, adSpotCount, rateCard]);

  const totalZmwBooked = useMemo(
    () => adBookings.reduce((sum, b) => sum + Number(b.price_zmw || 0), 0),
    [adBookings]
  );

  const handleSaveChannelQuick = async (
    chId: number,
    patch: { sponsorName?: string | null; languageFocus?: string }
  ) => {
    setSavingChannelId(chId);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/radio/channels/${chId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(patch),
      });
      const out = await parseJsonSafe(res);
      if (!res.ok) throw new Error(String(out.error || 'Could not update channel'));
      setFeedback({ type: 'ok', text: 'Channel sponsor & language updated across the broadcast network.' });
      await onRefresh();
      onRefreshGlobal();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Update failed' });
    } finally {
      setSavingChannelId(null);
    }
  };

  const handleInjectTopic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!injChannelId) return;
    setInjecting(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/broadcast/inject-topic', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          channelId: Number(injChannelId),
          title: injTitle.trim() || undefined,
          url: injUrl.trim() || undefined,
          briefText: injBrief.trim() || undefined,
          adminCustomScript: injCustomScript.trim() || undefined,
          languageFocus: injLanguage,
          interactionMode: injMode || null,
        }),
      });
      const out = await parseJsonSafe(res);
      if (!res.ok) throw new Error(String(out.error || 'Topic injection failed'));
      setInjTitle('');
      setInjUrl('');
      setInjBrief('');
      setInjCustomScript('');
      setFeedback({
        type: 'ok',
        text: `Topic injected & episode generated cleanly in ${injLanguage}! Ready to edit in Studio Suite or play live.`,
      });
      await onRefresh();
      onRefreshGlobal();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Topic injection failed' });
    } finally {
      setInjecting(false);
    }
  };

  const handleCreateGuestBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!guestChannelId || !guestName.trim() || !guestTopic.trim()) return;
    setBookingGuest(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/guest-bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          channelId: Number(guestChannelId),
          guestName: guestName.trim(),
          guestRole: guestRole.trim() || undefined,
          topicTitle: guestTopic.trim(),
          scheduledWindow: guestWindow,
        }),
      });
      const out = await parseJsonSafe(res);
      if (!res.ok) throw new Error(String(out.error || 'Could not schedule guest'));
      setGuestName('');
      setGuestRole('');
      setGuestTopic('');
      setFeedback({
        type: 'ok',
        text: `Guest studio invite created (${String(out.inviteCode || '')}). Share the ?guestInvite link below.`,
      });
      await onRefresh();
      onRefreshGlobal();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Guest booking failed' });
    } finally {
      setBookingGuest(false);
    }
  };

  const handleGuestStatus = async (id: number, status: LiveGuestBooking['status']) => {
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/guest-bookings/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status }),
      });
      const out = await parseJsonSafe(res);
      if (!res.ok) throw new Error(String(out.error || 'Status update failed'));
      await onRefresh();
      onRefreshGlobal();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Guest moderation update failed' });
    }
  };

  const handleDeleteGuest = async (id: number) => {
    await fetch(`/api/admin/guest-bookings/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    await onRefresh();
    onRefreshGlobal();
  };

  const handleCopyInviteLink = async (inviteCode: string) => {
    const url = `${window.location.origin}/?guestInvite=${encodeURIComponent(inviteCode)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedCode(inviteCode);
      setTimeout(() => setCopiedCode(null), 2200);
    } catch {
      setFeedback({ type: 'ok', text: `Guest invite link: ${url}` });
    }
  };

  const handleCreateAdBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adBrandName.trim()) return;
    setSavingBooking(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/ad-bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          campaignId: adCampaignId ? Number(adCampaignId) : null,
          brandName: adBrandName.trim(),
          packageCode: adPackageCode || null,
          channelId: adChannelId ? Number(adChannelId) : null,
          daypartTier: adDaypartTier,
          durationSec: adDurationSec,
          spotCount: Number(adSpotCount || 10),
          ctaType: adCtaType,
          ctaValue: adCtaValue.trim(),
          applyNamingRights: adApplyNaming || adPackageCode === 'channel_naming_rights',
        }),
      });
      const out = await parseJsonSafe(res);
      if (!res.ok) throw new Error(String(out.error || 'Failed to save booking'));
      setAdBrandName('');
      setFeedback({
        type: 'ok',
        text: `Booked commercial campaign (Ref ${String(out.paymentRef)} · K${Number(out.priceZmw || 0).toLocaleString()} ZMW).`,
      });
      await onRefresh();
      onRefreshGlobal();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Booking failed' });
    } finally {
      setSavingBooking(false);
    }
  };

  const handleToggleBookingStatus = async (id: number, current: 'active' | 'paused' | 'completed') => {
    const next = current === 'active' ? 'paused' : 'active';
    await fetch(`/api/admin/ad-bookings/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ status: next }),
    });
    await onRefresh();
  };

  const languages = rateCard?.languages || ['English', 'Bemba', 'Nyanja', 'Tonga', 'Lozi', 'Kaonde', 'Lunda', 'Luvale'];

  return (
    <div className="space-y-5">
      {feedback && (
        <div
          className={`rounded-2xl border p-3.5 text-xs ${
            feedback.type === 'ok'
              ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
              : 'border-rose-400/35 bg-rose-500/15 text-rose-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Top Master CAT Clock + Network Inventory Bar */}
      <div className="glass-card rounded-3xl p-5 border border-white/10 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-amber-300 font-semibold">
              <Clock className="h-4 w-4" />
              <span>Zoi 10-Channel Network · Lusaka CAT Master Clock</span>
            </div>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="font-display text-2xl font-extrabold font-mono-num text-white">
                {catClock?.catTimeStr || 'Live CAT'}
              </span>
              <span className="text-sm font-semibold text-emerald-300">
                {catClock?.currentBlock.daypart || '24/7 AI Broadcast'}
              </span>
              <span className="text-xs text-white/65 font-mono-num">
                {catClock?.currentBlock.rateMultiplier ?? 1}x rate · 960 DAI ad slots/day
              </span>
            </div>
            <p className="text-xs text-[#B9AECB]">
              {catClock?.currentBlock.programmingFormat} — {catClock?.currentBlock.productionMode}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <div className="rounded-2xl bg-white/5 border border-white/10 px-4 py-2.5 text-right">
              <div className="text-[11px] text-white/60">Active DAI Value</div>
              <div className="font-display text-lg font-extrabold font-mono-num text-amber-300">
                K{totalZmwBooked.toLocaleString()} ZMW
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowClockDrawer((v) => !v)}
              className="min-h-[44px] px-4 rounded-xl border border-amber-400/35 bg-amber-400/15 text-amber-200 text-xs font-bold whitespace-nowrap shrink-0"
            >
              {showClockDrawer ? 'Hide 24-Hr CAT Clock' : 'View 24-Hr CAT Clock'}
            </button>
          </div>
        </div>

        {showClockDrawer && catClock && (
          <div className="overflow-x-auto border-t border-white/10 pt-3">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="text-[11px] text-white/55 border-b border-white/10">
                  <th className="py-2 pr-3 font-semibold">CAT Window</th>
                  <th className="py-2 pr-3 font-semibold">Daypart</th>
                  <th className="py-2 pr-3 font-semibold">Programming Focus</th>
                  <th className="py-2 pr-3 font-semibold">Production Mode</th>
                  <th className="py-2 text-right font-semibold">Rate Mult</th>
                </tr>
              </thead>
              <tbody>
                {catClock.scheduleBlocks.map((blk) => {
                  const isNow = blk.id === catClock.currentBlock.id;
                  return (
                    <tr
                      key={blk.id}
                      className={`border-b border-white/5 ${
                        isNow ? 'bg-amber-400/10 text-white' : 'text-white/75'
                      }`}
                    >
                      <td className="py-2 pr-3 font-mono-num whitespace-nowrap font-semibold">
                        {blk.windowLabel}
                        {isNow ? ' · NOW' : ''}
                      </td>
                      <td className="py-2 pr-3 font-semibold">{blk.daypart}</td>
                      <td className="py-2 pr-3 text-[#B9AECB]">{blk.programmingFormat}</td>
                      <td className="py-2 pr-3 text-emerald-300/90">{blk.productionMode}</td>
                      <td className="py-2 text-right font-mono-num font-bold text-amber-300">
                        {blk.rateMultiplier.toFixed(1)}x
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 10-Channel Live Status Monitor & Sponsor Naming Rights */}
      <div className="glass-card rounded-3xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Radio className="h-4 w-4 text-amber-400" />
              <span>10-Channel Network Status & Naming Rights</span>
            </h2>
            <p className="text-xs text-[#B9AECB]">
              Channel #1 Zoi Zed Beats is the sole live music station. Channels #2–#10 run 24/7 AI podcasts with DAI ad breaks & naming rights.
            </p>
          </div>
          <span className="text-xs font-mono-num text-emerald-300 font-semibold whitespace-nowrap">
            {channels.filter((c) => c.is_active === 1).length} Live · Adaptive 32–64 kbps
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {channels.map((ch, idx) => {
            const draftSponsor =
              sponsorDrafts[ch.id] !== undefined ? sponsorDrafts[ch.id] : ch.sponsor_name || '';
            return (
              <div
                key={ch.id}
                className="rounded-2xl bg-black/30 border border-white/10 p-3.5 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono-num text-xs font-bold text-white/50 w-5 shrink-0">
                      #{idx + 1}
                    </span>
                    {ch.cover_image_url && (
                      <img
                        src={ch.cover_image_url}
                        alt={ch.name}
                        referrerPolicy="no-referrer"
                        className="h-11 w-11 rounded-xl object-cover shrink-0 border border-white/10"
                      />
                    )}
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-white truncate">
                        {ch.name}
                        {ch.sponsor_name && (
                          <span className="text-amber-300 font-semibold"> · Powered by {ch.sponsor_name}</span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#B9AECB] truncate">
                        {ch.category} ·{' '}
                        {ch.format === 'music_mix'
                          ? 'Live Music Mix'
                          : ch.interaction_mode === 'ai_live_interview'
                          ? 'Live Guest Call-In'
                          : 'AI Dual-Host Podcast'}
                      </div>
                      <div className="text-[11px] text-emerald-300/90 truncate">
                        Hosts: {ch.host_one_name}
                        {ch.host_two_name && ch.interaction_mode !== 'ai_live_interview'
                          ? ` & ${ch.host_two_name}`
                          : ''}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0 font-mono-num">
                    <div className="text-xs font-bold text-white">{ch.active_listeners || 24} tuned</div>
                    <div className="text-[10px] text-white/55">40 kbps HE-AAC</div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1 border-t border-white/10">
                  <select
                    value={ch.language_focus || 'English'}
                    disabled={savingChannelId === ch.id}
                    onChange={(e) =>
                      void handleSaveChannelQuick(ch.id, { languageFocus: e.target.value })
                    }
                    className="sm:col-span-4 min-h-[34px] rounded-lg bg-[#120924] border border-white/15 px-2 text-[11px] text-white"
                  >
                    {languages.map((lang) => (
                      <option key={lang} value={lang}>
                        Lang: {lang}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={draftSponsor}
                    onChange={(e) =>
                      setSponsorDrafts((prev) => ({ ...prev, [ch.id]: e.target.value }))
                    }
                    placeholder="Naming sponsor (e.g. Zanaco)"
                    className="sm:col-span-5 min-h-[34px] rounded-lg bg-white/5 border border-white/15 px-2.5 text-[11px] text-white"
                  />
                  <button
                    type="button"
                    disabled={savingChannelId === ch.id}
                    onClick={() =>
                      void handleSaveChannelQuick(ch.id, {
                        sponsorName: draftSponsor.trim() || null,
                      })
                    }
                    className="sm:col-span-3 min-h-[34px] rounded-lg bg-amber-400/20 border border-amber-400/35 text-amber-200 text-[11px] font-bold whitespace-nowrap shrink-0"
                  >
                    {savingChannelId === ch.id ? 'Saving...' : 'Save Sponsor'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Topic Injection Queue + Live Guest Call-In Moderation */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Admin Topic Injection Queue */}
        <form
          onSubmit={handleInjectTopic}
          className="lg:col-span-6 glass-card rounded-3xl p-5 space-y-3"
        >
          <div>
            <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Globe2 className="h-4 w-4 text-emerald-400" />
              <span>Admin Topic Injection Queue</span>
            </h2>
            <p className="text-xs text-[#B9AECB]">
              Paste a Zambian news URL (SSRF-verified public HTTPS) or raw brief, choose one of 8 languages, and push an instant AI broadcast episode.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <select
              value={injChannelId}
              onChange={(e) => setInjChannelId(e.target.value)}
              className="min-h-[40px] rounded-xl bg-[#120924] border border-white/15 px-2.5 text-xs text-white"
            >
              {channels
                .filter((c) => c.format === 'podcast_talk')
                .map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name}
                  </option>
                ))}
            </select>
            <select
              value={injLanguage}
              onChange={(e) => setInjLanguage(e.target.value)}
              className="min-h-[40px] rounded-xl bg-[#120924] border border-white/15 px-2.5 text-xs text-white"
            >
              {languages.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>
            <select
              value={injMode}
              onChange={(e) => setInjMode(e.target.value as '' | 'ai_dual' | 'ai_live_interview')}
              className="min-h-[40px] rounded-xl bg-[#120924] border border-white/15 px-2.5 text-xs text-white"
            >
              <option value="">Channel Default Mode</option>
              <option value="ai_dual">AI Dual-Host Debate</option>
              <option value="ai_live_interview">Live Guest Call-In Brief</option>
            </select>
          </div>

          <input
            type="text"
            value={injTitle}
            onChange={(e) => setInjTitle(e.target.value)}
            placeholder="Optional headline override (auto-extracted from URL if blank)"
            className="w-full min-h-[40px] rounded-xl bg-white/5 border border-white/15 px-3 text-xs text-white"
          />

          <input
            type="url"
            value={injUrl}
            onChange={(e) => setInjUrl(e.target.value)}
            placeholder="https://... (Optional public HTTPS news/article URL to scrape safely)"
            className="w-full min-h-[40px] rounded-xl bg-white/5 border border-white/15 px-3 text-xs text-white"
          />

          <textarea
            rows={3}
            value={injBrief}
            onChange={(e) => setInjBrief(e.target.value)}
            placeholder="Key talking points, commodity prices, or breaking Zambian brief for the AI hosts..."
            className="w-full rounded-xl bg-white/5 border border-white/15 p-3 text-xs text-white"
          />

          <textarea
            rows={3}
            value={injCustomScript}
            onChange={(e) => setInjCustomScript(e.target.value)}
            placeholder="Optional custom admin script or exact spoken guidance for the AI hosts to follow word-for-word..."
            className="w-full rounded-xl bg-amber-500/10 border border-amber-400/30 p-3 text-xs text-amber-100 placeholder-amber-300/50"
          />

          <button
            type="submit"
            disabled={injecting || (!injUrl.trim() && !injBrief.trim() && !injCustomScript.trim())}
            className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            <span>{injecting ? 'Scraping & Synthesizing Broadcast...' : 'Inject Topic & Render Podcast Now'}</span>
          </button>
        </form>

        {/* Live Guest Call-In Queue & Moderation */}
        <div className="lg:col-span-6 glass-card rounded-3xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                <PhoneCall className="h-4 w-4 text-amber-400" />
                <span>Live Guest Call-In & 3s Moderation Buffer</span>
              </h2>
              <p className="text-xs text-[#B9AECB]">
                Book founders, artists & experts for 12:00–14:00 or 17:00–20:00 CAT live interviews.
              </p>
            </div>
          </div>

          <form onSubmit={handleCreateGuestBooking} className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <select
              value={guestChannelId}
              onChange={(e) => setGuestChannelId(e.target.value)}
              className="min-h-[38px] rounded-xl bg-[#120924] border border-white/15 px-2.5 text-xs text-white"
            >
              {channels
                .filter((c) => c.format === 'podcast_talk')
                .map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name}
                  </option>
                ))}
            </select>
            <select
              value={guestWindow}
              onChange={(e) => setGuestWindow(e.target.value)}
              className="min-h-[38px] rounded-xl bg-[#120924] border border-white/15 px-2.5 text-xs text-white"
            >
              <option value="12:00–14:00 CAT">12:00–14:00 CAT (Lunchtime Rush)</option>
              <option value="17:00–20:00 CAT">17:00–20:00 CAT (Evening Drive)</option>
            </select>
            <input
              type="text"
              required
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
              placeholder="Guest name (e.g. Mutale Banda)"
              className="min-h-[38px] rounded-xl bg-white/5 border border-white/15 px-3 text-xs text-white"
            />
            <input
              type="text"
              value={guestRole}
              onChange={(e) => setGuestRole(e.target.value)}
              placeholder="Role / Org (e.g. Lusaka Agro Founder)"
              className="min-h-[38px] rounded-xl bg-white/5 border border-white/15 px-3 text-xs text-white"
            />
            <input
              type="text"
              required
              value={guestTopic}
              onChange={(e) => setGuestTopic(e.target.value)}
              placeholder="Interview topic title"
              className="sm:col-span-2 min-h-[38px] rounded-xl bg-white/5 border border-white/15 px-3 text-xs text-white"
            />
            <button
              type="submit"
              disabled={bookingGuest}
              className="sm:col-span-2 min-h-[40px] rounded-xl bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5"
            >
              <Mic className="h-3.5 w-3.5" />
              <span>{bookingGuest ? 'Booking Studio Slot...' : 'Create Guest Studio Invite Link'}</span>
            </button>
          </form>

          <div className="space-y-2 max-h-[280px] overflow-y-auto pr-1">
            {guestBookings.length === 0 ? (
              <div className="text-xs text-white/50 py-4 text-center">No live guest bookings yet.</div>
            ) : (
              guestBookings.map((gb) => (
                <div
                  key={gb.id}
                  className="rounded-2xl bg-black/30 border border-white/10 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-white truncate">
                      {gb.guest_name}
                      {gb.guest_role ? ` · ${gb.guest_role}` : ''}
                    </div>
                    <div className="text-[11px] text-[#B9AECB] truncate">
                      {gb.channel_name} · {gb.topic_title}
                    </div>
                    <div className="text-[10px] font-mono-num text-amber-300">
                      {gb.scheduled_window} · Code {gb.invite_code} · Status: {gb.status.toUpperCase()}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleCopyInviteLink(gb.invite_code)}
                      className="min-h-[30px] px-2.5 rounded-lg bg-white/10 text-white text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap"
                    >
                      {copiedCode === gb.invite_code ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-400" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          <span>Copy Link</span>
                        </>
                      )}
                    </button>
                    {gb.status !== 'on_air' && gb.status !== 'completed' && (
                      <button
                        type="button"
                        onClick={() => void handleGuestStatus(gb.id, 'on_air')}
                        className="min-h-[30px] px-2.5 rounded-lg bg-emerald-500 text-slate-950 font-bold text-[11px] whitespace-nowrap"
                      >
                        Go On-Air
                      </button>
                    )}
                    {gb.status === 'on_air' && (
                      <button
                        type="button"
                        onClick={() => void handleGuestStatus(gb.id, 'muted')}
                        className="min-h-[30px] px-2 rounded-lg bg-amber-400/20 text-amber-200 text-[11px] flex items-center gap-1 whitespace-nowrap"
                      >
                        <VolumeX className="h-3 w-3" />
                        <span>Mute</span>
                      </button>
                    )}
                    {gb.status === 'muted' && (
                      <button
                        type="button"
                        onClick={() => void handleGuestStatus(gb.id, 'on_air')}
                        className="min-h-[30px] px-2 rounded-lg bg-emerald-500/20 text-emerald-200 text-[11px] flex items-center gap-1 whitespace-nowrap"
                      >
                        <Volume2 className="h-3 w-3" />
                        <span>Unmute</span>
                      </button>
                    )}
                    {gb.status !== 'completed' && (
                      <button
                        type="button"
                        onClick={() => void handleGuestStatus(gb.id, 'completed')}
                        className="min-h-[30px] px-2 rounded-lg bg-white/10 text-white/75 text-[11px] whitespace-nowrap"
                      >
                        End
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleDeleteGuest(gb.id)}
                      className="min-h-[30px] px-2 rounded-lg bg-rose-500/20 text-rose-200"
                      aria-label={`Delete guest ${gb.guest_name}`}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Commercial Revenue Operations, ZMW Rate Card & DAI Ad Bookings */}
      <div className="glass-card rounded-3xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
              <DollarSign className="h-4 w-4 text-amber-400" />
              <span>Official ZMW Commercial Rate Card & DAI Bookings</span>
            </h2>
            <p className="text-xs text-[#B9AECB]">
              960 daily ad slots across 10 channels. AI spots run cleanly during commercial intervals with USSD, WhatsApp, or Mobile Money CTAs.
            </p>
          </div>
          <span className="text-xs font-mono-num text-white/70">
            {adBookings.length} Active / Recent Bookings
          </span>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* Rate Card Tables */}
          <div className="xl:col-span-7 space-y-4">
            <div className="overflow-x-auto rounded-2xl bg-black/30 border border-white/10 p-3">
              <div className="text-xs font-bold text-white mb-2">Standard Spot Rate Card (ZMW per Spot)</div>
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="text-[11px] text-white/55 border-b border-white/10">
                    <th className="py-1.5 pr-2">Daypart Tier</th>
                    <th className="py-1.5 pr-2 text-right">15s</th>
                    <th className="py-1.5 pr-2 text-right">30s</th>
                    <th className="py-1.5 pr-2 text-right">60s</th>
                    <th className="py-1.5 text-right">Host Live Read</th>
                  </tr>
                </thead>
                <tbody>
                  {(rateCard?.standardRates || []).map((r) => (
                    <tr key={r.tierKey} className="border-b border-white/5 text-white/85">
                      <td className="py-1.5 pr-2">
                        <div className="font-semibold">{r.label}</div>
                        <div className="text-[10px] text-white/50">{r.window}</div>
                      </td>
                      <td className="py-1.5 pr-2 text-right font-mono-num">K{r.spot15Zmw}</td>
                      <td className="py-1.5 pr-2 text-right font-mono-num font-bold text-amber-300">K{r.spot30Zmw}</td>
                      <td className="py-1.5 pr-2 text-right font-mono-num">K{r.spot60Zmw}</td>
                      <td className="py-1.5 text-right font-mono-num text-emerald-300">K{r.liveReadZmw}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {(rateCard?.packages || []).map((pkg) => (
                <div
                  key={pkg.code}
                  className={`rounded-2xl border p-3 text-xs space-y-1 cursor-pointer transition ${
                    adPackageCode === pkg.code
                      ? 'border-amber-400 bg-amber-400/10'
                      : 'border-white/10 bg-black/25 hover:border-white/25'
                  }`}
                  onClick={() => setAdPackageCode(pkg.code)}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-white">{pkg.name}</span>
                    <span className="font-mono-num font-extrabold text-amber-300 shrink-0">
                      K{pkg.rateZmw.toLocaleString()}/{pkg.billingCycle}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#B9AECB]">{pkg.deliverables}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Book Spot / Package + Active DAI Bookings */}
          <div className="xl:col-span-5 space-y-3">
            <form
              onSubmit={handleCreateAdBooking}
              className="rounded-2xl bg-black/30 border border-white/10 p-4 space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <span className="font-display text-sm font-bold text-white">Create Commercial Booking</span>
                <span className="font-mono-num text-xs font-extrabold text-emerald-300">
                  K{estimatedBookingZmw.toLocaleString()} ZMW
                </span>
              </div>

              <input
                type="text"
                required
                value={adBrandName}
                onChange={(e) => setAdBrandName(e.target.value)}
                placeholder="Advertiser / Brand name (e.g. Zamtel Fiber)"
                className="w-full min-h-[38px] rounded-xl bg-white/5 border border-white/15 px-3 text-xs text-white"
              />

              <div className="grid grid-cols-2 gap-2">
                <select
                  value={adPackageCode}
                  onChange={(e) => setAdPackageCode(e.target.value)}
                  className="min-h-[38px] rounded-xl bg-[#120924] border border-white/15 px-2 text-xs text-white"
                >
                  {(rateCard?.packages || []).map((p) => (
                    <option key={p.code} value={p.code}>
                      {p.name} (K{p.rateZmw.toLocaleString()})
                    </option>
                  ))}
                  <option value="">Custom Spot Rate</option>
                </select>
                <select
                  value={adChannelId}
                  onChange={(e) => setAdChannelId(e.target.value)}
                  className="min-h-[38px] rounded-xl bg-[#120924] border border-white/15 px-2 text-xs text-white"
                >
                  <option value="">All 10 Channels (Network)</option>
                  {channels.map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              {!adPackageCode && (
                <div className="grid grid-cols-3 gap-2">
                  <select
                    value={adDaypartTier}
                    onChange={(e) =>
                      setAdDaypartTier(
                        e.target.value as 'off_peak' | 'standard' | 'lunch_peak' | 'morning_peak' | 'evening_peak'
                      )
                    }
                    className="min-h-[36px] rounded-lg bg-[#120924] border border-white/15 px-2 text-[11px] text-white"
                  >
                    {(rateCard?.standardRates || []).map((r) => (
                      <option key={r.tierKey} value={r.tierKey}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={String(adDurationSec)}
                    onChange={(e) => setAdDurationSec(Number(e.target.value) as 15 | 30 | 60)}
                    className="min-h-[36px] rounded-lg bg-[#120924] border border-white/15 px-2 text-[11px] text-white"
                  >
                    <option value="15">15 sec</option>
                    <option value="30">30 sec</option>
                    <option value="60">60 sec</option>
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    value={adSpotCount}
                    onChange={(e) => setAdSpotCount(e.target.value)}
                    placeholder="Spots"
                    className="min-h-[36px] rounded-lg bg-white/5 border border-white/15 px-2 text-[11px] font-mono-num text-white"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select
                  value={adCtaType}
                  onChange={(e) => setAdCtaType(e.target.value as 'USSD' | 'WHATSAPP' | 'MOMO_PAY' | 'CODE')}
                  className="min-h-[36px] rounded-lg bg-[#120924] border border-white/15 px-2 text-[11px] text-white"
                >
                  <option value="USSD">USSD Shortcode</option>
                  <option value="WHATSAPP">WhatsApp Click</option>
                  <option value="MOMO_PAY">Mobile Money Pay</option>
                  <option value="CODE">Promo Code</option>
                </select>
                <input
                  type="text"
                  value={adCtaValue}
                  onChange={(e) => setAdCtaValue(e.target.value)}
                  placeholder="CTA (*115# or https://wa.me/...)"
                  className="sm:col-span-2 min-h-[36px] rounded-lg bg-white/5 border border-white/15 px-2.5 text-[11px] text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
                <select
                  value={adCampaignId}
                  onChange={(e) => setAdCampaignId(e.target.value)}
                  className="min-h-[36px] rounded-lg bg-[#120924] border border-white/15 px-2 text-[11px] text-white"
                >
                  <option value="">Link optional receipt campaign</option>
                  {campaigns.map((c) => (
                    <option key={String(c.id)} value={String(c.id)}>
                      {String(c.brand_name)} · {String(c.title)}
                    </option>
                  ))}
                </select>
                <label className="flex items-center gap-1.5 text-[11px] text-amber-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={adApplyNaming || adPackageCode === 'channel_naming_rights'}
                    onChange={(e) => setAdApplyNaming(e.target.checked)}
                  />
                  <span>Apply Channel Naming Rights</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={savingBooking || !adBrandName.trim()}
                className="w-full min-h-[40px] rounded-xl bg-gradient-to-r from-orange-500 to-amber-400 text-slate-950 font-bold text-xs disabled:opacity-50"
              >
                {savingBooking ? 'Booking DAI Inventory...' : 'Activate DAI Ad Booking'}
              </button>
            </form>

            <div className="space-y-2 max-h-[240px] overflow-y-auto pr-1">
              {adBookings.map((b) => (
                <div
                  key={b.id}
                  className="rounded-xl bg-black/25 border border-white/10 p-2.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-white truncate">
                      {b.brand_name} · <span className="text-amber-300 font-mono-num">K{Number(b.price_zmw).toLocaleString()}</span>
                    </div>
                    <div className="text-[11px] text-[#B9AECB] truncate">
                      {b.channel_name || 'All 10 Channels'} · {b.spot_count} spots ({b.duration_sec}s) · {b.cta_type}: {b.cta_value}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleToggleBookingStatus(b.id, b.status)}
                    className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-bold flex items-center gap-1 shrink-0 ${
                      b.status === 'active'
                        ? 'bg-emerald-500/20 text-emerald-200'
                        : 'bg-white/10 text-white/70'
                    }`}
                  >
                    {b.status === 'active' ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                    <span>{b.status === 'active' ? 'Active' : 'Paused'}</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

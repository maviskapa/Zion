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
  Calendar,
  FileText,
  RotateCcw,
  Save,
  SlidersHorizontal,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  AdBookingRecord,
  CatClockSnapshot,
  HourlyBroadcastScriptBlock,
  LiveGuestBooking,
  RadioRateCard,
  SixtyMinClockSegment,
  VerifiedFactBullet,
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

export interface Broadcast24hAdminData {
  packDate: string;
  currentCatHour: number;
  shortHourStr: string;
  catHourOverride: number | null;
  verbatimMode: boolean;
  currentHourBlock: HourlyBroadcastScriptBlock;
  sixtyMinClock: SixtyMinClockSegment[];
  verifiedFacts: VerifiedFactBullet[];
  hours: HourlyBroadcastScriptBlock[];
}

interface BroadcastControlPanelProps {
  token: string;
  catClock?: CatClockSnapshot;
  broadcast24h?: Broadcast24hAdminData;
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
  broadcast24h,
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

  // 24-Hour Broadcast Script Pack & 60-Min Clock Manager State
  const [scheduleFilterSlug, setScheduleFilterSlug] = useState<string>('all');
  const [selectedHourIndex, setSelectedHourIndex] = useState<number | null>(null);
  const [hourDraft, setHourDraft] = useState<HourlyBroadcastScriptBlock | null>(null);
  const [savingHour, setSavingHour] = useState(false);
  const [synthesizingHour, setSynthesizingHour] = useState<number | null>(null);
  const [confirmResetAll, setConfirmResetAll] = useState(false);
  const [resettingPack, setResettingPack] = useState(false);

  const [packDateDraft, setPackDateDraft] = useState<string>(broadcast24h?.packDate || 'Thursday, December 10, 2026');
  const [savingClockConfig, setSavingClockConfig] = useState(false);
  const [show60MinEditor, setShow60MinEditor] = useState(false);
  const [clockSegmentsDraft, setClockSegmentsDraft] = useState<SixtyMinClockSegment[]>(
    broadcast24h?.sixtyMinClock || []
  );

  React.useEffect(() => {
    if (broadcast24h?.packDate) setPackDateDraft(broadcast24h.packDate);
    if (broadcast24h?.sixtyMinClock) setClockSegmentsDraft(broadcast24h.sixtyMinClock);
  }, [broadcast24h?.packDate, broadcast24h?.sixtyMinClock]);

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

  const handleSelectHourForEdit = (block: HourlyBroadcastScriptBlock) => {
    setSelectedHourIndex(block.hourIndex);
    setHourDraft({ ...block });
  };

  const handleUpdateClockConfig = async (payload: {
    catHourOverride?: number | string | null;
    verbatimMode?: boolean;
    packDate?: string;
    sixtyMinClock?: SixtyMinClockSegment[];
  }, successMsg: string) => {
    setSavingClockConfig(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/broadcast/clock-config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });
      const out = await parseJsonSafe(res);
      if (!res.ok) throw new Error(String(out.error || 'Failed to save clock settings'));
      setFeedback({ type: 'ok', text: successMsg });
      await onRefresh();
      onRefreshGlobal();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Clock config update failed' });
    } finally {
      setSavingClockConfig(false);
    }
  };

  const handleSaveHourDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hourDraft) return;
    setSavingHour(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/broadcast/24h-schedule/${hourDraft.hourIndex}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(hourDraft),
      });
      const out = await parseJsonSafe(res);
      if (!res.ok) throw new Error(String(out.error || 'Failed to save hourly script block'));
      setFeedback({
        type: 'ok',
        text: `Saved ${hourDraft.timeWindowLabel} (${hourDraft.showTitle}) across Zoin Radio.`,
      });
      await onRefresh();
      onRefreshGlobal();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Could not save hour script' });
    } finally {
      setSavingHour(false);
    }
  };

  const handleSynthesizeHour = async (hourIndex: number, showTitle: string) => {
    setSynthesizingHour(hourIndex);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/broadcast/24h-schedule/${hourIndex}/synthesize`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      });
      const out = await parseJsonSafe(res);
      if (!res.ok) throw new Error(String(out.error || 'Synthesis failed'));
      setFeedback({
        type: 'ok',
        text: `Synthesized live TTS audio for Hour ${String(hourIndex).padStart(2, '0')}:00 (${showTitle}).`,
      });
      await onRefresh();
      onRefreshGlobal();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'TTS synthesis failed' });
    } finally {
      setSynthesizingHour(null);
    }
  };

  const handleResetPack = async (hourIndex: number | 'all') => {
    setResettingPack(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/broadcast/24h-schedule/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ hourIndex }),
      });
      const out = await parseJsonSafe(res);
      if (!res.ok) throw new Error(String(out.error || 'Reset failed'));
      setConfirmResetAll(false);
      if (hourIndex !== 'all' && Array.isArray(out.hours)) {
        const refreshed = (out.hours as HourlyBroadcastScriptBlock[]).find((h) => h.hourIndex === hourIndex);
        if (refreshed) setHourDraft(refreshed);
      } else {
        setSelectedHourIndex(null);
        setHourDraft(null);
      }
      setFeedback({
        type: 'ok',
        text:
          hourIndex === 'all'
            ? 'Reset all 24 hourly broadcast scripts & 60-min clock to December 2026 verified defaults.'
            : `Reset Hour ${String(hourIndex).padStart(2, '0')}:00 CAT to verified pack default.`,
      });
      await onRefresh();
      onRefreshGlobal();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Reset failed' });
    } finally {
      setResettingPack(false);
    }
  };

  const filtered24hBlocks = useMemo(() => {
    const list = broadcast24h?.hours || [];
    if (scheduleFilterSlug === 'all') return list;
    return list.filter((h) => h.channelSlug === scheduleFilterSlug);
  }, [broadcast24h?.hours, scheduleFilterSlug]);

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

      {/* Admin-Configurable 24-Hour CAT Broadcast Script Pack & 60-Min Clock */}
      {broadcast24h && (
        <div className="glass-card rounded-3xl p-5 border border-amber-400/20 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/10 pb-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs text-amber-300 font-bold">
                <Calendar className="h-4 w-4" />
                <span>24-Hour Word-for-Word TTS Script Pack ({broadcast24h.packDate})</span>
              </div>
              <h2 className="font-display text-lg font-extrabold text-white">
                Admin-Configurable 24h CAT Schedule &amp; 60-Min Clock
              </h2>
              <p className="text-xs text-[#B9AECB]">
                Live CAT Hour: <span className="text-emerald-300 font-mono-num font-bold">{String(broadcast24h.currentCatHour).padStart(2, '0')}:00 CAT</span>
                {' · '}Now On Air: <span className="text-white font-semibold">{broadcast24h.currentHourBlock?.showTitle}</span>
                {broadcast24h.catHourOverride !== null && (
                  <span className="ml-2 text-amber-300 font-semibold">(Admin Override Active)</span>
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShow60MinEditor((v) => !v)}
                className="min-h-[38px] px-3 rounded-xl bg-white/8 border border-white/15 text-xs font-semibold text-white flex items-center gap-1.5"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-sky-300" />
                <span>{show60MinEditor ? 'Hide 60-Min Clock' : 'Edit 60-Min Clock & Pods'}</span>
                {show60MinEditor ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </button>

              {confirmResetAll ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={resettingPack}
                    onClick={() => void handleResetPack('all')}
                    className="min-h-[38px] px-3 rounded-xl bg-rose-500 text-white text-xs font-bold"
                  >
                    {resettingPack ? 'Resetting...' : 'Confirm Reset All 24h'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmResetAll(false)}
                    className="min-h-[38px] px-2.5 rounded-xl bg-white/10 text-xs text-white"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmResetAll(true)}
                  className="min-h-[38px] px-3 rounded-xl bg-rose-500/15 border border-rose-400/30 text-rose-200 text-xs font-semibold flex items-center gap-1.5"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset Pack Defaults</span>
                </button>
              )}
            </div>
          </div>

          {/* Global Clock Controls */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 bg-black/25 border border-white/10 rounded-2xl p-3.5">
            <div className="md:col-span-4 space-y-1">
              <label className="text-[11px] font-semibold text-white/75 block">Master CAT Hour Override (UTC+2)</label>
              <select
                disabled={savingClockConfig}
                value={broadcast24h.catHourOverride === null ? '' : String(broadcast24h.catHourOverride)}
                onChange={(e) => {
                  const val = e.target.value === '' ? null : Number(e.target.value);
                  void handleUpdateClockConfig(
                    { catHourOverride: val },
                    val === null
                      ? 'Switched to Live Automatic Lusaka CAT Clock.'
                      : `Locked studio master clock to ${String(val).padStart(2, '0')}:00 CAT.`
                  );
                }}
                className="w-full min-h-[38px] rounded-xl bg-[#120924] border border-white/15 px-3 text-xs text-white"
              >
                <option value="">Auto Live Lusaka CAT (UTC+2)</option>
                {broadcast24h.hours.map((h) => (
                  <option key={h.hourIndex} value={String(h.hourIndex)}>
                    {String(h.hourIndex).padStart(2, '0')}:00 CAT · {h.showTitle}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-3 space-y-1">
              <label className="text-[11px] font-semibold text-white/75 block">Global Script Delivery Mode</label>
              <button
                type="button"
                disabled={savingClockConfig}
                onClick={() =>
                  void handleUpdateClockConfig(
                    { verbatimMode: !broadcast24h.verbatimMode },
                    !broadcast24h.verbatimMode
                      ? 'Enabled Word-for-Word Verbatim TTS Delivery.'
                      : 'Enabled AI Script Expansion Mode.'
                  )
                }
                className={`w-full min-h-[38px] px-3 rounded-xl border text-xs font-bold flex items-center justify-between ${
                  broadcast24h.verbatimMode
                    ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200'
                    : 'bg-amber-500/15 border-amber-400/35 text-amber-200'
                }`}
              >
                <span>{broadcast24h.verbatimMode ? 'Verbatim TTS (Exact)' : 'AI Script Rewrite'}</span>
                <span className="font-mono-num text-[10px] uppercase">
                  {broadcast24h.verbatimMode ? 'ON' : 'OFF'}
                </span>
              </button>
            </div>

            <div className="md:col-span-5 space-y-1">
              <label className="text-[11px] font-semibold text-white/75 block">Broadcast Pack Date Label</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={packDateDraft}
                  onChange={(e) => setPackDateDraft(e.target.value)}
                  className="flex-1 min-h-[38px] rounded-xl bg-white/5 border border-white/15 px-3 text-xs text-white"
                />
                <button
                  type="button"
                  disabled={savingClockConfig || !packDateDraft.trim()}
                  onClick={() =>
                    void handleUpdateClockConfig({ packDate: packDateDraft.trim() }, 'Updated broadcast pack date.')
                  }
                  className="min-h-[38px] px-3.5 rounded-xl bg-amber-400 text-slate-950 text-xs font-bold shrink-0"
                >
                  Save Date
                </button>
              </div>
            </div>
          </div>

          {/* Verified Dec 2026 Zambian Facts Reference Strip */}
          <div className="rounded-2xl bg-emerald-500/8 border border-emerald-400/20 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4" />
                <span>Verified December 2026 Zambian Broadcast Facts (Active in Ticker &amp; Scripts)</span>
              </div>
              {hourDraft && (
                <span className="text-[11px] text-amber-200">Click &ldquo;+ Seg 1&rdquo; to insert into active editor</span>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {broadcast24h.verifiedFacts.map((fact) => (
                <div
                  key={fact.id}
                  className="rounded-xl bg-black/35 border border-white/10 p-2.5 text-[11px] flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-white">{fact.headline}</div>
                    <div className="text-white/70 leading-snug mt-0.5">{fact.body}</div>
                  </div>
                  {hourDraft && (
                    <button
                      type="button"
                      onClick={() =>
                        setHourDraft((prev) =>
                          prev
                            ? {
                                ...prev,
                                segment1Script: `${prev.segment1Script}\n${prev.hostOneName}: "${fact.body}"`.trim(),
                              }
                            : prev
                        )
                      }
                      className="px-2 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/35 text-emerald-200 text-[10px] font-bold shrink-0 whitespace-nowrap"
                    >
                      + Seg 1
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Editable 60-Minute Clock & Ad Pod Rotation */}
          {show60MinEditor && (
            <div className="rounded-2xl bg-black/35 border border-sky-400/25 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-bold text-white">
                    Standard 60-Minute TTS Clock &amp; Ad Pod Rotation
                  </h3>
                  <p className="text-[11px] text-[#B9AECB]">
                    Configure segment labels, durations, and Ad Pod A/B/C cue notes displayed across listener &amp; studio consoles.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={savingClockConfig}
                  onClick={() =>
                    void handleUpdateClockConfig(
                      { sixtyMinClock: clockSegmentsDraft },
                      'Saved custom 60-minute hourly clock template.'
                    )
                  }
                  className="min-h-[36px] px-3.5 rounded-xl bg-sky-400 text-slate-950 text-xs font-bold flex items-center gap-1.5"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>Save 60-Min Clock</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {clockSegmentsDraft.map((seg, idx) => (
                  <div
                    key={seg.id}
                    className={`rounded-xl border p-3 space-y-2 text-xs ${
                      seg.kind === 'ad_pod'
                        ? 'bg-amber-500/10 border-amber-400/30'
                        : 'bg-white/5 border-white/10'
                    }`}
                  >
                    <div className="grid grid-cols-12 gap-2">
                      <input
                        type="text"
                        value={seg.window}
                        onChange={(e) =>
                          setClockSegmentsDraft((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, window: e.target.value } : item))
                          )
                        }
                        className="col-span-4 min-h-[32px] rounded-lg bg-black/40 border border-white/15 px-2 font-mono-num text-[11px] text-amber-300 font-bold"
                      />
                      <input
                        type="text"
                        value={seg.label}
                        onChange={(e) =>
                          setClockSegmentsDraft((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, label: e.target.value } : item))
                          )
                        }
                        className="col-span-6 min-h-[32px] rounded-lg bg-black/40 border border-white/15 px-2 text-[11px] font-semibold text-white"
                      />
                      <input
                        type="number"
                        min={15}
                        max={3600}
                        value={seg.durationSec}
                        onChange={(e) =>
                          setClockSegmentsDraft((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, durationSec: Number(e.target.value || 60) } : item
                            )
                          )
                        }
                        className="col-span-2 min-h-[32px] rounded-lg bg-black/40 border border-white/15 px-1.5 font-mono-num text-[11px] text-right text-white"
                        title="Duration in seconds"
                      />
                    </div>
                    <input
                      type="text"
                      value={seg.notes}
                      onChange={(e) =>
                        setClockSegmentsDraft((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, notes: e.target.value } : item))
                        )
                      }
                      className="w-full min-h-[30px] rounded-lg bg-black/30 border border-white/10 px-2 text-[11px] text-[#B9AECB]"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 24-Hour Matrix + Hourly Script Editor */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            <div className="xl:col-span-6 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  <FileText className="h-4 w-4 text-amber-400" />
                  <span>24-Hour CAT Broadcast Matrix ({filtered24hBlocks.length} slots)</span>
                </div>
                <select
                  value={scheduleFilterSlug}
                  onChange={(e) => setScheduleFilterSlug(e.target.value)}
                  className="min-h-[36px] rounded-xl bg-[#120924] border border-white/15 px-2.5 text-xs text-white"
                >
                  <option value="all">All 10 Channels (24 Hours)</option>
                  {channels.map((ch) => (
                    <option key={ch.slug} value={ch.slug}>
                      {ch.name} ({ch.slug})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2 max-h-[620px] overflow-y-auto pr-1">
                {filtered24hBlocks.map((blk) => {
                  const isNow = blk.hourIndex === broadcast24h.currentCatHour;
                  const isEditing = selectedHourIndex === blk.hourIndex;
                  const chInfo = channels.find((c) => c.slug === blk.channelSlug);
                  return (
                    <div
                      key={blk.hourIndex}
                      className={`rounded-2xl border p-3 space-y-2 transition ${
                        isEditing
                          ? 'bg-amber-400/15 border-amber-400'
                          : isNow
                          ? 'bg-emerald-500/10 border-emerald-400/45'
                          : 'bg-black/30 border-white/10 hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span className="font-mono-num font-bold text-amber-300">{blk.timeWindowLabel}</span>
                            {isNow && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-500 text-slate-950 text-[10px] font-extrabold uppercase">
                                LIVE CAT
                              </span>
                            )}
                            {blk.isVoiceTrack && (
                              <span className="px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/35 text-sky-200 text-[10px] font-semibold">
                                Voice-Track
                              </span>
                            )}
                            {!blk.isActive && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-200 text-[10px] font-semibold">
                                Inactive
                              </span>
                            )}
                          </div>
                          <div className="font-display text-sm font-bold text-white truncate mt-0.5">
                            {blk.showTitle}
                          </div>
                          <div className="text-[11px] text-[#B9AECB] truncate">
                            {chInfo?.name || blk.fallbackChannelName} (<span className="font-mono-num">{blk.channelSlug}</span>) · {blk.hostsLabel}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleSelectHourForEdit(blk)}
                            className="min-h-[32px] px-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] font-bold"
                          >
                            Edit Script
                          </button>
                          <button
                            type="button"
                            disabled={synthesizingHour === blk.hourIndex}
                            onClick={() => void handleSynthesizeHour(blk.hourIndex, blk.showTitle)}
                            className="min-h-[32px] px-2.5 rounded-lg bg-amber-400/20 border border-amber-400/40 text-amber-200 text-[11px] font-bold flex items-center gap-1"
                          >
                            <Sparkles className="h-3 w-3" />
                            <span>{synthesizingHour === blk.hourIndex ? 'TTS...' : 'Render'}</span>
                          </button>
                        </div>
                      </div>
                      <div className="text-[10px] font-mono-num text-white/55 truncate">
                        Pod A: {blk.podA} · Pod B: {blk.podB} · Pod C: {blk.podC}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Hourly Script Block Editor */}
            <div className="xl:col-span-6">
              {!hourDraft ? (
                <div className="rounded-2xl bg-black/30 border border-white/10 p-8 text-center space-y-2">
                  <FileText className="h-8 w-8 text-amber-400/60 mx-auto" />
                  <div className="text-sm font-bold text-white">Select Any Hour (`00:00` – `23:00 CAT`) to Edit</div>
                  <p className="text-xs text-[#B9AECB]">
                    Customize channel routing across all 10 stations, dual-host names, voice-track status, verbatim word-for-word scripts (Segments 1–4), and Ad Pods A/B/C.
                  </p>
                </div>
              ) : (
                <form
                  onSubmit={handleSaveHourDraft}
                  className="rounded-2xl bg-black/35 border border-amber-400/35 p-4 space-y-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/10">
                    <div>
                      <div className="font-mono-num text-[11px] text-amber-300 font-bold">
                        {hourDraft.timeWindowLabel} (Hour #{hourDraft.hourIndex})
                      </div>
                      <div className="font-display text-sm font-bold text-white">{hourDraft.showTitle}</div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={resettingPack}
                        onClick={() => void handleResetPack(hourDraft.hourIndex)}
                        className="min-h-[32px] px-2.5 rounded-lg bg-white/10 text-white/80 text-[11px] font-semibold flex items-center gap-1"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>Reset Hour</span>
                      </button>
                      <button
                        type="button"
                        disabled={synthesizingHour === hourDraft.hourIndex}
                        onClick={() => void handleSynthesizeHour(hourDraft.hourIndex, hourDraft.showTitle)}
                        className="min-h-[32px] px-2.5 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[11px] font-bold flex items-center gap-1"
                      >
                        <Sparkles className="h-3 w-3" />
                        <span>{synthesizingHour === hourDraft.hourIndex ? 'Rendering...' : 'Synthesize TTS'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-[11px] text-white/70 block mb-1">Target Station (All 10 Channels)</label>
                      <select
                        value={hourDraft.channelSlug}
                        onChange={(e) => setHourDraft({ ...hourDraft, channelSlug: e.target.value })}
                        className="w-full min-h-[36px] rounded-xl bg-[#120924] border border-white/15 px-2.5 text-xs text-white"
                      >
                        {channels.map((ch) => (
                          <option key={ch.slug} value={ch.slug}>
                            {ch.name} ({ch.slug})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] text-white/70 block mb-1">Show Title</label>
                      <input
                        type="text"
                        required
                        value={hourDraft.showTitle}
                        onChange={(e) => setHourDraft({ ...hourDraft, showTitle: e.target.value })}
                        className="w-full min-h-[36px] rounded-xl bg-white/5 border border-white/15 px-2.5 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-white/70 block mb-1">Host 1</label>
                      <input
                        type="text"
                        required
                        value={hourDraft.hostOneName}
                        onChange={(e) => setHourDraft({ ...hourDraft, hostOneName: e.target.value })}
                        className="w-full min-h-[36px] rounded-xl bg-white/5 border border-white/15 px-2.5 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-white/70 block mb-1">Host 2 (Optional)</label>
                      <input
                        type="text"
                        value={hourDraft.hostTwoName || ''}
                        onChange={(e) =>
                          setHourDraft({ ...hourDraft, hostTwoName: e.target.value.trim() ? e.target.value : null })
                        }
                        className="w-full min-h-[36px] rounded-xl bg-white/5 border border-white/15 px-2.5 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-white/70 block mb-1">Broadcast Language</label>
                      <select
                        value={hourDraft.languageFocus}
                        onChange={(e) => setHourDraft({ ...hourDraft, languageFocus: e.target.value })}
                        className="w-full min-h-[36px] rounded-xl bg-[#120924] border border-white/15 px-2.5 text-xs text-white"
                      >
                        {languages.map((lang) => (
                          <option key={lang} value={lang}>
                            {lang}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] text-white/70 block mb-1">Interaction Mode</label>
                      <select
                        value={hourDraft.interactionMode}
                        onChange={(e) =>
                          setHourDraft({
                            ...hourDraft,
                            interactionMode: e.target.value as 'ai_dual' | 'ai_live_interview',
                          })
                        }
                        className="w-full min-h-[36px] rounded-xl bg-[#120924] border border-white/15 px-2.5 text-xs text-white"
                      >
                        <option value="ai_dual">AI Dual-Host Broadcast</option>
                        <option value="ai_live_interview">Interactive / Live Guest Call-In</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 pt-1">
                    <label className="flex items-center gap-1.5 text-[11px] text-sky-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={hourDraft.isVoiceTrack}
                        onChange={(e) => setHourDraft({ ...hourDraft, isVoiceTrack: e.target.checked })}
                      />
                      <span>Voice-Track Mode</span>
                    </label>
                    <label className="flex items-center gap-1.5 text-[11px] text-emerald-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={hourDraft.useVerbatim}
                        onChange={(e) => setHourDraft({ ...hourDraft, useVerbatim: e.target.checked })}
                      />
                      <span>Use Verbatim Script Word-for-Word</span>
                    </label>
                    <label className="flex items-center gap-1.5 text-[11px] text-amber-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={hourDraft.isActive}
                        onChange={(e) => setHourDraft({ ...hourDraft, isActive: e.target.checked })}
                      />
                      <span>Slot Active</span>
                    </label>
                  </div>

                  <div className="space-y-2">
                    <div>
                      <label className="text-[11px] font-semibold text-amber-200 block mb-1">
                        Segment 1 (:00–:14) — Cold Open &amp; Verified Feature
                      </label>
                      <textarea
                        rows={4}
                        value={hourDraft.segment1Script}
                        onChange={(e) => setHourDraft({ ...hourDraft, segment1Script: e.target.value })}
                        className="w-full rounded-xl bg-white/5 border border-white/15 p-2.5 text-xs text-white font-mono leading-relaxed"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-amber-200 block mb-1">
                        Segment 2 (:15–:29) — Deep-Dive Dialogue / Analysis
                      </label>
                      <textarea
                        rows={3}
                        value={hourDraft.segment2Script}
                        onChange={(e) => setHourDraft({ ...hourDraft, segment2Script: e.target.value })}
                        className="w-full rounded-xl bg-white/5 border border-white/15 p-2.5 text-xs text-white font-mono leading-relaxed"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                        Segment 3 (:30–:44) — Interactive Listener / Trivia / Voice Notes
                      </label>
                      <textarea
                        rows={3}
                        value={hourDraft.segment3Script}
                        onChange={(e) => setHourDraft({ ...hourDraft, segment3Script: e.target.value })}
                        className="w-full rounded-xl bg-white/5 border border-white/15 p-2.5 text-xs text-white font-mono leading-relaxed"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                        Segment 4 (:45–:59) — Wrap-Up &amp; Next-Hour Handover
                      </label>
                      <textarea
                        rows={2}
                        value={hourDraft.segment4Script}
                        onChange={(e) => setHourDraft({ ...hourDraft, segment4Script: e.target.value })}
                        className="w-full rounded-xl bg-white/5 border border-white/15 p-2.5 text-xs text-white font-mono leading-relaxed"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div>
                      <label className="text-[10px] text-white/65 block mb-1">Ad Pod A (:14–:15)</label>
                      <input
                        type="text"
                        value={hourDraft.podA}
                        onChange={(e) => setHourDraft({ ...hourDraft, podA: e.target.value })}
                        className="w-full min-h-[34px] rounded-lg bg-white/5 border border-white/15 px-2 text-[11px] text-white"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-white/65 block mb-1">Ad Pod B (:29–:30)</label>
                      <input
                        type="text"
                        value={hourDraft.podB}
                        onChange={(e) => setHourDraft({ ...hourDraft, podB: e.target.value })}
                        className="w-full min-h-[34px] rounded-lg bg-white/5 border border-white/15 px-2 text-[11px] text-white"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-white/65 block mb-1">Ad Pod C (:44–:45)</label>
                      <input
                        type="text"
                        value={hourDraft.podC}
                        onChange={(e) => setHourDraft({ ...hourDraft, podC: e.target.value })}
                        className="w-full min-h-[34px] rounded-lg bg-white/5 border border-white/15 px-2 text-[11px] text-white"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={savingHour}
                    className="w-full min-h-[42px] rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5"
                  >
                    <Save className="h-4 w-4" />
                    <span>{savingHour ? 'Saving Script Block...' : `Save Hour ${String(hourDraft.hourIndex).padStart(2, '0')}:00 CAT Script`}</span>
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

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
              {channels.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.name}
                  {c.format === 'music_mix' ? ' [Music Mix]' : ''}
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

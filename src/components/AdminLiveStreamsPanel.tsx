import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Edit3,
  ExternalLink,
  Link2,
  Pause,
  Play,
  Plus,
  Radio,
  Save,
  Settings,
  Square,
  Trash2,
  Tv,
  Users,
  Video,
  X,
  Youtube,
} from 'lucide-react';
import { BrandAccountSummary, BrandLiveStream, LiveStreamSettings } from '../types';

interface AdminLiveStreamsPanelProps {
  token: string;
  streams: BrandLiveStream[];
  brandAccounts: BrandAccountSummary[];
  liveStreamSettings: LiveStreamSettings;
  campaigns: Array<Record<string, unknown>>;
  onRefresh: () => Promise<void> | void;
  onRefreshGlobal: () => void;
}

interface YouTubeValidationResult {
  valid: boolean;
  kind: 'video' | 'channel_live' | null;
  videoId: string | null;
  channelId: string | null;
  watchUrl: string | null;
  embedUrl: string | null;
  thumbnailUrl: string | null;
  error?: string;
}

export const AdminLiveStreamsPanel: React.FC<AdminLiveStreamsPanelProps> = ({
  token,
  streams,
  brandAccounts,
  liveStreamSettings,
  campaigns,
  onRefresh,
  onRefreshGlobal,
}) => {
  const [filterBrand, setFilterBrand] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Global admin live-streaming setup state
  const [gPerMin, setGPerMin] = useState(String(liveStreamSettings.gbuzzPerMin));
  const [gJoinBonus, setGJoinBonus] = useState(String(liveStreamSettings.joinBonusGbuzz));
  const [gDailyCap, setGDailyCap] = useState(String(liveStreamSettings.dailyMinutesCap));
  const [gReqPhone, setGReqPhone] = useState(Boolean(liveStreamSettings.requirePhoneVerified));
  const [gDefaultYt, setGDefaultYt] = useState(liveStreamSettings.youtubeDefaultChannelUrl || '');
  const [gRtmpBase, setGRtmpBase] = useState(liveStreamSettings.rtmpIngestBase || 'rtmp://a.rtmp.youtube.com/live2');

  useEffect(() => {
    setGPerMin(String(liveStreamSettings.gbuzzPerMin));
    setGJoinBonus(String(liveStreamSettings.joinBonusGbuzz));
    setGDailyCap(String(liveStreamSettings.dailyMinutesCap));
    setGReqPhone(Boolean(liveStreamSettings.requirePhoneVerified));
    setGDefaultYt(liveStreamSettings.youtubeDefaultChannelUrl || '');
    setGRtmpBase(liveStreamSettings.rtmpIngestBase || 'rtmp://a.rtmp.youtube.com/live2');
  }, [liveStreamSettings]);

  // Full-screen Stream Builder / YouTube Linker Overlay state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [brandUserId, setBrandUserId] = useState<string>(() => String(brandAccounts[0]?.id || ''));
  const [brandNameOverride, setBrandNameOverride] = useState('');
  const [campaignId, setCampaignId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('FMCG & Retail');
  const [sourceType, setSourceType] = useState<'youtube_live' | 'direct_video' | 'studio_camera'>('youtube_live');
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [ytPreview, setYtPreview] = useState<YouTubeValidationResult | null>(null);
  const [validatingYt, setValidatingYt] = useState(false);
  const [streamUrl, setStreamUrl] = useState('');
  const [rtmpIngestUrl, setRtmpIngestUrl] = useState(liveStreamSettings.rtmpIngestBase || 'rtmp://a.rtmp.youtube.com/live2');
  const [streamKey, setStreamKey] = useState('');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [streamStatus, setStreamStatus] = useState<BrandLiveStream['status']>('live');
  const [scheduledStartAt, setScheduledStartAt] = useState('');
  const [gbuzzPerMin, setGbuzzPerMin] = useState(String(liveStreamSettings.gbuzzPerMin));
  const [joinBonusGbuzz, setJoinBonusGbuzz] = useState(String(liveStreamSettings.joinBonusGbuzz));
  const [maxGbuzzPerViewer, setMaxGbuzzPerViewer] = useState('40');
  const [requirePhoneVerified, setRequirePhoneVerified] = useState(liveStreamSettings.requirePhoneVerified);
  const [isFeatured, setIsFeatured] = useState(true);
  const [chatEnabled, setChatEnabled] = useState(true);
  const [moderationNotes, setModerationNotes] = useState('');

  useEffect(() => {
    if (!editorOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEditorOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editorOpen]);

  const distinctCompanies = useMemo(
    () => Array.from(new Set(streams.map((s) => s.brand_name))).sort(),
    [streams]
  );

  const filteredStreams = useMemo(
    () =>
      streams.filter((s) => {
        if (filterBrand !== 'all' && s.brand_name !== filterBrand) return false;
        if (filterStatus !== 'all' && s.status !== filterStatus) return false;
        return true;
      }),
    [streams, filterBrand, filterStatus]
  );

  const openCreateOverlay = () => {
    const firstBrand = brandAccounts[0];
    setEditingId(null);
    setBrandUserId(firstBrand ? String(firstBrand.id) : '');
    setBrandNameOverride(firstBrand?.company_name || firstBrand?.display_name || '');
    setCampaignId('');
    setTitle('');
    setDescription('');
    setCategory('FMCG & Retail');
    setSourceType('youtube_live');
    setYoutubeUrl(liveStreamSettings.youtubeDefaultChannelUrl || '');
    setYtPreview(null);
    setStreamUrl('');
    setRtmpIngestUrl(liveStreamSettings.rtmpIngestBase || 'rtmp://a.rtmp.youtube.com/live2');
    setStreamKey('');
    setThumbnailUrl('');
    setStreamStatus('live');
    setScheduledStartAt('');
    setGbuzzPerMin(String(liveStreamSettings.gbuzzPerMin));
    setJoinBonusGbuzz(String(liveStreamSettings.joinBonusGbuzz));
    setMaxGbuzzPerViewer('40');
    setRequirePhoneVerified(liveStreamSettings.requirePhoneVerified);
    setIsFeatured(true);
    setChatEnabled(true);
    setModerationNotes('');
    setError(null);
    setEditorOpen(true);
  };

  const openEditOverlay = (s: BrandLiveStream) => {
    setEditingId(s.id);
    setBrandUserId(String(s.brand_user_id));
    setBrandNameOverride(s.brand_name);
    setCampaignId(s.campaign_id ? String(s.campaign_id) : '');
    setTitle(s.title);
    setDescription(s.description || '');
    setCategory(s.category || 'Brand Showcase');
    setSourceType(s.source_type);
    setYoutubeUrl(s.youtube_url || '');
    setYtPreview(
      s.source_type === 'youtube_live' && s.stream_url
        ? {
            valid: true,
            kind: s.youtube_video_id ? 'video' : 'channel_live',
            videoId: s.youtube_video_id,
            channelId: s.youtube_channel_id,
            watchUrl: s.youtube_url,
            embedUrl: s.stream_url,
            thumbnailUrl: s.thumbnail_url,
          }
        : null
    );
    setStreamUrl(s.source_type === 'direct_video' ? s.stream_url || '' : '');
    setRtmpIngestUrl(s.rtmp_ingest_url || liveStreamSettings.rtmpIngestBase || 'rtmp://a.rtmp.youtube.com/live2');
    setStreamKey('');
    setThumbnailUrl(s.thumbnail_url || '');
    setStreamStatus(s.status);
    setScheduledStartAt(s.scheduled_start_at ? s.scheduled_start_at.slice(0, 16) : '');
    setGbuzzPerMin(String(s.gbuzz_per_min));
    setJoinBonusGbuzz(String(s.join_bonus_gbuzz));
    setMaxGbuzzPerViewer(String(s.max_gbuzz_per_viewer));
    setRequirePhoneVerified(s.require_phone_verified === 1);
    setIsFeatured(s.is_featured === 1);
    setChatEnabled(s.chat_enabled === 1);
    setModerationNotes(s.moderation_notes || '');
    setError(null);
    setEditorOpen(true);
  };

  const handleValidateYouTube = async (inputUrl?: string) => {
    const targetUrl = (inputUrl !== undefined ? inputUrl : youtubeUrl).trim();
    if (!targetUrl) {
      setError('Paste a Google YouTube Live URL or video ID first.');
      return;
    }
    setValidatingYt(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/live-streams/validate-youtube', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ url: targetUrl }),
      });
      const data = (await res.json()) as YouTubeValidationResult;
      setYtPreview(data);
      if (data.valid) {
        if (data.watchUrl) setYoutubeUrl(data.watchUrl);
        if (!thumbnailUrl && data.thumbnailUrl) setThumbnailUrl(data.thumbnailUrl);
      } else {
        setError(data.error || 'Could not validate YouTube URL.');
      }
    } catch {
      setError('Failed to validate YouTube URL.');
    } finally {
      setValidatingYt(false);
    }
  };

  const handleSaveGlobalSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/admin/live-streams/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          gbuzzPerMin: Number(gPerMin),
          joinBonusGbuzz: Number(gJoinBonus),
          dailyMinutesCap: Number(gDailyCap),
          requirePhoneVerified: gReqPhone,
          youtubeDefaultChannelUrl: gDefaultYt.trim(),
          rtmpIngestBase: gRtmpBase.trim(),
        }),
      });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error || 'Failed to save global settings');
      setStatusMsg('Global live streaming & YouTube defaults updated.');
      await onRefresh();
      onRefreshGlobal();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveStream = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setStatusMsg(null);
    try {
      const payload = {
        brandUserId: Number(brandUserId),
        brandName: brandNameOverride.trim() || null,
        campaignId: campaignId ? Number(campaignId) : null,
        title: title.trim(),
        description: description.trim(),
        category: category.trim(),
        sourceType,
        youtubeUrl: sourceType === 'youtube_live' ? youtubeUrl.trim() : null,
        streamUrl: sourceType === 'direct_video' ? streamUrl.trim() : null,
        rtmpIngestUrl: rtmpIngestUrl.trim() || null,
        streamKey: streamKey.trim() || null,
        thumbnailUrl: thumbnailUrl.trim() || null,
        status: streamStatus,
        scheduledStartAt: scheduledStartAt ? new Date(scheduledStartAt).toISOString() : null,
        gbuzzPerMin: Number(gbuzzPerMin),
        joinBonusGbuzz: Number(joinBonusGbuzz),
        maxGbuzzPerViewer: Number(maxGbuzzPerViewer),
        requirePhoneVerified,
        isFeatured,
        chatEnabled,
        moderationNotes: moderationNotes.trim() || null,
      };
      const url = editingId ? `/api/admin/live-streams/${editingId}` : '/api/admin/live-streams';
      const method = editingId ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error || 'Failed to save live stream');
      setEditorOpen(false);
      setStatusMsg(editingId ? 'Live stream updated and synced.' : 'New company live stream created!');
      await onRefresh();
      onRefreshGlobal();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save live stream');
    } finally {
      setBusy(false);
    }
  };

  const handleQuickStatus = async (streamId: number, status: BrandLiveStream['status']) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/live-streams/${streamId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status }),
      });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error || 'Status update failed');
      setStatusMsg(`Stream #${streamId} marked ${status.toUpperCase()}.`);
      await onRefresh();
      onRefreshGlobal();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to change status');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteStream = async (streamId: number) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/live-streams/${streamId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error || 'Delete failed');
      setStatusMsg(`Stream #${streamId} deleted.`);
      await onRefresh();
      onRefreshGlobal();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setBusy(false);
    }
  };

  const liveCount = streams.filter((s) => s.status === 'live').length;
  const totalViewers = streams.reduce((acc, s) => acc + Number(s.viewer_count || 0), 0);
  const totalAwarded = streams.reduce((acc, s) => acc + Number(s.total_gbuzz_awarded || 0), 0);

  return (
    <div className="space-y-5">
      {/* Header & KPI Strip */}
      <div className="glass-card rounded-3xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <Tv className="h-5 w-5 text-rose-400" />
              <span>Multi-Company Video Live Streaming &amp; YouTube Setup</span>
            </h2>
            <p className="text-xs text-[#B9AECB]">
              Link Google YouTube Live streams, direct video feeds, or studio cameras across multiple brands and configure shopper GBuzz rewards.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateOverlay}
            className="min-h-[44px] px-4 rounded-xl bg-gradient-to-r from-rose-500 to-amber-400 text-slate-950 font-extrabold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 ios-press"
          >
            <Plus className="h-4 w-4" />
            <span>New Company Live Stream</span>
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <div className="rounded-2xl bg-black/30 border border-white/10 p-3.5">
            <div className="text-[11px] text-[#B9AECB]">Active Live Feeds</div>
            <div className="font-mono-num text-xl font-bold text-rose-400 mt-0.5">{liveCount}</div>
          </div>
          <div className="rounded-2xl bg-black/30 border border-white/10 p-3.5">
            <div className="text-[11px] text-[#B9AECB]">Companies Streaming</div>
            <div className="font-mono-num text-xl font-bold text-white mt-0.5">{distinctCompanies.length}</div>
          </div>
          <div className="rounded-2xl bg-black/30 border border-white/10 p-3.5">
            <div className="text-[11px] text-[#B9AECB]">Live Viewers Connected</div>
            <div className="font-mono-num text-xl font-bold text-emerald-400 mt-0.5">{totalViewers}</div>
          </div>
          <div className="rounded-2xl bg-black/30 border border-white/10 p-3.5">
            <div className="text-[11px] text-[#B9AECB]">Total GBuzz Awarded</div>
            <div className="font-mono-num text-xl font-bold text-amber-300 mt-0.5">{totalAwarded.toLocaleString()}</div>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-400/35 bg-rose-500/15 p-3 text-xs text-rose-200">{error}</div>
      )}
      {statusMsg && (
        <div className="rounded-2xl border border-emerald-400/35 bg-emerald-500/15 p-3 text-xs text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Streams Directory */}
        <div className="lg:col-span-8 glass-card rounded-3xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-base font-bold text-white">
              All Company Live Streams ({filteredStreams.length})
            </h3>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                value={filterBrand}
                onChange={(e) => setFilterBrand(e.target.value)}
                className="min-h-[38px] rounded-xl bg-[#120924] border border-white/15 px-2.5 text-white"
              >
                <option value="all">All Companies</option>
                {distinctCompanies.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="min-h-[38px] rounded-xl bg-[#120924] border border-white/15 px-2.5 text-white"
              >
                <option value="all">All Statuses</option>
                <option value="live">Live Now</option>
                <option value="scheduled">Scheduled</option>
                <option value="paused">Paused</option>
                <option value="draft">Draft</option>
                <option value="ended">Ended</option>
              </select>
            </div>
          </div>

          <div className="space-y-3">
            {filteredStreams.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-black/25 p-8 text-center text-xs text-[#B9AECB]">
                No streams match this filter. Click &ldquo;New Company Live Stream&rdquo; to link YouTube or configure a company broadcast.
              </div>
            ) : (
              filteredStreams.map((s) => (
                <div
                  key={s.id}
                  className="rounded-2xl border border-white/10 bg-black/25 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                      <span
                        className={`px-2 py-0.5 rounded-md uppercase ${
                          s.status === 'live'
                            ? 'bg-rose-500/25 text-rose-200 border border-rose-400/40'
                            : s.status === 'scheduled'
                            ? 'bg-amber-500/20 text-amber-200 border border-amber-400/35'
                            : 'bg-white/10 text-white/75'
                        }`}
                      >
                        {s.status}
                      </span>
                      <span className="text-emerald-300">{s.brand_name}</span>
                      <span className="text-white/40">·</span>
                      <span className="text-white/70">
                        {s.source_type === 'youtube_live'
                          ? 'YouTube Live'
                          : s.source_type === 'studio_camera'
                          ? 'Studio Camera'
                          : 'Direct Video'}
                      </span>
                      {s.is_featured === 1 && <span className="text-amber-300">Featured</span>}
                    </div>
                    <div className="font-display text-sm font-bold text-white truncate">{s.title}</div>
                    <div className="text-[11px] font-mono-num text-[#B9AECB] flex flex-wrap items-center gap-3">
                      <span className="flex items-center gap-1">
                        <Users className="h-3 w-3 text-emerald-400" />
                        {s.viewer_count} watching (peak {s.peak_viewers})
                      </span>
                      <span>
                        +{s.join_bonus_gbuzz} join · +{s.gbuzz_per_min}/min · {s.total_gbuzz_awarded} awarded
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {s.status !== 'live' ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleQuickStatus(s.id, 'live')}
                        className="min-h-[36px] px-2.5 rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs flex items-center gap-1"
                      >
                        <Play className="h-3.5 w-3.5" />
                        <span>Go Live</span>
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleQuickStatus(s.id, 'paused')}
                          className="min-h-[36px] px-2.5 rounded-xl bg-amber-400/20 border border-amber-400/35 text-amber-200 font-bold text-xs flex items-center gap-1"
                        >
                          <Pause className="h-3.5 w-3.5" />
                          <span>Pause</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleQuickStatus(s.id, 'ended')}
                          className="min-h-[36px] px-2.5 rounded-xl bg-rose-500/20 border border-rose-400/35 text-rose-200 font-bold text-xs flex items-center gap-1"
                        >
                          <Square className="h-3.5 w-3.5" />
                          <span>End</span>
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => openEditOverlay(s)}
                      className="min-h-[36px] px-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold text-xs flex items-center gap-1"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>Setup</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDeleteStream(s.id)}
                      aria-label={`Delete ${s.title}`}
                      className="min-h-[36px] min-w-[36px] rounded-xl bg-white/5 hover:bg-rose-500/25 text-white/70 hover:text-rose-200 flex items-center justify-center"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Global Admin Live Streaming & YouTube Defaults */}
        <form onSubmit={handleSaveGlobalSettings} className="lg:col-span-4 glass-card rounded-3xl p-5 space-y-3.5">
          <div className="flex items-center gap-2">
            <Settings className="h-4 w-4 text-amber-400" />
            <h3 className="font-display text-base font-bold text-white">Global Live Setup &amp; Rewards</h3>
          </div>
          <p className="text-xs text-[#B9AECB]">
            Platform defaults applied when companies or admins launch new live video broadcasts.
          </p>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div>
              <label className="block text-[11px] text-white/70 mb-1">GBuzz / min</label>
              <input
                type="number"
                min={0}
                max={50}
                value={gPerMin}
                onChange={(e) => setGPerMin(e.target.value)}
                className="w-full min-h-[40px] rounded-xl bg-white/5 border border-white/15 px-3 font-mono-num text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-white/70 mb-1">Join bonus GBuzz</label>
              <input
                type="number"
                min={0}
                max={50}
                value={gJoinBonus}
                onChange={(e) => setGJoinBonus(e.target.value)}
                className="w-full min-h-[40px] rounded-xl bg-white/5 border border-white/15 px-3 font-mono-num text-white"
              />
            </div>
          </div>

          <div className="text-xs">
            <label className="block text-[11px] text-white/70 mb-1">Daily rewarded watch cap (minutes/user)</label>
            <input
              type="number"
              min={1}
              max={240}
              value={gDailyCap}
              onChange={(e) => setGDailyCap(e.target.value)}
              className="w-full min-h-[40px] rounded-xl bg-white/5 border border-white/15 px-3 font-mono-num text-white"
            />
          </div>

          <div className="text-xs">
            <label className="block text-[11px] text-white/70 mb-1">Default Google YouTube Channel / Live URL</label>
            <input
              type="text"
              value={gDefaultYt}
              onChange={(e) => setGDefaultYt(e.target.value)}
              placeholder="https://www.youtube.com/channel/UC..."
              className="w-full min-h-[40px] rounded-xl bg-white/5 border border-white/15 px-3 text-white"
            />
          </div>

          <div className="text-xs">
            <label className="block text-[11px] text-white/70 mb-1">YouTube / RTMP Ingest Server Base</label>
            <input
              type="text"
              value={gRtmpBase}
              onChange={(e) => setGRtmpBase(e.target.value)}
              className="w-full min-h-[40px] rounded-xl bg-white/5 border border-white/15 px-3 font-mono-num text-white"
            />
          </div>

          <label className="flex items-center gap-2.5 text-xs text-white/85 pt-1 cursor-pointer">
            <input
              type="checkbox"
              checked={gReqPhone}
              onChange={(e) => setGReqPhone(e.target.checked)}
              className="h-4 w-4 rounded accent-emerald-500"
            />
            <span>Require +260 phone verification before earning live GBuzz</span>
          </label>

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-2"
          >
            <Save className="h-4 w-4" />
            <span>Save Global Live Settings</span>
          </button>
        </form>
      </div>

      {/* Full-Screen Admin Live Stream Setup & Google YouTube Linker Overlay */}
      {editorOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Live stream setup and YouTube linker"
          className="fixed inset-0 z-[75] bg-[#090811]/98 backdrop-blur-2xl flex flex-col text-white overflow-y-auto"
        >
          <div className="sticky top-0 z-20 border-b border-white/10 bg-[#090811]/95 backdrop-blur-xl">
            <div className="mx-auto max-w-5xl px-5 h-16 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Youtube className="h-5 w-5 text-rose-400" />
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                    Admin Live Broadcast Setup
                  </div>
                  <h3 className="font-display text-base font-extrabold text-white">
                    {editingId ? `Edit Live Stream #${editingId}` : 'Configure New Company Live Stream & YouTube Link'}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="min-h-[44px] px-3.5 rounded-2xl bg-white/10 hover:bg-white/20 text-xs font-bold flex items-center gap-1.5"
              >
                <X className="h-4 w-4" />
                <span>Close</span>
              </button>
            </div>
          </div>

          <form onSubmit={handleSaveStream} className="flex-1 mx-auto w-full max-w-5xl px-5 py-6 space-y-5">
            {error && (
              <div className="rounded-2xl border border-rose-400/35 bg-rose-500/15 p-3 text-xs text-rose-200">{error}</div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-white/75 mb-1">Company / Brand Account</label>
                <select
                  value={brandUserId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setBrandUserId(nextId);
                    const acc = brandAccounts.find((b) => String(b.id) === nextId);
                    if (acc) setBrandNameOverride(acc.company_name || acc.display_name);
                  }}
                  className="w-full min-h-[44px] rounded-xl bg-[#120924] border border-white/15 px-3 text-sm text-white"
                >
                  {brandAccounts.map((b) => (
                    <option key={b.id} value={String(b.id)}>
                      {b.company_name || b.display_name} ({b.email || b.role})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-white/75 mb-1">Public Brand / Company Name</label>
                <input
                  type="text"
                  required
                  value={brandNameOverride}
                  onChange={(e) => setBrandNameOverride(e.target.value)}
                  placeholder="e.g. Trade Kings Zambia"
                  className="w-full min-h-[44px] rounded-xl bg-white/5 border border-white/15 px-3 text-sm text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2">
                <label className="block text-xs text-white/75 mb-1">Broadcast Title</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Boom Detergent Live Factory Tour & Instant GBuzz Drop"
                  className="w-full min-h-[44px] rounded-xl bg-white/5 border border-white/15 px-3 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-white/75 mb-1">Linked Reward Pool Campaign</label>
                <select
                  value={campaignId}
                  onChange={(e) => setCampaignId(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl bg-[#120924] border border-white/15 px-3 text-sm text-white"
                >
                  <option value="">Platform Wallet Pool (No Campaign Required)</option>
                  {campaigns.map((c) => (
                    <option key={String(c.id)} value={String(c.id)}>
                      #{String(c.id)} {String(c.brand_name)} — {String(c.title)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs text-white/75 mb-1">Source Type</label>
                <select
                  value={sourceType}
                  onChange={(e) => setSourceType(e.target.value as 'youtube_live' | 'direct_video' | 'studio_camera')}
                  className="w-full min-h-[44px] rounded-xl bg-[#120924] border border-white/15 px-3 text-sm text-white"
                >
                  <option value="youtube_live">Google YouTube Live</option>
                  <option value="direct_video">Direct Video / HLS Stream URL</option>
                  <option value="studio_camera">In-Browser Studio Camera</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-white/75 mb-1">Category</label>
                <input
                  type="text"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl bg-white/5 border border-white/15 px-3 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-white/75 mb-1">Broadcast Status</label>
                <select
                  value={streamStatus}
                  onChange={(e) => setStreamStatus(e.target.value as BrandLiveStream['status'])}
                  className="w-full min-h-[44px] rounded-xl bg-[#120924] border border-white/15 px-3 text-sm text-white"
                >
                  <option value="live">Live On Air Now</option>
                  <option value="scheduled">Scheduled Upcoming</option>
                  <option value="paused">Paused</option>
                  <option value="draft">Draft (Hidden)</option>
                  <option value="ended">Ended</option>
                </select>
              </div>
            </div>

            {/* Google YouTube Live Setup Wizard inside Admin Setup */}
            {sourceType === 'youtube_live' && (
              <div className="rounded-3xl border border-rose-400/30 bg-rose-500/8 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Youtube className="h-5 w-5 text-rose-400" />
                    <span className="font-display text-sm font-bold text-white">
                      Google YouTube Live Linking &amp; Studio Ingest
                    </span>
                  </div>
                  <a
                    href="https://studio.youtube.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[36px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white flex items-center gap-1.5"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Open YouTube Studio</span>
                  </a>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    required
                    value={youtubeUrl}
                    onChange={(e) => setYoutubeUrl(e.target.value)}
                    placeholder="Paste YouTube Live URL, Video ID, youtu.be link, or Channel Live URL..."
                    className="flex-1 min-h-[44px] rounded-xl bg-black/40 border border-white/15 px-3 text-sm text-white"
                  />
                  <button
                    type="button"
                    disabled={validatingYt}
                    onClick={() => void handleValidateYouTube()}
                    className="min-h-[44px] px-4 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-bold text-xs flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <Link2 className="h-4 w-4" />
                    <span>{validatingYt ? 'Validating...' : 'Validate & Link YouTube'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block text-[11px] text-white/70 mb-1">YouTube RTMP Ingest URL (for OBS/Encoder)</label>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={rtmpIngestUrl}
                        onChange={(e) => setRtmpIngestUrl(e.target.value)}
                        className="flex-1 min-h-[40px] rounded-xl bg-black/40 border border-white/15 px-3 font-mono-num text-white"
                      />
                      <button
                        type="button"
                        onClick={() => void navigator.clipboard?.writeText(rtmpIngestUrl)}
                        aria-label="Copy RTMP URL"
                        className="min-h-[40px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-white"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] text-white/70 mb-1">YouTube Stream Key (Stored Masked)</label>
                    <input
                      type="password"
                      value={streamKey}
                      onChange={(e) => setStreamKey(e.target.value)}
                      placeholder="Paste YouTube stream key to mask & attach..."
                      className="w-full min-h-[40px] rounded-xl bg-black/40 border border-white/15 px-3 font-mono-num text-white"
                    />
                  </div>
                </div>

                {ytPreview?.valid && ytPreview.embedUrl && (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>
                        Verified YouTube Embed Ready ({ytPreview.videoId || ytPreview.channelId})
                      </span>
                    </div>
                    <div className="aspect-video max-w-md rounded-2xl overflow-hidden border border-white/15 bg-black">
                      <iframe
                        src={ytPreview.embedUrl}
                        title="YouTube Live Setup Preview"
                        allow="accelerometer; autoplay; encrypted-media; picture-in-picture"
                        className="h-full w-full border-0"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {sourceType === 'direct_video' && (
              <div>
                <label className="block text-xs text-white/75 mb-1">Direct Video / HLS Stream URL (HTTPS)</label>
                <input
                  type="url"
                  required
                  value={streamUrl}
                  onChange={(e) => setStreamUrl(e.target.value)}
                  placeholder="https://cdn.example.zm/live/stream.m3u8 or .mp4"
                  className="w-full min-h-[44px] rounded-xl bg-white/5 border border-white/15 px-3 text-sm text-white"
                />
              </div>
            )}

            {sourceType === 'studio_camera' && (
              <div className="rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-4 text-xs text-emerald-100 flex items-center gap-2.5">
                <Video className="h-5 w-5 text-emerald-400 shrink-0" />
                <span>
                  This broadcast uses Zoin Studio Camera WebSocket streaming—once saved, the company can click &ldquo;Broadcast Camera Live&rdquo; directly in Brand Portal!
                </span>
              </div>
            )}

            <div>
              <label className="block text-xs text-white/75 mb-1">Stream Description</label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Tell shoppers what products, promos, and GBuzz drops are live..."
                className="w-full rounded-xl bg-white/5 border border-white/15 p-3 text-sm text-white"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-white/75 mb-1">Cover / Poster Image URL (optional)</label>
                <input
                  type="text"
                  value={thumbnailUrl}
                  onChange={(e) => setThumbnailUrl(e.target.value)}
                  placeholder="Auto-filled from YouTube or paste HTTPS / /uploads/ URL"
                  className="w-full min-h-[44px] rounded-xl bg-white/5 border border-white/15 px-3 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-white/75 mb-1">Scheduled Start (optional)</label>
                <input
                  type="datetime-local"
                  value={scheduledStartAt}
                  onChange={(e) => setScheduledStartAt(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl bg-white/5 border border-white/15 px-3 text-sm text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs text-white/75 mb-1">GBuzz earned per minute</label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={gbuzzPerMin}
                  onChange={(e) => setGbuzzPerMin(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl bg-white/5 border border-white/15 px-3 font-mono-num text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-white/75 mb-1">Instant login join bonus GBuzz</label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={joinBonusGbuzz}
                  onChange={(e) => setJoinBonusGbuzz(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl bg-white/5 border border-white/15 px-3 font-mono-num text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-white/75 mb-1">Max GBuzz per viewer (0 = daily cap)</label>
                <input
                  type="number"
                  min={0}
                  max={500}
                  value={maxGbuzzPerViewer}
                  onChange={(e) => setMaxGbuzzPerViewer(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl bg-white/5 border border-white/15 px-3 font-mono-num text-sm text-white"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-5 pt-1 text-xs">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isFeatured}
                  onChange={(e) => setIsFeatured(e.target.checked)}
                  className="h-4 w-4 rounded accent-amber-400"
                />
                <span>Featured on Discover Live Hub</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={chatEnabled}
                  onChange={(e) => setChatEnabled(e.target.checked)}
                  className="h-4 w-4 rounded accent-emerald-400"
                />
                <span>Enable live audience chat</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={requirePhoneVerified}
                  onChange={(e) => setRequirePhoneVerified(e.target.checked)}
                  className="h-4 w-4 rounded accent-emerald-400"
                />
                <span>Require +260 verification to earn GBuzz</span>
              </label>
            </div>

            <div>
              <label className="block text-xs text-white/75 mb-1">Admin Moderation Notes (Internal)</label>
              <input
                type="text"
                value={moderationNotes}
                onChange={(e) => setModerationNotes(e.target.value)}
                placeholder="Optional internal compliance or producer notes..."
                className="w-full min-h-[44px] rounded-xl bg-white/5 border border-white/15 px-3 text-sm text-white"
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="min-h-[46px] px-5 rounded-xl border border-white/15 bg-white/5 text-sm font-semibold text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[46px] px-6 rounded-xl bg-gradient-to-r from-emerald-500 to-amber-400 text-slate-950 font-extrabold text-sm flex items-center gap-2"
              >
                <Radio className="h-4 w-4" />
                <span>{busy ? 'Saving...' : editingId ? 'Save Stream Changes' : 'Create & Publish Stream'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

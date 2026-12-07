import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Disc3,
  Edit3,
  FileAudio,
  Filter,
  Globe2,
  Headphones,
  ImagePlus,
  Languages,
  Link2,
  ListMusic,
  MapPin,
  Megaphone,
  MessageSquare,
  Mic,
  Mic2,
  Music,
  Palette,
  Pause,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Tag,
  Timer,
  Trash2,
  Upload,
  User,
  Users,
  Volume2,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import { RadioChannelTopic, RadioRateCard } from '../types';

export interface AdminTrackItem {
  id: number;
  artist_id?: number;
  title: string;
  artist_name: string;
  artist_city: string;
  accent_color?: string | null;
  album_name?: string | null;
  genre?: string | null;
  duration_sec: number;
  bpm?: number;
  motif?: string;
  plays_count?: number;
  cover_image_url?: string | null;
  audio_url?: string | null;
  low_data_audio_url?: string | null;
  audio_size_bytes?: number | null;
  low_data_size_bytes?: number | null;
  uploaded_by?: number | null;
}

export interface AdminChannelItem {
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
  topic_prompt: string;
  accent_color: string;
  cover_image_url: string | null;
  sponsor_name?: string | null;
  language_focus?: string | null;
  active_listeners?: number | null;
  music_interval_sec: number;
  is_active: number;
  sort_order: number;
  episodes_count: number;
  topics?: RadioChannelTopic[];
}

export interface AdminAdvertItem {
  id: number;
  campaign_id: number | null;
  campaign_title: string | null;
  brand_name: string;
  title: string;
  body: string;
  image_url: string;
  claim_code: string | null;
  juzzup_reward: number;
  claims_count: number;
  is_active: number;
}

export interface RadioAdminOverviewData {
  campaigns: Array<Record<string, unknown>>;
  tracks?: AdminTrackItem[];
  unlinkedAudioCount?: number;
  channels?: AdminChannelItem[];
  adverts?: AdminAdvertItem[];
  radioPresenters?: Array<{ name: string; voice: string; tagline: string }>;
  rateCard?: RadioRateCard;
  radioModeration: {
    shoutouts: Array<{ id: number; display_name: string; message: string; status: string }>;
    playlists: Array<{ id: number; display_name: string; title: string; radio_status: string; cover_image_url?: string | null }>;
    comments: Array<{ id: number; display_name: string; body: string; is_hidden: number }>;
  };
}

interface BulkUploadRow {
  key: string;
  title: string;
  artistName: string;
  artistCity: string;
  genre: string;
  albumName?: string;
  audioFile?: File;
  coverFile?: File;
  audioDataUrl?: string;
  audioUrl?: string;
  lowDataAudioUrl?: string;
  durationSec?: number;
  audioSizeBytes?: number;
  lowDataSizeBytes?: number;
  coverDataUrl?: string;
  coverImageUrl?: string;
  fileName?: string;
  fileSizeMb?: string;
}

interface RadioAdminWorkspaceProps {
  token: string;
  overview: RadioAdminOverviewData;
  busy: boolean;
  callAdmin: (url: string, method?: string, body?: unknown, successText?: string) => Promise<unknown>;
  onReloadOverview: () => Promise<void>;
  onRefreshGlobal: () => void;
  onReportMessage: (msg: string | null) => void;
  onReportError: (err: string | null) => void;
}

function parseTrackFilename(filename: string): { artistName: string; title: string } {
  const base = filename.replace(/\.[^/.]+$/, '').replace(/[_]+/g, ' ').trim();
  const dashSplit = base.split(/\s+[-–—]\s+/);
  if (dashSplit.length >= 2) {
    return {
      artistName: dashSplit[0].trim() || 'Zambian Artist',
      title: dashSplit.slice(1).join(' - ').trim() || base,
    };
  }
  return { artistName: 'Zambian Artist', title: base || 'Untitled Track' };
}

function formatDuration(sec: number): string {
  const safe = Math.max(0, Math.round(sec || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatBytesCompact(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

async function parseJsonSafe(res: Response): Promise<Record<string, unknown>> {
  const txt = await res.text();
  try {
    return (txt ? JSON.parse(txt) : {}) as Record<string, unknown>;
  } catch {
    return { error: res.ok ? 'Invalid server response' : `Server error (${res.status}): ${txt.slice(0, 120)}` };
  }
}

const MOTIF_OPTIONS = [
  { value: 'copperbelt', label: 'Copperbelt Amber' },
  { value: 'lusaka', label: 'Lusaka Skyline' },
  { value: 'victoria', label: 'Victoria Mist' },
  { value: 'sunset', label: 'Cairo Sunset' },
  { value: 'emerald', label: 'Emerald Grove' },
  { value: 'river', label: 'Zambezi River' },
  { value: 'neon', label: 'Kitwe Lights' },
  { value: 'groove', label: 'Weekend Groove' },
  { value: 'sunrise', label: 'Savanna Sunrise' },
  { value: 'copper', label: 'Copper Acoustic' },
];

const GENRE_PRESETS = [
  'Zed Afro-Pop',
  'Kalindula Fusion',
  'Zed Hip-Hop / R&B',
  'Gospel & Worship',
  'Amapiano Zed',
  'Afrobeats',
  'Acoustic Soul',
  'Rhodesian & Zamrock',
];

const CHANNEL_ACCENT_SWATCHES = ['#10B981', '#F59E0B', '#FB923C', '#38BDF8', '#A855F7', '#F43F5E'];

export const RadioAdminWorkspace: React.FC<RadioAdminWorkspaceProps> = ({
  token,
  overview,
  busy,
  callAdmin,
  onReloadOverview,
  onRefreshGlobal,
  onReportMessage,
  onReportError,
}) => {
  const [section, setSection] = useState<'stations' | 'music' | 'topics' | 'adverts'>('stations');

  // ==================== MUSIC LIBRARY & TRACK EDITING STATE ====================
  const [uploadQueue, setUploadQueue] = useState<BulkUploadRow[]>([]);
  const [autoPublishOnSelect, setAutoPublishOnSelect] = useState(true);
  const [bulkUploading, setBulkUploading] = useState(false);
  const [enrichingOnline, setEnrichingOnline] = useState(false);
  const [bulkProgress, setBulkProgress] = useState<string | null>(null);
  const [musicFeedback, setMusicFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [aiFillingCovers, setAiFillingCovers] = useState(false);
  const [optimizingAudio, setOptimizingAudio] = useState(false);
  const [recoveringUnlinked, setRecoveringUnlinked] = useState(false);
  const [optimizingSingleTrackId, setOptimizingSingleTrackId] = useState<number | null>(null);
  const [updatingTrackId, setUpdatingTrackId] = useState<number | null>(null);
  const [editingCoverUrlTrackId, setEditingCoverUrlTrackId] = useState<number | null>(null);
  const [coverUrlDraft, setCoverUrlDraft] = useState('');

  // Music Search, Filter, Sort & Bulk Selection
  const [trackSearch, setTrackSearch] = useState('');
  const [trackFilter, setTrackFilter] = useState<'all' | 'uploaded' | 'needs_low_data' | 'missing_cover'>('all');
  const [trackSort, setTrackSort] = useState<'newest' | 'plays' | 'title' | 'duration'>('newest');
  const [selectedTrackIds, setSelectedTrackIds] = useState<number[]>([]);
  const [confirmDeleteTrackId, setConfirmDeleteTrackId] = useState<number | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [bulkGenreDraft, setBulkGenreDraft] = useState('Zed Afro-Pop');
  const [bulkActionBusy, setBulkActionBusy] = useState(false);

  // Full Track Editor Modal state
  const [editingTrack, setEditingTrack] = useState<AdminTrackItem | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editArtistName, setEditArtistName] = useState('');
  const [editArtistCity, setEditArtistCity] = useState('');
  const [editAlbumName, setEditAlbumName] = useState('');
  const [editGenre, setEditGenre] = useState('Zed Afro-Pop');
  const [editDurationSec, setEditDurationSec] = useState('210');
  const [editBpm, setEditBpm] = useState('108');
  const [editMotif, setEditMotif] = useState('copperbelt');
  const [editCoverUrl, setEditCoverUrl] = useState('');
  const [editClearCover, setEditClearCover] = useState(false);
  const [editAudioUrl, setEditAudioUrl] = useState('');
  const [editLowDataAudioUrl, setEditLowDataAudioUrl] = useState('');
  const [editAudioBytes, setEditAudioBytes] = useState<number | null>(null);
  const [editLowDataBytes, setEditLowDataBytes] = useState<number | null>(null);
  const [editAudioUploading, setEditAudioUploading] = useState(false);
  const [editCoverUploading, setEditCoverUploading] = useState(false);
  const [editResetPlays, setEditResetPlays] = useState(false);
  const [savingTrackEdit, setSavingTrackEdit] = useState(false);
  const [confirmModalDelete, setConfirmModalDelete] = useState(false);

  // Live Track Audition Player
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playingTrackId, setPlayingTrackId] = useState<number | null>(null);
  const [previewQuality, setPreviewQuality] = useState<'standard' | 'low_data'>('standard');
  const [audioProgress, setAudioProgress] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);

  // ==================== CHANNELS & TOPICS STATE ====================
  const [editingChannelId, setEditingChannelId] = useState<number | null>(null);
  const [editingChannelSlug, setEditingChannelSlug] = useState<string | null>(null);
  const [chName, setChName] = useState('');
  const [chCategory, setChCategory] = useState('Finance');
  const [chInteractionMode, setChInteractionMode] = useState<'ai_dual' | 'ai_live_interview'>('ai_dual');
  const [chDualHost, setChDualHost] = useState(true);
  const [chHostOneName, setChHostOneName] = useState('Musonda Tembo');
  const [chHostOneVoice, setChHostOneVoice] = useState('Fenrir');
  const [chHostTwoName, setChHostTwoName] = useState('Chipo Bwalya');
  const [chHostTwoVoice, setChHostTwoVoice] = useState('Kore');
  const [chTopicPrompt, setChTopicPrompt] = useState('');
  const [chDescription, setChDescription] = useState('');
  const [chMusicIntervalSec, setChMusicIntervalSec] = useState('210');
  const [chAccentColor, setChAccentColor] = useState('#10B981');
  const [chCoverImageUrl, setChCoverImageUrl] = useState('/src/assets/images/channel_finance_markets_1796551098895.jpg');
  const [chSponsorName, setChSponsorName] = useState('');
  const [chLanguageFocus, setChLanguageFocus] = useState('English');
  const [generatingCoverPreview, setGeneratingCoverPreview] = useState(false);
  const [generatingChannelCoverId, setGeneratingChannelCoverId] = useState<number | null>(null);
  const [generatingEpisodeId, setGeneratingEpisodeId] = useState<number | null>(null);
  const [confirmDeleteChannelId, setConfirmDeleteChannelId] = useState<number | null>(null);
  const [channelFeedback, setChannelFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [selectedTopicChannelId, setSelectedTopicChannelId] = useState<number | null>(() => {
    const firstPodcast = (overview.channels || []).find((c) => c.format === 'podcast_talk') || overview.channels?.[0];
    return firstPodcast ? firstPodcast.id : null;
  });
  const [editingTopicId, setEditingTopicId] = useState<number | null>(null);
  const [tpTitle, setTpTitle] = useState('');
  const [tpBrief, setTpBrief] = useState('');
  const [tpScriptGuidance, setTpScriptGuidance] = useState('');
  const [tpHourSlot, setTpHourSlot] = useState('');
  const [tpMode, setTpMode] = useState<'' | 'ai_dual' | 'ai_live_interview'>('');
  const [tpCoverUrl, setTpCoverUrl] = useState('');
  const [tpAiCover, setTpAiCover] = useState(false);
  const [savingTopic, setSavingTopic] = useState(false);
  const [confirmDeleteTopicId, setConfirmDeleteTopicId] = useState<number | null>(null);

  // ==================== ADVERTS & ON-DEMAND SHOW STATE ====================
  const [adTopic, setAdTopic] = useState('');
  const [adBrand, setAdBrand] = useState('');
  const [adTitle, setAdTitle] = useState('');
  const [adBody, setAdBody] = useState('');
  const [adImageUrl, setAdImageUrl] = useState('');
  const [adCode, setAdCode] = useState('');
  const [adReward, setAdReward] = useState('1');
  const [adCampId, setAdCampId] = useState('');
  const [adSources, setAdSources] = useState<Array<{ title: string; uri: string }>>([]);
  const [adDraftPrompt, setAdDraftPrompt] = useState('');
  const [adDrafting, setAdDrafting] = useState(false);
  const [confirmDeleteAdvertId, setConfirmDeleteAdvertId] = useState<number | null>(null);

  const [radioShowTitle, setRadioShowTitle] = useState('The 17:00 MTN Drive Show');
  const [radioSponsor, setRadioSponsor] = useState('MTN Zambia');
  const [radioMood, setRadioMood] = useState('17:00 Drive Show — Powered by MTN Zambia');
  const [preferredVoice, setPreferredVoice] = useState('');
  const [includeAudio, setIncludeAudio] = useState(true);
  const [dualHost, setDualHost] = useState(true);

  const tracks = useMemo(() => overview.tracks || [], [overview.tracks]);
  const channels = useMemo(() => overview.channels || [], [overview.channels]);
  const adverts = useMemo(() => overview.adverts || [], [overview.adverts]);

  useEffect(() => {
    if (!selectedTopicChannelId && channels.length > 0) {
      const firstPodcast = channels.find((c) => c.format === 'podcast_talk') || channels[0];
      if (firstPodcast) setSelectedTopicChannelId(firstPodcast.id);
    }
  }, [channels, selectedTopicChannelId]);

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
    };
  }, []);

  // ==================== COMPUTED GRAPHICAL STATS ====================
  const musicStats = useMemo(() => {
    const total = tracks.length;
    const withAudio = tracks.filter((t) => Boolean(t.audio_url)).length;
    const lowDataReady = tracks.filter((t) => Boolean(t.low_data_audio_url)).length;
    const pendingOpt = tracks.filter((t) => Boolean(t.audio_url) && !t.low_data_audio_url).length;
    const withCover = tracks.filter((t) => Boolean(t.cover_image_url)).length;
    const missingCover = total - withCover;
    const totalPlays = tracks.reduce((acc, t) => acc + Number(t.plays_count || 0), 0);
    const totalStdBytes = tracks.reduce((acc, t) => acc + Number(t.audio_size_bytes || 0), 0);
    const totalLowBytes = tracks.reduce((acc, t) => acc + Number(t.low_data_size_bytes || 0), 0);
    const lowDataPct = withAudio > 0 ? Math.round((lowDataReady / withAudio) * 100) : 100;
    const coverPct = total > 0 ? Math.round((withCover / total) * 100) : 100;
    return {
      total,
      withAudio,
      lowDataReady,
      pendingOpt,
      withCover,
      missingCover,
      totalPlays,
      totalStdBytes,
      totalLowBytes,
      lowDataPct,
      coverPct,
    };
  }, [tracks]);

  const stationStats = useMemo(() => {
    const totalStations = channels.length;
    const activeStations = channels.filter((c) => c.is_active === 1).length;
    const totalTopics = channels.reduce((acc, c) => acc + (c.topics?.length || 0), 0);
    const totalEpisodes = channels.reduce((acc, c) => acc + Number(c.episodes_count || 0), 0);
    const pendingShoutouts = overview.radioModeration.shoutouts.filter((s) => s.status === 'pending').length;
    const submittedPlaylists = overview.radioModeration.playlists.filter((p) => p.radio_status === 'submitted').length;
    const liveAdverts = adverts.filter((a) => a.is_active === 1).length;
    return {
      totalStations,
      activeStations,
      totalTopics,
      totalEpisodes,
      pendingMod: pendingShoutouts + submittedPlaylists,
      liveAdverts,
    };
  }, [channels, adverts, overview.radioModeration]);

  const filteredTracks = useMemo(() => {
    const q = trackSearch.trim().toLowerCase();
    const base = tracks.filter((t) => {
      if (trackFilter === 'uploaded' && !t.audio_url) return false;
      if (trackFilter === 'needs_low_data' && (!t.audio_url || Boolean(t.low_data_audio_url))) return false;
      if (trackFilter === 'missing_cover' && Boolean(t.cover_image_url)) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.artist_name.toLowerCase().includes(q) ||
        t.artist_city.toLowerCase().includes(q) ||
        (t.genre || '').toLowerCase().includes(q) ||
        (t.album_name || '').toLowerCase().includes(q)
      );
    });
    return [...base].sort((a, b) => {
      if (trackSort === 'plays') return Number(b.plays_count || 0) - Number(a.plays_count || 0);
      if (trackSort === 'title') return a.title.localeCompare(b.title);
      if (trackSort === 'duration') return Number(b.duration_sec || 0) - Number(a.duration_sec || 0);
      return b.id - a.id;
    });
  }, [tracks, trackSearch, trackFilter, trackSort]);

  // ==================== MEDIA UPLOAD HELPERS ====================
  const uploadBinaryMedia = async (
    file: File,
    folder: 'music' | 'covers'
  ): Promise<{
    url: string;
    lowDataUrl?: string | null;
    durationSec?: number | null;
    optimizedBytes?: number | null;
    lowDataBytes?: number | null;
  }> => {
    const res = await fetch('/api/media/upload', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/octet-stream',
        'x-upload-folder': folder,
        'x-file-name': encodeURIComponent(file.name),
        'x-mime-type': file.type || 'application/octet-stream',
      },
      body: file,
    });
    const out = await parseJsonSafe(res);
    if (!res.ok || typeof out.url !== 'string') {
      throw new Error(String(out.error || `Failed to upload ${file.name}`));
    }
    return {
      url: out.url,
      lowDataUrl: typeof out.lowDataUrl === 'string' ? out.lowDataUrl : null,
      durationSec: typeof out.durationSec === 'number' ? out.durationSec : null,
      optimizedBytes: typeof out.optimizedBytes === 'number' ? out.optimizedBytes : null,
      lowDataBytes: typeof out.lowDataBytes === 'number' ? out.lowDataBytes : null,
    };
  };

  // ==================== TRACK AUDITION PLAYER ====================
  const startAudioPreview = (tr: AdminTrackItem, mode: 'standard' | 'low_data' = previewQuality) => {
    const chosenUrl =
      mode === 'low_data' && tr.low_data_audio_url ? tr.low_data_audio_url : tr.audio_url || tr.low_data_audio_url;
    if (!chosenUrl) {
      setMusicFeedback({
        type: 'err',
        text: `"${tr.title}" has metadata only (no audio stream attached yet). Click Edit to attach an MP3/M4A file.`,
      });
      return;
    }

    if (playingTrackId === tr.id && audioRef.current && mode === previewQuality) {
      if (audioRef.current.paused) {
        void audioRef.current.play();
      } else {
        audioRef.current.pause();
        setPlayingTrackId(null);
      }
      return;
    }

    setPreviewQuality(mode);
    if (!audioRef.current) {
      audioRef.current = new Audio();
      audioRef.current.addEventListener('timeupdate', () => {
        if (audioRef.current) {
          setAudioProgress(audioRef.current.currentTime);
          setAudioDuration(audioRef.current.duration || 0);
        }
      });
      audioRef.current.addEventListener('ended', () => {
        setPlayingTrackId(null);
        setAudioProgress(0);
      });
    }
    audioRef.current.src = chosenUrl;
    audioRef.current.currentTime = 0;
    setAudioProgress(0);
    setPlayingTrackId(tr.id);
    void audioRef.current.play().catch(() => {
      setPlayingTrackId(null);
    });
  };

  const stopAudioPreview = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setPlayingTrackId(null);
    setAudioProgress(0);
  };

  useEffect(() => {
    if (uploadQueue.length === 0) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [uploadQueue.length]);

  // ==================== BULK UPLOAD & TRACK HANDLERS ====================
  const handleUploadQueueSubmit = async (rowsOverride?: BulkUploadRow[]) => {
    const queueToPublish = rowsOverride && rowsOverride.length > 0 ? rowsOverride : uploadQueue;
    if (!queueToPublish.length) return;
    onReportError(null);
    onReportMessage(null);
    setMusicFeedback(null);
    setBulkUploading(true);

    let savedCount = 0;
    const failedRows: BulkUploadRow[] = [];
    const errors: string[] = [];

    try {
      for (let i = 0; i < queueToPublish.length; i += 1) {
        const row = queueToPublish[i];
        const label = row.title || row.fileName || `Track ${i + 1}`;
        setBulkProgress(`Uploading & saving track ${i + 1} of ${queueToPublish.length}: ${label} (${savedCount} saved)...`);

        try {
          let uploadedAudioUrl = row.audioUrl;
          let uploadedLowDataUrl = row.lowDataAudioUrl;
          let resolvedDurationSec = row.durationSec;
          let resolvedAudioBytes = row.audioSizeBytes;
          let resolvedLowBytes = row.lowDataSizeBytes;
          if (row.audioFile) {
            const up = await uploadBinaryMedia(row.audioFile, 'music');
            uploadedAudioUrl = up.url;
            uploadedLowDataUrl = up.lowDataUrl || undefined;
            resolvedDurationSec = up.durationSec || undefined;
            resolvedAudioBytes = up.optimizedBytes || undefined;
            resolvedLowBytes = up.lowDataBytes || undefined;
          }

          let uploadedCoverUrl = row.coverImageUrl;
          if (row.coverFile) {
            const upCov = await uploadBinaryMedia(row.coverFile, 'covers');
            uploadedCoverUrl = upCov.url;
          }

          const singleTrackPayload = {
            title: row.title.trim() || 'Untitled Track',
            artistName: row.artistName.trim() || 'Zambian Artist',
            artistCity: row.artistCity.trim() || 'Lusaka',
            genre: row.genre.trim() || 'Zed Afro-Pop',
            albumName: row.albumName?.trim() || undefined,
            durationSec: resolvedDurationSec,
            audioUrl: uploadedAudioUrl,
            lowDataAudioUrl: uploadedLowDataUrl,
            audioSizeBytes: resolvedAudioBytes,
            lowDataSizeBytes: resolvedLowBytes,
            audioDataUrl: uploadedAudioUrl ? undefined : row.audioDataUrl,
            coverImageUrl: uploadedCoverUrl,
            coverDataUrl: uploadedCoverUrl ? undefined : row.coverDataUrl,
          };

          const res = await fetch('/api/admin/tracks/bulk', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ tracks: [singleTrackPayload] }),
          });
          const out = await parseJsonSafe(res);
          if (!res.ok) {
            throw new Error(String(out.error || `Failed to save ${label}`));
          }

          savedCount += 1;
          setUploadQueue((prev) => prev.filter((r) => r.key !== row.key));
          if (savedCount === 1 || savedCount % 3 === 0 || i === queueToPublish.length - 1) {
            void onReloadOverview();
            onRefreshGlobal();
          }
        } catch (trackErr) {
          const msg = trackErr instanceof Error ? trackErr.message : `Failed on ${label}`;
          errors.push(`${label}: ${msg}`);
          failedRows.push(row);
        }
      }

      if (failedRows.length > 0 && rowsOverride && rowsOverride.length > 0) {
        setUploadQueue((prev) => {
          const existingKeys = new Set(prev.map((r) => r.key));
          return [...prev, ...failedRows.filter((r) => !existingKeys.has(r.key))];
        });
      }

      await onReloadOverview();
      onRefreshGlobal();

      if (failedRows.length === 0) {
        const okMsg = `Saved & published ${savedCount} track(s) permanently to Zoin Radio (64k + 20k low-data).`;
        onReportMessage(okMsg);
        setMusicFeedback({ type: 'ok', text: okMsg });
      } else if (savedCount > 0) {
        const partialMsg = `Saved ${savedCount} track(s) permanently, but ${failedRows.length} failed: ${errors[0]}`;
        onReportError(partialMsg);
        setMusicFeedback({ type: 'err', text: partialMsg });
      } else {
        const errMsg = errors[0] || 'Music upload failed';
        onReportError(errMsg);
        setMusicFeedback({ type: 'err', text: errMsg });
      }
    } finally {
      setBulkUploading(false);
      setBulkProgress(null);
    }
  };

  const handleBulkFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    onReportError(null);
    setMusicFeedback(null);
    const selected = Array.from(files).slice(0, 100);
    const initialRows: BulkUploadRow[] = selected.map((f, i) => {
      const { artistName, title } = parseTrackFilename(f.name);
      return {
        key: `${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
        title,
        artistName,
        artistCity: 'Lusaka',
        genre: 'Detecting...',
        audioFile: f,
        fileName: f.name,
        fileSizeMb: (f.size / (1024 * 1024)).toFixed(1),
      };
    });

    setUploadQueue((prev) => [...prev, ...initialRows]);
    setEnrichingOnline(true);
    setMusicFeedback({
      type: 'ok',
      text: `🔍 Searching online for ${selected.length} audio file(s) to identify song titles, artists, and designate genres...`,
    });

    let targetRowsToPublish = initialRows;

    try {
      const res = await fetch('/api/admin/tracks/enrich-filenames', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          files: selected.map((f) => ({ fileName: f.name })),
        }),
      });
      const data = await parseJsonSafe(res);
      const results = (data.results as Array<{
        fileName: string;
        title: string;
        artistName: string;
        genre: string;
        albumName?: string;
        coverImageUrl?: string;
      }>) || [];

      targetRowsToPublish = initialRows.map((row) => {
        const match = results.find((r) => r.fileName === row.fileName);
        if (match) {
          return {
            ...row,
            title: match.title || row.title,
            artistName: match.artistName || row.artistName,
            genre: match.genre || 'Zed Beats',
            albumName: match.albumName,
            coverImageUrl: match.coverImageUrl,
          };
        }
        return {
          ...row,
          genre: 'Zed Beats',
        };
      });

      setUploadQueue((prev) =>
        prev.map((r) => {
          const found = targetRowsToPublish.find((e) => e.key === r.key);
          return found || r;
        })
      );

      setMusicFeedback({
        type: 'ok',
        text: `✓ Online identification complete: designated genres & clean metadata for ${selected.length} track(s).`,
      });
    } catch {
      targetRowsToPublish = initialRows.map((r) => ({ ...r, genre: 'Zed Beats' }));
    } finally {
      setEnrichingOnline(false);
    }

    if (autoPublishOnSelect) {
      void handleUploadQueueSubmit(targetRowsToPublish);
    } else {
      setMusicFeedback({
        type: 'ok',
        text: `Staged ${targetRowsToPublish.length} track(s) with online genres. Click "Publish All Tracks" to save permanently before logging out.`,
      });
    }
  };

  const handleRecoverUnlinkedAudio = async () => {
    setRecoveringUnlinked(true);
    setMusicFeedback(null);
    onReportError(null);
    try {
      const res = await fetch('/api/admin/tracks/recover-unlinked', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const out = await parseJsonSafe(res);
      if (!res.ok) throw new Error(String(out.error || 'Could not recover uploaded audio files'));
      const count = Number(out.recoveredCount || 0);
      const okMsg =
        count > 0
          ? `Recovered & published ${count} uploaded audio track(s) into the permanent Zoin Radio catalog.`
          : 'No unlinked uploaded audio files found on disk.';
      setMusicFeedback({ type: 'ok', text: okMsg });
      onReportMessage(okMsg);
      await onReloadOverview();
      onRefreshGlobal();
    } catch (e) {
      const errMsg = e instanceof Error ? e.message : 'Recovery failed';
      setMusicFeedback({ type: 'err', text: errMsg });
      onReportError(errMsg);
    } finally {
      setRecoveringUnlinked(false);
    }
  };

  const handleUpdateTrackCoverFile = async (trackId: number, file: File | null) => {
    if (!file) return;
    setUpdatingTrackId(trackId);
    setMusicFeedback(null);
    try {
      const upCov = await uploadBinaryMedia(file, 'covers');
      await callAdmin(`/api/admin/tracks/${trackId}/cover`, 'PATCH', { coverImageUrl: upCov.url }, 'Track album cover updated.');
      setMusicFeedback({ type: 'ok', text: 'Track album cover updated.' });
    } catch (e) {
      const errMsg = e instanceof Error ? e.message : 'Cover update failed';
      onReportError(errMsg);
      setMusicFeedback({ type: 'err', text: errMsg });
    } finally {
      setUpdatingTrackId(null);
    }
  };

  const handleSaveTrackCoverUrl = async (trackId: number) => {
    const clean = coverUrlDraft.trim();
    if (!clean) return;
    setUpdatingTrackId(trackId);
    setMusicFeedback(null);
    try {
      await callAdmin(`/api/admin/tracks/${trackId}/cover`, 'PATCH', { coverImageUrl: clean }, 'Pasted album cover URL saved.');
      setMusicFeedback({ type: 'ok', text: `Saved cover URL for track #${trackId}.` });
      setEditingCoverUrlTrackId(null);
      setCoverUrlDraft('');
    } catch (e) {
      const errMsg = e instanceof Error ? e.message : 'Cover URL update failed';
      onReportError(errMsg);
      setMusicFeedback({ type: 'err', text: errMsg });
    } finally {
      setUpdatingTrackId(null);
    }
  };

  const handleOptimizeExistingAudio = async () => {
    onReportError(null);
    onReportMessage(null);
    setMusicFeedback(null);
    setOptimizingAudio(true);
    try {
      const res = await fetch('/api/admin/tracks/optimize-low-data', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const out = await parseJsonSafe(res);
      if (!res.ok) throw new Error(String(out.error || 'Low-data optimization failed'));
      const count = Number(out.processedCount || 0);
      const savedMb = (Number(out.savedBytes || 0) / (1024 * 1024)).toFixed(1);
      const okMsg =
        count > 0
          ? `Optimized ${count} uploaded track(s) into 64k + 20k low-data streams (saved ${savedMb} MB).`
          : 'All uploaded tracks are already optimized for low-data streaming.';
      onReportMessage(okMsg);
      setMusicFeedback({ type: 'ok', text: okMsg });
      await onReloadOverview();
      onRefreshGlobal();
    } catch (e) {
      const errMsg = e instanceof Error ? e.message : 'Optimization error';
      onReportError(errMsg);
      setMusicFeedback({ type: 'err', text: errMsg });
    } finally {
      setOptimizingAudio(false);
    }
  };

  const handleOptimizeSingleTrack = async (trackId: number, title: string) => {
    setOptimizingSingleTrackId(trackId);
    setMusicFeedback(null);
    try {
      const res = await fetch(`/api/admin/tracks/${trackId}/optimize-low-data`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const out = await parseJsonSafe(res);
      if (!res.ok) throw new Error(String(out.error || 'Track optimization failed'));
      setMusicFeedback({
        type: 'ok',
        text: `Optimized "${title}" into 64k (${formatBytesCompact(Number(out.optimizedBytes))}) + 20k low-data (${formatBytesCompact(Number(out.lowDataBytes))}).`,
      });
      if (editingTrack && editingTrack.id === trackId) {
        if (typeof out.audioUrl === 'string') setEditAudioUrl(out.audioUrl);
        if (typeof out.lowDataAudioUrl === 'string') setEditLowDataAudioUrl(out.lowDataAudioUrl);
        if (typeof out.optimizedBytes === 'number') setEditAudioBytes(out.optimizedBytes);
        if (typeof out.lowDataBytes === 'number') setEditLowDataBytes(out.lowDataBytes);
      }
      await onReloadOverview();
      onRefreshGlobal();
    } catch (e) {
      setMusicFeedback({ type: 'err', text: e instanceof Error ? e.message : 'Optimization error' });
    } finally {
      setOptimizingSingleTrackId(null);
    }
  };

  const handleAiFillMissingCovers = async (trackIds?: number[]) => {
    onReportError(null);
    onReportMessage(null);
    setMusicFeedback(null);
    setAiFillingCovers(true);
    try {
      const res = await fetch('/api/admin/tracks/ai-fill-covers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(trackIds ? { trackIds } : {}),
      });
      const out = await parseJsonSafe(res);
      if (!res.ok) throw new Error(String(out.error || 'AI cover lookup failed'));
      const count = Number(out.updatedCount || 0);
      const webCount = Number(out.webUrlCount || 0);
      const genCount = Number(out.aiGeneratedCount || 0);
      const okMsg =
        count > 0
          ? `Updated ${count} album cover(s): ${webCount} matched via online image URL, ${genCount} via AI artwork.`
          : String(out.message || 'All tracks already have album covers.');
      onReportMessage(okMsg);
      setMusicFeedback({ type: 'ok', text: okMsg });
      if (editingTrack && Array.isArray(out.updated)) {
        const hit = (out.updated as Array<{ trackId: number; coverImageUrl: string }>).find((u) => u.trackId === editingTrack.id);
        if (hit) {
          setEditCoverUrl(hit.coverImageUrl);
          setEditClearCover(false);
        }
      }
      await onReloadOverview();
      onRefreshGlobal();
    } catch (e) {
      const errMsg = e instanceof Error ? e.message : 'AI cover lookup failed';
      onReportError(errMsg);
      setMusicFeedback({ type: 'err', text: errMsg });
    } finally {
      setAiFillingCovers(false);
    }
  };

  // ==================== FULL TRACK EDIT MODAL & DELETE HANDLERS ====================
  const openEditTrackModal = (tr: AdminTrackItem) => {
    setEditingTrack(tr);
    setEditTitle(tr.title);
    setEditArtistName(tr.artist_name);
    setEditArtistCity(tr.artist_city || 'Lusaka');
    setEditAlbumName(tr.album_name || '');
    setEditGenre(tr.genre || 'Zed Afro-Pop');
    setEditDurationSec(String(tr.duration_sec || 210));
    setEditBpm(String(tr.bpm || 108));
    setEditMotif(tr.motif || 'copperbelt');
    setEditCoverUrl(tr.cover_image_url || '');
    setEditClearCover(false);
    setEditAudioUrl(tr.audio_url || '');
    setEditLowDataAudioUrl(tr.low_data_audio_url || '');
    setEditAudioBytes(tr.audio_size_bytes ?? null);
    setEditLowDataBytes(tr.low_data_size_bytes ?? null);
    setEditResetPlays(false);
    setConfirmModalDelete(false);
  };

  const handleSaveTrackEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTrack) return;
    setSavingTrackEdit(true);
    setMusicFeedback(null);
    try {
      const payload: Record<string, unknown> = {
        title: editTitle.trim(),
        artistName: editArtistName.trim(),
        artistCity: editArtistCity.trim() || 'Lusaka',
        albumName: editAlbumName.trim() || null,
        genre: editGenre.trim() || 'Zed Afro-Pop',
        durationSec: Number(editDurationSec || editingTrack.duration_sec || 210),
        bpm: Number(editBpm || editingTrack.bpm || 108),
        motif: editMotif,
        resetPlays: editResetPlays,
      };
      if (editClearCover) {
        payload.clearCover = true;
      } else if (editCoverUrl.trim() && editCoverUrl.trim() !== (editingTrack.cover_image_url || '')) {
        payload.coverImageUrl = editCoverUrl.trim();
      }
      if (!editAudioUrl.trim() && editingTrack.audio_url) {
        payload.clearAudio = true;
      } else if (editAudioUrl.trim() && editAudioUrl.trim() !== (editingTrack.audio_url || '')) {
        payload.audioUrl = editAudioUrl.trim();
        if (editLowDataAudioUrl.trim()) payload.lowDataAudioUrl = editLowDataAudioUrl.trim();
        if (editAudioBytes) payload.audioSizeBytes = editAudioBytes;
        if (editLowDataBytes) payload.lowDataSizeBytes = editLowDataBytes;
      }

      const res = await fetch(`/api/admin/tracks/${editingTrack.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });
      const out = await parseJsonSafe(res);
      if (!res.ok) throw new Error(String(out.error || 'Failed to save track changes'));

      const okMsg = `Saved updates to "${editTitle.trim()}".`;
      setMusicFeedback({ type: 'ok', text: okMsg });
      onReportMessage(okMsg);
      setEditingTrack(null);
      await onReloadOverview();
      onRefreshGlobal();
    } catch (errEdit) {
      const errMsg = errEdit instanceof Error ? errEdit.message : 'Track update failed';
      setMusicFeedback({ type: 'err', text: errMsg });
      onReportError(errMsg);
    } finally {
      setSavingTrackEdit(false);
    }
  };

  const handleDeleteSingleTrack = async (trackId: number, title: string) => {
    if (playingTrackId === trackId) stopAudioPreview();
    setUpdatingTrackId(trackId);
    setMusicFeedback(null);
    try {
      const res = await fetch(`/api/admin/tracks/${trackId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const out = await parseJsonSafe(res);
      if (!res.ok) throw new Error(String(out.error || 'Failed to delete track'));
      setConfirmDeleteTrackId(null);
      setConfirmModalDelete(false);
      setSelectedTrackIds((prev) => prev.filter((id) => id !== trackId));
      if (editingTrack?.id === trackId) setEditingTrack(null);
      const okMsg = `Deleted "${title}" from the radio music library.`;
      setMusicFeedback({ type: 'ok', text: okMsg });
      onReportMessage(okMsg);
      await onReloadOverview();
      onRefreshGlobal();
    } catch (e) {
      const errMsg = e instanceof Error ? e.message : 'Delete failed';
      setMusicFeedback({ type: 'err', text: errMsg });
      onReportError(errMsg);
    } finally {
      setUpdatingTrackId(null);
    }
  };

  const handleBulkTrackAction = async (action: 'delete' | 'optimize_low_data' | 'update_genre') => {
    if (selectedTrackIds.length === 0) return;
    if (action === 'delete' && selectedTrackIds.includes(playingTrackId || -1)) {
      stopAudioPreview();
    }
    setBulkActionBusy(true);
    setMusicFeedback(null);
    try {
      const res = await fetch('/api/admin/tracks/bulk-action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          action,
          trackIds: selectedTrackIds,
          genre: action === 'update_genre' ? bulkGenreDraft : undefined,
        }),
      });
      const out = await parseJsonSafe(res);
      if (!res.ok) throw new Error(String(out.error || 'Bulk action failed'));
      const cnt = Number(out.count || 0);
      if (action === 'delete') {
        setSelectedTrackIds([]);
        setConfirmBulkDelete(false);
        setMusicFeedback({ type: 'ok', text: `Deleted ${cnt} selected track(s) cleanly.` });
      } else if (action === 'optimize_low_data') {
        setMusicFeedback({ type: 'ok', text: `Optimized ${cnt} selected uploaded track(s) for low-data streaming.` });
      } else {
        setMusicFeedback({ type: 'ok', text: `Updated genre to "${bulkGenreDraft}" across ${cnt} track(s).` });
      }
      await onReloadOverview();
      onRefreshGlobal();
    } catch (e) {
      setMusicFeedback({ type: 'err', text: e instanceof Error ? e.message : 'Bulk action failed' });
    } finally {
      setBulkActionBusy(false);
    }
  };

  // ==================== CHANNEL & TOPIC HANDLERS ====================
  const resetChannelForm = () => {
    setEditingChannelId(null);
    setEditingChannelSlug(null);
    setChName('');
    setChCategory('Finance');
    setChInteractionMode('ai_dual');
    setChDualHost(true);
    setChHostOneName('Musonda Tembo');
    setChHostOneVoice('Fenrir');
    setChHostTwoName('Chipo Bwalya');
    setChHostTwoVoice('Kore');
    setChTopicPrompt('');
    setChDescription('');
    setChMusicIntervalSec('210');
    setChAccentColor('#10B981');
    setChCoverImageUrl('/src/assets/images/channel_finance_markets_1796551098895.jpg');
    setChSponsorName('');
    setChLanguageFocus('English');
  };

  const startEditChannel = (ch: AdminChannelItem) => {
    setChannelFeedback(null);
    setEditingChannelId(ch.id);
    setEditingChannelSlug(ch.slug);
    setChName(ch.name);
    setChCategory(ch.category);
    setChInteractionMode(ch.interaction_mode === 'ai_live_interview' ? 'ai_live_interview' : 'ai_dual');
    setChDualHost(ch.dual_host === 1);
    setChHostOneName(ch.host_one_name);
    setChHostOneVoice(ch.host_one_voice);
    setChHostTwoName(ch.host_two_name || 'Chipo Bwalya');
    setChHostTwoVoice(ch.host_two_voice || 'Kore');
    setChTopicPrompt(ch.topic_prompt);
    setChDescription(ch.description);
    setChMusicIntervalSec(String(ch.music_interval_sec || 210));
    setChAccentColor(ch.accent_color || '#10B981');
    setChCoverImageUrl(ch.cover_image_url || '/src/assets/images/channel_grow_zambia_1796551099717.jpg');
    setChSponsorName(ch.sponsor_name || '');
    setChLanguageFocus(ch.language_focus || 'English');
    if (ch.format === 'podcast_talk') setSelectedTopicChannelId(ch.id);
  };

  const handleGenerateCoverPreview = async () => {
    if (!chName.trim() || !chCategory.trim()) {
      setChannelFeedback({ type: 'err', text: 'Enter Channel Name and Category first so AI matches the theme.' });
      return;
    }
    setChannelFeedback(null);
    setGeneratingCoverPreview(true);
    try {
      const res = await fetch('/api/admin/radio/channels/ai-cover-preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          channelName: chName.trim(),
          category: chCategory.trim(),
          description: chDescription.trim() || undefined,
          topicTitle: chTopicPrompt.trim() || undefined,
        }),
      });
      const out = await parseJsonSafe(res);
      if (!res.ok || typeof out.coverImageUrl !== 'string') {
        throw new Error(String(out.error || 'AI cover generation failed'));
      }
      setChCoverImageUrl(out.coverImageUrl);
      setChannelFeedback({ type: 'ok', text: `Generated bespoke cover themed for ${chName.trim()}.` });
    } catch (e) {
      setChannelFeedback({ type: 'err', text: e instanceof Error ? e.message : 'Cover generation failed' });
    } finally {
      setGeneratingCoverPreview(false);
    }
  };

  const handleGenerateExistingChannelCover = async (chId: number, chLabel: string) => {
    setChannelFeedback(null);
    setGeneratingChannelCoverId(chId);
    try {
      const res = await fetch(`/api/admin/radio/channels/${chId}/generate-cover`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({}),
      });
      const out = await parseJsonSafe(res);
      if (!res.ok) throw new Error(String(out.error || 'Cover generation failed'));
      if (editingChannelId === chId && typeof out.coverImageUrl === 'string') {
        setChCoverImageUrl(out.coverImageUrl);
      }
      setChannelFeedback({ type: 'ok', text: `Updated "${chLabel}" with custom AI themed artwork.` });
      await onReloadOverview();
      onRefreshGlobal();
    } catch (e) {
      setChannelFeedback({ type: 'err', text: e instanceof Error ? e.message : 'Cover update failed' });
    } finally {
      setGeneratingChannelCoverId(null);
    }
  };

  const handleSaveChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chName.trim() || !chCategory.trim() || !chDescription.trim()) return;
    setChannelFeedback(null);
    const isMusicStation = editingChannelSlug === 'zoin-music';
    const payload = {
      name: chName.trim(),
      category: chCategory.trim(),
      description: chDescription.trim(),
      format: isMusicStation ? 'music_mix' : 'podcast_talk',
      interactionMode: chInteractionMode,
      dualHost: chInteractionMode === 'ai_live_interview' ? false : chDualHost,
      hostOneName: chHostOneName.trim() || 'Musonda Tembo',
      hostOneVoice: chHostOneVoice,
      hostTwoName: chInteractionMode === 'ai_dual' && chDualHost ? chHostTwoName.trim() || 'Chipo Bwalya' : null,
      hostTwoVoice: chInteractionMode === 'ai_dual' && chDualHost ? chHostTwoVoice : null,
      topicPrompt: chTopicPrompt.trim() || chDescription.trim(),
      accentColor: chAccentColor.trim() || '#10B981',
      coverImageUrl: chCoverImageUrl.trim() || undefined,
      sponsorName: chSponsorName.trim() || null,
      languageFocus: chLanguageFocus || 'English',
      musicIntervalSec: Number(chMusicIntervalSec || 210),
    };

    const url = editingChannelId ? `/api/admin/radio/channels/${editingChannelId}` : '/api/admin/radio/channels';
    const method = editingChannelId ? 'PATCH' : 'POST';
    const out = await callAdmin(
      url,
      method,
      payload,
      editingChannelId ? `Updated channel "${chName.trim()}".` : `Created podcast channel "${chName.trim()}".`
    );
    if (out) {
      setChannelFeedback({
        type: 'ok',
        text: editingChannelId ? `Channel "${chName.trim()}" updated.` : `Podcast channel "${chName.trim()}" added live.`,
      });
      resetChannelForm();
    }
  };

  const handleDeleteChannel = async (channelId: number, channelName: string) => {
    const out = await callAdmin(`/api/admin/radio/channels/${channelId}`, 'DELETE', undefined, `Removed channel "${channelName}".`);
    if (out) {
      setConfirmDeleteChannelId(null);
      if (editingChannelId === channelId) resetChannelForm();
      setChannelFeedback({ type: 'ok', text: `Deleted channel "${channelName}".` });
    }
  };

  const resetTopicForm = () => {
    setEditingTopicId(null);
    setTpTitle('');
    setTpBrief('');
    setTpScriptGuidance('');
    setTpHourSlot('');
    setTpMode('');
    setTpCoverUrl('');
    setTpAiCover(false);
  };

  const handleSaveTopic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTopicChannelId || !tpTitle.trim() || !tpBrief.trim()) return;
    setSavingTopic(true);
    setChannelFeedback(null);
    try {
      const payload = {
        title: tpTitle.trim(),
        topicBrief: tpBrief.trim(),
        scriptGuidance: tpScriptGuidance.trim() || null,
        hourSlot: tpHourSlot.trim() || null,
        interactionMode: tpMode || null,
        coverImageUrl: tpCoverUrl.trim() || null,
        generateThemeCover: tpAiCover,
      };
      const url = editingTopicId
        ? `/api/admin/radio/topics/${editingTopicId}`
        : `/api/admin/radio/channels/${selectedTopicChannelId}/topics`;
      const method = editingTopicId ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });
      const out = await parseJsonSafe(res);
      if (!res.ok) throw new Error(String(out.error || 'Failed to save hourly topic'));
      setChannelFeedback({
        type: 'ok',
        text: editingTopicId ? `Updated hourly topic "${tpTitle.trim()}".` : `Posted new hourly topic "${tpTitle.trim()}".`,
      });
      resetTopicForm();
      await onReloadOverview();
      onRefreshGlobal();
    } catch (e) {
      setChannelFeedback({ type: 'err', text: e instanceof Error ? e.message : 'Topic save failed' });
    } finally {
      setSavingTopic(false);
    }
  };

  const handleDeleteTopic = async (topicId: number, topicTitle: string) => {
    const out = await callAdmin(`/api/admin/radio/topics/${topicId}`, 'DELETE', undefined, `Removed topic "${topicTitle}".`);
    if (out) {
      setConfirmDeleteTopicId(null);
      if (editingTopicId === topicId) resetTopicForm();
      setChannelFeedback({ type: 'ok', text: `Deleted topic "${topicTitle}".` });
    }
  };

  const handleGenerateChannelEpisode = async (channelId: number, channelName: string, topicId?: number) => {
    setChannelFeedback(null);
    setGeneratingEpisodeId(channelId);
    try {
      const res = await fetch(`/api/admin/radio/channels/${channelId}/generate-episode`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(topicId ? { topicId } : {}),
      });
      const out = await parseJsonSafe(res);
      if (!res.ok) throw new Error(String(out.error || 'Failed to generate channel podcast episode'));
      const ep = out.episode as { title?: string } | undefined;
      const okText = `Generated Part 1 + Commercial + Part 2 podcast episode for ${channelName}: "${ep?.title || 'Fresh Episode'}"`;
      setChannelFeedback({ type: 'ok', text: okText });
      onReportMessage(okText);
      await onReloadOverview();
      onRefreshGlobal();
    } catch (e) {
      const errText = e instanceof Error ? e.message : 'Episode generation error';
      setChannelFeedback({ type: 'err', text: errText });
      onReportError(errText);
    } finally {
      setGeneratingEpisodeId(null);
    }
  };

  // ==================== ADVERTS HANDLERS ====================
  const handleDraftAdvertWithAI = async () => {
    if (!adTopic.trim()) return;
    onReportError(null);
    onReportMessage(null);
    setAdDrafting(true);
    try {
      const res = await fetch('/api/admin/adverts/ai-draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          topic: adTopic.trim(),
          brandName: adBrand.trim() || undefined,
          claimCode: adCode.trim() || undefined,
        }),
      });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error || 'AI advert drafting failed');
      const d = out.draft as {
        brandName: string;
        title: string;
        body: string;
        suggestedCode: string;
        imageUrl: string;
        imagePrompt: string;
        sourceUrls: Array<{ title: string; uri: string }>;
      };
      setAdBrand(d.brandName);
      setAdTitle(d.title);
      setAdBody(d.body);
      setAdCode(d.suggestedCode);
      setAdImageUrl(d.imageUrl);
      setAdSources(d.sourceUrls || []);
      setAdDraftPrompt(d.imagePrompt || '');
      if (!adCampId && overview.campaigns.length) {
        const active = overview.campaigns.find((c) => c.status === 'active');
        if (active) setAdCampId(String(active.id));
      }
      onReportMessage('Web data researched and advert image generated — review and publish live.');
    } catch (e) {
      onReportError(e instanceof Error ? e.message : 'AI advert generation error');
    } finally {
      setAdDrafting(false);
    }
  };

  const handlePublishAdvert = async (e: React.FormEvent) => {
    e.preventDefault();
    const out = await callAdmin(
      '/api/admin/adverts',
      'POST',
      {
        campaignId: adCampId ? Number(adCampId) : null,
        brandName: adBrand,
        title: adTitle,
        body: adBody,
        imageUrl: adImageUrl,
        claimCode: adCode || undefined,
        juzzupReward: Number(adReward || 1),
        sourceUrls: adSources,
        aiPrompt: adDraftPrompt,
      },
      'Image advert posted live to Zoin Radio.'
    );
    if (out) {
      setAdTopic('');
      setAdTitle('');
      setAdBody('');
      setAdImageUrl('');
      setAdCode('');
      setAdSources([]);
    }
  };

  const handleDeleteAdvert = async (advertId: number, title: string) => {
    const out = await callAdmin(`/api/admin/adverts/${advertId}`, 'DELETE', undefined, `Removed advert "${title}".`);
    if (out) setConfirmDeleteAdvertId(null);
  };

  const activePreviewTrack = playingTrackId ? tracks.find((t) => t.id === playingTrackId) || null : null;

  return (
    <div className="space-y-6">
      {/* ==================== GRAPHICAL STUDIO KPI TELEMETRY BAR ==================== */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-[#12121A] border border-white/10 p-4 flex items-center gap-3.5">
          <div className="h-12 w-12 rounded-2xl bg-emerald-500/15 border border-emerald-400/25 flex items-center justify-center shrink-0">
            <Radio className="h-6 w-6 text-emerald-400" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs text-[#9E97B0] font-medium">Radio Stations</div>
            <div className="flex items-baseline gap-2 mt-0.5">
              <span className="font-mono tabular-nums text-xl font-bold text-white">
                {stationStats.activeStations}/{stationStats.totalStations}
              </span>
              <span className="text-[11px] text-emerald-400">Live on air</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-white/10 mt-2 overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-400 transition-all"
                style={{
                  width: `${stationStats.totalStations > 0 ? Math.round((stationStats.activeStations / stationStats.totalStations) * 100) : 0}%`,
                }}
              />
            </div>
          </div>
        </div>

        <div className="rounded-2xl bg-[#12121A] border border-white/10 p-4 flex items-center gap-3.5">
          <div className="h-12 w-12 rounded-2xl bg-orange-500/15 border border-orange-400/25 flex items-center justify-center shrink-0">
            <Disc3 className="h-6 w-6 text-orange-400" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs text-[#9E97B0] font-medium">Music Library</div>
            <div className="flex items-baseline gap-2 mt-0.5">
              <span className="font-mono tabular-nums text-xl font-bold text-white">{musicStats.total}</span>
              <span className="text-[11px] text-orange-300 font-mono tabular-nums">
                {musicStats.lowDataPct}% 20k ready
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-white/10 mt-2 overflow-hidden">
              <div
                className="h-full rounded-full bg-orange-400 transition-all"
                style={{ width: `${musicStats.lowDataPct}%` }}
              />
            </div>
          </div>
        </div>

        <div className="rounded-2xl bg-[#12121A] border border-white/10 p-4 flex items-center gap-3.5">
          <div className="h-12 w-12 rounded-2xl bg-amber-500/15 border border-amber-400/25 flex items-center justify-center shrink-0">
            <Clock className="h-6 w-6 text-amber-400" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs text-[#9E97B0] font-medium">Podcast Topics & Episodes</div>
            <div className="flex items-baseline gap-2 mt-0.5">
              <span className="font-mono tabular-nums text-xl font-bold text-white">{stationStats.totalTopics}</span>
              <span className="text-[11px] text-amber-300 font-mono tabular-nums">
                {stationStats.totalEpisodes} episodes
              </span>
            </div>
            <div className="text-[11px] text-white/55 mt-1.5 truncate">1 hourly topic per podcast channel</div>
          </div>
        </div>

        <div className="rounded-2xl bg-[#12121A] border border-white/10 p-4 flex items-center gap-3.5">
          <div className="h-12 w-12 rounded-2xl bg-sky-500/15 border border-sky-400/25 flex items-center justify-center shrink-0">
            <Megaphone className="h-6 w-6 text-sky-400" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs text-[#9E97B0] font-medium">Adverts & Moderation</div>
            <div className="flex items-baseline gap-2 mt-0.5">
              <span className="font-mono tabular-nums text-xl font-bold text-white">{stationStats.liveAdverts}</span>
              <span className="text-[11px] text-sky-300 font-mono tabular-nums">
                {stationStats.pendingMod} pending mod
              </span>
            </div>
            <div className="text-[11px] text-white/55 mt-1.5 truncate">
              {musicStats.totalPlays.toLocaleString()} cumulative song plays
            </div>
          </div>
        </div>
      </div>

      {/* ==================== RADIO WORKSPACE SEGMENTED SUB-NAV ==================== */}
      <div className="rounded-2xl bg-[#12121A] border border-white/10 p-2 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {[
            { id: 'stations' as const, label: 'Stations & Modes', count: channels.length, Icon: Radio },
            { id: 'music' as const, label: 'Music Library', count: tracks.length, Icon: Music },
            { id: 'topics' as const, label: 'Hourly Topics', count: stationStats.totalTopics, Icon: Clock },
            { id: 'adverts' as const, label: 'Adverts & Moderation', count: adverts.length + stationStats.pendingMod, Icon: Megaphone },
          ].map(({ id, label, count, Icon }) => {
            const active = section === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setSection(id)}
                className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-amber-400 text-slate-950 font-bold'
                    : 'bg-white/5 text-white/75 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{label}</span>
                <span
                  className={`font-mono tabular-nums text-[11px] px-1.5 py-0.5 rounded-md ${
                    active ? 'bg-slate-950/15 text-slate-950' : 'bg-white/10 text-white/75'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Live Audition Mini-Bar when a track is playing */}
        {activePreviewTrack && (
          <div className="flex items-center gap-3 px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-400/25 text-xs min-w-0 max-w-full sm:max-w-md">
            <Volume2 className="h-4 w-4 text-emerald-400 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="font-semibold text-white truncate">{activePreviewTrack.title}</div>
              <div className="text-[10px] text-emerald-300 font-mono tabular-nums">
                {previewQuality === 'low_data' ? '20k Low-Data' : '64k Standard'} · {formatDuration(audioProgress)} /{' '}
                {formatDuration(audioDuration || activePreviewTrack.duration_sec)}
              </div>
            </div>
            {activePreviewTrack.low_data_audio_url && activePreviewTrack.audio_url && (
              <button
                type="button"
                onClick={() =>
                  startAudioPreview(
                    activePreviewTrack,
                    previewQuality === 'standard' ? 'low_data' : 'standard'
                  )
                }
                className="px-2 py-1 rounded-lg bg-white/10 text-[10px] font-semibold text-white whitespace-nowrap shrink-0 hover:bg-white/20"
              >
                Switch {previewQuality === 'standard' ? '20k' : '64k'}
              </button>
            )}
            <button
              type="button"
              onClick={stopAudioPreview}
              className="h-7 w-7 rounded-lg bg-white/10 hover:bg-rose-500/25 text-white flex items-center justify-center shrink-0"
              aria-label="Stop track preview"
            >
              <Pause className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* ==================== SECTION 1: STATIONS & PODCAST MODES ==================== */}
      {section === 'stations' && (
        <div className="space-y-5">
          {channelFeedback && (
            <div
              className={`rounded-2xl border p-3.5 text-xs flex items-center gap-2.5 ${
                channelFeedback.type === 'err'
                  ? 'border-rose-400/35 bg-rose-500/15 text-rose-200'
                  : 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
              }`}
            >
              {channelFeedback.type === 'err' ? (
                <AlertTriangle className="h-4 w-4 shrink-0" />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              )}
              <span>{channelFeedback.text}</span>
            </div>
          )}

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Left: Graphical Channels Directory */}
            <div className="xl:col-span-7 rounded-3xl bg-[#12121A] border border-white/10 p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/10">
                <div className="flex items-start gap-3">
                  <div className="h-10 w-10 rounded-xl bg-emerald-500/15 border border-emerald-400/25 flex items-center justify-center shrink-0">
                    <Radio className="h-5 w-5 text-emerald-400" />
                  </div>
                  <div>
                    <h2 className="font-display text-base font-bold text-white">Broadcast Channels Directory</h2>
                    <p className="text-xs text-[#9E97B0] mt-0.5">
                      Zoin Live Music Mix airs curated music; all other stations run hourly podcast shows with dedicated themes & sponsors.
                    </p>
                  </div>
                </div>
                {editingChannelId && (
                  <button
                    type="button"
                    onClick={resetChannelForm}
                    className="min-h-[38px] px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>New Channel</span>
                  </button>
                )}
              </div>

              <div className="space-y-3.5 max-h-[720px] overflow-y-auto pr-1">
                {channels.map((ch) => {
                  const isLiveInterview = ch.interaction_mode === 'ai_live_interview';
                  const isEditing = editingChannelId === ch.id;
                  const isMusic = ch.format === 'music_mix';
                  return (
                    <div
                      key={ch.id}
                      className={`rounded-2xl border p-4 transition-colors space-y-3.5 ${
                        isEditing ? 'bg-amber-500/10 border-amber-400/45' : 'bg-[#171722] border-white/10 hover:border-white/20'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row gap-4 items-start justify-between">
                        <div className="flex gap-3.5 items-start min-w-0">
                          <div className="relative shrink-0">
                            <img
                              src={ch.cover_image_url || '/src/assets/images/channel_grow_zambia_1796551099717.jpg'}
                              alt={ch.name}
                              referrerPolicy="no-referrer"
                              className="h-20 w-16 rounded-xl object-cover border border-white/15"
                            />
                            <span
                              className="absolute -bottom-1 -right-1 h-4 w-4 rounded-full border-2 border-[#171722]"
                              style={{ backgroundColor: ch.accent_color || '#10B981' }}
                              title={`Accent ${ch.accent_color}`}
                            />
                          </div>

                          <div className="min-w-0 space-y-2">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-display font-bold text-white text-sm">{ch.name}</span>
                                <span
                                  className="text-xs font-medium"
                                  style={{ color: ch.accent_color || '#10B981' }}
                                >
                                  {ch.category}
                                </span>
                              </div>
                              <p className="text-xs text-[#9E97B0] line-clamp-2 mt-1">{ch.description}</p>
                            </div>

                            {/* Clean Icon-Separated Spec Row */}
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-white/75">
                              <span className="flex items-center gap-1.5">
                                {isMusic ? (
                                  <Music className="h-3.5 w-3.5 text-orange-400" />
                                ) : isLiveInterview ? (
                                  <Mic className="h-3.5 w-3.5 text-sky-400" />
                                ) : (
                                  <Users className="h-3.5 w-3.5 text-emerald-400" />
                                )}
                                <span>
                                  {isMusic
                                    ? 'Music Only'
                                    : isLiveInterview
                                    ? `AI Interviews Live Guest (${ch.host_one_name})`
                                    : ch.dual_host === 1 && ch.host_two_name
                                    ? `${ch.host_one_name} & ${ch.host_two_name}`
                                    : ch.host_one_name}
                                </span>
                              </span>

                              <span className="flex items-center gap-1.5">
                                <Languages className="h-3.5 w-3.5 text-amber-300" />
                                <span>{ch.language_focus || 'English'}</span>
                              </span>

                              <span className="flex items-center gap-1.5 font-mono tabular-nums">
                                <Timer className="h-3.5 w-3.5 text-white/55" />
                                <span>{ch.music_interval_sec}s break</span>
                              </span>

                              <span className="flex items-center gap-1.5 font-mono tabular-nums">
                                <Clock className="h-3.5 w-3.5 text-white/55" />
                                <span>{ch.topics?.length || 0} topics · {ch.episodes_count} ep</span>
                              </span>

                              {ch.sponsor_name && (
                                <span className="flex items-center gap-1.5 text-amber-300">
                                  <Building2 className="h-3.5 w-3.5" />
                                  <span>{ch.sponsor_name}</span>
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Top-Right Status Toggle */}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            callAdmin(
                              `/api/admin/radio/channels/${ch.id}`,
                              'PATCH',
                              { isActive: ch.is_active !== 1 },
                              `${ch.name} is now ${ch.is_active === 1 ? 'paused' : 'live'}.`
                            )
                          }
                          className={`min-h-[34px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 shrink-0 border ${
                            ch.is_active === 1
                              ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                              : 'bg-white/5 border-white/10 text-white/55'
                          }`}
                        >
                          {ch.is_active === 1 ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                          <span>{ch.is_active === 1 ? 'On Air' : 'Paused'}</span>
                        </button>
                      </div>

                      {/* Spaced Action Strip with Icons */}
                      <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => startEditChannel(ch)}
                            className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white flex items-center gap-1.5"
                          >
                            <Edit3 className="h-3.5 w-3.5 text-amber-300" />
                            <span>Edit Station</span>
                          </button>
                          <button
                            type="button"
                            disabled={generatingChannelCoverId === ch.id}
                            onClick={() => void handleGenerateExistingChannelCover(ch.id, ch.name)}
                            className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 text-xs font-semibold text-amber-200 flex items-center gap-1.5 disabled:opacity-50"
                          >
                            <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                            <span>{generatingChannelCoverId === ch.id ? 'Generating...' : 'AI Theme Cover'}</span>
                          </button>
                          {ch.format === 'podcast_talk' && (
                            <button
                              type="button"
                              disabled={generatingEpisodeId === ch.id}
                              onClick={() => void handleGenerateChannelEpisode(ch.id, ch.name)}
                              className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50 hover:bg-amber-300"
                            >
                              <Mic2 className="h-3.5 w-3.5" />
                              <span>{generatingEpisodeId === ch.id ? 'Synthesizing...' : 'Generate Hour Episode'}</span>
                            </button>
                          )}
                        </div>

                        {confirmDeleteChannelId === ch.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleDeleteChannel(ch.id, ch.name)}
                              className="min-h-[34px] px-3 rounded-xl bg-rose-500 text-white text-xs font-bold"
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteChannelId(null)}
                              className="min-h-[34px] px-2.5 rounded-xl bg-white/10 text-white/80 text-xs"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={busy || ch.slug === 'zoin-music'}
                            onClick={() => setConfirmDeleteChannelId(ch.id)}
                            title={ch.slug === 'zoin-music' ? 'Primary music station cannot be deleted' : `Delete ${ch.name}`}
                            className="min-h-[36px] px-3 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-35"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Delete</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Right: Dedicated Spacious Station Editor */}
            <form
              onSubmit={handleSaveChannel}
              className="xl:col-span-5 rounded-3xl bg-[#12121A] border border-white/10 p-6 space-y-5"
            >
              <div className="flex items-center justify-between gap-3 pb-4 border-b border-white/10">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl bg-amber-400/15 border border-amber-400/25 flex items-center justify-center shrink-0">
                    {editingChannelId ? <Edit3 className="h-5 w-5 text-amber-300" /> : <Plus className="h-5 w-5 text-amber-300" />}
                  </div>
                  <div>
                    <h3 className="font-display text-base font-bold text-white">
                      {editingChannelId ? 'Edit Station Configuration' : 'Create Podcast Channel'}
                    </h3>
                    <p className="text-xs text-[#9E97B0]">
                      {editingChannelSlug === 'zoin-music' ? 'Music Rotation Station' : 'Podcast Talk Station'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Station Identity */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-white/80 flex items-center gap-1.5">
                    <Radio className="h-3.5 w-3.5 text-emerald-400" />
                    <span>Station Name</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={chName}
                    onChange={(e) => setChName(e.target.value)}
                    placeholder="e.g. Agri-Business Today"
                    className="w-full min-h-[42px] rounded-xl bg-[#181824] border border-white/15 px-3.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-white/80 flex items-center gap-1.5">
                    <Tag className="h-3.5 w-3.5 text-amber-400" />
                    <span>Category</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={chCategory}
                    onChange={(e) => setChCategory(e.target.value)}
                    placeholder="e.g. Agriculture, Finance"
                    className="w-full min-h-[42px] rounded-xl bg-[#181824] border border-white/15 px-3.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                  />
                </div>
              </div>

              {/* Visual Broadcast Format Mode Selector */}
              {editingChannelSlug !== 'zoin-music' && (
                <div className="space-y-2">
                  <label className="text-xs font-medium text-white/80 flex items-center gap-1.5">
                    <Mic2 className="h-3.5 w-3.5 text-sky-400" />
                    <span>Show Host & Interaction Format</span>
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setChInteractionMode('ai_dual');
                        setChDualHost(true);
                      }}
                      className={`p-3.5 rounded-2xl border text-left transition-colors flex items-start gap-2.5 ${
                        chInteractionMode === 'ai_dual'
                          ? 'bg-emerald-500/15 border-emerald-400/50 text-white'
                          : 'bg-[#181824] border-white/10 text-white/70 hover:border-white/25'
                      }`}
                    >
                      <Users className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                      <div>
                        <div className="text-xs font-bold">AI + AI Hosts</div>
                        <div className="text-[11px] text-white/60 mt-0.5">Two AI hosts discuss hourly topics</div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setChInteractionMode('ai_live_interview');
                        setChDualHost(false);
                      }}
                      className={`p-3.5 rounded-2xl border text-left transition-colors flex items-start gap-2.5 ${
                        chInteractionMode === 'ai_live_interview'
                          ? 'bg-sky-500/15 border-sky-400/50 text-white'
                          : 'bg-[#181824] border-white/10 text-white/70 hover:border-white/25'
                      }`}
                    >
                      <Mic className="h-4 w-4 text-sky-400 shrink-0 mt-0.5" />
                      <div>
                        <div className="text-xs font-bold">AI + Live Guest</div>
                        <div className="text-[11px] text-white/60 mt-0.5">AI presenter interviews tuned-in guest</div>
                      </div>
                    </button>
                  </div>
                </div>
              )}

              {/* Presenter Voices */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2 p-3.5 rounded-2xl bg-[#181824] border border-white/10">
                  <label className="text-xs font-medium text-white/80 flex items-center gap-1.5">
                    <Mic className="h-3.5 w-3.5 text-emerald-400" />
                    <span>{chInteractionMode === 'ai_live_interview' ? 'AI Interviewer' : 'Lead Host (Host 1)'}</span>
                  </label>
                  <input
                    type="text"
                    value={chHostOneName}
                    onChange={(e) => setChHostOneName(e.target.value)}
                    placeholder="Host 1 name"
                    className="w-full min-h-[38px] rounded-xl bg-black/30 border border-white/15 px-3 text-xs text-white"
                  />
                  <select
                    value={chHostOneVoice}
                    onChange={(e) => setChHostOneVoice(e.target.value)}
                    className="w-full min-h-[38px] rounded-xl bg-[#0F0F16] border border-white/15 px-2.5 text-xs text-white"
                  >
                    {(overview.radioPresenters || []).map((p) => (
                      <option key={p.voice} value={p.voice}>
                        {p.voice} ({p.name})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2 p-3.5 rounded-2xl bg-[#181824] border border-white/10">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-medium text-white/80 flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5 text-amber-400" />
                      <span>Co-Host (Host 2)</span>
                    </label>
                    {chInteractionMode === 'ai_dual' && (
                      <label className="flex items-center gap-1.5 text-[11px] text-white/75 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={chDualHost}
                          onChange={(e) => setChDualHost(e.target.checked)}
                        />
                        <span>Active</span>
                      </label>
                    )}
                  </div>
                  <input
                    type="text"
                    disabled={chInteractionMode === 'ai_live_interview' || !chDualHost}
                    value={chHostTwoName}
                    onChange={(e) => setChHostTwoName(e.target.value)}
                    placeholder="Host 2 name"
                    className="w-full min-h-[38px] rounded-xl bg-black/30 border border-white/15 px-3 text-xs text-white disabled:opacity-40"
                  />
                  <select
                    disabled={chInteractionMode === 'ai_live_interview' || !chDualHost}
                    value={chHostTwoVoice}
                    onChange={(e) => setChHostTwoVoice(e.target.value)}
                    className="w-full min-h-[38px] rounded-xl bg-[#0F0F16] border border-white/15 px-2.5 text-xs text-white disabled:opacity-40"
                  >
                    {(overview.radioPresenters || []).map((p) => (
                      <option key={p.voice} value={p.voice}>
                        {p.voice} ({p.name})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Description & Topic Prompt */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-white/80 flex items-center gap-1.5">
                  <MessageSquare className="h-3.5 w-3.5 text-white/65" />
                  <span>Listener Description</span>
                </label>
                <textarea
                  required
                  rows={2}
                  value={chDescription}
                  onChange={(e) => setChDescription(e.target.value)}
                  placeholder="Displayed to listeners on the radio channel switcher"
                  className="w-full rounded-xl bg-[#181824] border border-white/15 p-3 text-xs text-white focus:border-amber-400 focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-white/80 flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                  <span>Default Topic Prompt & Editorial Direction</span>
                </label>
                <textarea
                  rows={2}
                  value={chTopicPrompt}
                  onChange={(e) => setChTopicPrompt(e.target.value)}
                  placeholder="Core themes, policy priorities, and Zambian market context"
                  className="w-full rounded-xl bg-[#181824] border border-white/15 p-3 text-xs text-white focus:border-amber-400 focus:outline-none"
                />
              </div>

              {/* Language, Sponsor, Break Cadence & Accent Swatch */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-white/80 flex items-center gap-1.5">
                    <Building2 className="h-3.5 w-3.5 text-orange-300" />
                    <span>Naming Sponsor</span>
                  </label>
                  <input
                    type="text"
                    value={chSponsorName}
                    onChange={(e) => setChSponsorName(e.target.value)}
                    placeholder="e.g. Zanaco / Airtel Money"
                    className="w-full min-h-[40px] rounded-xl bg-[#181824] border border-white/15 px-3 text-xs text-white"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-white/80 flex items-center gap-1.5">
                    <Languages className="h-3.5 w-3.5 text-sky-300" />
                    <span>Language Focus</span>
                  </label>
                  <select
                    value={chLanguageFocus}
                    onChange={(e) => setChLanguageFocus(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl bg-[#181824] border border-white/15 px-3 text-xs text-white"
                  >
                    {(overview.rateCard?.languages || ['English', 'Bemba', 'Nyanja', 'Tonga', 'Lozi', 'Kaonde', 'Lunda', 'Luvale']).map((lang) => (
                      <option key={lang} value={lang}>
                        {lang}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-white/80 flex items-center gap-1.5">
                    <Timer className="h-3.5 w-3.5 text-emerald-300" />
                    <span>Ad / Music Break Interval (sec)</span>
                  </label>
                  <input
                    type="number"
                    min={45}
                    max={1800}
                    value={chMusicIntervalSec}
                    onChange={(e) => setChMusicIntervalSec(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl bg-[#181824] border border-white/15 px-3 text-xs font-mono tabular-nums text-white"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-white/80 flex items-center gap-1.5">
                    <Palette className="h-3.5 w-3.5 text-amber-300" />
                    <span>Station Theme Accent</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <div className="flex items-center gap-1.5">
                      {CHANNEL_ACCENT_SWATCHES.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => setChAccentColor(hex)}
                          className={`h-7 w-7 rounded-lg border transition-transform ${
                            chAccentColor.toLowerCase() === hex.toLowerCase()
                              ? 'border-white scale-110'
                              : 'border-white/20 opacity-80 hover:opacity-100'
                          }`}
                          style={{ backgroundColor: hex }}
                          aria-label={`Select accent color ${hex}`}
                        />
                      ))}
                    </div>
                    <input
                      type="text"
                      value={chAccentColor}
                      onChange={(e) => setChAccentColor(e.target.value)}
                      className="w-20 min-h-[38px] rounded-xl bg-[#181824] border border-white/15 px-2 text-xs font-mono tabular-nums text-white"
                    />
                  </div>
                </div>
              </div>

              {/* Channel Artwork Block */}
              <div className="p-4 rounded-2xl bg-[#181824] border border-white/10 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-white/85 flex items-center gap-1.5">
                    <ImagePlus className="h-4 w-4 text-amber-300" />
                    <span>Channel Theme Cover Artwork</span>
                  </span>
                  <div className="flex items-center gap-2">
                    <label className="min-h-[34px] px-3 rounded-xl bg-white/10 hover:bg-white/15 flex items-center gap-1.5 cursor-pointer text-xs font-semibold text-white">
                      <Upload className="h-3.5 w-3.5 text-amber-300" />
                      <span>Upload</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          try {
                            const up = await uploadBinaryMedia(file, 'covers');
                            setChCoverImageUrl(up.url);
                          } catch (errUp) {
                            setChannelFeedback({
                              type: 'err',
                              text: errUp instanceof Error ? errUp.message : 'Cover upload failed',
                            });
                          }
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      disabled={generatingCoverPreview}
                      onClick={() => void handleGenerateCoverPreview()}
                      className="min-h-[34px] px-3 rounded-xl bg-amber-400/20 border border-amber-400/45 text-amber-200 text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>{generatingCoverPreview ? 'Generating...' : 'AI Theme Art'}</span>
                    </button>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  {chCoverImageUrl && (
                    <img
                      src={chCoverImageUrl}
                      alt="Channel theme preview"
                      referrerPolicy="no-referrer"
                      className="h-14 w-12 rounded-xl object-cover border border-white/15 shrink-0"
                    />
                  )}
                  <input
                    type="text"
                    value={chCoverImageUrl}
                    onChange={(e) => setChCoverImageUrl(e.target.value)}
                    placeholder="Channel themed cover image URL or /src/assets/..."
                    className="flex-1 min-h-[40px] rounded-xl bg-black/30 border border-white/15 px-3 text-xs text-white/85"
                  />
                </div>
              </div>

              <div className="flex gap-3 pt-1">
                {editingChannelId && (
                  <button
                    type="button"
                    onClick={resetChannelForm}
                    className="min-h-[44px] px-4 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold"
                  >
                    Cancel Edit
                  </button>
                )}
                <button
                  type="submit"
                  disabled={busy}
                  className="flex-1 min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <Save className="h-4 w-4" />
                  <span>{editingChannelId ? 'Save Station Changes' : 'Launch Podcast Channel'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== SECTION 2: FULL MUSIC LIBRARY & UPLOAD MANAGER ==================== */}
      {section === 'music' && (
        <div className="space-y-5">
          {/* Music Library Studio Toolbar */}
          <div className="rounded-3xl bg-[#12121A] border border-white/10 p-6 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-white/10">
              <div className="flex items-start gap-3.5">
                <div className="h-12 w-12 rounded-2xl bg-orange-500/15 border border-orange-400/30 flex items-center justify-center shrink-0">
                  <Disc3 className="h-6 w-6 text-orange-400" />
                </div>
                <div>
                  <h2 className="font-display text-lg font-bold text-white">Music Catalog & Low-Data Streaming Studio</h2>
                  <p className="text-xs text-[#9E97B0] mt-0.5">
                    Upload single or bulk tracks, audition 64k and 20k streams, edit track metadata or audio files, match covers online, and manage catalog health.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <label className="min-h-[42px] px-3 rounded-xl bg-white/5 border border-white/10 text-[11px] font-medium text-white/80 flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={autoPublishOnSelect}
                    onChange={(e) => setAutoPublishOnSelect(e.target.checked)}
                  />
                  <span>Auto-save on select</span>
                </label>
                <label className="min-h-[42px] px-4 py-2 rounded-xl bg-white/10 border border-white/15 text-xs font-semibold text-white flex items-center gap-2 cursor-pointer hover:bg-white/15 whitespace-nowrap">
                  <Upload className="h-4 w-4 text-orange-300" />
                  <span>{bulkUploading ? 'Uploading...' : 'Bulk Select Audio'}</span>
                  <input
                    type="file"
                    multiple
                    disabled={bulkUploading}
                    accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac,.flac,.webm"
                    className="hidden"
                    onChange={(e) => {
                      handleBulkFilesSelected(e.target.files);
                      e.currentTarget.value = '';
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setUploadQueue((prev) => [
                      ...prev,
                      {
                        key: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                        title: '',
                        artistName: '',
                        artistCity: 'Lusaka',
                        genre: 'Zed Afro-Pop',
                      },
                    ])
                  }
                  className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white/5 border border-white/15 text-xs font-semibold text-white hover:bg-white/10 flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Plus className="h-4 w-4 text-emerald-300" />
                  <span>Add Single Row</span>
                </button>
                <button
                  type="button"
                  disabled={optimizingAudio}
                  onClick={() => void handleOptimizeExistingAudio()}
                  className="min-h-[42px] px-3.5 py-2 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-emerald-200 font-semibold text-xs flex items-center gap-1.5 hover:bg-emerald-500/25 disabled:opacity-50 whitespace-nowrap"
                >
                  <Zap className="h-4 w-4 text-emerald-400" />
                  <span>{optimizingAudio ? 'Optimizing...' : `Optimize Low Data (${musicStats.pendingOpt})`}</span>
                </button>
                <button
                  type="button"
                  disabled={aiFillingCovers}
                  onClick={() => void handleAiFillMissingCovers()}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>{aiFillingCovers ? 'Matching Covers...' : `AI Web Cover Match (${musicStats.missingCover})`}</span>
                </button>
              </div>
            </div>

            {/* Graphical Catalog Bandwidth & Cover Readiness Strip */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="rounded-2xl bg-[#171722] border border-white/10 p-4 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#9E97B0] flex items-center gap-1.5">
                    <Wifi className="h-3.5 w-3.5 text-emerald-400" />
                    <span>20k Low-Data Coverage</span>
                  </span>
                  <span className="font-mono tabular-nums font-bold text-emerald-300">
                    {musicStats.lowDataReady}/{musicStats.withAudio} audio files
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
                  <div className="h-full rounded-full bg-emerald-400 transition-all" style={{ width: `${musicStats.lowDataPct}%` }} />
                </div>
              </div>

              <div className="rounded-2xl bg-[#171722] border border-white/10 p-4 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#9E97B0] flex items-center gap-1.5">
                    <ImagePlus className="h-3.5 w-3.5 text-amber-300" />
                    <span>Album Cover Artwork</span>
                  </span>
                  <span className="font-mono tabular-nums font-bold text-amber-300">
                    {musicStats.withCover}/{musicStats.total} tracks
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
                  <div className="h-full rounded-full bg-amber-400 transition-all" style={{ width: `${musicStats.coverPct}%` }} />
                </div>
              </div>

              <div className="rounded-2xl bg-[#171722] border border-white/10 p-4 flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs text-[#9E97B0] flex items-center gap-1.5">
                    <FileAudio className="h-3.5 w-3.5 text-orange-300" />
                    <span>Stream Footprint (64k → 20k)</span>
                  </div>
                  <div className="font-mono tabular-nums text-sm font-bold text-white mt-1">
                    {formatBytesCompact(musicStats.totalStdBytes)} →{' '}
                    <span className="text-emerald-300">{formatBytesCompact(musicStats.totalLowBytes)}</span>
                  </div>
                </div>
                <Headphones className="h-7 w-7 text-white/20 shrink-0" />
              </div>
            </div>

            {musicFeedback && (
              <div
                className={`rounded-2xl border p-3.5 text-xs flex items-center gap-2.5 ${
                  musicFeedback.type === 'err'
                    ? 'border-rose-400/35 bg-rose-500/15 text-rose-200'
                    : 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
                }`}
              >
                {musicFeedback.type === 'err' ? (
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                )}
                <span>{musicFeedback.text}</span>
              </div>
            )}

            {bulkProgress && (
              <div className="rounded-2xl border border-amber-400/35 bg-amber-500/10 p-3.5 text-xs text-amber-200 font-medium flex items-center gap-2">
                <Sparkles className="h-4 w-4 shrink-0" />
                <span>{bulkProgress}</span>
              </div>
            )}

            {(overview.unlinkedAudioCount || 0) > 0 && (
              <div className="rounded-2xl border border-emerald-400/35 bg-emerald-500/10 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2.5 text-emerald-100">
                  <FileAudio className="h-5 w-5 text-emerald-400 shrink-0" />
                  <div>
                    <div className="font-bold">
                      Found {overview.unlinkedAudioCount} uploaded audio file(s) on server storage not yet listed in the catalog
                    </div>
                    <div className="text-emerald-200/75 text-[11px]">
                      Click Recover &amp; Publish to restore those uploaded tracks immediately so they stay visible everywhere.
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={recoveringUnlinked}
                  onClick={() => void handleRecoverUnlinkedAudio()}
                  className="min-h-[38px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 disabled:opacity-50 shrink-0"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{recoveringUnlinked ? 'Restoring...' : `Recover ${overview.unlinkedAudioCount} Track(s)`}</span>
                </button>
              </div>
            )}

            {/* Staged Upload Queue */}
            {uploadQueue.length > 0 && (
              <div className="rounded-2xl bg-[#171722] border border-orange-400/35 p-4 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs font-bold text-orange-200 flex items-center gap-2">
                    <Upload className="h-4 w-4 text-orange-400" />
                    <span>
                      Staged Upload Batch ({uploadQueue.length} track{uploadQueue.length > 1 ? 's' : ''})
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={bulkUploading || enrichingOnline}
                      onClick={async () => {
                        setEnrichingOnline(true);
                        try {
                          const res = await fetch('/api/admin/tracks/enrich-filenames', {
                            method: 'POST',
                            headers: {
                              Authorization: `Bearer ${token}`,
                              'Content-Type': 'application/json',
                            },
                            body: JSON.stringify({
                              files: uploadQueue.map((r) => ({ fileName: r.fileName, title: r.title, artistName: r.artistName })),
                            }),
                          });
                          const data = await parseJsonSafe(res);
                          const results = (data.results as Array<{
                            fileName: string;
                            title: string;
                            artistName: string;
                            genre: string;
                            albumName?: string;
                            coverImageUrl?: string;
                          }>) || [];
                          setUploadQueue((prev) =>
                            prev.map((row) => {
                              const match = results.find((m) => m.fileName === row.fileName);
                              if (match) {
                                return {
                                  ...row,
                                  title: match.title || row.title,
                                  artistName: match.artistName || row.artistName,
                                  genre: match.genre || row.genre,
                                  albumName: match.albumName || row.albumName,
                                  coverImageUrl: match.coverImageUrl || row.coverImageUrl,
                                };
                              }
                              return row;
                            })
                          );
                          setMusicFeedback({ type: 'ok', text: '✓ Online genres and track details updated.' });
                        } finally {
                          setEnrichingOnline(false);
                        }
                      }}
                      className="min-h-[38px] px-3.5 rounded-xl bg-amber-400/15 border border-amber-400/35 text-amber-200 text-xs font-semibold hover:bg-amber-400/25 flex items-center gap-1.5"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                      <span>{enrichingOnline ? 'Detecting Online...' : 'Detect Genres Online'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={bulkUploading || enrichingOnline}
                      onClick={() => setUploadQueue([])}
                      className="min-h-[38px] px-3.5 rounded-xl bg-white/10 text-white/80 text-xs font-semibold hover:bg-white/15"
                    >
                      Clear Batch
                    </button>
                    <button
                      type="button"
                      disabled={bulkUploading || enrichingOnline}
                      onClick={() => void handleUploadQueueSubmit()}
                      className="min-h-[38px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <Check className="h-4 w-4" />
                      <span>{bulkUploading ? 'Uploading & Transcoding...' : `Publish ${uploadQueue.length} Track(s)`}</span>
                    </button>
                  </div>
                </div>
                <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                  {uploadQueue.map((row, idx) => (
                    <div key={row.key} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center rounded-xl bg-black/30 border border-white/10 p-3 text-xs">
                      <input
                        type="text"
                        value={row.title}
                        onChange={(e) =>
                          setUploadQueue((prev) => prev.map((r, i) => (i === idx ? { ...r, title: e.target.value } : r)))
                        }
                        placeholder="Track title"
                        className="sm:col-span-3 min-h-[38px] rounded-xl bg-[#12121A] border border-white/15 px-3 text-white"
                      />
                      <input
                        type="text"
                        value={row.artistName}
                        onChange={(e) =>
                          setUploadQueue((prev) => prev.map((r, i) => (i === idx ? { ...r, artistName: e.target.value } : r)))
                        }
                        placeholder="Artist name"
                        className="sm:col-span-2 min-h-[38px] rounded-xl bg-[#12121A] border border-white/15 px-3 text-white"
                      />
                      <input
                        type="text"
                        value={row.genre}
                        onChange={(e) =>
                          setUploadQueue((prev) => prev.map((r, i) => (i === idx ? { ...r, genre: e.target.value } : r)))
                        }
                        placeholder="Genre"
                        className="sm:col-span-2 min-h-[38px] rounded-xl bg-[#12121A] border border-white/15 px-3 text-white"
                      />
                      <label className="sm:col-span-2 min-h-[38px] px-2.5 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center gap-1.5 cursor-pointer text-white/85 truncate">
                        <FileAudio className="h-3.5 w-3.5 shrink-0 text-orange-300" />
                        <span className="truncate">
                          {row.fileName ? `${row.fileName.slice(0, 12)} (${row.fileSizeMb || '?'}MB)` : 'Pick Audio'}
                        </span>
                        <input
                          type="file"
                          accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac,.flac,.webm"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            const parsed = parseTrackFilename(f.name);
                            setUploadQueue((prev) =>
                              prev.map((r, i) =>
                                i === idx
                                  ? {
                                      ...r,
                                      audioFile: f,
                                      fileName: f.name,
                                      fileSizeMb: (f.size / (1024 * 1024)).toFixed(1),
                                      title: r.title || parsed.title,
                                      artistName: r.artistName || parsed.artistName,
                                    }
                                  : r
                              )
                            );
                          }}
                        />
                      </label>
                      <label className="sm:col-span-2 min-h-[38px] px-2.5 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center gap-1.5 cursor-pointer text-white/85 truncate">
                        <ImagePlus className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                        <span className="truncate">{row.coverFile || row.coverDataUrl ? 'Cover Ready' : 'Pick Cover'}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            setUploadQueue((prev) => prev.map((r, i) => (i === idx ? { ...r, coverFile: f } : r)));
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => setUploadQueue((prev) => prev.filter((_, i) => i !== idx))}
                        className="sm:col-span-1 min-h-[38px] rounded-xl bg-rose-500/20 text-rose-200 flex items-center justify-center"
                        aria-label="Remove staged track"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Search, Filter & Sort Controls */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-1">
              <div className="relative flex-1 max-w-md">
                <Search className="h-4 w-4 text-white/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={trackSearch}
                  onChange={(e) => setTrackSearch(e.target.value)}
                  placeholder="Search by track title, artist, city, album, or genre..."
                  className="w-full min-h-[42px] rounded-xl bg-[#171722] border border-white/15 pl-10 pr-3.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 p-1 rounded-xl bg-[#171722] border border-white/10">
                  {[
                    ['all', `All (${tracks.length})`],
                    ['uploaded', `Audio (${musicStats.withAudio})`],
                    ['needs_low_data', `Pending 20k (${musicStats.pendingOpt})`],
                    ['missing_cover', `No Cover (${musicStats.missingCover})`],
                  ].map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setTrackFilter(id as typeof trackFilter)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                        trackFilter === id
                          ? 'bg-amber-400 text-slate-950 font-bold'
                          : 'text-white/70 hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5 rounded-xl bg-[#171722] border border-white/10 px-2.5">
                  <Filter className="h-3.5 w-3.5 text-white/50" />
                  <select
                    value={trackSort}
                    onChange={(e) => setTrackSort(e.target.value as typeof trackSort)}
                    className="min-h-[38px] bg-transparent text-xs text-white focus:outline-none"
                  >
                    <option value="newest" className="bg-[#12121A]">Newest First</option>
                    <option value="plays" className="bg-[#12121A]">Most Played</option>
                    <option value="title" className="bg-[#12121A]">Title A–Z</option>
                    <option value="duration" className="bg-[#12121A]">Longest Duration</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Bulk Selection Action Bar */}
            {filteredTracks.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#171722] border border-white/10 px-4 py-2.5 text-xs">
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-2 text-white/85 cursor-pointer font-medium">
                    <input
                      type="checkbox"
                      checked={
                        filteredTracks.length > 0 &&
                        filteredTracks.every((t) => selectedTrackIds.includes(t.id))
                      }
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedTrackIds(filteredTracks.map((t) => t.id));
                        } else {
                          setSelectedTrackIds([]);
                        }
                        setConfirmBulkDelete(false);
                      }}
                    />
                    <span>
                      {selectedTrackIds.length > 0
                        ? `${selectedTrackIds.length} track(s) selected`
                        : `Select all ${filteredTracks.length} shown`}
                    </span>
                  </label>
                  {selectedTrackIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedTrackIds([]);
                        setConfirmBulkDelete(false);
                      }}
                      className="text-white/55 hover:text-white underline"
                    >
                      Clear
                    </button>
                  )}
                </div>

                {selectedTrackIds.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={bulkActionBusy}
                      onClick={() => void handleBulkTrackAction('optimize_low_data')}
                      className="min-h-[34px] px-3 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-emerald-200 font-semibold flex items-center gap-1.5"
                    >
                      <Zap className="h-3.5 w-3.5" />
                      <span>Optimize 20k</span>
                    </button>
                    <button
                      type="button"
                      disabled={aiFillingCovers}
                      onClick={() => void handleAiFillMissingCovers(selectedTrackIds)}
                      className="min-h-[34px] px-3 rounded-xl bg-amber-400/15 border border-amber-400/35 text-amber-200 font-semibold flex items-center gap-1.5"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>AI Covers</span>
                    </button>
                    <div className="flex items-center gap-1.5">
                      <select
                        value={bulkGenreDraft}
                        onChange={(e) => setBulkGenreDraft(e.target.value)}
                        className="min-h-[34px] rounded-xl bg-black/30 border border-white/15 px-2 text-xs text-white"
                      >
                        {GENRE_PRESETS.map((g) => (
                          <option key={g} value={g} className="bg-[#12121A]">
                            {g}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={bulkActionBusy}
                        onClick={() => void handleBulkTrackAction('update_genre')}
                        className="min-h-[34px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold"
                      >
                        Set Genre
                      </button>
                    </div>
                    {confirmBulkDelete ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={bulkActionBusy}
                          onClick={() => void handleBulkTrackAction('delete')}
                          className="min-h-[34px] px-3 rounded-xl bg-rose-500 text-white font-bold"
                        >
                          Confirm Delete ({selectedTrackIds.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmBulkDelete(false)}
                          className="min-h-[34px] px-2.5 rounded-xl bg-white/10 text-white/80"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmBulkDelete(true)}
                        className="min-h-[34px] px-3 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 font-semibold flex items-center gap-1.5"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Delete Selected</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Track Catalog Grid */}
            {filteredTracks.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-[#171722] p-10 text-center space-y-3">
                <Disc3 className="h-10 w-10 text-white/25 mx-auto" />
                <div className="text-sm font-semibold text-white">No tracks match the current filter</div>
                <p className="text-xs text-[#9E97B0]">
                  Clear your search filter or upload new MP3/WAV/M4A music files above.
                </p>
                {(trackSearch || trackFilter !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setTrackSearch('');
                      setTrackFilter('all');
                    }}
                    className="min-h-[38px] px-4 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs"
                  >
                    Show All Tracks
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 max-h-[680px] overflow-y-auto pr-1">
                {filteredTracks.map((tr) => {
                  const isPlaying = playingTrackId === tr.id;
                  const isSelected = selectedTrackIds.includes(tr.id);
                  const hasStream = Boolean(tr.audio_url || tr.low_data_audio_url);
                  const savingsPct =
                    tr.audio_size_bytes && tr.low_data_size_bytes && tr.audio_size_bytes > tr.low_data_size_bytes
                      ? Math.round(((tr.audio_size_bytes - tr.low_data_size_bytes) / tr.audio_size_bytes) * 100)
                      : null;

                  return (
                    <div
                      key={tr.id}
                      className={`rounded-2xl border p-4 space-y-3.5 transition-colors ${
                        isSelected
                          ? 'bg-amber-400/10 border-amber-400/45'
                          : isPlaying
                          ? 'bg-emerald-500/10 border-emerald-400/40'
                          : 'bg-[#171722] border-white/10 hover:border-white/20'
                      }`}
                    >
                      <div className="flex gap-3.5 items-start">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedTrackIds((prev) => [...prev, tr.id]);
                            } else {
                              setSelectedTrackIds((prev) => prev.filter((id) => id !== tr.id));
                            }
                          }}
                          className="mt-1 shrink-0"
                          aria-label={`Select ${tr.title}`}
                        />

                        {/* Album Cover + Play Overlay */}
                        <div className="relative h-20 w-20 rounded-2xl overflow-hidden border border-white/15 shrink-0 bg-[#101018]">
                          {tr.cover_image_url ? (
                            <img
                              src={tr.cover_image_url}
                              alt={tr.title}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="h-full w-full flex flex-col items-center justify-center text-amber-300/80 gap-1 p-1 text-center">
                              <Disc3 className="h-6 w-6" />
                              <span className="text-[10px]">No Art</span>
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={() => startAudioPreview(tr)}
                            title={hasStream ? (isPlaying ? 'Pause preview' : 'Play preview') : 'No audio uploaded yet'}
                            className={`absolute inset-0 flex items-center justify-center transition-opacity ${
                              isPlaying
                                ? 'bg-black/55 opacity-100'
                                : 'bg-black/45 opacity-0 hover:opacity-100 focus-visible:opacity-100'
                            }`}
                          >
                            <span className="h-9 w-9 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center shadow">
                              {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
                            </span>
                          </button>
                        </div>

                        {/* Metadata & Stream Footprint */}
                        <div className="min-w-0 flex-1 space-y-1.5 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-display font-bold text-white text-sm truncate">{tr.title}</div>
                              <div className="text-xs text-[#B9AECB] flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                                <span className="flex items-center gap-1">
                                  <User className="h-3 w-3 text-orange-300" />
                                  <span>{tr.artist_name}</span>
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="flex items-center gap-1">
                                  <MapPin className="h-3 w-3 text-emerald-300" />
                                  <span>{tr.artist_city}</span>
                                </span>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => openEditTrackModal(tr)}
                              className="min-h-[34px] px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs flex items-center gap-1.5 shrink-0"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                              <span>Edit</span>
                            </button>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-white/70">
                            <span className="flex items-center gap-1">
                              <Tag className="h-3 w-3 text-white/45" />
                              <span>{tr.genre || 'Zed Afro-Pop'}</span>
                            </span>
                            {tr.album_name && (
                              <span className="flex items-center gap-1 truncate max-w-[140px]">
                                <Disc3 className="h-3 w-3 text-white/45" />
                                <span className="truncate">{tr.album_name}</span>
                              </span>
                            )}
                            <span className="flex items-center gap-1 font-mono tabular-nums">
                              <Clock className="h-3 w-3 text-white/45" />
                              <span>{formatDuration(tr.duration_sec)}</span>
                            </span>
                            <span className="flex items-center gap-1 font-mono tabular-nums">
                              <Activity className="h-3 w-3 text-white/45" />
                              <span>{tr.bpm || 108} BPM</span>
                            </span>
                            <span className="flex items-center gap-1 font-mono tabular-nums">
                              <Headphones className="h-3 w-3 text-white/45" />
                              <span>{Number(tr.plays_count || 0)} plays</span>
                            </span>
                          </div>

                          {/* Audio Bandwidth Telemetry */}
                          <div className="flex flex-wrap items-center gap-3 pt-0.5 text-[11px] font-mono tabular-nums">
                            {tr.audio_url ? (
                              <>
                                <span className="text-white/80 flex items-center gap-1">
                                  <FileAudio className="h-3 w-3 text-orange-300" />
                                  <span>64k {formatBytesCompact(tr.audio_size_bytes)}</span>
                                </span>
                                {tr.low_data_audio_url ? (
                                  <span className="text-emerald-300 flex items-center gap-1">
                                    <Zap className="h-3 w-3" />
                                    <span>
                                      20k {formatBytesCompact(tr.low_data_size_bytes)}
                                      {savingsPct ? ` (-${savingsPct}%)` : ''}
                                    </span>
                                  </span>
                                ) : (
                                  <span className="text-amber-300 flex items-center gap-1">
                                    <AlertTriangle className="h-3 w-3" />
                                    <span>Pending 20k optimization</span>
                                  </span>
                                )}
                              </>
                            ) : (
                              <span className="text-white/45 flex items-center gap-1">
                                <FileAudio className="h-3 w-3" />
                                <span>Catalog metadata only (attach audio in Edit)</span>
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Inline Quick Actions Row */}
                      <div className="pt-2.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <label className="min-h-[32px] px-2.5 rounded-lg bg-white/10 hover:bg-white/15 text-white font-semibold flex items-center gap-1.5 cursor-pointer">
                            <ImagePlus className="h-3.5 w-3.5 text-amber-300" />
                            <span>{updatingTrackId === tr.id ? 'Saving...' : 'Cover'}</span>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              className="hidden"
                              onChange={(e) => void handleUpdateTrackCoverFile(tr.id, e.target.files?.[0] || null)}
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              if (editingCoverUrlTrackId === tr.id) {
                                setEditingCoverUrlTrackId(null);
                                setCoverUrlDraft('');
                              } else {
                                setEditingCoverUrlTrackId(tr.id);
                                setCoverUrlDraft(tr.cover_image_url?.startsWith('https://') ? tr.cover_image_url : '');
                              }
                            }}
                            className="min-h-[32px] px-2.5 rounded-lg bg-white/10 hover:bg-white/15 text-white font-semibold flex items-center gap-1.5"
                          >
                            <Link2 className="h-3.5 w-3.5 text-sky-300" />
                            <span>Paste URL</span>
                          </button>
                          <button
                            type="button"
                            disabled={aiFillingCovers}
                            onClick={() => void handleAiFillMissingCovers([tr.id])}
                            className="min-h-[32px] px-2.5 rounded-lg bg-amber-400/15 border border-amber-400/35 text-amber-200 font-semibold flex items-center gap-1.5"
                          >
                            <Globe2 className="h-3.5 w-3.5" />
                            <span>AI Cover</span>
                          </button>
                          {tr.audio_url?.startsWith('/uploads/') && (
                            <button
                              type="button"
                              disabled={optimizingSingleTrackId === tr.id}
                              onClick={() => void handleOptimizeSingleTrack(tr.id, tr.title)}
                              className="min-h-[32px] px-2.5 rounded-lg bg-emerald-500/15 border border-emerald-400/30 text-emerald-200 font-semibold flex items-center gap-1.5"
                            >
                              <Zap className="h-3.5 w-3.5" />
                              <span>{optimizingSingleTrackId === tr.id ? 'Optimizing...' : 'Opt 20k'}</span>
                            </button>
                          )}
                        </div>

                        {confirmDeleteTrackId === tr.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={updatingTrackId === tr.id}
                              onClick={() => void handleDeleteSingleTrack(tr.id, tr.title)}
                              className="min-h-[32px] px-2.5 rounded-lg bg-rose-500 text-white font-bold"
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteTrackId(null)}
                              className="min-h-[32px] px-2 rounded-lg bg-white/10 text-white/80"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteTrackId(tr.id)}
                            className="min-h-[32px] px-2.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 font-semibold flex items-center gap-1"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Delete</span>
                          </button>
                        )}
                      </div>

                      {editingCoverUrlTrackId === tr.id && (
                        <div className="flex gap-2 pt-1">
                          <input
                            type="url"
                            value={coverUrlDraft}
                            onChange={(e) => setCoverUrlDraft(e.target.value)}
                            placeholder="https://... image URL"
                            className="flex-1 min-w-0 min-h-[34px] rounded-xl bg-black/40 border border-white/20 px-3 text-xs text-white"
                          />
                          <button
                            type="button"
                            disabled={updatingTrackId === tr.id || !coverUrlDraft.trim()}
                            onClick={() => void handleSaveTrackCoverUrl(tr.id)}
                            className="px-3.5 rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs"
                          >
                            Save URL
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== SECTION 3: HOURLY PODCAST TOPICS QUEUE ==================== */}
      {section === 'topics' && (
        <div className="rounded-3xl bg-[#12121A] border border-white/10 p-6 space-y-5">
          {channelFeedback && (
            <div
              className={`rounded-2xl border p-3.5 text-xs flex items-center gap-2 ${
                channelFeedback.type === 'err'
                  ? 'border-rose-400/35 bg-rose-500/15 text-rose-200'
                  : 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
              }`}
            >
              {channelFeedback.type === 'err' ? <AlertTriangle className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
              <span>{channelFeedback.text}</span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/10">
            <div className="flex items-start gap-3">
              <div className="h-10 w-10 rounded-xl bg-amber-400/15 border border-amber-400/25 flex items-center justify-center shrink-0">
                <Clock className="h-5 w-5 text-amber-400" />
              </div>
              <div>
                <h2 className="font-display text-base font-bold text-white">Hourly Podcast Topic Scheduler</h2>
                <p className="text-xs text-[#9E97B0] mt-0.5">
                  Each hour airs Part 1 → Sponsor Commercial Spot → Part 2 → Brief Station Transition into the next topic.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Radio className="h-4 w-4 text-emerald-400 shrink-0" />
              <select
                value={selectedTopicChannelId ?? ''}
                onChange={(e) => {
                  setSelectedTopicChannelId(Number(e.target.value));
                  resetTopicForm();
                }}
                className="min-h-[42px] rounded-xl bg-[#181824] border border-white/15 px-3.5 text-xs font-semibold text-white"
              >
                {channels
                  .filter((c) => c.format === 'podcast_talk')
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.topics?.length || 0} topics)
                    </option>
                  ))}
              </select>
            </div>
          </div>

          {(() => {
            const topicCh = channels.find((c) => c.id === selectedTopicChannelId);
            const topicsList = topicCh?.topics || [];
            return (
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                <div className="xl:col-span-7 space-y-3 max-h-[560px] overflow-y-auto pr-1">
                  {topicsList.length === 0 ? (
                    <div className="rounded-2xl border border-white/10 bg-[#171722] p-8 text-center space-y-2">
                      <Clock className="h-8 w-8 text-white/25 mx-auto" />
                      <div className="text-sm font-semibold text-white">No custom topics queued yet</div>
                      <p className="text-xs text-[#9E97B0]">
                        Post the first hourly discussion topic for {topicCh?.name || 'this station'} on the right.
                      </p>
                    </div>
                  ) : (
                    topicsList.map((tp, idx) => (
                      <div
                        key={tp.id}
                        className={`rounded-2xl border p-4 flex flex-col sm:flex-row items-start justify-between gap-4 ${
                          editingTopicId === tp.id ? 'bg-amber-500/10 border-amber-400/50' : 'bg-[#171722] border-white/10'
                        }`}
                      >
                        <div className="flex gap-3.5 items-start min-w-0">
                          <img
                            src={tp.coverImageUrl || topicCh?.cover_image_url || '/src/assets/images/channel_grow_zambia_1796551099717.jpg'}
                            alt={tp.title}
                            referrerPolicy="no-referrer"
                            className="h-16 w-14 rounded-xl object-cover border border-white/15 shrink-0"
                          />
                          <div className="min-w-0 space-y-1.5 text-xs">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono tabular-nums text-[11px] font-bold text-amber-300">
                                #{idx + 1} · {tp.hourSlot || 'Auto-Hourly'}
                              </span>
                              {tp.interactionMode && (
                                <span className="text-[11px] text-sky-300 flex items-center gap-1">
                                  <Mic className="h-3 w-3" />
                                  <span>{tp.interactionMode === 'ai_live_interview' ? 'AI Live Interview' : 'AI+AI Hosts'}</span>
                                </span>
                              )}
                              {tp.scriptGuidance && (
                                <span className="text-[10px] font-bold text-emerald-300 bg-emerald-500/15 border border-emerald-400/30 rounded-md px-1.5 py-0.5">
                                  Custom Script
                                </span>
                              )}
                            </div>
                            <div className="font-display font-bold text-white text-sm">{tp.title}</div>
                            <p className="text-xs text-[#9E97B0] line-clamp-2">{tp.topicBrief}</p>
                            {tp.scriptGuidance && (
                              <p className="text-[11px] text-emerald-200/80 line-clamp-2 font-mono">
                                Script: {tp.scriptGuidance}
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingTopicId(tp.id);
                              setTpTitle(tp.title);
                              setTpBrief(tp.topicBrief);
                              setTpScriptGuidance(tp.scriptGuidance || '');
                              setTpHourSlot(tp.hourSlot || '');
                              setTpMode(tp.interactionMode || '');
                              setTpCoverUrl(tp.coverImageUrl || '');
                            }}
                            className="min-h-[34px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white flex items-center gap-1"
                          >
                            <Edit3 className="h-3.5 w-3.5 text-amber-300" />
                            <span>Edit</span>
                          </button>
                          {topicCh && (
                            <button
                              type="button"
                              disabled={generatingEpisodeId === topicCh.id}
                              onClick={() => void handleGenerateChannelEpisode(topicCh.id, topicCh.name, tp.id)}
                              className="min-h-[34px] px-3 rounded-xl bg-amber-400/15 border border-amber-400/35 text-xs font-semibold text-amber-200 flex items-center gap-1"
                            >
                              <Sparkles className="h-3.5 w-3.5" />
                              <span>Synthesize</span>
                            </button>
                          )}
                          {confirmDeleteTopicId === tp.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => void handleDeleteTopic(tp.id, tp.title)}
                                className="min-h-[34px] px-2.5 rounded-xl bg-rose-500 text-white text-xs font-bold"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteTopicId(null)}
                                className="min-h-[34px] px-2 rounded-xl bg-white/10 text-white text-xs"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteTopicId(tp.id)}
                              className="min-h-[34px] px-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-200"
                              aria-label={`Delete topic ${tp.title}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <form onSubmit={handleSaveTopic} className="xl:col-span-5 rounded-2xl bg-[#171722] border border-white/10 p-5 space-y-4">
                  <div className="font-display text-sm font-bold text-white flex items-center gap-2 pb-3 border-b border-white/10">
                    {editingTopicId ? <Edit3 className="h-4 w-4 text-amber-300" /> : <Plus className="h-4 w-4 text-emerald-400" />}
                    <span>{editingTopicId ? 'Edit Hourly Topic' : `Post Hourly Topic → ${topicCh?.name || 'Channel'}`}</span>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-white/80 flex items-center gap-1.5">
                      <Megaphone className="h-3.5 w-3.5 text-amber-300" />
                      <span>Topic Headline</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={tpTitle}
                      onChange={(e) => setTpTitle(e.target.value)}
                      placeholder="e.g. Lusaka SMEs & Solar Cold-Chain Financing"
                      className="w-full min-h-[40px] rounded-xl bg-black/30 border border-white/15 px-3 text-xs text-white"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-white/80 flex items-center gap-1.5">
                      <MessageSquare className="h-3.5 w-3.5 text-emerald-300" />
                      <span>Discussion Brief & Interview Angles</span>
                    </label>
                    <textarea
                      required
                      rows={2}
                      value={tpBrief}
                      onChange={(e) => setTpBrief(e.target.value)}
                      placeholder="Key talking points, stats, and questions for AI hosts"
                      className="w-full rounded-xl bg-black/30 border border-white/15 p-3 text-xs text-white"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-white/80 flex items-center gap-1.5">
                      <Edit3 className="h-3.5 w-3.5 text-amber-300" />
                      <span>Admin Script Guidance (Optional — AI follows closely)</span>
                    </label>
                    <textarea
                      rows={3}
                      value={tpScriptGuidance}
                      onChange={(e) => setTpScriptGuidance(e.target.value)}
                      placeholder="Write exact talking points, intro lines, facts, or guest questions you want the AI hosts to follow on air..."
                      className="w-full rounded-xl bg-black/30 border border-white/15 p-3 text-xs text-white"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-white/80 flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 text-sky-300" />
                        <span>Hour Slot (UTC)</span>
                      </label>
                      <input
                        type="text"
                        value={tpHourSlot}
                        onChange={(e) => setTpHourSlot(e.target.value)}
                        placeholder="e.g. 14:00 or blank"
                        className="w-full min-h-[38px] rounded-xl bg-black/30 border border-white/15 px-3 text-xs font-mono tabular-nums text-white"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-white/80 flex items-center gap-1.5">
                        <Mic className="h-3.5 w-3.5 text-orange-300" />
                        <span>Mode Override</span>
                      </label>
                      <select
                        value={tpMode}
                        onChange={(e) => setTpMode(e.target.value as '' | 'ai_dual' | 'ai_live_interview')}
                        className="w-full min-h-[38px] rounded-xl bg-[#0F0F16] border border-white/15 px-2.5 text-xs text-white"
                      >
                        <option value="">Inherit Channel Mode</option>
                        <option value="ai_dual">AI + AI Two-Host</option>
                        <option value="ai_live_interview">AI Interviews Tuned-In Guest</option>
                      </select>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="text-xs font-medium text-white/80 flex items-center gap-1.5">
                      <ImagePlus className="h-3.5 w-3.5 text-amber-300" />
                      <span>Topic Artwork</span>
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={tpCoverUrl}
                        onChange={(e) => setTpCoverUrl(e.target.value)}
                        placeholder="Optional topic cover URL"
                        className="flex-1 min-h-[38px] rounded-xl bg-black/30 border border-white/15 px-3 text-xs text-white"
                      />
                      <label className="flex items-center gap-1.5 text-xs text-amber-200 whitespace-nowrap cursor-pointer">
                        <input
                          type="checkbox"
                          checked={tpAiCover}
                          onChange={(e) => setTpAiCover(e.target.checked)}
                        />
                        <span>AI Theme</span>
                      </label>
                    </div>
                  </div>

                  <div className="flex gap-2.5 pt-1">
                    {editingTopicId && (
                      <button
                        type="button"
                        onClick={resetTopicForm}
                        className="min-h-[42px] px-3.5 rounded-xl bg-white/10 text-xs font-semibold text-white"
                      >
                        Cancel
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={savingTopic || !selectedTopicChannelId}
                      className="flex-1 min-h-[42px] rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      <Save className="h-4 w-4" />
                      <span>{savingTopic ? 'Saving...' : editingTopicId ? 'Update Topic' : 'Post Hourly Topic'}</span>
                    </button>
                  </div>
                </form>
              </div>
            );
          })()}
        </div>
      )}

      {/* ==================== SECTION 4: ADVERTS STUDIO, SHOW GENERATOR & MODERATION ==================== */}
      {section === 'adverts' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* AI Web-Grounded Advert Studio */}
            <form onSubmit={handlePublishAdvert} className="xl:col-span-7 rounded-3xl bg-[#12121A] border border-white/10 p-6 space-y-4">
              <div className="flex items-start gap-3 pb-4 border-b border-white/10">
                <div className="h-10 w-10 rounded-xl bg-orange-500/15 border border-orange-400/25 flex items-center justify-center shrink-0">
                  <Megaphone className="h-5 w-5 text-orange-400" />
                </div>
                <div>
                  <h2 className="font-display text-base font-bold text-white">AI Web-Grounded Radio Advert Studio</h2>
                  <p className="text-xs text-[#9E97B0] mt-0.5">
                    Research live Zambian product promos online, generate artwork, and attach a claimable Juzzup code.
                  </p>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Globe2 className="h-4 w-4 text-white/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={adTopic}
                    onChange={(e) => setAdTopic(e.target.value)}
                    placeholder="Topic to search online (e.g. Trade Kings Boom Detergent Zambia)"
                    className="w-full min-h-[44px] rounded-xl bg-[#181824] border border-white/15 pl-10 pr-3 text-xs text-white"
                  />
                </div>
                <button
                  type="button"
                  disabled={adDrafting || !adTopic.trim()}
                  onClick={() => void handleDraftAdvertWithAI()}
                  className="min-h-[44px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>{adDrafting ? 'Researching...' : 'AI Research & Art'}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-white/80 flex items-center gap-1.5">
                    <Building2 className="h-3.5 w-3.5 text-orange-300" />
                    <span>Brand Name</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={adBrand}
                    onChange={(e) => setAdBrand(e.target.value)}
                    placeholder="Brand name"
                    className="w-full min-h-[40px] rounded-xl bg-[#181824] border border-white/15 px-3 text-xs text-white"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-white/80 flex items-center gap-1.5">
                    <Megaphone className="h-3.5 w-3.5 text-amber-300" />
                    <span>Advert Headline</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={adTitle}
                    onChange={(e) => setAdTitle(e.target.value)}
                    placeholder="Advert headline"
                    className="w-full min-h-[40px] rounded-xl bg-[#181824] border border-white/15 px-3 text-xs text-white"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-white/80 flex items-center gap-1.5">
                  <MessageSquare className="h-3.5 w-3.5 text-white/65" />
                  <span>Advert Copy</span>
                </label>
                <textarea
                  required
                  rows={2}
                  value={adBody}
                  onChange={(e) => setAdBody(e.target.value)}
                  placeholder="Advert copy shown on radio player slide"
                  className="w-full rounded-xl bg-[#181824] border border-white/15 p-3 text-xs text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-white/80 flex items-center gap-1.5">
                    <Tag className="h-3.5 w-3.5 text-orange-300" />
                    <span>Claim Code</span>
                  </label>
                  <input
                    type="text"
                    value={adCode}
                    onChange={(e) => setAdCode(e.target.value.toUpperCase())}
                    placeholder="e.g. BOOM26"
                    className="w-full min-h-[40px] rounded-xl bg-[#181824] border border-white/15 px-3 text-xs font-mono tabular-nums text-orange-300"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-white/80 flex items-center gap-1.5">
                    <Zap className="h-3.5 w-3.5 text-emerald-300" />
                    <span>Juzzup Reward</span>
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={adReward}
                    onChange={(e) => setAdReward(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl bg-[#181824] border border-white/15 px-3 text-xs font-mono tabular-nums text-emerald-300"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-white/80 flex items-center gap-1.5">
                    <Link2 className="h-3.5 w-3.5 text-sky-300" />
                    <span>Sponsor Campaign</span>
                  </label>
                  <select
                    value={adCampId}
                    onChange={(e) => setAdCampId(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl bg-[#0F0F16] border border-white/15 px-2.5 text-xs text-white"
                  >
                    <option value="">Auto active campaign</option>
                    {overview.campaigns
                      .filter((c) => c.status === 'active')
                      .map((c) => (
                        <option key={String(c.id)} value={String(c.id)}>
                          #{String(c.id)} {String(c.title)}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-white/80 flex items-center gap-1.5">
                  <ImagePlus className="h-3.5 w-3.5 text-amber-300" />
                  <span>Advert Visual URL</span>
                </label>
                <input
                  type="text"
                  required
                  value={adImageUrl}
                  onChange={(e) => setAdImageUrl(e.target.value)}
                  placeholder="Generated image path (/uploads/...) or https image URL"
                  className="w-full min-h-[40px] rounded-xl bg-[#181824] border border-white/15 px-3 text-xs text-white/85"
                />
              </div>

              {adImageUrl && (
                <div className="flex flex-col sm:flex-row gap-3.5 items-start rounded-2xl bg-[#171722] border border-white/10 p-3.5">
                  <img
                    src={adImageUrl}
                    alt={adTitle || 'Advert preview'}
                    referrerPolicy="no-referrer"
                    className="h-28 w-22 object-cover rounded-xl border border-white/15 shrink-0"
                  />
                  <div className="space-y-1.5 text-xs min-w-0">
                    <div className="font-semibold text-white">Advert Visual Preview</div>
                    {adSources.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-[11px] text-emerald-300 font-medium">Web sources used:</div>
                        {adSources.map((s, idx) => (
                          <div key={idx} className="text-[11px] text-white/65 truncate">
                            {s.title} — {s.uri}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={busy || !adBrand || !adTitle || !adImageUrl}
                className="w-full min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>Post Image Advert Live to Radio</span>
              </button>
            </form>

            {/* Right: On-Demand Show Generator + Moderation Queue */}
            <div className="xl:col-span-5 space-y-5">
              <div className="rounded-3xl bg-[#12121A] border border-white/10 p-6 space-y-4">
                <div className="flex items-start justify-between gap-2 pb-3 border-b border-white/10">
                  <div className="flex items-start gap-3">
                    <div className="h-10 w-10 rounded-xl bg-emerald-500/15 border border-emerald-400/25 flex items-center justify-center shrink-0">
                      <Mic2 className="h-5 w-5 text-emerald-400" />
                    </div>
                    <div>
                      <h2 className="font-display text-base font-bold text-white">Music Mix Show Generator</h2>
                      <p className="text-xs text-[#9E97B0]">Launch a sponsored live music show or generate AI presenter audio.</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setRadioShowTitle('The 17:00 MTN Drive Show');
                      setRadioSponsor('MTN Zambia');
                      setRadioMood('17:00 Drive Show — Powered by MTN Zambia');
                      setDualHost(true);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-amber-400/15 border border-amber-400/35 text-[11px] font-bold text-amber-200 hover:bg-amber-400/25 shrink-0"
                  >
                    17:00 Drive Preset
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-white/80 flex items-center gap-1.5">
                      <Radio className="h-3.5 w-3.5 text-amber-300" />
                      <span>Show Title / Daypart</span>
                    </label>
                    <input
                      type="text"
                      value={radioShowTitle}
                      onChange={(e) => setRadioShowTitle(e.target.value)}
                      placeholder="e.g. The 17:00 MTN Drive Show"
                      className="w-full min-h-[42px] rounded-xl bg-[#181824] border border-white/15 px-3 text-xs text-white"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-white/80 flex items-center gap-1.5">
                      <Building2 className="h-3.5 w-3.5 text-emerald-300" />
                      <span>Sponsor Brand</span>
                    </label>
                    <input
                      type="text"
                      value={radioSponsor}
                      onChange={(e) => setRadioSponsor(e.target.value)}
                      placeholder="e.g. MTN Zambia"
                      className="w-full min-h-[42px] rounded-xl bg-[#181824] border border-white/15 px-3 text-xs text-white"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-white/80 flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                    <span>Show Mood / Preset</span>
                  </label>
                  <input
                    type="text"
                    value={radioMood}
                    onChange={(e) => setRadioMood(e.target.value)}
                    placeholder="Show mood / preset"
                    className="w-full min-h-[42px] rounded-xl bg-[#181824] border border-white/15 px-3 text-xs text-white"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-white/80 flex items-center gap-1.5">
                    <Mic className="h-3.5 w-3.5 text-emerald-300" />
                    <span>AI Presenter Voice</span>
                  </label>
                  <select
                    value={preferredVoice}
                    onChange={(e) => setPreferredVoice(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl bg-[#0F0F16] border border-white/15 px-3 text-xs text-white"
                  >
                    <option value="">Auto-rotate presenter voice</option>
                    {(overview.radioPresenters || []).map((p) => (
                      <option key={p.voice} value={p.voice}>
                        {p.name} ({p.voice}) — {p.tagline}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2 pt-1">
                  <label className="flex items-center gap-2 text-xs text-white/85 cursor-pointer">
                    <input type="checkbox" checked={includeAudio} onChange={(e) => setIncludeAudio(e.target.checked)} />
                    <span>Synthesize natural human presenter audio</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs text-white/85 cursor-pointer">
                    <input type="checkbox" checked={dualHost} onChange={(e) => setDualHost(e.target.checked)} />
                    <span>Dual-host banter (DJ Mwape & Chipo)</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      callAdmin(
                        '/api/admin/radio/start-music-show',
                        'POST',
                        {
                          showTitle: radioShowTitle,
                          stationName: '17:00 Drive Music Mix',
                          sponsorName: radioSponsor,
                          mood: radioMood,
                          dualHost,
                        },
                        `Started live music show "${radioShowTitle}".`
                      )
                    }
                    className="w-full min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-2"
                  >
                    <Play className="h-4 w-4" />
                    <span>{busy ? 'Starting...' : 'Start Live Show Now'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      callAdmin(
                        '/api/admin/radio/generate-show',
                        'POST',
                        {
                          mood: radioMood,
                          showTitle: radioShowTitle,
                          sponsorName: radioSponsor,
                          includeAudio,
                          dualHost,
                          preferredVoice: preferredVoice || undefined,
                        },
                        'Generated new AI radio show.'
                      )
                    }
                    className="w-full min-h-[44px] rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs flex items-center justify-center gap-2"
                  >
                    <Radio className="h-4 w-4" />
                    <span>{busy ? 'Generating...' : 'Generate AI Show'}</span>
                  </button>
                </div>
              </div>

              <div className="rounded-3xl bg-[#12121A] border border-white/10 p-6 space-y-4">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
                  <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                    <ListMusic className="h-4 w-4 text-sky-400" />
                    <span>Listener Moderation Queue</span>
                  </h2>
                  <span className="font-mono tabular-nums text-xs text-[#9E97B0]">{stationStats.pendingMod} pending</span>
                </div>

                <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
                  {overview.radioModeration.shoutouts.length === 0 &&
                  overview.radioModeration.playlists.filter((p) => p.radio_status === 'submitted').length === 0 ? (
                    <div className="text-xs text-[#9E97B0] py-4 text-center">No pending shoutouts or playlists to review.</div>
                  ) : (
                    <>
                      {overview.radioModeration.shoutouts.map((s) => (
                        <div key={s.id} className="border-b border-white/10 pb-3 flex items-center justify-between gap-3 text-xs">
                          <div className="min-w-0">
                            <div className="text-white truncate">{s.message}</div>
                            <div className="text-[#9E97B0] mt-0.5">
                              {s.display_name} · {s.status}
                            </div>
                          </div>
                          {s.status === 'pending' && (
                            <div className="flex gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => callAdmin('/api/admin/radio/moderate', 'POST', { type: 'shoutout', id: s.id, status: 'approved' })}
                                className="min-h-[32px] px-2.5 rounded-lg bg-emerald-500 text-slate-950 font-bold flex items-center gap-1"
                              >
                                <Check className="h-3 w-3" />
                                <span>Approve</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => callAdmin('/api/admin/radio/moderate', 'POST', { type: 'shoutout', id: s.id, status: 'rejected' })}
                                className="min-h-[32px] px-2.5 rounded-lg bg-rose-500/20 text-rose-200"
                              >
                                Reject
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                      {overview.radioModeration.playlists
                        .filter((p) => p.radio_status === 'submitted')
                        .map((p) => (
                          <div key={p.id} className="border-b border-white/10 pb-3 flex items-center justify-between gap-3 text-xs">
                            <div className="flex items-center gap-2.5 min-w-0">
                              {p.cover_image_url && (
                                <img
                                  src={p.cover_image_url}
                                  alt={p.title}
                                  className="h-9 w-9 rounded-lg object-cover border border-white/15 shrink-0"
                                />
                              )}
                              <div className="min-w-0">
                                <div className="font-semibold text-white truncate">{p.title}</div>
                                <div className="text-[#9E97B0]">Playlist by {p.display_name}</div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => callAdmin('/api/admin/radio/moderate', 'POST', { type: 'playlist', id: p.id, status: 'approved' })}
                              className="min-h-[32px] px-3 rounded-lg bg-emerald-500 text-slate-950 font-bold shrink-0"
                            >
                              Approve
                            </button>
                          </div>
                        ))}
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Posted Radio Image Adverts */}
          <div className="rounded-3xl bg-[#12121A] border border-white/10 p-6 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
              <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                <Megaphone className="h-4 w-4 text-amber-400" />
                <span>Posted Radio Image Adverts</span>
              </h2>
              <span className="font-mono tabular-nums text-xs text-[#9E97B0]">{adverts.length} total</span>
            </div>

            {adverts.length === 0 ? (
              <div className="text-xs text-[#9E97B0] py-6 text-center">No radio image adverts posted yet.</div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {adverts.map((ad) => (
                  <div key={ad.id} className="rounded-2xl bg-[#171722] border border-white/10 p-4 flex gap-3.5 items-start">
                    <img
                      src={ad.image_url}
                      alt={ad.title}
                      referrerPolicy="no-referrer"
                      className="h-24 w-18 object-cover rounded-xl border border-white/15 shrink-0"
                    />
                    <div className="min-w-0 flex-1 space-y-1.5 text-xs">
                      <div className="text-[11px] text-orange-300 font-semibold truncate">{ad.brand_name}</div>
                      <div className="font-display font-bold text-white truncate">{ad.title}</div>
                      <div className="text-[#9E97B0] line-clamp-2">{ad.body}</div>
                      <div className="font-mono tabular-nums text-[11px] text-emerald-300">
                        {ad.claim_code ? `Code ${ad.claim_code} · ${ad.claims_count} claims` : 'No claim code'}
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1.5">
                        <button
                          type="button"
                          onClick={() => callAdmin(`/api/admin/adverts/${ad.id}`, 'PATCH', { isActive: ad.is_active !== 1 })}
                          className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-semibold ${
                            ad.is_active === 1 ? 'bg-emerald-500/20 text-emerald-200' : 'bg-white/10 text-white/60'
                          }`}
                        >
                          {ad.is_active === 1 ? 'Live' : 'Paused'}
                        </button>
                        {confirmDeleteAdvertId === ad.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void handleDeleteAdvert(ad.id, ad.title)}
                              className="min-h-[30px] px-2 rounded-lg bg-rose-500 text-white text-[11px] font-bold"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteAdvertId(null)}
                              className="min-h-[30px] px-2 rounded-lg bg-white/10 text-white text-[11px]"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteAdvertId(ad.id)}
                            className="min-h-[30px] px-2 rounded-lg bg-rose-500/15 text-rose-200 hover:bg-rose-500/25"
                            aria-label={`Delete advert ${ad.title}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== FULL TRACK EDITOR MODAL (EDIT UPLOADED OR CATALOG MUSIC) ==================== */}
      {editingTrack && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label={`Edit ${editingTrack.title}`}
        >
          <form
            onSubmit={handleSaveTrackEdit}
            className="w-full max-w-3xl rounded-3xl bg-[#12121A] border border-white/15 p-6 space-y-5 my-auto max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-white/10">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-amber-400/15 border border-amber-400/30 flex items-center justify-center shrink-0">
                  <Music className="h-5 w-5 text-amber-300" />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-white">Edit Uploaded Music Track</h3>
                  <p className="text-xs text-[#9E97B0] font-mono tabular-nums">
                    Track #{editingTrack.id} · {Number(editingTrack.plays_count || 0)} plays
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setConfirmModalDelete(false);
                  setEditingTrack(null);
                }}
                className="h-9 w-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center"
                aria-label="Close track editor"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
              {/* Left Column: Cover Art & Audio Stream Replacement */}
              <div className="md:col-span-5 space-y-4">
                <div className="rounded-2xl bg-[#171722] border border-white/10 p-4 space-y-3">
                  <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                    <ImagePlus className="h-4 w-4 text-amber-300" />
                    <span>Album Cover Artwork</span>
                  </div>
                  <div className="flex items-center gap-3">
                    {editCoverUrl && !editClearCover ? (
                      <img
                        src={editCoverUrl}
                        alt={editTitle}
                        referrerPolicy="no-referrer"
                        className="h-20 w-20 rounded-xl object-cover border border-white/15 shrink-0"
                      />
                    ) : (
                      <div className="h-20 w-20 rounded-xl border border-dashed border-white/20 bg-black/30 flex items-center justify-center text-white/40 shrink-0">
                        <Disc3 className="h-7 w-7" />
                      </div>
                    )}
                    <div className="space-y-1.5 flex-1 min-w-0">
                      <label className="w-full min-h-[34px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer">
                        <Upload className="h-3.5 w-3.5 text-amber-300" />
                        <span>{editCoverUploading ? 'Uploading...' : 'Upload New Cover'}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            setEditCoverUploading(true);
                            try {
                              const up = await uploadBinaryMedia(file, 'covers');
                              setEditCoverUrl(up.url);
                              setEditClearCover(false);
                              const saveRes = await fetch(`/api/admin/tracks/${editingTrack.id}`, {
                                method: 'PATCH',
                                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                                body: JSON.stringify({ coverImageUrl: up.url }),
                              });
                              if (saveRes.ok) {
                                setEditingTrack((prev) => (prev ? { ...prev, cover_image_url: up.url } : prev));
                                setMusicFeedback({ type: 'ok', text: `Cover uploaded & saved permanently for "${editTitle}".` });
                                await onReloadOverview();
                                onRefreshGlobal();
                              }
                            } catch (errCov) {
                              setMusicFeedback({
                                type: 'err',
                                text: errCov instanceof Error ? errCov.message : 'Cover upload failed',
                              });
                            } finally {
                              setEditCoverUploading(false);
                            }
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        disabled={aiFillingCovers}
                        onClick={() => void handleAiFillMissingCovers([editingTrack.id])}
                        className="w-full min-h-[34px] px-3 rounded-xl bg-amber-400/15 border border-amber-400/35 text-amber-200 text-xs font-semibold flex items-center justify-center gap-1.5"
                      >
                        <Globe2 className="h-3.5 w-3.5" />
                        <span>AI Web Match Cover</span>
                      </button>
                    </div>
                  </div>
                  <input
                    type="text"
                    value={editClearCover ? '' : editCoverUrl}
                    onChange={(e) => {
                      setEditCoverUrl(e.target.value);
                      setEditClearCover(false);
                    }}
                    placeholder="https://... or /uploads/covers/..."
                    className="w-full min-h-[36px] rounded-xl bg-black/30 border border-white/15 px-3 text-xs text-white"
                  />
                  {editCoverUrl && !editClearCover && (
                    <button
                      type="button"
                      onClick={() => setEditClearCover(true)}
                      className="text-[11px] text-rose-300 hover:underline"
                    >
                      Remove album cover
                    </button>
                  )}
                </div>

                {/* Audio File & Low-Data Stream Section */}
                <div className="rounded-2xl bg-[#171722] border border-white/10 p-4 space-y-3">
                  <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                    <FileAudio className="h-4 w-4 text-orange-400" />
                    <span>Audio Stream & 20k Low-Data</span>
                  </div>

                  <div className="text-[11px] font-mono tabular-nums space-y-1 text-white/75">
                    <div>64k Stream: {editAudioUrl ? formatBytesCompact(editAudioBytes) : 'None attached'}</div>
                    <div className={editLowDataAudioUrl ? 'text-emerald-300' : 'text-amber-300'}>
                      20k Low-Data: {editLowDataAudioUrl ? formatBytesCompact(editLowDataBytes) : 'Not yet generated'}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <label className="flex-1 min-h-[36px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap">
                      <Upload className="h-3.5 w-3.5 text-orange-300" />
                      <span>{editAudioUploading ? 'Optimizing...' : 'Replace Audio File'}</span>
                      <input
                        type="file"
                        accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac,.flac,.webm"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          setEditAudioUploading(true);
                          try {
                            const up = await uploadBinaryMedia(file, 'music');
                            setEditAudioUrl(up.url);
                            setEditLowDataAudioUrl(up.lowDataUrl || '');
                            setEditAudioBytes(up.optimizedBytes ?? null);
                            setEditLowDataBytes(up.lowDataBytes ?? null);
                            if (up.durationSec) setEditDurationSec(String(up.durationSec));
                            const saveRes = await fetch(`/api/admin/tracks/${editingTrack.id}`, {
                              method: 'PATCH',
                              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                              body: JSON.stringify({
                                audioUrl: up.url,
                                lowDataAudioUrl: up.lowDataUrl || null,
                                audioSizeBytes: up.optimizedBytes ?? null,
                                lowDataSizeBytes: up.lowDataBytes ?? null,
                                durationSec: up.durationSec || undefined,
                              }),
                            });
                            if (saveRes.ok) {
                              setEditingTrack((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      audio_url: up.url,
                                      low_data_audio_url: up.lowDataUrl || null,
                                      audio_size_bytes: up.optimizedBytes ?? null,
                                      low_data_size_bytes: up.lowDataBytes ?? null,
                                      duration_sec: up.durationSec || prev.duration_sec,
                                    }
                                  : prev
                              );
                              setMusicFeedback({ type: 'ok', text: `Audio uploaded & saved permanently for "${editTitle}".` });
                              await onReloadOverview();
                              onRefreshGlobal();
                            }
                          } catch (errUp) {
                            setMusicFeedback({
                              type: 'err',
                              text: errUp instanceof Error ? errUp.message : 'Audio upload failed',
                            });
                          } finally {
                            setEditAudioUploading(false);
                          }
                        }}
                      />
                    </label>
                    {editAudioUrl.startsWith('/uploads/') && (
                      <button
                        type="button"
                        disabled={optimizingSingleTrackId === editingTrack.id}
                        onClick={() => void handleOptimizeSingleTrack(editingTrack.id, editTitle)}
                        className="min-h-[36px] px-3 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-emerald-200 text-xs font-semibold flex items-center gap-1.5"
                      >
                        <Zap className="h-3.5 w-3.5" />
                        <span>{optimizingSingleTrackId === editingTrack.id ? 'Transcoding...' : 'Re-Opt 20k'}</span>
                      </button>
                    )}
                  </div>

                  <input
                    type="text"
                    value={editAudioUrl}
                    onChange={(e) => setEditAudioUrl(e.target.value)}
                    placeholder="/uploads/music/... or https://... audio URL"
                    className="w-full min-h-[36px] rounded-xl bg-black/30 border border-white/15 px-3 text-xs text-white/85"
                  />
                </div>
              </div>

              {/* Right Column: Track Metadata Form */}
              <div className="md:col-span-7 space-y-3.5">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-white/80 flex items-center gap-1.5">
                    <Music className="h-3.5 w-3.5 text-orange-300" />
                    <span>Track Title</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl bg-[#181824] border border-white/15 px-3.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-white/80 flex items-center gap-1.5">
                      <User className="h-3.5 w-3.5 text-amber-300" />
                      <span>Artist Name</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={editArtistName}
                      onChange={(e) => setEditArtistName(e.target.value)}
                      className="w-full min-h-[40px] rounded-xl bg-[#181824] border border-white/15 px-3.5 text-xs text-white"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-white/80 flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-emerald-300" />
                      <span>Artist City</span>
                    </label>
                    <input
                      type="text"
                      value={editArtistCity}
                      onChange={(e) => setEditArtistCity(e.target.value)}
                      placeholder="Lusaka, Ndola, Kitwe..."
                      className="w-full min-h-[40px] rounded-xl bg-[#181824] border border-white/15 px-3.5 text-xs text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-white/80 flex items-center gap-1.5">
                      <Disc3 className="h-3.5 w-3.5 text-sky-300" />
                      <span>Album Name</span>
                    </label>
                    <input
                      type="text"
                      value={editAlbumName}
                      onChange={(e) => setEditAlbumName(e.target.value)}
                      placeholder="Optional album / EP title"
                      className="w-full min-h-[40px] rounded-xl bg-[#181824] border border-white/15 px-3.5 text-xs text-white"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-white/80 flex items-center gap-1.5">
                      <Tag className="h-3.5 w-3.5 text-orange-300" />
                      <span>Genre</span>
                    </label>
                    <input
                      type="text"
                      list="zoin-genre-presets"
                      value={editGenre}
                      onChange={(e) => setEditGenre(e.target.value)}
                      className="w-full min-h-[40px] rounded-xl bg-[#181824] border border-white/15 px-3.5 text-xs text-white"
                    />
                    <datalist id="zoin-genre-presets">
                      {GENRE_PRESETS.map((g) => (
                        <option key={g} value={g} />
                      ))}
                    </datalist>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-white/80 flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5 text-white/65" />
                      <span>Duration (sec)</span>
                    </label>
                    <input
                      type="number"
                      min={30}
                      max={900}
                      value={editDurationSec}
                      onChange={(e) => setEditDurationSec(e.target.value)}
                      className="w-full min-h-[40px] rounded-xl bg-[#181824] border border-white/15 px-3 text-xs font-mono tabular-nums text-white"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-white/80 flex items-center gap-1.5">
                      <Activity className="h-3.5 w-3.5 text-white/65" />
                      <span>Tempo (BPM)</span>
                    </label>
                    <input
                      type="number"
                      min={60}
                      max={180}
                      value={editBpm}
                      onChange={(e) => setEditBpm(e.target.value)}
                      className="w-full min-h-[40px] rounded-xl bg-[#181824] border border-white/15 px-3 text-xs font-mono tabular-nums text-white"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-white/80 flex items-center gap-1.5">
                      <Palette className="h-3.5 w-3.5 text-amber-300" />
                      <span>Visual Motif</span>
                    </label>
                    <select
                      value={editMotif}
                      onChange={(e) => setEditMotif(e.target.value)}
                      className="w-full min-h-[40px] rounded-xl bg-[#0F0F16] border border-white/15 px-2.5 text-xs text-white"
                    >
                      {MOTIF_OPTIONS.map((m) => (
                        <option key={m.value} value={m.value}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-white/75 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={editResetPlays}
                    onChange={(e) => setEditResetPlays(e.target.checked)}
                  />
                  <RotateCcw className="h-3.5 w-3.5 text-white/50" />
                  <span>Reset play counter to 0</span>
                </label>
              </div>
            </div>

            <div className="pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
              {confirmModalDelete ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={updatingTrackId === editingTrack.id}
                    onClick={() => void handleDeleteSingleTrack(editingTrack.id, editingTrack.title)}
                    className="min-h-[42px] px-4 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-bold text-xs flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Trash2 className="h-4 w-4" />
                    <span>{updatingTrackId === editingTrack.id ? 'Deleting...' : 'Confirm Delete Track'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmModalDelete(false)}
                    className="min-h-[42px] px-3.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white"
                  >
                    Keep
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmModalDelete(true)}
                  className="min-h-[42px] px-4 rounded-xl bg-rose-500/15 border border-rose-400/35 text-rose-200 hover:bg-rose-500/25 text-xs font-semibold flex items-center gap-1.5"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Delete Track</span>
                </button>
              )}

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmModalDelete(false);
                    setEditingTrack(null);
                  }}
                  className="min-h-[42px] px-4 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingTrackEdit || editAudioUploading || editCoverUploading}
                  className="min-h-[42px] px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-2 disabled:opacity-50"
                >
                  <Save className="h-4 w-4" />
                  <span>{savingTrackEdit ? 'Saving Changes...' : 'Save Track Changes'}</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

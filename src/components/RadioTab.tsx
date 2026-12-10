import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Disc3,
  Gift,
  Heart,
  ListMusic,
  MessageSquare,
  Mic,
  MicOff,
  Newspaper,
  Pause,
  PhoneOff,
  Play,
  Radio,
  RefreshCw,
  Send,
  SkipBack,
  SkipForward,
  Sparkles,
  Users,
  Volume1,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  PhoneCall,
  ExternalLink,
  ShieldCheck,
  ChevronUp,
  X,
} from 'lucide-react';
import { BootstrapResponse, RadioAdvert, RadioChannel, Track } from '../types';
import { normalizeCanonicalGenre } from '../../shared/musicGenres';
import { reportNetworkDisruption, reportNetworkRecovered } from '../hooks/usePWAInstall';

export interface RadioPlaybackSnapshot {
  isPlaying: boolean;
  title: string;
  stationName: string;
  hostsLabel: string;
  coverImageUrl: string;
  channelId: number | null;
  accentColor: string;
  isPodcast: boolean;
  liked: boolean;
  likesCount: number;
}

export interface RadioControllerHandle {
  togglePlay: () => void;
  stopAll: () => void;
  prevItem: () => void;
  nextItem: () => void;
  selectChannelId: (channelId: number) => void;
  toggleLike: () => void;
  sendQuickShoutout: (message: string) => Promise<boolean>;
}

interface RadioTabProps {
  data: BootstrapResponse;
  token: string | null;
  lowData: boolean;
  onToggleLowData: () => void;
  onRefresh: () => void;
  onOpenAuth: (mode: 'login' | 'verify_phone') => void;
  onBack?: () => void;
  onPlayingStateChange?: (isPlaying: boolean, title: string, stationName: string) => void;
  onSnapshotChange?: (snapshot: RadioPlaybackSnapshot) => void;
}

interface HeartBurst {
  id: number;
  leftPct: number;
}

interface RisingGbuzzBubble {
  id: number;
  sx: number;
  sy: number;
  ex: number;
  ey: number;
  sway1: number;
  sway2: number;
  sizePx: number;
  durationMs: number;
  hasGbuzz: boolean;
  isBurst: boolean;
}

interface PodcastEpisodeState {
  id: number;
  topicId: number | null;
  title: string;
  summary: string;
  interactionMode: 'ai_dual' | 'ai_live_interview';
  coverImageUrl: string | null;
  hostOneName: string;
  hostTwoName: string | null;
  dualHost: boolean;
  audioBase64: string;
  part2AudioBase64: string | null;
  commercialAudioBase64: string | null;
  commercialAdvertId: number | null;
  durationSec: number;
  sources: Array<{ title: string; uri: string }>;
  nextTopicTitle: string | null;
}

interface InterviewTurnEntry {
  id: number;
  speaker: 'ai' | 'guest';
  text: string;
}

type PodcastStage = 'part1' | 'commercial' | 'part2' | 'transition';

type CoverDeckSlide =
  | {
      kind: 'podcast';
      channelId: number;
      title: string;
      subtitle: string;
      imageUrl: string;
      accent: string;
      hostsLabel: string;
      category: string;
      interactionMode: 'ai_dual' | 'ai_live_interview';
    }
  | {
      kind: 'song';
      trackId: number;
      title: string;
      subtitle: string;
      imageUrl: string;
      accent: string;
    }
  | { kind: 'advert'; advert: RadioAdvert };

function getOrCreateClientKey(): string {
  try {
    let key = window.localStorage.getItem('zoin_radio_client_id');
    if (!key) {
      key = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      window.localStorage.setItem('zoin_radio_client_id', key);
    }
    return key;
  } catch {
    return 'guest-session';
  }
}

function floatToInt16Base64(float32: Float32Array): string {
  const buf = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i += 1) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    buf[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(buf.buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function resampleFloatTo16kBase64(float32: Float32Array, srcSampleRate: number): string {
  if (!srcSampleRate || srcSampleRate === 16000) {
    return floatToInt16Base64(float32);
  }
  const ratio = srcSampleRate / 16000;
  const targetLen = Math.max(1, Math.round(float32.length / ratio));
  const downsampled = new Float32Array(targetLen);
  for (let i = 0; i < targetLen; i += 1) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = float32[idx] ?? 0;
    const s1 = float32[Math.min(idx + 1, float32.length - 1)] ?? s0;
    downsampled[i] = s0 + (s1 - s0) * frac;
  }
  return floatToInt16Base64(downsampled);
}

function computeRmsLevel(float32: Float32Array): number {
  if (float32.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < float32.length; i += 1) {
    sum += float32[i] * float32[i];
  }
  const rms = Math.sqrt(sum / float32.length);
  return Math.min(100, Math.round(rms * 380));
}

function pcm24kBase64ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const float32 = new Float32Array(bytes.byteLength / 2);
  for (let i = 0; i < float32.length; i += 1) {
    float32[i] = view.getInt16(i * 2, true) / 32768;
  }
  return float32;
}

const WAVEFORM_HEIGHTS = [
  18, 26, 20, 34, 48, 30, 56, 72, 46, 86, 62, 96, 100, 88, 66, 92, 54, 76, 42, 60, 34, 44, 24, 30, 18, 22, 16,
];

const DEFAULT_FALLBACK_COVER = '/src/assets/images/album_cairo_sunset_1796492241983.jpg';
const DEFAULT_PLAYLIST_COVER = '/src/assets/images/album_muli_shani_1796492243991.jpg';

export const RadioTab = forwardRef<RadioControllerHandle, RadioTabProps>(({
  data,
  token,
  lowData,
  onToggleLowData,
  onRefresh,
  onOpenAuth,
  onBack,
  onPlayingStateChange,
  onSnapshotChange,
}, ref) => {
  const show = data.radio.currentShow;
  const gbuzzPerMin = Number(data.settings.radio_gbuzz_per_min || 2);
  const dailyMinCap = Number(data.settings.daily_radio_minutes_cap || 60);
  const channels = useMemo(() => data.radio.channels || [], [data.radio.channels]);
  const user = data.userData?.user || null;

  const [radioView, setRadioView] = useState<'playing' | 'stations' | 'chat'>('playing');
  const [selectedChannelId, setSelectedChannelId] = useState<number | null>(() => channels[0]?.id ?? null);
  const [podcastStage, setPodcastStage] = useState<PodcastStage>('part1');
  const [topicOffset, setTopicOffset] = useState(0);
  const [selectedTopicIdOverride, setSelectedTopicIdOverride] = useState<number | undefined>(undefined);
  const [episodeLoading, setEpisodeLoading] = useState(false);
  const [episodeInfo, setEpisodeInfo] = useState<PodcastEpisodeState | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [minuteProgressSec, setMinuteProgressSec] = useState(0);
  const [trackOffset, setTrackOffset] = useState(0);
  const [deckIndex, setDeckIndex] = useState(0);
  const [adGalleryTick, setAdGalleryTick] = useState(0);
  const [tickerPaused, setTickerPaused] = useState(false);
  const [claimingId, setClaimingId] = useState<number | null>(null);
  const [claimedLocalIds, setClaimedLocalIds] = useState<Record<number, boolean>>({});
  const [commentText, setCommentText] = useState('');
  const [shoutoutText, setShoutoutText] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  // Automatic channel-driven presenter state
  const [activePresenterVoice, setActivePresenterVoice] = useState<string>(show?.presenterVoice || 'Kore');
  const [activePresenterLabel, setActivePresenterLabel] = useState<string>(show?.presenterName || 'Chipo Bwalya');
  const [isDuckingForVoice, setIsDuckingForVoice] = useState(false);
  const [djSpokenCaption, setDjSpokenCaption] = useState<string | null>(null);
  const [selectedCampId, setSelectedCampId] = useState<number | undefined>(
    data.userData?.campaignBalances.find((b) => b.juzzup_balance > 0)?.campaign_id
  );
  const [autoEarnEnabled, setAutoEarnEnabled] = useState(true);

  // Interactive like state
  const [likesCount, setLikesCount] = useState<number>(show?.likesCount ?? 0);
  const [liked, setLiked] = useState<boolean>(Boolean(show?.likedByMe));
  const [likePending, setLikePending] = useState(false);
  const [heartBursts, setHeartBursts] = useState<HeartBurst[]>([]);

  // Rising GBuzz bubbles -> top-right real-time accumulation collector orb
  const autoEarnBarRef = useRef<HTMLDivElement | null>(null);
  const collectorBubbleRef = useRef<HTMLButtonElement | null>(null);
  const [risingBubbles, setRisingBubbles] = useState<RisingGbuzzBubble[]>([]);
  const [absorbedBubbleCount, setAbsorbedBubbleCount] = useState(0);
  const [absorbPulseKey, setAbsorbPulseKey] = useState(0);
  const [pendingEarnedOffset, setPendingEarnedOffset] = useState(0);
  const bubbleIdSeqRef = useRef(1);
  const bubbleTimersRef = useRef<number[]>([]);

  // Interactive Live AI Presenter Dialogue State (available across ALL music & podcast channels)
  const [presenterChatLog, setPresenterChatLog] = useState<
    Array<{
      id: number;
      speaker: 'listener' | 'presenter';
      author: string;
      text: string;
      audioBase64?: string;
      actionNote?: string | null;
    }>
  >([]);
  const [presenterMessageText, setPresenterMessageText] = useState('');
  const [presenterSending, setPresenterSending] = useState(false);

  // Live AI-Interview-Guest Studio State
  const [guestName, setGuestName] = useState<string>(user?.display_name || 'Listener');
  const [liveInterviewActive, setLiveInterviewActive] = useState(false);
  const [liveInterviewConnecting, setLiveInterviewConnecting] = useState(false);
  const [liveStatusText, setLiveStatusText] = useState<string | null>(null);
  const [interviewReplyText, setInterviewReplyText] = useState('');
  const [interviewSending, setInterviewSending] = useState(false);
  const [interviewLog, setInterviewLog] = useState<InterviewTurnEntry[]>([]);
  const [callOverlayOpen, setCallOverlayOpen] = useState(false);
  const [callPhase, setCallPhase] = useState<'idle' | 'ringing' | 'on_air' | 'reconnecting' | 'error'>('idle');
  const [callStartedAtMs, setCallStartedAtMs] = useState<number | null>(null);
  const [callElapsedSec, setCallElapsedSec] = useState(0);
  const [micMuted, setMicMuted] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [bgRadioVol, setBgRadioVol] = useState<number>(0.14);
  const [hostSpeaking, setHostSpeaking] = useState(false);
  const [liveCallError, setLiveCallError] = useState<string | null>(null);
  const [liveShoutoutInput, setLiveShoutoutInput] = useState('');
  const [liveShoutouts, setLiveShoutouts] = useState<string[]>(() => show?.shoutouts || []);
  const [invitedGuest, setInvitedGuest] = useState<{
    channelId: number;
    channelName: string;
    hostName: string;
    guestName: string;
    guestRole: string | null;
    topicTitle: string;
    scheduledWindow: string;
    inviteCode: string;
    status: string;
    moderationBufferSec: number;
  } | null>(null);
  const trackedImpressionsRef = useRef<Set<number>>(new Set());

  const activeChannel: RadioChannel | null = useMemo(() => {
    if (channels.length === 0) return null;
    return channels.find((c) => c.id === selectedChannelId) || channels[0];
  }, [channels, selectedChannelId]);

  const isMusicChannel = activeChannel ? activeChannel.format === 'music_mix' : true;
  const isPodcastChannel = activeChannel ? activeChannel.format === 'podcast_talk' : false;

  const displayedTopic = useMemo(() => {
    if (!activeChannel) return null;
    const topics = activeChannel.topics || [];
    if (selectedTopicIdOverride) {
      const hit = topics.find((t) => t.id === selectedTopicIdOverride);
      if (hit) return hit;
    }
    if (topicOffset > 0 && topics.length > 0) {
      const baseIdx = activeChannel.activeTopic
        ? Math.max(
            0,
            topics.findIndex((t) => t.id === activeChannel.activeTopic?.id)
          )
        : 0;
      return topics[(baseIdx + topicOffset) % topics.length];
    }
    return activeChannel.activeTopic || topics[0] || null;
  }, [activeChannel, selectedTopicIdOverride, topicOffset]);

  const effectiveInteractionMode: 'ai_dual' | 'ai_live_interview' =
    episodeInfo?.interactionMode ||
    displayedTopic?.interactionMode ||
    activeChannel?.interactionMode ||
    'ai_dual';

  const [showClockPanel, setShowClockPanel] = useState(false);

  // Sync Lusaka CAT clock cleanly against serverTimeIso & admin broadcast_cat_hour_override
  const syncAnchorRef = useRef<{ serverMs: number; clientMs: number }>({
    serverMs: data.serverTimeIso ? Date.parse(data.serverTimeIso) || Date.now() : Date.now(),
    clientMs: Date.now(),
  });
  const lastHourRolloverRefreshRef = useRef<number>(0);

  useEffect(() => {
    const parsed = data.serverTimeIso ? Date.parse(data.serverTimeIso) : NaN;
    if (Number.isFinite(parsed)) {
      syncAnchorRef.current = { serverMs: parsed, clientMs: Date.now() };
    }
  }, [data.serverTimeIso]);

  const [syncedUtcMs, setSyncedUtcMs] = useState<number>(() =>
    data.serverTimeIso ? Date.parse(data.serverTimeIso) || Date.now() : Date.now()
  );

  useEffect(() => {
    const tick = () => {
      const anchor = syncAnchorRef.current;
      setSyncedUtcMs(anchor.serverMs + (Date.now() - anchor.clientMs));
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);

  const catHourOverride = data.broadcast24h?.catHourOverride ?? null;
  const {
    syncedCatHour,
    syncedCatMinute,
    syncedSecondsIntoHour,
    syncedCatTimeStr,
    syncedCatClockFullStr,
  } = useMemo(() => {
    const catDate = new Date(syncedUtcMs + 2 * 3600_000);
    const actualHour = catDate.getUTCHours();
    const hour =
      typeof catHourOverride === 'number' &&
      Number.isInteger(catHourOverride) &&
      catHourOverride >= 0 &&
      catHourOverride <= 23
        ? catHourOverride
        : actualHour;
    const minute = catDate.getUTCMinutes();
    const second = catDate.getUTCSeconds();
    return {
      syncedCatHour: hour,
      syncedCatMinute: minute,
      syncedSecondsIntoHour: minute * 60 + second,
      syncedCatTimeStr: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')} CAT`,
      syncedCatClockFullStr: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:${String(second).padStart(2, '0')} CAT`,
    };
  }, [syncedUtcMs, catHourOverride]);

  useEffect(() => {
    setLiveShoutouts((prev) => {
      const serverList = show?.shoutouts || [];
      const merged = [...prev];
      for (const s of serverList) {
        if (!merged.some((m) => m.startsWith(s))) {
          merged.push(s);
        }
      }
      return merged.slice(0, 12);
    });
  }, [show?.shoutouts]);

  useEffect(() => {
    if (callPhase !== 'on_air' || !callStartedAtMs) {
      if (callPhase === 'idle') setCallElapsedSec(0);
      return;
    }
    const tickCall = () => {
      setCallElapsedSec(Math.max(0, Math.floor((Date.now() - callStartedAtMs) / 1000)));
    };
    tickCall();
    const id = window.setInterval(tickCall, 1000);
    return () => window.clearInterval(id);
  }, [callPhase, callStartedAtMs]);

  // Automatically refresh bootstrap when Lusaka CAT crosses an hour boundary (:00)
  useEffect(() => {
    if (catHourOverride !== null) return;
    const serverHour = data.broadcast24h?.currentCatHour;
    if (typeof serverHour !== 'number' || serverHour === syncedCatHour) return;
    const now = Date.now();
    if (now - lastHourRolloverRefreshRef.current > 15_000) {
      lastHourRolloverRefreshRef.current = now;
      onRefresh();
    }
  }, [catHourOverride, data.broadcast24h?.currentCatHour, syncedCatHour, onRefresh]);

  const getSyncedChannelScheduleBlock = (channelSlug: string) => {
    const b24 = data.broadcast24h;
    if (!b24) return null;
    const channelHours = b24.hours.filter((h) => h.channelSlug === channelSlug);
    if (channelHours.length === 0) return b24.currentHourBlock;
    const exactCurrent = channelHours.find((h) => h.hourIndex === syncedCatHour);
    if (exactCurrent) return exactCurrent;
    const pastOrNow = channelHours.filter((h) => h.hourIndex <= syncedCatHour);
    return pastOrNow.length > 0
      ? pastOrNow[pastOrNow.length - 1]
      : channelHours[syncedCatHour % channelHours.length];
  };

  const activeCatScheduleBlock = useMemo(() => {
    const b24 = data.broadcast24h;
    if (!b24) return null;
    if (!activeChannel) return b24.currentHourBlock;
    return getSyncedChannelScheduleBlock(activeChannel.slug);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.broadcast24h, activeChannel?.slug, syncedCatHour]);

  const isChannelLiveNow = Boolean(
    activeCatScheduleBlock && activeCatScheduleBlock.hourIndex === syncedCatHour
  );

  const activeClockSlice = useMemo(() => {
    const clock = data.broadcast24h?.sixtyMinClock;
    if (!clock || clock.length === 0) return null;
    let idx = 0;
    if (syncedCatMinute < 14) idx = 0;
    else if (syncedCatMinute === 14) idx = 1;
    else if (syncedCatMinute < 29) idx = 2;
    else if (syncedCatMinute === 29) idx = 3;
    else if (syncedCatMinute < 44) idx = 4;
    else if (syncedCatMinute === 44) idx = 5;
    else idx = 6;
    return clock[Math.min(idx, clock.length - 1)] || clock[0];
  }, [data.broadcast24h?.sixtyMinClock, syncedCatMinute]);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const musicGainRef = useRef<GainNode | null>(null);
  const beatTimerRef = useRef<number | null>(null);
  const slowedBedRef = useRef<boolean>(false);
  const trackAudioRef = useRef<HTMLAudioElement | null>(null);
  const voiceAudioRef = useRef<HTMLAudioElement | null>(null);
  const stageTimeoutRef = useRef<number | null>(null);
  const isPlayingRef = useRef<boolean>(false);
  const breakCounterRef = useRef<number>(0);
  const lastPlayedTrackIdRef = useRef<number | null>(null);
  const activeChannelIdRef = useRef<number | null>(activeChannel?.id ?? null);
  const breakInFlightRef = useRef<boolean>(false);
  const topicOffsetRef = useRef<number>(topicOffset);

  // Gemini Live Interview WebSocket + Mic/Speaker AudioContexts
  const liveWsRef = useRef<WebSocket | null>(null);
  const micCtxRef = useRef<AudioContext | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const livePlayCtxRef = useRef<AudioContext | null>(null);
  const liveNextStartRef = useRef<number>(0);
  const liveSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const micMutedRef = useRef<boolean>(false);
  const bgRadioVolRef = useRef<number>(bgRadioVol);
  const callActiveRef = useRef<boolean>(false);
  const intentionalCallEndRef = useRef<boolean>(false);
  const liveRingingStopRef = useRef<(() => void) | null>(null);
  const wsPingTimerRef = useRef<number | null>(null);
  const lastPongAtRef = useRef<number>(0);
  const trackStallTimerRef = useRef<number | null>(null);

  useEffect(() => {
    micMutedRef.current = micMuted;
  }, [micMuted]);

  useEffect(() => {
    bgRadioVolRef.current = bgRadioVol;
  }, [bgRadioVol]);

  useEffect(() => {
    activeChannelIdRef.current = activeChannel?.id ?? null;
  }, [activeChannel?.id]);

  useEffect(() => {
    topicOffsetRef.current = topicOffset;
  }, [topicOffset]);

  useEffect(() => {
    if (user?.display_name) {
      setGuestName((prev) => (prev === 'Listener' || prev === 'Guest' || !prev.trim() ? user.display_name : prev));
    }
  }, [user?.display_name]);

  useEffect(() => {
    try {
      const code = new URLSearchParams(window.location.search).get('guestInvite');
      if (!code) return;
      fetch(`/api/radio/guest-invite/${encodeURIComponent(code)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!d?.booking) return;
          setInvitedGuest(d.booking);
          setSelectedChannelId(d.booking.channelId);
          setGuestName(d.booking.guestName);
          setLiveStatusText(`Studio Invite ${d.booking.inviteCode} · ${d.booking.topicTitle}`);
        })
        .catch(() => {});
    } catch {
      // ignore invalid URL
    }
  }, []);

  useEffect(() => {
    if (channels.length > 0 && !channels.some((c) => c.id === selectedChannelId)) {
      setSelectedChannelId(channels[0].id);
    }
  }, [channels, selectedChannelId]);

  useEffect(() => {
    setLikesCount(show?.likesCount ?? 0);
    setLiked(Boolean(show?.likedByMe));
    if (!activeChannel) {
      if (show?.presenterVoice) setActivePresenterVoice(show.presenterVoice);
      if (show?.presenterName) setActivePresenterLabel(show.presenterName);
    }
  }, [show?.id, show?.likesCount, show?.likedByMe, show?.presenterVoice, show?.presenterName, activeChannel]);

  useEffect(() => {
    if (!activeChannel) return;
    const mode = displayedTopic?.interactionMode || activeChannel.interactionMode || 'ai_dual';
    const hosts =
      mode === 'ai_dual' && activeChannel.dualHost && activeChannel.hostTwoName
        ? `${activeChannel.hostOneName} & ${activeChannel.hostTwoName}`
        : activeChannel.hostOneName;
    setActivePresenterLabel(hosts);
    setActivePresenterVoice(activeChannel.hostOneVoice || 'Kore');
    setPodcastStage('part1');
    setEpisodeInfo(
      activeChannel.currentEpisode
        ? {
            id: activeChannel.currentEpisode.id,
            topicId: activeChannel.currentEpisode.topicId ?? displayedTopic?.id ?? null,
            title: activeChannel.currentEpisode.title,
            summary: activeChannel.currentEpisode.summary,
            interactionMode: activeChannel.currentEpisode.interactionMode || mode,
            coverImageUrl: displayedTopic?.coverImageUrl || activeChannel.coverImageUrl,
            hostOneName: activeChannel.hostOneName,
            hostTwoName: activeChannel.hostTwoName,
            dualHost: activeChannel.dualHost,
            audioBase64: '',
            part2AudioBase64: null,
            commercialAudioBase64: null,
            commercialAdvertId: activeChannel.currentEpisode.commercialAdvertId ?? null,
            durationSec: activeChannel.currentEpisode.durationSec,
            sources: [],
            nextTopicTitle: null,
          }
        : null
    );
    setDeckIndex(0);
    setInterviewLog([]);
  }, [activeChannel?.id]);

  const activeJuzzupBalances = (data.userData?.campaignBalances || []).filter((b) => b.juzzup_balance > 0);

  // Community playlist + track queue (strictly for Zoin Live Music Mix)
  const rotationTracks: Track[] = useMemo(() => {
    if (!data.tracks.length) return [];
    const byId = new Map(data.tracks.map((t) => [t.id, t]));
    const queueIds = data.radio.playlistQueue || [];
    const ordered: Track[] = [];
    const seen = new Set<number>();
    for (const id of queueIds) {
      const tr = byId.get(id);
      if (tr && !seen.has(tr.id)) {
        seen.add(tr.id);
        ordered.push(tr);
      }
    }
    for (const tr of data.tracks) {
      if (!seen.has(tr.id)) ordered.push(tr);
    }
    return ordered;
  }, [data.tracks, data.radio.playlistQueue]);

  useEffect(() => {
    setTrackOffset(0);
  }, [data.radio.musicSchedule?.anchorEpochSec]);

  const scheduledBaseIdx = useMemo(() => {
    if (!rotationTracks.length) return 0;
    const schedId = data.radio.musicSchedule?.currentTrackId;
    if (schedId) {
      const idx = rotationTracks.findIndex((t) => t.id === schedId);
      if (idx >= 0) return idx;
    }
    return Math.floor((syncedSecondsIntoHour % 1800) / 180) % rotationTracks.length;
  }, [rotationTracks, data.radio.musicSchedule?.currentTrackId, syncedSecondsIntoHour]);

  const activeTrack = useMemo(() => {
    if (!rotationTracks.length) return null;
    return rotationTracks[(scheduledBaseIdx + trackOffset + rotationTracks.length) % rotationTracks.length];
  }, [scheduledBaseIdx, rotationTracks, trackOffset]);

  const currentTitle = isPodcastChannel
    ? episodeInfo?.title || displayedTopic?.title || activeChannel?.name || 'Zoin Radio'
    : activeTrack?.title || show?.title || 'Zoin Live Music Mix';
  const currentStationName = activeChannel?.sponsorName
    ? `${activeChannel.name} · Powered by ${activeChannel.sponsorName}`
    : activeChannel?.name || 'Zoin Radio';
  const currentCoverImageUrl = isPodcastChannel
    ? episodeInfo?.coverImageUrl ||
      displayedTopic?.coverImageUrl ||
      activeChannel?.coverImageUrl ||
      DEFAULT_FALLBACK_COVER
    : activeTrack?.cover_image_url || activeChannel?.coverImageUrl || DEFAULT_FALLBACK_COVER;

  useEffect(() => {
    onPlayingStateChange?.(isPlaying, currentTitle, currentStationName);
    onSnapshotChange?.({
      isPlaying,
      title: currentTitle,
      stationName: currentStationName,
      hostsLabel: activePresenterLabel,
      coverImageUrl: currentCoverImageUrl,
      channelId: activeChannel?.id ?? null,
      accentColor: activeChannel?.accentColor || '#FB923C',
      isPodcast: isPodcastChannel,
      liked,
      likesCount,
    });
  }, [
    isPlaying,
    currentTitle,
    currentStationName,
    activePresenterLabel,
    currentCoverImageUrl,
    activeChannel?.id,
    activeChannel?.accentColor,
    isPodcastChannel,
    liked,
    likesCount,
    onPlayingStateChange,
    onSnapshotChange,
  ]);

  const getAdvertGalleryImages = (ad: RadioAdvert): string[] => {
    const urls: string[] = [];
    const pushUnique = (u?: string | null) => {
      const cleaned = typeof u === 'string' ? u.trim() : '';
      if (cleaned && !urls.includes(cleaned)) urls.push(cleaned);
    };
    pushUnique(ad.imageUrl);
    for (const g of ad.galleryImageUrls || []) pushUnique(g);
    return urls;
  };

  const scoreAdvertForTrack = (
    ad: RadioAdvert,
    track: Track | null
  ): { score: number; matchedLabel: string | null } => {
    if (!track) return { score: 0, matchedLabel: null };
    const trackGenre = (track.genre || '').trim();
    const trackNorm = trackGenre ? normalizeCanonicalGenre(trackGenre) : '';
    const trackLower = trackGenre.toLowerCase();
    const genres = ad.matchedGenres || [];
    let score = 0;
    let matchedLabel: string | null = null;

    if (trackGenre) {
      for (const g of genres) {
        const gNorm = normalizeCanonicalGenre(g);
        if (gNorm === trackNorm || g.toLowerCase() === trackLower) {
          score += 100;
          matchedLabel = g;
          break;
        }
      }
    }

    const corpus = `${ad.musicCorrelationNote || ''} ${ad.title} ${ad.body} ${ad.brandName}`.toLowerCase();
    const keywords = `${track.title || ''} ${track.artist_name || ''} ${trackGenre}`
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4);
    for (const kw of keywords) {
      if (corpus.includes(kw)) {
        score += 15;
        if (!matchedLabel) matchedLabel = trackGenre || track.title || null;
      }
    }

    if (score === 0 && genres.length === 0) {
      score = 5;
    }
    return { score, matchedLabel };
  };

  const correlatedAdverts = useMemo(() => {
    const raw = data.radio.adverts || [];
    if (isPodcastChannel || !activeTrack) {
      return raw.map((ad) => ({ advert: ad, score: 0, matchedLabel: null as string | null }));
    }
    return raw
      .map((ad, origIdx) => {
        const { score, matchedLabel } = scoreAdvertForTrack(ad, activeTrack);
        return { advert: ad, score, matchedLabel, origIdx };
      })
      .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.origIdx - b.origIdx))
      .map(({ advert, score, matchedLabel }) => ({ advert, score, matchedLabel }));
  }, [data.radio.adverts, isPodcastChannel, activeTrack]);

  // Build Cover-Flow deck strictly matching station type:
  // - Podcast-only channels show ONLY Channel/Topic Themed Cover + Advert Spots (zero regular song covers)
  // - Zoin Live Music Mix shows Song Album Covers + Music-Correlated Advert Spots
  const coverDeck: CoverDeckSlide[] = useMemo(() => {
    const items: CoverDeckSlide[] = [];
    if (isPodcastChannel && activeChannel) {
      const hostsLabel =
        effectiveInteractionMode === 'ai_live_interview'
          ? `${activeChannel.hostOneName} (Live Interviewer)`
          : activeChannel.dualHost && activeChannel.hostTwoName
          ? `${activeChannel.hostOneName} & ${activeChannel.hostTwoName}`
          : activeChannel.hostOneName;
      items.push({
        kind: 'podcast',
        channelId: activeChannel.id,
        title: episodeInfo?.title || displayedTopic?.title || activeChannel.name,
        subtitle: episodeInfo?.summary || displayedTopic?.topicBrief || activeChannel.description,
        imageUrl:
          episodeInfo?.coverImageUrl ||
          displayedTopic?.coverImageUrl ||
          activeChannel.coverImageUrl ||
          DEFAULT_FALLBACK_COVER,
        accent: activeChannel.accentColor || '#10B981',
        hostsLabel,
        category: activeChannel.category,
        interactionMode: effectiveInteractionMode,
      });
    } else if (activeTrack) {
      items.push({
        kind: 'song',
        trackId: activeTrack.id,
        title: activeTrack.title,
        subtitle: `${activeTrack.artist_name} · ${activeTrack.artist_city}`,
        imageUrl: activeTrack.cover_image_url || DEFAULT_FALLBACK_COVER,
        accent: activeTrack.accent_color || '#FB923C',
      });
    }
    for (const item of correlatedAdverts) {
      items.push({ kind: 'advert', advert: item.advert });
    }
    return items;
  }, [isPodcastChannel, activeChannel, effectiveInteractionMode, episodeInfo, displayedTopic, activeTrack, correlatedAdverts]);

  const safeDeckIdx = coverDeck.length > 0 ? ((deckIndex % coverDeck.length) + coverDeck.length) % coverDeck.length : 0;
  const activeSlide = coverDeck[safeDeckIdx] || null;
  const prevSlide = coverDeck.length > 1 ? coverDeck[(safeDeckIdx - 1 + coverDeck.length) % coverDeck.length] : null;
  const nextSlide = coverDeck.length > 1 ? coverDeck[(safeDeckIdx + 1) % coverDeck.length] : null;

  useEffect(() => {
    setAdGalleryTick(0);
  }, [safeDeckIdx]);

  useEffect(() => {
    if (radioView !== 'playing' || activeSlide?.kind !== 'advert') return;
    const gallery = getAdvertGalleryImages(activeSlide.advert);
    if (gallery.length <= 1) return;
    const timer = window.setInterval(() => {
      setAdGalleryTick((prev) => prev + 1);
    }, 3600);
    return () => window.clearInterval(timer);
  }, [radioView, activeSlide]);

  useEffect(() => {
    if (activeSlide?.kind !== 'advert') return;
    const adId = activeSlide.advert.id;
    if (trackedImpressionsRef.current.has(adId)) return;
    trackedImpressionsRef.current.add(adId);
    void fetch(`/api/radio/adverts/${adId}/track`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'impression' }),
    }).catch(() => {});
  }, [activeSlide]);

  // Scrolling news ticker (Zambian + international headlines)
  const tickerItems = useMemo(() => {
    const items: Array<{ region: string; text: string }> = [];
    for (const b of data.radio.newsBulletins || []) {
      items.push({
        region: b.region || 'Zambia',
        text: `${b.headline} — ${b.body}`,
      });
    }
    if (show?.newsSummary) {
      items.push({
        region: 'On Air Brief',
        text: show.newsSummary,
      });
    }
    if (items.length === 0) {
      items.push({
        region: 'Zoin News',
        text: 'Hourly Zambian & global business, community and culture headlines live on Zoin Radio.',
      });
    }
    return items;
  }, [data.radio.newsBulletins, show?.newsSummary]);

  // Auto-cycle Cover-Flow deck on music channel (or gently every 14s when podcast isn't explicitly on a commercial spot)
  useEffect(() => {
    if (coverDeck.length <= 1 || radioView !== 'playing') return;
    if (isPodcastChannel && podcastStage === 'commercial') return;
    const activeGalleryLen =
      activeSlide?.kind === 'advert' ? getAdvertGalleryImages(activeSlide.advert).length : 1;
    const ms = isPodcastChannel
      ? 14000
      : activeSlide?.kind === 'advert' && activeGalleryLen > 1
      ? Math.max(9000, Math.min(18000, activeGalleryLen * 3600))
      : 9000;
    const id = window.setInterval(() => {
      setDeckIndex((prev) => (prev + 1) % coverDeck.length);
    }, ms);
    return () => window.clearInterval(id);
  }, [coverDeck.length, radioView, isPodcastChannel, podcastStage, activeSlide]);

  const storedTotalGbuzz = useMemo(() => {
    const main = Number(user?.main_gbuzz_balance || 0);
    const campaignSum = (data.userData?.campaignBalances || []).reduce(
      (acc, b) => acc + Number(b.gbuzz_balance || 0),
      0
    );
    return main + campaignSum;
  }, [user?.main_gbuzz_balance, data.userData?.campaignBalances]);

  const sessionUserIdRef = useRef<number | null>(user?.id ?? null);
  const sessionBaselineRef = useRef<number | null>(null);
  useEffect(() => {
    const currentUserId = user?.id ?? null;
    if (sessionUserIdRef.current !== currentUserId) {
      sessionUserIdRef.current = currentUserId;
      sessionBaselineRef.current = storedTotalGbuzz;
      setAbsorbedBubbleCount(0);
      setPendingEarnedOffset(0);
      return;
    }
    if (sessionBaselineRef.current === null) {
      sessionBaselineRef.current = storedTotalGbuzz;
    }
  }, [user?.id, storedTotalGbuzz]);

  const prevStoredTotalRef = useRef(storedTotalGbuzz);
  useEffect(() => {
    const prev = prevStoredTotalRef.current;
    if (storedTotalGbuzz > prev) {
      const gained = storedTotalGbuzz - prev;
      setPendingEarnedOffset((curr) => Math.max(0, curr - gained));
    } else if (storedTotalGbuzz < prev) {
      setPendingEarnedOffset(0);
      sessionBaselineRef.current = storedTotalGbuzz;
      setAbsorbedBubbleCount(0);
    }
    prevStoredTotalRef.current = storedTotalGbuzz;
  }, [storedTotalGbuzz]);

  const canCreditRealGbuzz = Boolean(
    user &&
      user.phone_verified === 1 &&
      activeJuzzupBalances.length > 0 &&
      (data.userData?.dailyUsage.radioMinsToday || 0) < dailyMinCap
  );
  const canCreditRealGbuzzRef = useRef(canCreditRealGbuzz);
  canCreditRealGbuzzRef.current = canCreditRealGbuzz;

  const liveMinuteFractionGbuzz =
    isPlaying && autoEarnEnabled && canCreditRealGbuzz ? (minuteProgressSec / 60) * gbuzzPerMin : 0;

  const realtimeGbuzzTotal = storedTotalGbuzz + pendingEarnedOffset + liveMinuteFractionGbuzz;
  const sessionBaseline = sessionBaselineRef.current ?? storedTotalGbuzz;
  const sessionGbuzzIncrease = Math.max(0, realtimeGbuzzTotal - sessionBaseline);
  const collectorFillPct =
    canCreditRealGbuzz && sessionGbuzzIncrease > 0.001 && absorbedBubbleCount > 0
      ? Math.min(100, Math.max(10, Math.round((sessionGbuzzIncrease / Math.max(gbuzzPerMin * 2.5, 1)) * 100)))
      : 0;

  const spawnGbuzzBubbles = (count = 1, isBurst = false) => {
    if (typeof window === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    const sourceEl = autoEarnBarRef.current;
    const targetEl = collectorBubbleRef.current;
    if (!sourceEl || !targetEl) return;

    const srcRect = sourceEl.getBoundingClientRect();
    const tgtRect = targetEl.getBoundingClientRect();
    if (srcRect.width <= 0 || tgtRect.width <= 0) return;

    const collectorCenterX = tgtRect.left + tgtRect.width / 2;
    const collectorCenterY = tgtRect.top + tgtRect.height / 2;
    const gbuzzActive = canCreditRealGbuzzRef.current;

    const created: RisingGbuzzBubble[] = [];
    for (let i = 0; i < count; i += 1) {
      // Only spawn GBuzz-carrying bubbles when GBuzz is actually increasing;
      // mix in ambient empty bubbles (~34%) that miss the collector orb, and 100% empty misses when not earning GBuzz.
      const hasGbuzz = isBurst ? gbuzzActive : gbuzzActive && Math.random() < 0.66;
      const sizePx = isBurst
        ? 18 + Math.round(Math.random() * 8)
        : hasGbuzz
        ? 14 + Math.round(Math.random() * 9)
        : 9 + Math.round(Math.random() * 7);

      const sx = srcRect.left + srcRect.width * (0.12 + Math.random() * 0.76) - sizePx / 2;
      const sy = srcRect.top + 4 + Math.random() * 14 - sizePx / 2;

      let ex = collectorCenterX - sizePx / 2;
      let ey = collectorCenterY - sizePx / 2;

      if (!hasGbuzz) {
        // Non-GBuzz bubbles curve past the collector orb (left/above or right/above) and miss it completely
        const missLeft = Math.random() < 0.74;
        const missOffsetX = missLeft ? -(58 + Math.random() * 68) : 44 + Math.random() * 28;
        const missOffsetY = -(42 + Math.random() * 54);
        ex = collectorCenterX + missOffsetX - sizePx / 2;
        ey = Math.max(12, collectorCenterY + missOffsetY) - sizePx / 2;
      }

      const durationMs = isBurst
        ? 1850 + i * 140
        : hasGbuzz
        ? 2550 + Math.round(Math.random() * 850)
        : 2700 + Math.round(Math.random() * 950);
      const sway1 = (Math.random() > 0.5 ? 1 : -1) * (18 + Math.round(Math.random() * 24));
      const sway2 = (Math.random() > 0.5 ? 1 : -1) * (14 + Math.round(Math.random() * 22));
      const id = bubbleIdSeqRef.current++;

      created.push({
        id,
        sx,
        sy,
        ex,
        ey,
        sway1,
        sway2,
        sizePx,
        durationMs,
        hasGbuzz,
        isBurst,
      });

      if (hasGbuzz) {
        const arriveTimer = window.setTimeout(() => {
          setAbsorbedBubbleCount((prev) => (prev >= 48 ? 16 : prev + 1));
          setAbsorbPulseKey((prev) => prev + 1);
        }, Math.max(300, durationMs - 110));
        bubbleTimersRef.current.push(arriveTimer);
      }

      const cleanupTimer = window.setTimeout(() => {
        setRisingBubbles((prev) => prev.filter((b) => b.id !== id));
      }, durationMs + 100);

      bubbleTimersRef.current.push(cleanupTimer);
    }

    setRisingBubbles((prev) => [...prev.slice(-22), ...created]);
  };

  useEffect(() => {
    return () => {
      bubbleTimersRef.current.forEach((t) => window.clearTimeout(t));
      bubbleTimersRef.current = [];
    };
  }, []);

  // Listening minute tracker — earns ONLY while actively streaming AND Auto-Earn is enabled
  useEffect(() => {
    if (!isPlaying || !autoEarnEnabled) return;
    const timer = window.setInterval(() => {
      setMinuteProgressSec((prev) => {
        if (prev + 1 >= 60) {
          void creditListeningMinute();
          return 0;
        }
        return prev + 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, autoEarnEnabled, selectedCampId, token]);

  // Emit rising GBuzz bubbles from bottom Auto-Earn bar up to top-right collector bubble
  useEffect(() => {
    if (!isPlaying || !autoEarnEnabled || radioView !== 'playing') return;
    const initialTimer = window.setTimeout(() => spawnGbuzzBubbles(2, false), 180);
    const streamInterval = window.setInterval(() => {
      const batch = Math.random() < 0.28 ? 2 : 1;
      spawnGbuzzBubbles(batch, false);
    }, 640);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(streamInterval);
    };
  }, [isPlaying, autoEarnEnabled, radioView]);

  // Brief station transition chime / commercial bumper (NO regular music tracks in podcast channels)
  const playStudioBumper = (kind: 'commercial' | 'hour_end', onDone?: () => void) => {
    try {
      const AudioContextClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioContextClass();
      const now = ctx.currentTime;
      const notes = kind === 'commercial' ? [392.0, 493.88, 587.33] : [329.63, 392.0, 493.88, 659.25];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const start = now + idx * 0.14;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(0.08, start + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.55);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.6);
      });
      const waitMs = kind === 'commercial' ? 950 : 1400;
      stageTimeoutRef.current = window.setTimeout(() => {
        ctx.close().catch(() => {});
        onDone?.();
      }, waitMs);
    } catch {
      onDone?.();
    }
  };

  // Music-channel smooth ducking & playback engine (used ONLY on Zoin Live Music Mix)
  const rampMusicBed = (targetGain: number, durationSec: number, slowTempo: boolean) => {
    slowedBedRef.current = slowTempo;
    const effectiveGain = callActiveRef.current
      ? Math.min(targetGain, bgRadioVolRef.current)
      : targetGain;
    const ctx = audioCtxRef.current;
    const gainNode = musicGainRef.current;
    if (ctx && gainNode) {
      const now = ctx.currentTime;
      gainNode.gain.cancelScheduledValues(now);
      gainNode.gain.setValueAtTime(gainNode.gain.value, now);
      gainNode.gain.linearRampToValueAtTime(effectiveGain, now + durationSec);
    }
    if (trackAudioRef.current) {
      trackAudioRef.current.volume = Math.max(0, Math.min(1, effectiveGain));
    }
  };

  const setBackgroundRadioDuck = (volume01: number) => {
    const clamped = Math.max(0, Math.min(1, volume01));
    const isDucked = clamped < 0.99;
    slowedBedRef.current = isDucked;
    const ctx = audioCtxRef.current;
    const gainNode = musicGainRef.current;
    if (ctx && gainNode) {
      const now = ctx.currentTime;
      gainNode.gain.cancelScheduledValues(now);
      gainNode.gain.setValueAtTime(gainNode.gain.value, now);
      gainNode.gain.linearRampToValueAtTime(clamped, now + 0.45);
    }
    if (trackAudioRef.current) {
      trackAudioRef.current.volume = clamped;
    }
    if (voiceAudioRef.current) {
      voiceAudioRef.current.volume = clamped;
    }
  };

  const playStudioRingtone = () => {
    if (liveRingingStopRef.current) {
      liveRingingStopRef.current();
      liveRingingStopRef.current = null;
    }
    let stopped = false;
    let ringCtx: AudioContext | null = null;
    let loopTimer: number | null = null;
    const triggerPulse = () => {
      if (stopped) return;
      try {
        const AudioContextClass =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!ringCtx) ringCtx = new AudioContextClass();
        if (ringCtx.state === 'suspended') void ringCtx.resume();
        const now = ringCtx.currentTime;
        [0, 0.24].forEach((offset) => {
          if (!ringCtx) return;
          const osc = ringCtx.createOscillator();
          const gain = ringCtx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(440, now + offset);
          gain.gain.setValueAtTime(0.0001, now + offset);
          gain.gain.linearRampToValueAtTime(0.045, now + offset + 0.03);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.18);
          osc.connect(gain);
          gain.connect(ringCtx.destination);
          osc.start(now + offset);
          osc.stop(now + offset + 0.2);
        });
      } catch {
        // ignore ringtone error
      }
      loopTimer = window.setTimeout(triggerPulse, 2200);
    };
    triggerPulse();
    liveRingingStopRef.current = () => {
      stopped = true;
      if (loopTimer !== null) window.clearTimeout(loopTimer);
      if (ringCtx) ringCtx.close().catch(() => {});
    };
  };

  const startSynthBed = (ctx: AudioContext, masterGain: GainNode, track: Track | null) => {
    const scale = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25];
    let step = Math.floor(syncedSecondsIntoHour) % scale.length;
    const baseBpm = Math.max(85, Math.min(145, track?.bpm || 108));
    const baseIntervalMs = lowData ? 620 : Math.round(60000 / baseBpm / 2);

    const scheduleTick = () => {
      if (!audioCtxRef.current || !isPlayingRef.current) return;
      const osc = ctx.createOscillator();
      const noteGain = ctx.createGain();
      osc.type = lowData ? 'sine' : 'triangle';
      const noteFreq = scale[(step + (track?.id || 1)) % scale.length];
      osc.frequency.value = slowedBedRef.current ? noteFreq * 0.99 : noteFreq;
      noteGain.gain.setValueAtTime(0.036, ctx.currentTime);
      noteGain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.36);
      osc.connect(noteGain);
      noteGain.connect(masterGain);
      osc.start();
      osc.stop(ctx.currentTime + 0.38);
      step += 1;

      const delay = slowedBedRef.current ? Math.round(baseIntervalMs * 1.38) : baseIntervalMs;
      beatTimerRef.current = window.setTimeout(scheduleTick, delay);
    };

    beatTimerRef.current = window.setTimeout(scheduleTick, 50);
  };

  const startMusicBedForTrack = (track: Track | null, resumeTimeSec = 0, initialDuck = false) => {
    if (beatTimerRef.current) {
      window.clearTimeout(beatTimerRef.current);
      beatTimerRef.current = null;
    }
    if (trackStallTimerRef.current) {
      window.clearTimeout(trackStallTimerRef.current);
      trackStallTimerRef.current = null;
    }
    if (trackAudioRef.current) {
      trackAudioRef.current.pause();
      trackAudioRef.current = null;
    }

    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioContextClass();
    }
    const ctx = audioCtxRef.current;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const initialTargetGain = callActiveRef.current
      ? bgRadioVolRef.current
      : initialDuck
      ? 0.14
      : 1.0;

    slowedBedRef.current = initialDuck || callActiveRef.current;
    if (!musicGainRef.current) {
      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(initialTargetGain, ctx.currentTime);
      masterGain.connect(ctx.destination);
      musicGainRef.current = masterGain;
    } else {
      musicGainRef.current.gain.setValueAtTime(initialTargetGain, ctx.currentTime);
    }

    const masterGain = musicGainRef.current;
    const streamUrl = track
      ? lowData
        ? track.low_data_audio_url || track.audio_url
        : track.audio_url || track.low_data_audio_url
      : null;

    if (track && streamUrl) {
      const el = new Audio(streamUrl);
      el.crossOrigin = 'anonymous';
      el.preload = lowData ? 'metadata' : 'auto';
      el.volume = Math.max(0, Math.min(1, initialTargetGain));
      if (resumeTimeSec > 0.5) {
        el.addEventListener(
          'loadedmetadata',
          () => {
            try {
              if (Number.isFinite(el.duration) && resumeTimeSec < el.duration) {
                el.currentTime = resumeTimeSec;
              }
            } catch {
              // ignore seek error on partial load
            }
          },
          { once: true }
        );
      }
      const clearStall = () => {
        if (trackStallTimerRef.current) {
          window.clearTimeout(trackStallTimerRef.current);
          trackStallTimerRef.current = null;
        }
      };
      const armStall = () => {
        clearStall();
        if (!isPlayingRef.current || trackAudioRef.current !== el) return;
        trackStallTimerRef.current = window.setTimeout(() => {
          if (isPlayingRef.current && trackAudioRef.current === el && el.readyState < 3 && !el.paused) {
            reportNetworkDisruption(
              'stream_stalled',
              'Live broadcast audio buffered for more than 4.5 seconds due to weak network speed. Switch to 20k Data Saver or tap Reconnect.'
            );
          }
        }, 4500);
      };
      el.onwaiting = armStall;
      el.onstalled = armStall;
      el.onplaying = () => {
        clearStall();
        reportNetworkRecovered();
      };
      el.oncanplay = clearStall;
      el.onended = () => {
        clearStall();
        if (isPlayingRef.current) {
          setTrackOffset((prev) => prev + 1);
        }
      };
      try {
        const src = ctx.createMediaElementSource(el);
        src.connect(masterGain);
      } catch {
        // Fallback if already attached or restricted
      }
      el.play().catch(() => {
        clearStall();
        startSynthBed(ctx, masterGain, track);
      });
      trackAudioRef.current = el;
    } else {
      startSynthBed(ctx, masterGain, track);
    }
  };

  // Voice playback helper used on Zoin Live Music Mix (over soft ducked track)
  const playVoiceOverMusic = (audioSrc: string, presenterName: string, channelId?: number) => {
    if (!isPlayingRef.current) return;
    if (channelId && activeChannelIdRef.current !== channelId) return;
    if (callActiveRef.current) return; // Don't clobber an active live caller mic conversation

    if (voiceAudioRef.current) {
      voiceAudioRef.current.pause();
      voiceAudioRef.current = null;
    }

    const voiceEl = new Audio(audioSrc);
    voiceEl.volume = callActiveRef.current ? bgRadioVolRef.current : 1.0;
    voiceAudioRef.current = voiceEl;

    voiceEl.onplaying = () => {
      setIsDuckingForVoice(true);
      setActivePresenterLabel(presenterName);
      rampMusicBed(0.19, 1.2, true);
    };

    const restoreMusic = () => {
      setIsDuckingForVoice(false);
      rampMusicBed(callActiveRef.current ? bgRadioVolRef.current : 1.0, 1.5, callActiveRef.current);
    };

    voiceEl.onended = restoreMusic;
    voiceEl.onerror = restoreMusic;
    voiceEl.play().catch(restoreMusic);
  };

  // Interactive presenter voice playback: ducks music if playing on music mix, or plays directly cleanly
  const playInteractivePresenterAudio = (audioBase64: string, presenterName: string) => {
    if (voiceAudioRef.current) {
      voiceAudioRef.current.pause();
      voiceAudioRef.current = null;
    }

    const voiceEl = new Audio(`data:audio/wav;base64,${audioBase64}`);
    voiceEl.volume = callActiveRef.current ? Math.max(0.35, bgRadioVolRef.current) : 1.0;
    voiceAudioRef.current = voiceEl;

    const shouldDuckMusic = isPlayingRef.current && !isPodcastChannel;

    voiceEl.onplaying = () => {
      setIsDuckingForVoice(true);
      setActivePresenterLabel(presenterName);
      if (shouldDuckMusic) {
        rampMusicBed(0.18, 0.8, true);
      }
    };

    const finishVoice = () => {
      setIsDuckingForVoice(false);
      if (shouldDuckMusic && isPlayingRef.current) {
        rampMusicBed(callActiveRef.current ? bgRadioVolRef.current : 1.0, 1.2, callActiveRef.current);
      }
    };

    voiceEl.onended = finishVoice;
    voiceEl.onerror = finishVoice;
    voiceEl.play().catch(finishVoice);
  };

  // Multi-part Podcast Sequence Engine (Part 1 -> Commercial Break w/ Ad Slide -> Part 2 -> Brief Chime -> Next Hourly Topic)
  const playPodcastEpisodeStage = (channel: RadioChannel, ep: PodcastEpisodeState, stage: PodcastStage) => {
    if (!isPlayingRef.current || activeChannelIdRef.current !== channel.id) return;

    if (stageTimeoutRef.current) {
      window.clearTimeout(stageTimeoutRef.current);
      stageTimeoutRef.current = null;
    }
    if (voiceAudioRef.current) {
      voiceAudioRef.current.pause();
      voiceAudioRef.current = null;
    }

    setPodcastStage(stage);
    const hostsLabel =
      ep.interactionMode === 'ai_live_interview'
        ? `${ep.hostOneName} (AI Interviewer)`
        : ep.dualHost && ep.hostTwoName
        ? `${ep.hostOneName} & ${ep.hostTwoName}`
        : ep.hostOneName;
    setActivePresenterLabel(hostsLabel);

    if (stage === 'part1') {
      setDeckIndex(0);
      const voiceEl = new Audio(`data:audio/wav;base64,${ep.audioBase64}`);
      voiceEl.volume = callActiveRef.current ? bgRadioVolRef.current : 1.0;
      voiceAudioRef.current = voiceEl;
      voiceEl.onplaying = () => setIsDuckingForVoice(true);
      const finishPart1 = () => {
        setIsDuckingForVoice(false);
        if (!isPlayingRef.current || activeChannelIdRef.current !== channel.id) return;
        if (ep.commercialAudioBase64 || (data.radio.adverts && data.radio.adverts.length > 0)) {
          playStudioBumper('commercial', () => {
            if (isPlayingRef.current && activeChannelIdRef.current === channel.id) {
              playPodcastEpisodeStage(channel, ep, 'commercial');
            }
          });
        } else if (ep.part2AudioBase64) {
          playPodcastEpisodeStage(channel, ep, 'part2');
        } else {
          playPodcastEpisodeStage(channel, ep, 'transition');
        }
      };
      voiceEl.onended = finishPart1;
      voiceEl.onerror = finishPart1;
      voiceEl.play().catch(finishPart1);
      return;
    }

    if (stage === 'commercial') {
      // Flip Cover-Flow to matching commercial advert slide so listener can view & claim code
      const adList = data.radio.adverts || [];
      const matchedAd = ep.commercialAdvertId
        ? adList.find((a) => a.id === ep.commercialAdvertId)
        : adList[0];
      const adSlideIdx = ep.commercialAdvertId
        ? 1 + Math.max(0, adList.findIndex((a) => a.id === ep.commercialAdvertId))
        : adList.length > 0
        ? 1
        : 0;
      if (adSlideIdx > 0) setDeckIndex(adSlideIdx);
      setActivePresenterLabel(
        matchedAd ? `Sponsor Break · ${matchedAd.brandName}` : 'Sponsor Commercial Break'
      );

      if (matchedAd) {
        void fetch(`/api/radio/adverts/${matchedAd.id}/track`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ event: 'impression' }),
        }).catch(() => {});
      }

      const finishCommercial = () => {
        setIsDuckingForVoice(false);
        if (!isPlayingRef.current || activeChannelIdRef.current !== channel.id) return;
        if (ep.part2AudioBase64) {
          playPodcastEpisodeStage(channel, ep, 'part2');
        } else {
          playPodcastEpisodeStage(channel, ep, 'transition');
        }
      };

      if (matchedAd?.audioUrl || ep.commercialAudioBase64) {
        const adEl = new Audio(
          matchedAd?.audioUrl ? matchedAd.audioUrl : `data:audio/wav;base64,${ep.commercialAudioBase64}`
        );
        adEl.volume = callActiveRef.current ? bgRadioVolRef.current : 1.0;
        voiceAudioRef.current = adEl;
        adEl.onplaying = () => setIsDuckingForVoice(true);
        adEl.onended = finishCommercial;
        adEl.onerror = finishCommercial;
        adEl.play().catch(finishCommercial);
      } else {
        stageTimeoutRef.current = window.setTimeout(finishCommercial, 5000);
      }
      return;
    }

    if (stage === 'part2') {
      setDeckIndex(0);
      if (!ep.part2AudioBase64) {
        playPodcastEpisodeStage(channel, ep, 'transition');
        return;
      }
      const p2El = new Audio(`data:audio/wav;base64,${ep.part2AudioBase64}`);
      p2El.volume = callActiveRef.current ? bgRadioVolRef.current : 1.0;
      voiceAudioRef.current = p2El;
      p2El.onplaying = () => setIsDuckingForVoice(true);
      const finishPart2 = () => {
        setIsDuckingForVoice(false);
        if (!isPlayingRef.current || activeChannelIdRef.current !== channel.id) return;
        playPodcastEpisodeStage(channel, ep, 'transition');
      };
      p2El.onended = finishPart2;
      p2El.onerror = finishPart2;
      p2El.play().catch(finishPart2);
      return;
    }

    // stage === 'transition' — brief station bumper at end of hour, then rotate cleanly to next Admin topic!
    setDeckIndex(0);
    setActivePresenterLabel('Next Hourly Topic Up Next');
    playStudioBumper('hour_end', () => {
      if (!isPlayingRef.current || activeChannelIdRef.current !== channel.id) return;
      const nextOff = topicOffsetRef.current + 1;
      setTopicOffset(nextOff);
      setSelectedTopicIdOverride(undefined);
      void startChannelPodcastEpisode(channel, { offset: nextOff });
    });
  };

  const startChannelPodcastEpisode = async (
    channel: RadioChannel,
    opts?: { topicId?: number; offset?: number }
  ) => {
    if (!isPlayingRef.current) return;
    setEpisodeLoading(true);
    setPodcastStage('part1');

    const mode = channel.interactionMode || 'ai_dual';
    const hostsLabel =
      mode === 'ai_live_interview'
        ? `${channel.hostOneName} (AI Interviewer)`
        : channel.dualHost && channel.hostTwoName
        ? `${channel.hostOneName} & ${channel.hostTwoName}`
        : channel.hostOneName;
    setActivePresenterLabel(hostsLabel);

    try {
      const qs = new URLSearchParams();
      if (opts?.topicId) qs.set('topicId', String(opts.topicId));
      if (opts?.offset) qs.set('offset', String(opts.offset));
      const suffix = qs.toString() ? `?${qs.toString()}` : '';
      const res = await fetch(`/api/radio/channels/${channel.id}/episode${suffix}`);
      if (!res.ok) {
        setFeedback('Could not load podcast episode right now.');
        return;
      }
      const out = (await res.json()) as { episode?: PodcastEpisodeState };
      if (!out.episode || !isPlayingRef.current || activeChannelIdRef.current !== channel.id) return;

      const ep = out.episode;
      setEpisodeInfo(ep);
      if (ep.audioBase64) {
        playPodcastEpisodeStage(channel, ep, 'part1');
      }
    } catch {
      setFeedback('Network error loading channel podcast.');
    } finally {
      setEpisodeLoading(false);
    }
  };

  // Music-channel interactive AI DJ / shout-outs / news break over ducked beat
  const triggerNaturalPresenterBreak = async (
    segmentType: 'song_intro_fact' | 'news_bridge' | 'shoutout_interaction',
    channelOverride?: RadioChannel | null,
    isManualClick = false
  ) => {
    const ch = channelOverride !== undefined ? channelOverride : activeChannel;
    if (ch && ch.format === 'podcast_talk') return;
    if (!activeTrack || breakInFlightRef.current) return;
    breakInFlightRef.current = true;
    try {
      const res = await fetch('/api/radio/presenter-break', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trackId: activeTrack.id,
          segmentType,
          presenterVoice: ch?.hostOneVoice || activePresenterVoice,
          showId: show?.id,
          channelId: ch?.id,
        }),
      });
      const out = (await res.json()) as {
        presenterName?: string;
        presenterVoice?: string;
        spokenText?: string;
        audioBase64?: string;
        correlatedAdvertId?: number | null;
        correlatedBrandName?: string | null;
        error?: string;
      };
      if (!res.ok) {
        if (isManualClick) setFeedback(out.error || 'Live AI presenter break unavailable right now.');
        return;
      }
      if (out.audioBase64 && out.presenterName) {
        if (ch && activeChannelIdRef.current !== ch.id && isPlayingRef.current) return;
        if (out.presenterVoice) setActivePresenterVoice(out.presenterVoice);
        if (out.spokenText) {
          setDjSpokenCaption(out.spokenText);
        }
        if (out.correlatedAdvertId) {
          const matchedSlideIdx = coverDeck.findIndex(
            (slide) => slide.kind === 'advert' && slide.advert.id === out.correlatedAdvertId
          );
          if (matchedSlideIdx >= 0) {
            setDeckIndex(matchedSlideIdx);
          }
        }
        if (isPlayingRef.current) {
          playVoiceOverMusic(`data:audio/wav;base64,${out.audioBase64}`, out.presenterName, ch?.id);
        } else {
          playInteractivePresenterAudio(out.audioBase64, out.presenterName);
        }
      }
    } catch {
      if (isManualClick) setFeedback('Could not reach live AI presenter right now.');
    } finally {
      breakInFlightRef.current = false;
    }
  };

  // Direct interactive dialogue with the AI Live Radio Presenter across any channel
  const handleInteractWithPresenter = async (opts?: {
    customMessage?: string;
    intent?: 'chat' | 'shoutout' | 'song_request' | 'question' | 'vibe_check';
  }) => {
    const rawMsg = (opts?.customMessage ?? presenterMessageText).trim();
    if (!rawMsg || presenterSending) return;

    const intent = opts?.intent || 'chat';
    const speakerName = guestName.trim() || user?.display_name || 'Listener';

    if (!opts?.customMessage) {
      setPresenterMessageText('');
    }
    setFeedback(null);
    setPresenterSending(true);

    const historySnapshot = presenterChatLog.slice(-6).map((item) => ({
      speaker: item.speaker,
      text: item.text,
    }));

    setPresenterChatLog((prev) => [
      ...prev.slice(-9),
      { id: Date.now(), speaker: 'listener', author: speakerName, text: rawMsg },
    ]);

    // If live WebSocket call is open and user just typed a quick prompt, forward to live session too
    if (liveWsRef.current && liveWsRef.current.readyState === WebSocket.OPEN) {
      liveWsRef.current.send(JSON.stringify({ type: 'text', text: rawMsg }));
      setPresenterSending(false);
      return;
    }

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch('/api/radio/presenter-interact', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          channelId: activeChannel?.id,
          trackId: isMusicChannel ? activeTrack?.id : undefined,
          topicId: isPodcastChannel ? displayedTopic?.id : undefined,
          showId: show?.id,
          listenerName: speakerName,
          message: rawMsg,
          intent,
          history: historySnapshot,
        }),
      });

      const out = (await res.json()) as {
        presenterName?: string;
        presenterVoice?: string;
        spokenText?: string;
        actionNote?: string | null;
        suggestedTrackId?: number | null;
        matchedTrack?: { id: number; title: string; artistName: string } | null;
        audioBase64?: string;
        error?: string;
      };

      if (!res.ok) {
        setFeedback(out.error || 'Could not reach the AI presenter right now.');
        return;
      }

      const hostLabel = out.presenterName || activePresenterLabel;
      if (out.presenterVoice) setActivePresenterVoice(out.presenterVoice);
      if (out.spokenText) {
        setDjSpokenCaption(out.spokenText);
        setPresenterChatLog((prev) => [
          ...prev.slice(-9),
          {
            id: Date.now() + 1,
            speaker: 'presenter',
            author: hostLabel,
            text: out.spokenText!,
            audioBase64: out.audioBase64,
            actionNote: out.actionNote,
          },
        ]);
      }

      if (out.audioBase64) {
        playInteractivePresenterAudio(out.audioBase64, hostLabel);
      }

      if (out.suggestedTrackId && isMusicChannel && rotationTracks.length > 0) {
        const reqIdx = rotationTracks.findIndex((t) => t.id === out.suggestedTrackId);
        if (reqIdx >= 0) {
          const baseIdx = Math.floor((syncedSecondsIntoHour % 1800) / 180) % rotationTracks.length;
          setTrackOffset(reqIdx - baseIdx);
          if (!isPlayingRef.current) {
            setIsPlaying(true);
            startAudioEngine(activeChannel);
          }
          setFeedback(
            out.matchedTrack
              ? `${hostLabel} queued "${out.matchedTrack.title}" by ${out.matchedTrack.artistName}`
              : `${hostLabel} queued your requested track!`
          );
        }
      } else if (out.actionNote) {
        setFeedback(`${hostLabel}: ${out.actionNote}`);
      }

      if (token && (intent === 'shoutout' || intent === 'question' || intent === 'chat')) {
        onRefresh();
      }
    } catch {
      setFeedback('Network error talking to the live AI presenter.');
    } finally {
      setPresenterSending(false);
    }
  };

  // Switch active track or bitrate ONLY when active channel is the music station
  useEffect(() => {
    if (!isPlaying || isPodcastChannel) return;
    const sameTrack = activeTrack?.id != null && lastPlayedTrackIdRef.current === activeTrack.id;
    const resumeAt = sameTrack ? trackAudioRef.current?.currentTime || 0 : 0;
    lastPlayedTrackIdRef.current = activeTrack?.id ?? null;
    startMusicBedForTrack(activeTrack, resumeAt, isDuckingForVoice);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTrack?.id, lowData, isPodcastChannel]);

  // Periodic interactive DJ voiceovers, shout-outs & news bridges on Zoin Live Music Mix
  useEffect(() => {
    if (!isPlaying || isPodcastChannel) return;
    const intervalMs = Math.max(45000, Math.min(120000, (activeChannel?.musicIntervalSec || 65) * 1000));
    const id = window.setInterval(() => {
      if (voiceAudioRef.current && !voiceAudioRef.current.paused) return;
      breakCounterRef.current += 1;
      const cycle: Array<'song_intro_fact' | 'shoutout_interaction' | 'news_bridge'> = [
        'shoutout_interaction',
        'song_intro_fact',
        'news_bridge',
      ];
      const nextType = cycle[breakCounterRef.current % cycle.length];
      void triggerNaturalPresenterBreak(nextType, activeChannel);
    }, intervalMs);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, isPodcastChannel, activeTrack?.id, activeChannel?.id, activePresenterVoice]);

  const stopLiveInterview = (closeOverlay = true) => {
    intentionalCallEndRef.current = true;
    callActiveRef.current = false;
    setLiveInterviewActive(false);
    setLiveInterviewConnecting(false);
    setHostSpeaking(false);
    setMicLevel(0);
    setLiveStatusText(null);
    if (closeOverlay) {
      setCallOverlayOpen(false);
      setCallPhase('idle');
      setCallStartedAtMs(null);
      setLiveCallError(null);
    }
    if (liveRingingStopRef.current) {
      liveRingingStopRef.current();
      liveRingingStopRef.current = null;
    }
    if (wsPingTimerRef.current) {
      window.clearInterval(wsPingTimerRef.current);
      wsPingTimerRef.current = null;
    }
    if (micProcessorRef.current) {
      try {
        micProcessorRef.current.disconnect();
      } catch {}
      micProcessorRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    if (micCtxRef.current) {
      micCtxRef.current.close().catch(() => {});
      micCtxRef.current = null;
    }
    for (const s of liveSourcesRef.current) {
      try {
        s.stop();
      } catch {
        // ignore
      }
    }
    liveSourcesRef.current.clear();
    if (livePlayCtxRef.current) {
      livePlayCtxRef.current.close().catch(() => {});
      livePlayCtxRef.current = null;
    }
    if (liveWsRef.current) {
      try {
        liveWsRef.current.close();
      } catch {
        // ignore
      }
      liveWsRef.current = null;
    }
    // Restore radio broadcast smoothly to full 100% volume WITHOUT pausing or interrupting playback
    if (isPlayingRef.current) {
      setBackgroundRadioDuck(1.0);
    }
  };

  useEffect(() => {
    return () => {
      if (trackStallTimerRef.current) window.clearTimeout(trackStallTimerRef.current);
      stopAudioEngine();
      stopLiveInterview(true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startAudioEngine = (
    channelOverride?: RadioChannel | null,
    opts?: { topicId?: number; offset?: number }
  ) => {
    const ch = channelOverride !== undefined ? channelOverride : activeChannel;
    stopAudioEngine();
    isPlayingRef.current = true;

    try {
      if (ch?.format === 'podcast_talk') {
        // Strictly podcast-only: NO regular music tracks or background beats mixed into podcast talk!
        void startChannelPodcastEpisode(ch, opts);
      } else {
        const sched = data.radio.musicSchedule;
        const syncResumeSec =
          trackOffset === 0 && activeTrack && sched?.currentTrackId === activeTrack.id
            ? Math.max(0, sched.trackElapsedSec || 0)
            : 0;
        lastPlayedTrackIdRef.current = activeTrack?.id ?? null;
        startMusicBedForTrack(activeTrack, syncResumeSec, false);
        if (activeTrack) {
          window.setTimeout(() => {
            if (isPlayingRef.current && (!ch || activeChannelIdRef.current === ch.id)) {
              void triggerNaturalPresenterBreak('song_intro_fact', ch);
            }
          }, 2600);
        } else if (show?.id) {
          fetch(`/api/radio/shows/${show.id}/audio`)
            .then((r) => (r.ok ? r.blob() : null))
            .then((blob) => {
              if (blob && isPlayingRef.current) {
                const objUrl = URL.createObjectURL(blob);
                playVoiceOverMusic(objUrl, show.presenterName, ch?.id);
              }
            })
            .catch(() => {});
        }
      }
    } catch {
      // ignore autoplay issues
    }
  };

  const stopAudioEngine = () => {
    isPlayingRef.current = false;
    setIsDuckingForVoice(false);
    setDjSpokenCaption(null);
    slowedBedRef.current = false;
    if (stageTimeoutRef.current) {
      window.clearTimeout(stageTimeoutRef.current);
      stageTimeoutRef.current = null;
    }
    if (beatTimerRef.current) {
      window.clearTimeout(beatTimerRef.current);
      beatTimerRef.current = null;
    }
    if (trackAudioRef.current) {
      trackAudioRef.current.pause();
      trackAudioRef.current = null;
    }
    if (voiceAudioRef.current) {
      voiceAudioRef.current.pause();
      voiceAudioRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
      musicGainRef.current = null;
    }
  };

  const handleSelectChannel = (ch: RadioChannel) => {
    if (liveInterviewActive) stopLiveInterview();
    if (ch.id === activeChannel?.id) {
      setRadioView('playing');
      return;
    }
    activeChannelIdRef.current = ch.id;
    setSelectedChannelId(ch.id);
    setTopicOffset(0);
    setSelectedTopicIdOverride(undefined);
    setDeckIndex(0);
    setRadioView('playing');
    if (isPlaying) {
      startAudioEngine(ch, { offset: 0 });
    }
  };

  const handleJumpPodcastStage = (target: PodcastStage) => {
    if (!activeChannel || !episodeInfo) return;
    if (!isPlaying) {
      setIsPlaying(true);
      isPlayingRef.current = true;
    }
    playPodcastEpisodeStage(activeChannel, episodeInfo, target);
  };

  const handleSwitchTopic = (deltaOrTopicId: { delta?: number; topicId?: number }) => {
    if (!activeChannel || activeChannel.format !== 'podcast_talk') return;
    const topics = activeChannel.topics || [];
    let nextOff = topicOffset;
    let nextTopicId: number | undefined;
    if (deltaOrTopicId.topicId) {
      nextTopicId = deltaOrTopicId.topicId;
      const idx = topics.findIndex((t) => t.id === nextTopicId);
      nextOff = idx >= 0 ? idx : 0;
    } else if (deltaOrTopicId.delta !== undefined) {
      nextOff = Math.max(0, topicOffset + deltaOrTopicId.delta);
      nextTopicId = undefined;
    }
    setTopicOffset(nextOff);
    setSelectedTopicIdOverride(nextTopicId);
    if (isPlaying) {
      startAudioEngine(activeChannel, { topicId: nextTopicId, offset: nextOff });
    }
  };

  const togglePlay = () => {
    if (isPlaying) {
      stopAudioEngine();
      setIsPlaying(false);
    } else {
      setIsPlaying(true);
      startAudioEngine(activeChannel, { topicId: selectedTopicIdOverride, offset: topicOffset });
      if (callActiveRef.current) {
        window.setTimeout(() => setBackgroundRadioDuck(bgRadioVolRef.current), 60);
      }
    }
  };

  // Start Gemini Live real-time Presenter <-> Live Caller Mic WebSocket WITHOUT pausing or suppressing radio
  const startLiveInterview = async () => {
    if (!activeChannel) return;
    if (liveInterviewActive || liveInterviewConnecting) {
      setCallOverlayOpen(true);
      return;
    }

    // Reset any stale mic/WS handles before dialing studio line 1
    if (liveWsRef.current || micStreamRef.current) {
      stopLiveInterview(false);
    }

    intentionalCallEndRef.current = false;
    callActiveRef.current = true;
    setCallOverlayOpen(true);
    setCallPhase('ringing');
    setLiveCallError(null);
    setMicMuted(false);
    micMutedRef.current = false;
    setLiveInterviewConnecting(true);
    setLiveStatusText(`Ringing Studio Line 1 · ${activeHostsText}...`);
    setFeedback(null);

    // Softly reduce background radio volume WITHOUT pausing or stopping playback!
    if (isPlayingRef.current) {
      setBackgroundRadioDuck(bgRadioVolRef.current);
    }

    playStudioRingtone();

    try {
      const AudioContextClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
      micStreamRef.current = stream;

      const playCtx = new AudioContextClass({ sampleRate: 24000 });
      livePlayCtxRef.current = playCtx;
      if (playCtx.state === 'suspended') {
        await playCtx.resume().catch(() => {});
      }
      liveNextStartRef.current = 0;

      const inviteCode =
        invitedGuest?.inviteCode ||
        (() => {
          try {
            return new URLSearchParams(window.location.search).get('guestInvite') || '';
          } catch {
            return '';
          }
        })();
      const clientKey = getOrCreateClientKey();

      const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const topicParam = displayedTopic?.id ? `&topicId=${displayedTopic.id}` : '';
      const trackParam = isMusicChannel && activeTrack?.id ? `&trackId=${activeTrack.id}` : '';
      const authParams = `${token ? `&token=${encodeURIComponent(token)}` : ''}${
        inviteCode ? `&inviteCode=${encodeURIComponent(inviteCode)}` : ''
      }&clientKey=${encodeURIComponent(clientKey)}`;
      const wsUrl = `${wsProto}//${window.location.host}/ws/radio-live-interview?channelId=${activeChannel.id}${topicParam}${trackParam}${authParams}&guestName=${encodeURIComponent(
        guestName.trim() || 'Live Listener'
      )}`;
      const ws = new WebSocket(wsUrl);
      liveWsRef.current = ws;

      ws.onopen = async () => {
        lastPongAtRef.current = Date.now();
        const micCtx = new AudioContextClass({ sampleRate: 16000 });
        micCtxRef.current = micCtx;
        if (micCtx.state === 'suspended') {
          await micCtx.resume().catch(() => {});
        }
        const source = micCtx.createMediaStreamSource(stream);
        const processor = micCtx.createScriptProcessor(2048, 1, 1);
        const silentSink = micCtx.createGain();
        silentSink.gain.value = 0;
        micProcessorRef.current = processor;

        processor.onaudioprocess = (e) => {
          const float32 = e.inputBuffer.getChannelData(0);
          if (micMutedRef.current) {
            setMicLevel(0);
            return;
          }
          setMicLevel(computeRmsLevel(float32));
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: 'audio',
                data: resampleFloatTo16kBase64(float32, micCtx.sampleRate),
              })
            );
          }
        };
        source.connect(processor);
        processor.connect(silentSink);
        silentSink.connect(micCtx.destination);

        if (wsPingTimerRef.current) window.clearInterval(wsPingTimerRef.current);
        wsPingTimerRef.current = window.setInterval(() => {
          if (ws.readyState !== WebSocket.OPEN) return;
          if (Date.now() - lastPongAtRef.current > 11000) {
            setCallPhase('reconnecting');
            reportNetworkDisruption(
              'ws_disrupted',
              'Live studio call line lost heartbeat for over 10 seconds due to unstable network signal.'
            );
            return;
          }
          try {
            ws.send(JSON.stringify({ type: 'ping', ts: Date.now() }));
          } catch {
            // ignore
          }
        }, 4000);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            type?: string;
            data?: string;
            text?: string;
            presenterName?: string;
            hostTwoName?: string | null;
            catTimeStr?: string;
            message?: string;
          };

          if (msg.type === 'ringing') {
            setCallPhase('ringing');
            const hostsLabel = msg.hostTwoName
              ? `${msg.presenterName || activeChannel.hostOneName} & ${msg.hostTwoName}`
              : msg.presenterName || activeChannel.hostOneName;
            setLiveStatusText(`Studio Line 1 Ringing — ${hostsLabel} picking up...`);
          } else if (msg.type === 'ready') {
            if (liveRingingStopRef.current) {
              liveRingingStopRef.current();
              liveRingingStopRef.current = null;
            }
            setLiveInterviewConnecting(false);
            setLiveInterviewActive(true);
            setCallPhase('on_air');
            setCallStartedAtMs(Date.now());
            setLiveCallError(null);
            reportNetworkRecovered();
            const hostName = msg.presenterName || activeChannel.hostOneName;
            setLiveStatusText(`ON AIR with ${hostName} · ${msg.catTimeStr || syncedCatTimeStr}`);
          } else if (msg.type === 'pong') {
            lastPongAtRef.current = Date.now();
            setCallPhase((prev) => (prev === 'reconnecting' ? 'on_air' : prev));
          } else if (msg.type === 'interrupted') {
            setHostSpeaking(false);
            for (const src of liveSourcesRef.current) {
              try {
                src.stop();
              } catch {
                // ignore
              }
            }
            liveSourcesRef.current.clear();
            if (livePlayCtxRef.current) liveNextStartRef.current = livePlayCtxRef.current.currentTime;
          } else if (msg.type === 'audio' && msg.data && livePlayCtxRef.current) {
            const pCtx = livePlayCtxRef.current;
            if (pCtx.state === 'suspended') {
              void pCtx.resume().catch(() => {});
            }
            setHostSpeaking(true);
            const samples = pcm24kBase64ToFloat32(msg.data);
            const audioBuf = pCtx.createBuffer(1, samples.length, 24000);
            audioBuf.getChannelData(0).set(samples);
            const src = pCtx.createBufferSource();
            src.buffer = audioBuf;
            src.connect(pCtx.destination);

            const startAt = Math.max(liveNextStartRef.current, pCtx.currentTime + 0.025);
            src.start(startAt);
            liveNextStartRef.current = startAt + audioBuf.duration;
            liveSourcesRef.current.add(src);
            src.onended = () => {
              liveSourcesRef.current.delete(src);
              if (liveSourcesRef.current.size === 0) {
                setHostSpeaking(false);
              }
            };
          } else if (msg.type === 'turnComplete') {
            if (liveSourcesRef.current.size === 0) {
              setHostSpeaking(false);
            }
          } else if (msg.type === 'outputTranscript' && msg.text) {
            setInterviewLog((prev) => {
              const last = prev[prev.length - 1];
              if (last && last.speaker === 'ai') {
                return [...prev.slice(0, -1), { ...last, text: `${last.text}${msg.text}` }];
              }
              return [...prev.slice(-14), { id: Date.now(), speaker: 'ai', text: msg.text! }];
            });
          } else if (msg.type === 'inputTranscript' && msg.text) {
            setInterviewLog((prev) => {
              const last = prev[prev.length - 1];
              if (last && last.speaker === 'guest') {
                return [...prev.slice(0, -1), { ...last, text: `${last.text}${msg.text}` }];
              }
              return [...prev.slice(-14), { id: Date.now(), speaker: 'guest', text: msg.text! }];
            });
          } else if (msg.type === 'error') {
            const errTxt = msg.message || 'Live studio connection disrupted — tap Reconnect or type below.';
            setLiveCallError(errTxt);
            setCallPhase('error');
            setLiveInterviewConnecting(false);
            setLiveInterviewActive(false);
            if (liveRingingStopRef.current) {
              liveRingingStopRef.current();
              liveRingingStopRef.current = null;
            }
            reportNetworkDisruption('ws_disrupted', errTxt);
          } else if (msg.type === 'closed') {
            if (!intentionalCallEndRef.current) {
              setCallPhase('error');
              setLiveCallError('Studio call line closed unexpectedly. Tap Reconnect Call to resume.');
              stopLiveInterview(false);
            }
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onerror = () => {
        if (intentionalCallEndRef.current) return;
        const msgTxt = 'Network disruption affected the live call-in line. Check your connection or reconnect.';
        setLiveCallError(msgTxt);
        setCallPhase('error');
        setLiveInterviewConnecting(false);
        setLiveInterviewActive(false);
        if (liveRingingStopRef.current) {
          liveRingingStopRef.current();
          liveRingingStopRef.current = null;
        }
        reportNetworkDisruption('ws_disrupted', msgTxt);
      };
      ws.onclose = () => {
        if (!intentionalCallEndRef.current) {
          setCallPhase('error');
          setLiveCallError((prev) => prev || 'Call-in connection dropped due to network interruption.');
          stopLiveInterview(false);
        }
      };
    } catch {
      if (liveRingingStopRef.current) {
        liveRingingStopRef.current();
        liveRingingStopRef.current = null;
      }
      setLiveInterviewConnecting(false);
      setCallPhase('error');
      setLiveCallError('Microphone permission is blocked or unavailable. You can still send typed shout-outs and messages to the host below.');
      callActiveRef.current = false;
      if (isPlayingRef.current) {
        setBackgroundRadioDuck(1.0);
      }
    }
  };

  // Turn-based / Text interview fallback (works without mic or on 20k low-data)
  const submitInterviewTurn = async (e?: React.FormEvent, isOpeningPrompt = false) => {
    if (e) e.preventDefault();
    if (!activeChannel || interviewSending) return;
    const messageTrim = interviewReplyText.trim();
    if (!isOpeningPrompt && !messageTrim) return;

    if (liveWsRef.current && liveWsRef.current.readyState === WebSocket.OPEN && messageTrim) {
      liveWsRef.current.send(JSON.stringify({ type: 'text', text: messageTrim }));
      setInterviewLog((prev) => [...prev.slice(-10), { id: Date.now(), speaker: 'guest', text: messageTrim }]);
      setInterviewReplyText('');
      return;
    }

    if (isPlaying) {
      stopAudioEngine();
      setIsPlaying(false);
    }

    setInterviewSending(true);
    const updatedHistory: Array<{ speaker: 'ai' | 'guest'; text: string }> = [
      ...interviewLog.map((item) => ({ speaker: item.speaker, text: item.text })),
    ];
    if (!isOpeningPrompt && messageTrim) {
      setInterviewLog((prev) => [...prev.slice(-10), { id: Date.now(), speaker: 'guest', text: messageTrim }]);
      setInterviewReplyText('');
    }

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(`/api/radio/channels/${activeChannel.id}/interview-turn`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          guestName: guestName.trim() || 'Live Guest',
          guestMessage: isOpeningPrompt ? undefined : messageTrim,
          history: updatedHistory,
          topicId: displayedTopic?.id,
        }),
      });
      const out = (await res.json()) as {
        presenterName?: string;
        presenterReply?: string;
        audioBase64?: string;
        error?: string;
      };
      if (!res.ok) {
        setFeedback(out.error || 'Could not reach AI interviewer.');
        return;
      }
      if (out.presenterReply) {
        setInterviewLog((prev) => [
          ...prev.slice(-10),
          { id: Date.now() + 1, speaker: 'ai', text: out.presenterReply! },
        ]);
      }
      if (out.audioBase64) {
        if (voiceAudioRef.current) {
          voiceAudioRef.current.pause();
          voiceAudioRef.current = null;
        }
        const el = new Audio(`data:audio/wav;base64,${out.audioBase64}`);
        voiceAudioRef.current = el;
        el.onplaying = () => setIsDuckingForVoice(true);
        el.onended = () => setIsDuckingForVoice(false);
        el.onerror = () => setIsDuckingForVoice(false);
        el.play().catch(() => setIsDuckingForVoice(false));
      }
    } catch {
      setFeedback('Network error during live interview.');
    } finally {
      setInterviewSending(false);
    }
  };

  const spawnHeartBursts = (count: number) => {
    const now = Date.now();
    const created: HeartBurst[] = Array.from({ length: count }).map((_, idx) => ({
      id: now + idx,
      leftPct: 35 + Math.round(Math.random() * 45),
    }));
    setHeartBursts((prev) => [...prev.slice(-10), ...created]);
    window.setTimeout(() => {
      const ids = new Set(created.map((c) => c.id));
      setHeartBursts((prev) => prev.filter((b) => !ids.has(b.id)));
    }, 1250);
  };

  const handleToggleLike = async (forceLikeOnly = false) => {
    if (!show || likePending) return;
    if (forceLikeOnly && liked) {
      spawnHeartBursts(4);
      return;
    }

    const nextLiked = !liked;
    const prevLiked = liked;
    const prevCount = likesCount;

    setLiked(nextLiked);
    setLikesCount(Math.max(0, prevCount + (nextLiked ? 1 : -1)));
    if (nextLiked) spawnHeartBursts(5);
    setLikePending(true);

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch('/api/radio/like', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          showId: show.id,
          trackId: isMusicChannel ? activeTrack?.id : undefined,
          clientKey: getOrCreateClientKey(),
        }),
      });
      if (res.ok) {
        const out = (await res.json()) as { liked: boolean; likesCount: number };
        setLiked(out.liked);
        setLikesCount(out.likesCount);
      } else {
        setLiked(prevLiked);
        setLikesCount(prevCount);
      }
    } catch {
      setLiked(prevLiked);
      setLikesCount(prevCount);
    } finally {
      setLikePending(false);
    }
  };

  const handleClaimAdvertCode = async (advert: RadioAdvert) => {
    if (!token) {
      onOpenAuth('login');
      return;
    }
    if (claimingId === advert.id) return;
    setClaimingId(advert.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/radio/adverts/${advert.id}/claim`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      });
      const out = await res.json();
      if (!res.ok) {
        setFeedback(out.error || 'Could not claim promo code');
      } else {
        setClaimedLocalIds((prev) => ({ ...prev, [advert.id]: true }));
        setFeedback(`Claimed ${out.claimCode}! +${out.juzzupAwarded} Juzzup added to your account.`);
        onRefresh();
      }
    } catch {
      setFeedback('Network error claiming promo code');
    } finally {
      setClaimingId(null);
    }
  };

  const handleTrackAdvertCtaClick = async (advert: RadioAdvert) => {
    void fetch(`/api/radio/adverts/${advert.id}/track`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'click' }),
    }).catch(() => {});

    const ctaVal = advert.ctaValue || advert.claimCode || '*115#';
    if (advert.ctaType === 'WHATSAPP' && /^https?:\/\//i.test(ctaVal)) {
      const link = document.createElement('a');
      link.href = ctaVal;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setFeedback(`Opened ${advert.brandName} WhatsApp response link.`);
      return;
    }
    try {
      await navigator.clipboard.writeText(ctaVal);
      setFeedback(
        `${advert.brandName} ${advert.ctaType || 'CTA'} copied: ${ctaVal}`
      );
    } catch {
      setFeedback(`${advert.brandName} CTA: ${ctaVal}`);
    }
  };

  const creditListeningMinute = async () => {
    if (!token || !user) return;
    if (user.phone_verified !== 1 || activeJuzzupBalances.length === 0) return;

    try {
      const res = await fetch('/api/radio/listen-tick', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          showId: show?.id,
          campaignId: selectedCampId || activeJuzzupBalances[0]?.campaign_id,
        }),
      });
      const out = await res.json();
      if (!res.ok) {
        setFeedback(out.error || 'Listening tick skipped');
      } else {
        const earned = Number(out.gbuzzEarned || gbuzzPerMin);
        setPendingEarnedOffset((prev) => prev + earned);
        spawnGbuzzBubbles(5, true);
        setFeedback(`+${out.gbuzzEarned} GBuzz earned (-${out.juzzupSpent} Juzzup)`);
        onRefresh();
      }
    } catch {
      setFeedback('Network error crediting listening reward');
    }
  };

  const submitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      onOpenAuth('login');
      return;
    }
    if (!commentText.trim() || !show) return;
    const res = await fetch('/api/radio/comments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ showId: show.id, body: commentText }),
    });
    if (res.ok) {
      setCommentText('');
      onRefresh();
    }
  };

  const dispatchLiveShoutout = async (rawText: string) => {
    const trimmed = rawText.trim().slice(0, 180);
    if (!trimmed) return false;
    const sender = user?.display_name || guestName.trim() || 'Live Listener';
    const optimisticEntry = `${sender}: ${trimmed} (${syncedCatClockFullStr})`;
    setLiveShoutouts((prev) => [optimisticEntry, ...prev].slice(0, 12));

    if (liveWsRef.current && liveWsRef.current.readyState === WebSocket.OPEN) {
      liveWsRef.current.send(JSON.stringify({ type: 'shoutout', text: trimmed }));
      setInterviewLog((prev) => [
        ...prev.slice(-14),
        { id: Date.now(), speaker: 'guest', text: `[Live Shout-out @ ${syncedCatClockFullStr}] ${trimmed}` },
      ]);
    }

    if (token) {
      try {
        const res = await fetch('/api/radio/shoutouts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ message: trimmed }),
        });
        if (res.ok) {
          const out = (await res.json()) as { catTimeStr?: string };
          setFeedback(`Live On-Air Shout-Out at ${out.catTimeStr || syncedCatClockFullStr}!`);
        }
      } catch {
        // already sent optimistically / over WS
      }
    }

    if (!liveWsRef.current || liveWsRef.current.readyState !== WebSocket.OPEN) {
      void handleInteractWithPresenter({
        intent: 'shoutout',
        customMessage: `Live on-air shout-out at exact ${syncedCatClockFullStr} from ${sender}: "${trimmed}". Read this live right now!`,
      });
    }
    return true;
  };

  const submitShoutout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      onOpenAuth('login');
      return;
    }
    if (!shoutoutText.trim()) return;
    const msg = shoutoutText.trim();
    setShoutoutText('');
    await dispatchLiveShoutout(msg);
  };

  const renderPeekCard = (slide: CoverDeckSlide | null, side: 'left' | 'right') => {
    if (!slide) return <div className="hidden sm:block w-36" />;
    const imgUrl = slide.kind === 'advert' ? slide.advert.imageUrl : slide.imageUrl;
    const label = slide.kind === 'advert' ? slide.advert.brandName : slide.title;
    return (
      <button
        type="button"
        onClick={() =>
          setDeckIndex((prev) =>
            side === 'left'
              ? (prev - 1 + coverDeck.length) % coverDeck.length
              : (prev + 1) % coverDeck.length
          )
        }
        className={`hidden sm:block relative w-32 md:w-44 aspect-[3/4] rounded-3xl overflow-hidden border border-white/10 opacity-45 hover:opacity-80 transition-all shrink-0 ${
          side === 'left' ? '-rotate-6 -mr-6' : 'rotate-6 -ml-6'
        }`}
        aria-label={`Switch to ${label}`}
      >
        <img src={imgUrl} alt={label} referrerPolicy="no-referrer" className="h-full w-full object-cover" />
        <div className="absolute inset-0 bg-black/40" />
      </button>
    );
  };

  const activeHostsText =
    activeCatScheduleBlock && isChannelLiveNow
      ? activeCatScheduleBlock.hostsLabel
      : activeChannel
      ? effectiveInteractionMode === 'ai_live_interview'
        ? `${activeChannel.hostOneName} · Live Interviewer`
        : activeChannel.dualHost && activeChannel.hostTwoName
        ? `${activeChannel.hostOneName} & ${activeChannel.hostTwoName}`
        : activeChannel.hostOneName
      : activePresenterLabel;

  const musicMixChannel = useMemo(
    () => channels.find((c) => c.format === 'music_mix' || c.slug === 'zoin-music') || null,
    [channels]
  );

  useImperativeHandle(ref, () => ({
    togglePlay,
    stopAll: () => {
      stopAudioEngine();
      stopLiveInterview();
      setIsPlaying(false);
    },
    prevItem: () => {
      if (isPodcastChannel) {
        handleSwitchTopic({ delta: Math.max(0, topicOffset - 1) - topicOffset });
      } else {
        setTrackOffset((prev) => prev - 1);
      }
    },
    nextItem: () => {
      if (isPodcastChannel) {
        handleSwitchTopic({ delta: 1 });
      } else {
        setTrackOffset((prev) => prev + 1);
      }
    },
    selectChannelId: (channelId: number) => {
      const ch = channels.find((c) => c.id === channelId);
      if (ch) handleSelectChannel(ch);
    },
    toggleLike: () => {
      void handleToggleLike(false);
    },
    sendQuickShoutout: async (message: string) => {
      const trimmed = message.trim();
      if (!trimmed) return false;
      if (!token) {
        onOpenAuth('login');
        return false;
      }
      return dispatchLiveShoutout(trimmed);
    },
  }));

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto flex flex-col justify-between text-white"
      style={{
        background: lowData
          ? '#130E1B'
          : `radial-gradient(ellipse 85% 45% at 50% 100%, ${
              activeChannel?.accentColor ? `${activeChannel.accentColor}30` : 'rgba(249, 115, 22, 0.22)'
            }, transparent 68%), radial-gradient(ellipse 65% 40% at 15% 10%, rgba(245, 158, 11, 0.12), transparent 55%), linear-gradient(180deg, #16121E 0%, #110D18 100%)`,
      }}
    >
      {/* Rising GBuzz Bubbles Particle Layer */}
      {risingBubbles.length > 0 && (
        <div className="fixed inset-0 pointer-events-none z-40 overflow-hidden" aria-hidden="true">
          {risingBubbles.map((bubble) => (
            <div
              key={bubble.id}
              className="zoin-gbuzz-bubble absolute top-0 left-0 rounded-full flex items-center justify-center"
              style={
                {
                  width: `${bubble.sizePx}px`,
                  height: `${bubble.sizePx}px`,
                  '--sx': `${bubble.sx}px`,
                  '--sy': `${bubble.sy}px`,
                  '--ex': `${bubble.ex}px`,
                  '--ey': `${bubble.ey}px`,
                  '--sway1': `${bubble.sway1}px`,
                  '--sway2': `${bubble.sway2}px`,
                  '--dur': `${bubble.durationMs}ms`,
                  '--peak-opacity': bubble.hasGbuzz ? '0.95' : '0.54',
                  '--mid-opacity': bubble.hasGbuzz ? '0.90' : '0.42',
                  '--end-opacity': bubble.hasGbuzz ? '0.82' : '0.18',
                  '--late-scale': bubble.hasGbuzz ? '0.90' : '0.82',
                  '--final-scale': bubble.hasGbuzz ? '0.26' : '0.42',
                  background: bubble.hasGbuzz
                    ? bubble.isBurst
                      ? 'radial-gradient(circle at 30% 28%, rgba(255,255,255,0.94) 0%, rgba(252,211,77,0.90) 34%, rgba(52,211,153,0.78) 72%, rgba(16,185,129,0.40) 100%)'
                      : 'radial-gradient(circle at 32% 28%, rgba(255,255,255,0.90) 0%, rgba(110,231,183,0.84) 32%, rgba(16,185,129,0.58) 72%, rgba(251,191,36,0.34) 100%)'
                    : 'radial-gradient(circle at 32% 28%, rgba(255,255,255,0.62) 0%, rgba(203,213,225,0.28) 48%, rgba(148,163,184,0.12) 100%)',
                  border: bubble.hasGbuzz
                    ? '1px solid rgba(167, 243, 208, 0.55)'
                    : '1px solid rgba(255, 255, 255, 0.28)',
                  boxShadow: bubble.hasGbuzz
                    ? bubble.isBurst
                      ? '0 0 18px rgba(251, 191, 36, 0.68), inset 0 1px 2px rgba(255,255,255,0.8)'
                      : '0 0 14px rgba(52, 211, 153, 0.55), inset 0 1px 2px rgba(255,255,255,0.7)'
                    : 'inset 0 1px 2px rgba(255,255,255,0.38)',
                } as React.CSSProperties
              }
            >
              {bubble.hasGbuzz && bubble.sizePx >= 17 && (
                <span className="text-[8px] font-extrabold text-emerald-950/85 leading-none select-none">
                  G
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Top-Right Real-Time GBuzz Accumulation Collector Bubble */}
      <div
        className={`fixed top-[116px] right-3 sm:top-[82px] sm:right-6 z-40 pointer-events-auto ${
          isPlaying && autoEarnEnabled ? 'zoin-collector-bob' : ''
        }`}
      >
        <button
          ref={collectorBubbleRef}
          type="button"
          onClick={() => {
            if (!user) {
              onOpenAuth('login');
              return;
            }
            if (user.phone_verified !== 1) {
              onOpenAuth('verify_phone');
              return;
            }
            setFeedback(
              `Real-time GBuzz: ${realtimeGbuzzTotal.toFixed(2)} GBuzz (${
                isPlaying && autoEarnEnabled && canCreditRealGbuzz
                  ? `streaming +${gbuzzPerMin}/min · fill ${collectorFillPct}%`
                  : activeJuzzupBalances.length === 0
                  ? 'no Juzzup active — collector empty until GBuzz increases'
                  : 'auto-earn ready'
              })`
            );
          }}
          aria-label={`Total real-time GBuzz accumulated: ${realtimeGbuzzTotal.toFixed(2)} GBuzz`}
          style={{
            transform: `scale(${
              canCreditRealGbuzz && isPlaying && autoEarnEnabled && absorbedBubbleCount > 0
                ? Math.min(1.16, 1 + Math.min(absorbedBubbleCount, 24) * 0.0055)
                : 1
            })`,
          }}
          className={`relative w-[78px] h-[78px] sm:w-[88px] sm:h-[88px] rounded-full flex flex-col items-center justify-center overflow-hidden border bg-[#121622]/85 backdrop-blur-md transition-transform duration-300 ios-press ${
            collectorFillPct > 0
              ? 'border-emerald-300/55 shadow-[0_10px_28px_rgba(16,185,129,0.32),inset_0_2px_10px_rgba(255,255,255,0.22)]'
              : 'border-white/20 shadow-[0_8px_22px_rgba(0,0,0,0.42),inset_0_2px_8px_rgba(255,255,255,0.14)]'
          }`}
        >
          {/* Bubble Absorb Ripple */}
          {absorbPulseKey > 0 && (
            <span
              key={absorbPulseKey}
              className="zoin-collector-pulse absolute inset-0 rounded-full border-2 border-emerald-300/75 pointer-events-none"
              aria-hidden="true"
            />
          )}

          {/* Liquid Accumulation Fill — strictly rises ONLY when GBuzz increases */}
          <div
            aria-hidden="true"
            className="absolute inset-0 transition-transform duration-700 ease-out"
            style={{
              transform: `translateY(${100 - collectorFillPct}%)`,
            }}
          >
            {collectorFillPct > 0 && (
              <div
                className="zoin-liquid-crest absolute -top-2 -left-1/4 w-[150%] h-4 rounded-[100%] bg-emerald-300/45 blur-[1px]"
              />
            )}
            <div
              className="w-full h-full"
              style={{
                background:
                  'linear-gradient(180deg, rgba(52,211,153,0.45) 0%, rgba(16,185,129,0.62) 55%, rgba(245,158,11,0.44) 100%)',
              }}
            />
          </div>

          {/* Glossy Sphere Specular Highlight */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1.5 left-3 w-7 h-3 rounded-full bg-white/30 blur-[1px] -rotate-12"
          />

          {/* Real-Time Accumulation Readout */}
          <div className="relative z-10 flex flex-col items-center justify-center text-center px-1.5">
            <span className="text-[9px] font-bold uppercase tracking-[0.14em] text-emerald-200/95 leading-none">
              GBuzz
            </span>
            <span
              className={`mt-0.5 font-mono-num font-extrabold text-white leading-none tabular-nums drop-shadow-sm ${
                realtimeGbuzzTotal >= 1000 ? 'text-xs' : 'text-sm sm:text-base'
              }`}
            >
              {realtimeGbuzzTotal.toFixed(2)}
            </span>
            <span className="mt-1 inline-flex items-center gap-1 text-[9px] font-mono-num font-semibold leading-none text-emerald-200">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  canCreditRealGbuzz && isPlaying && autoEarnEnabled
                    ? 'bg-emerald-300'
                    : 'bg-white/35'
                }`}
              />
              {isPlaying && autoEarnEnabled
                ? canCreditRealGbuzz
                  ? `+${gbuzzPerMin}/m`
                  : 'No gain'
                : autoEarnEnabled
                ? 'Armed'
                : 'Off'}
            </span>
          </div>
        </button>
      </div>

      {/* Top Header */}
      <header className="w-full max-w-5xl mx-auto px-4 pt-3.5 pb-1.5 flex items-center justify-between gap-3 shrink-0">
        <button
          type="button"
          onClick={() => {
            if (radioView !== 'playing') {
              setRadioView('playing');
            } else if (onBack) {
              onBack();
            }
          }}
          className="h-11 px-3 rounded-2xl bg-white/8 border border-white/15 flex items-center justify-center gap-1.5 text-white hover:bg-white/15 shrink-0 whitespace-nowrap ios-press"
          aria-label={radioView !== 'playing' ? 'Back to radio player' : 'Back to app'}
        >
          <ArrowLeft className="h-4 w-4 shrink-0" />
          <span className="text-xs font-semibold">{radioView !== 'playing' ? 'Player' : 'Back'}</span>
        </button>

        <div className="text-center min-w-0">
          <div className="font-display text-sm sm:text-base font-bold text-white tracking-wide truncate">
            {radioView === 'playing'
              ? activeChannel?.name || 'Zoi Radio Network'
              : radioView === 'stations'
              ? '10-Channel Lineup & Music Mix'
              : 'Live Chat & Show Archive'}
          </div>
          <div className="text-[11px] text-white/60 truncate">
            {activeChannel?.sponsorName && (
              <span className="text-amber-300 font-semibold">Powered by {activeChannel.sponsorName} · </span>
            )}
            {activeCatScheduleBlock?.languageFocus || activeChannel?.languageFocus || 'English'} · {activeHostsText} ·{' '}
            <span className="font-mono-num text-amber-300 font-semibold">{syncedCatTimeStr}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleLowData}
          className={`h-11 px-3 rounded-2xl text-xs font-semibold flex items-center gap-1.5 border shrink-0 whitespace-nowrap ${
            lowData
              ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300'
              : 'border-white/10 bg-white/5 text-white/75 hover:bg-white/10'
          }`}
          aria-label="Toggle adaptive data-saver bitrate"
        >
          <Wifi className="h-3.5 w-3.5" />
          <span className="font-mono-num">{lowData ? '20k Saver (~150KB/m)' : '64k HQ (~480KB/m)'}</span>
        </button>
      </header>

      {/* Channel Switcher Strip */}
      {channels.length > 0 && radioView === 'playing' && (
        <div className="w-full max-w-5xl mx-auto px-4 pb-1 shrink-0">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1">
            {channels.map((ch) => {
              const selected = ch.id === activeChannel?.id;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => handleSelectChannel(ch)}
                  style={
                    selected
                      ? {
                          borderColor: ch.accentColor || '#FB923C',
                          backgroundColor: `${ch.accentColor || '#FB923C'}22`,
                        }
                      : undefined
                  }
                  className={`min-h-[38px] px-3.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all ${
                    selected
                      ? 'text-white shadow-sm'
                      : 'border-white/10 bg-white/5 text-white/65 hover:text-white hover:bg-white/10'
                  }`}
                >
                  {ch.format === 'podcast_talk' ? (
                    ch.interactionMode === 'ai_live_interview' ? (
                      <Mic className="h-3.5 w-3.5 shrink-0 opacity-85" style={selected ? { color: ch.accentColor } : undefined} />
                    ) : (
                      <Users className="h-3.5 w-3.5 shrink-0 opacity-85" style={selected ? { color: ch.accentColor } : undefined} />
                    )
                  ) : (
                    <Radio className="h-3.5 w-3.5 shrink-0 opacity-85" style={selected ? { color: ch.accentColor } : undefined} />
                  )}
                  <span>{ch.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 w-full max-w-5xl mx-auto px-4 py-1.5 flex flex-col justify-center">
        {radioView === 'playing' && (
          <div className="flex flex-col items-center space-y-3">
            {/* Cover-Flow Carousel */}
            <div className="relative w-full flex items-center justify-center py-0.5">
              {renderPeekCard(prevSlide, 'left')}

              {activeSlide && (() => {
                const activeAdvertGallery =
                  activeSlide.kind === 'advert' ? getAdvertGalleryImages(activeSlide.advert) : [];
                const activeAdvertImage =
                  activeSlide.kind === 'advert' && activeAdvertGallery.length > 0
                    ? activeAdvertGallery[adGalleryTick % activeAdvertGallery.length]
                    : activeSlide.kind === 'advert'
                    ? activeSlide.advert.imageUrl
                    : activeSlide.imageUrl;
                const activeAdvertMatch =
                  activeSlide.kind === 'advert' && !isPodcastChannel && activeTrack
                    ? scoreAdvertForTrack(activeSlide.advert, activeTrack)
                    : null;

                return (
                <div
                  onDoubleClick={() => void handleToggleLike(true)}
                  className="relative z-10 w-[265px] sm:w-[305px] aspect-[3/4] rounded-[28px] overflow-hidden border border-white/15 shadow-[0_24px_60px_rgba(0,0,0,0.65)] select-none bg-[#1B1426]"
                >
                  <img
                    src={activeAdvertImage}
                    alt={activeSlide.kind === 'advert' ? activeSlide.advert.title : activeSlide.title}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover transition-opacity duration-300"
                  />

                  <div
                    className={`absolute inset-0 ${
                      activeSlide.kind === 'advert'
                        ? 'bg-gradient-to-t from-black/85 via-black/15 to-black/30'
                        : activeSlide.kind === 'podcast'
                        ? 'bg-gradient-to-t from-black/90 via-black/25 to-black/30'
                        : 'bg-gradient-to-t from-black/80 via-transparent to-black/30'
                    }`}
                  />

                  {/* Floating Hearts Burst */}
                  <div className="pointer-events-none absolute inset-0 overflow-hidden z-20">
                    {heartBursts.map((b) => (
                      <Heart
                        key={b.id}
                        className="animate-heart-float absolute bottom-20 h-7 w-7 fill-rose-400 text-rose-300 drop-shadow"
                        style={{ left: `${b.leftPct}%` }}
                      />
                    ))}
                  </div>

                  {/* Clean Top Header Strip + Quick Like Button */}
                  <div className="absolute top-3 inset-x-3 z-10 flex items-center justify-between gap-2">
                    <span className="rounded-xl bg-black/60 backdrop-blur-md border border-white/15 px-2.5 py-1 text-[11px] font-semibold text-white/95 truncate">
                      {activeSlide.kind === 'advert'
                        ? `${activeSlide.advert.brandName} · ${
                            activeAdvertMatch && activeAdvertMatch.score >= 15
                              ? `Synced to ${activeAdvertMatch.matchedLabel || activeTrack?.genre || 'Music'}`
                              : 'Commercial'
                          }`
                        : activeSlide.kind === 'podcast'
                        ? `${activeSlide.category} · ${activeSlide.interactionMode === 'ai_live_interview' ? 'AI Live Interview' : 'Podcast'}`
                        : activeChannel?.sponsorName
                        ? `${activeChannel.name} · ${activeChannel.sponsorName}`
                        : activeChannel?.name || 'Zoin Live Music Mix'}
                    </span>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleToggleLike(false);
                      }}
                      className={`h-10 px-3 rounded-xl border backdrop-blur-md flex items-center gap-1.5 text-xs font-bold transition-transform active:scale-90 ${
                        liked
                          ? 'bg-rose-500/35 border-rose-400/70 text-rose-100'
                          : 'bg-black/55 border-white/20 text-white hover:bg-black/75'
                      }`}
                      aria-pressed={liked}
                      aria-label="Like radio session"
                    >
                      <Heart className={`h-4 w-4 ${liked ? 'fill-rose-400 text-rose-400' : 'text-rose-300'}`} />
                      <span className="font-mono-num">{likesCount}</span>
                    </button>
                  </div>

                  {/* Brand Gallery Multi-Image Progress Strip */}
                  {activeSlide.kind === 'advert' && activeAdvertGallery.length > 1 && (
                    <div className="absolute top-14 inset-x-3 z-10 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1 flex-1">
                        {activeAdvertGallery.map((gUrl, gIdx) => {
                          const isCurrentImg = gIdx === adGalleryTick % activeAdvertGallery.length;
                          return (
                            <button
                              key={`${gUrl}-${gIdx}`}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setAdGalleryTick(gIdx);
                              }}
                              aria-label={`View brand image ${gIdx + 1}`}
                              className={`h-1.5 flex-1 rounded-full transition-all ${
                                isCurrentImg ? 'bg-amber-400' : 'bg-white/30 hover:bg-white/55'
                              }`}
                            />
                          );
                        })}
                      </div>
                      <span className="rounded-md bg-black/65 border border-white/15 px-1.5 py-0.5 text-[10px] font-mono-num text-white/90">
                        {(adGalleryTick % activeAdvertGallery.length) + 1}/{activeAdvertGallery.length}
                      </span>
                    </div>
                  )}

                  {/* Clean Bottom Overlay */}
                  <div className="absolute bottom-11 inset-x-3 z-10 flex items-end justify-between gap-2">
                    {activeSlide.kind === 'advert' ? (
                      <>
                        <div className="min-w-0 drop-shadow space-y-1">
                          <div className="font-display text-xs font-bold text-white truncate">{activeSlide.advert.title}</div>
                          <div className="text-[10px] text-amber-300 truncate">{activeSlide.advert.brandName}</div>
                          {activeSlide.advert.musicCorrelationNote && (
                            <p className="text-[10px] text-white/80 line-clamp-2 leading-snug">
                              {activeSlide.advert.musicCorrelationNote}
                            </p>
                          )}
                          {activeSlide.advert.ctaValue && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleTrackAdvertCtaClick(activeSlide.advert);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg bg-black/70 border border-white/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300 hover:bg-black/85"
                            >
                              <ExternalLink className="h-2.5 w-2.5" />
                              <span>
                                {activeSlide.advert.ctaType === 'WHATSAPP'
                                  ? 'WhatsApp'
                                  : activeSlide.advert.ctaType === 'MOMO_PAY'
                                  ? `MoMo ${activeSlide.advert.ctaValue}`
                                  : `Dial ${activeSlide.advert.ctaValue}`}
                              </span>
                            </button>
                          )}
                        </div>
                        {activeSlide.advert.claimCode && (
                          <button
                            type="button"
                            disabled={
                              claimingId === activeSlide.advert.id ||
                              activeSlide.advert.claimedByMe ||
                              claimedLocalIds[activeSlide.advert.id]
                            }
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleClaimAdvertCode(activeSlide.advert);
                            }}
                            title={`Claim +${activeSlide.advert.juzzupReward} Juzzup (${activeSlide.advert.claimCode})`}
                            aria-label={`Claim advert reward ${activeSlide.advert.claimCode}`}
                            className={`h-10 px-2.5 rounded-xl border backdrop-blur-md font-bold text-xs flex items-center gap-1 shrink-0 shadow-lg transition-transform active:scale-90 ${
                              activeSlide.advert.claimedByMe || claimedLocalIds[activeSlide.advert.id]
                                ? 'bg-emerald-500/35 border-emerald-400/60 text-emerald-100'
                                : 'bg-gradient-to-br from-amber-400 to-orange-500 border-amber-200/60 text-slate-950 hover:scale-105'
                            }`}
                          >
                            {activeSlide.advert.claimedByMe || claimedLocalIds[activeSlide.advert.id] ? (
                              <Check className="h-4 w-4" />
                            ) : (
                              <>
                                <Gift className="h-4 w-4" />
                                <span className="font-mono-num">
                                  {claimingId === activeSlide.advert.id ? '..' : `+${activeSlide.advert.juzzupReward}`}
                                </span>
                              </>
                            )}
                          </button>
                        )}
                      </>
                    ) : activeSlide.kind === 'podcast' ? (
                      <div className="w-full space-y-1">
                        <div className="text-[11px] font-semibold text-emerald-300 flex items-center gap-1.5">
                          <Users className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{activeSlide.hostsLabel}</span>
                        </div>
                        <p className="text-[11px] text-white/85 line-clamp-2 leading-snug">{activeSlide.subtitle}</p>
                      </div>
                    ) : (
                      <div className="w-full flex items-center justify-between text-[11px] text-white/80">
                        <span className="inline-flex items-center gap-1.5 bg-black/50 backdrop-blur-sm px-2.5 py-1 rounded-xl border border-white/10">
                          <Disc3 className={`h-3 w-3 text-orange-400 ${isPlaying ? 'animate-spin' : ''}`} />
                          <span className="font-mono-num">{activeTrack?.bpm || 108} BPM</span>
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Scrolling News Bulletin Ticker */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setTickerPaused((p) => !p);
                    }}
                    className="absolute bottom-0 inset-x-0 z-20 bg-black/80 border-t border-white/15 px-3 py-2 flex items-center gap-2 text-left zoin-ticker-container"
                    aria-label={tickerPaused ? 'Resume news bulletin' : 'Pause news bulletin'}
                  >
                    <span className="shrink-0 inline-flex items-center gap-1 rounded bg-orange-500/25 border border-orange-400/40 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-orange-300">
                      <Newspaper className="h-2.5 w-2.5" />
                      <span>News</span>
                    </span>
                    <div className="flex-1 overflow-hidden">
                      <div className={`zoin-ticker-track ${tickerPaused ? 'is-paused' : ''}`}>
                        {[...tickerItems, ...tickerItems].map((item, idx) => (
                          <span key={idx} className="inline-flex items-center gap-1.5 pr-6 text-[11px] text-white/90 whitespace-nowrap">
                            <span className="font-semibold text-amber-300">[{item.region}]</span>
                            <span>{item.text}</span>
                            <span className="text-white/30">·</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  </button>
                </div>
                );
              })()}

              {renderPeekCard(nextSlide, 'right')}
            </div>

            {/* Slide Switcher Controls */}
            {coverDeck.length > 1 && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDeckIndex((prev) => (prev - 1 + coverDeck.length) % coverDeck.length)}
                  className="h-8 w-8 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-white/75 hover:text-white"
                  aria-label="Previous slide"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                {coverDeck.map((s, idx) => (
                  <button
                    key={
                      s.kind === 'podcast'
                        ? `pod-${s.channelId}`
                        : s.kind === 'song'
                        ? `song-${s.trackId}`
                        : `ad-${s.advert.id}`
                    }
                    type="button"
                    onClick={() => setDeckIndex(idx)}
                    className={`h-2 rounded-full transition-all ${
                      idx === safeDeckIdx
                        ? 'w-6 bg-gradient-to-r from-amber-400 to-orange-500'
                        : 'w-2 bg-white/25 hover:bg-white/45'
                    }`}
                    aria-label={
                      s.kind === 'podcast'
                        ? `Podcast: ${s.title}`
                        : s.kind === 'song'
                        ? `Song: ${s.title}`
                        : `Advert: ${s.advert.brandName}`
                    }
                  />
                ))}
                <button
                  type="button"
                  onClick={() => setDeckIndex((prev) => (prev + 1) % coverDeck.length)}
                  className="h-8 w-8 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-white/75 hover:text-white"
                  aria-label="Next slide"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}

            {/* Centered Song or Podcast Hourly Topic Metadata */}
            <div className="text-center space-y-1 max-w-lg px-2">
              <div className="text-xs text-white/60 truncate">
                {isPodcastChannel
                  ? `${activeChannel?.name} · ${
                      effectiveInteractionMode === 'ai_live_interview'
                        ? 'AI Presenter Interviewing Live Guest'
                        : 'Podcast Only (Zero Music Mix)'
                    }`
                  : activeSlide?.kind === 'advert'
                  ? `${activeSlide.advert.brandName} · ${activeTrack ? `Music: ${activeTrack.title}` : activeChannel?.name || 'Zoin Radio'}`
                  : activeTrack
                  ? `${activeTrack.artist_name} · ${activeTrack.artist_city}${
                      data.radio.musicSchedule?.activeDaypart
                        ? ` · ${data.radio.musicSchedule.activeDaypart.name}`
                        : ''
                    }${activeChannel?.sponsorName ? ` · Sponsored by ${activeChannel.sponsorName}` : ''}`
                  : activeHostsText}
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white tracking-tight truncate">
                {isPodcastChannel
                  ? episodeInfo?.title || displayedTopic?.title || activeChannel?.name
                  : activeSlide?.kind === 'advert'
                  ? activeSlide.advert.title
                  : activeTrack?.title || show?.title || 'Zoin Live Music Mix'}
              </h1>

              {/* Podcast Hourly Timeline Stage Pills + Status */}
              {isPodcastChannel && (
                <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
                  {(['part1', 'commercial', 'part2'] as const).map((stg, idx) => {
                    const active = podcastStage === stg;
                    const label = stg === 'part1' ? 'Part 1 Topic' : stg === 'commercial' ? 'Commercial Spot' : 'Part 2 Topic';
                    return (
                      <button
                        key={stg}
                        type="button"
                        disabled={!episodeInfo}
                        onClick={() => handleJumpPodcastStage(stg)}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition-all disabled:opacity-45 ${
                          active
                            ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                            : 'bg-white/5 border-white/10 text-white/60 hover:text-white'
                        }`}
                      >
                        {idx + 1}. {label}
                      </button>
                    );
                  })}
                  {(activeChannel?.topics?.length || 0) > 1 && (
                    <button
                      type="button"
                      onClick={() => handleSwitchTopic({ delta: 1 })}
                      className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-emerald-500/15 border border-emerald-400/40 text-emerald-200 hover:bg-emerald-500/25 flex items-center gap-1"
                    >
                      <Clock className="h-3 w-3" />
                      <span>Next Hourly Topic</span>
                    </button>
                  )}
                </div>
              )}

              {/* 24-Hour CAT Broadcast Show, 60-Min Clock Slice & Full-Screen Trigger */}
              {data.broadcast24h && activeCatScheduleBlock && (
                <div className="pt-1.5 flex flex-col items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowClockPanel(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white/[0.06] border border-white/15 hover:border-amber-400/40 px-3 py-1.5 text-[11px] text-white/85 transition"
                  >
                    <Clock className="h-3 w-3 text-amber-300 shrink-0" />
                    <span className="font-mono-num font-bold text-amber-200">
                      {isChannelLiveNow
                        ? `LIVE ${syncedCatClockFullStr}`
                        : `${syncedCatClockFullStr} · Slot ${activeCatScheduleBlock.timeWindowLabel}`}
                    </span>
                    <span className="text-white/40">·</span>
                    <span className="truncate max-w-[165px] sm:max-w-xs font-semibold">{activeCatScheduleBlock.showTitle}</span>
                    {activeClockSlice && (
                      <>
                        <span className="text-white/40">·</span>
                        <span className="font-mono-num text-emerald-300 font-bold">{activeClockSlice.window}</span>
                      </>
                    )}
                    <ChevronUp className="h-3.5 w-3.5 text-white/60 shrink-0 rotate-180" />
                  </button>
                </div>
              )}

              {(episodeLoading || isDuckingForVoice) && (
                <div className="space-y-1 pt-0.5">
                  <div className="text-xs text-amber-300 font-medium">
                    {episodeLoading
                      ? `Preparing hourly podcast topic (${activeHostsText})...`
                      : `${activePresenterLabel} · ${
                          isPodcastChannel
                            ? podcastStage === 'commercial'
                              ? 'Sponsor Commercial Break'
                              : podcastStage === 'part2'
                              ? 'Part 2 Podcast Conversation'
                              : 'Part 1 Podcast Conversation'
                            : 'Live DJ On Air (Music Ducked)'
                        }`}
                  </div>
                  {!isPodcastChannel && isDuckingForVoice && djSpokenCaption && (
                    <div className="rounded-xl bg-amber-400/10 border border-amber-400/25 px-3 py-1.5 text-[11px] text-amber-100/95 line-clamp-2 leading-snug">
                      "{djSpokenCaption}"
                    </div>
                  )}
                </div>
              )}
            </div>

            {!isPodcastChannel && (
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => void triggerNaturalPresenterBreak('shoutout_interaction', activeChannel, true)}
                  className="min-h-[36px] px-3 rounded-xl bg-white/8 border border-white/15 hover:bg-white/15 text-xs font-semibold text-amber-200 flex items-center gap-1.5"
                >
                  <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                  <span>DJ Break Now</span>
                </button>
                <button
                  type="button"
                  disabled={presenterSending}
                  onClick={() =>
                    void dispatchLiveShoutout(
                      `Live ${syncedCatClockFullStr} shout-out on ${activeChannel?.name || 'Zoin Radio'} from ${
                        guestName.trim() || 'Lusaka Listener'
                      }!`
                    )
                  }
                  className="min-h-[36px] px-3 rounded-xl bg-amber-400/15 border border-amber-400/35 hover:bg-amber-400/25 text-xs font-semibold text-amber-200 flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Clock className="h-3.5 w-3.5 text-amber-300" />
                  <span>Live Time Shout ({syncedCatClockFullStr})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRadioView('chat')}
                  className="min-h-[36px] px-3 rounded-xl bg-white/8 border border-white/15 hover:bg-white/15 text-xs font-semibold text-emerald-200 flex items-center gap-1.5"
                >
                  <MessageSquare className="h-3.5 w-3.5 text-emerald-300" />
                  <span>Community Wall</span>
                </button>
              </div>
            )}

            {/* Waveform Visualizer */}
            <div className="flex items-center justify-center gap-1 sm:gap-1.5 h-9 w-full max-w-sm px-4" aria-hidden="true">
              {WAVEFORM_HEIGHTS.map((pct, i) => {
                const distanceFromCenter = Math.abs(i - Math.floor(WAVEFORM_HEIGHTS.length / 2));
                const isBright = distanceFromCenter < 7;
                return (
                  <span
                    key={i}
                    className={`w-1 rounded-full transition-all ${
                      isPlaying || liveInterviewActive ? 'zoin-eq-bar' : ''
                    } ${isBright ? 'bg-gradient-to-t from-orange-500 to-amber-300' : 'bg-white/25'}`}
                    style={{
                      height: `${Math.max(14, isDuckingForVoice ? Math.round(pct * 0.72) : pct)}%`,
                      animationDelay: isPlaying || liveInterviewActive ? `${(i % 6) * 0.13}s` : undefined,
                    }}
                  />
                );
              })}
            </div>

            {/* Transport Controls + Prominent Like Button */}
            <div className="flex items-center justify-center gap-3 sm:gap-6">
              <button
                type="button"
                onClick={() => {
                  if (isPodcastChannel) {
                    handleSwitchTopic({ delta: Math.max(0, topicOffset - 1) - topicOffset });
                  } else {
                    setTrackOffset((prev) => prev - 1);
                  }
                }}
                className="h-12 w-12 rounded-2xl flex flex-col items-center justify-center text-white/75 hover:text-white hover:bg-white/5"
                aria-label={isPodcastChannel ? 'Previous hourly topic' : 'Previous song'}
              >
                <SkipBack className="h-5 w-5 fill-current" />
                <span className="text-[9px] text-white/45 mt-0.5">{isPodcastChannel ? 'Prev Hr' : 'Prev'}</span>
              </button>

              <button
                type="button"
                onClick={togglePlay}
                className="h-16 w-16 rounded-full bg-gradient-to-br from-amber-400 via-orange-500 to-orange-600 text-slate-950 flex items-center justify-center shadow-[0_0_32px_rgba(249,115,22,0.5)] hover:scale-105 active:scale-95 transition-transform"
                aria-label={isPlaying ? 'Pause broadcast' : 'Play broadcast'}
              >
                {isPlaying ? <Pause className="h-7 w-7 fill-current" /> : <Play className="h-7 w-7 fill-current ml-0.5" />}
              </button>

              <button
                type="button"
                onClick={() => {
                  if (isPodcastChannel) {
                    handleSwitchTopic({ delta: 1 });
                  } else {
                    setTrackOffset((prev) => prev + 1);
                  }
                }}
                className="h-12 w-12 rounded-2xl flex flex-col items-center justify-center text-white/75 hover:text-white hover:bg-white/5"
                aria-label={isPodcastChannel ? 'Next hourly topic' : 'Next song'}
              >
                <SkipForward className="h-5 w-5 fill-current" />
                <span className="text-[9px] text-white/45 mt-0.5">{isPodcastChannel ? 'Next Hr' : 'Next'}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleToggleLike(false)}
                className={`min-h-[48px] px-4 rounded-2xl border font-bold text-xs flex items-center gap-2 transition-all active:scale-95 ${
                  liked
                    ? 'bg-rose-500/25 border-rose-400/60 text-rose-100 shadow-lg shadow-rose-500/20'
                    : 'bg-white/10 border-white/15 text-white hover:bg-white/15'
                }`}
                aria-pressed={liked}
              >
                <Heart className={`h-4 w-4 ${liked ? 'fill-rose-400 text-rose-400' : 'text-rose-300'}`} />
                <span className="font-mono-num">{likesCount}</span>
              </button>
            </div>

            {/* Invited Guest Call-In Banner (when arriving via ?guestInvite=CODE) */}
            {invitedGuest && (
              <div className="w-full max-w-lg rounded-2xl bg-emerald-500/15 border border-emerald-400/40 px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <div className="font-bold text-emerald-200 flex items-center gap-1.5">
                    <PhoneCall className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                    <span className="truncate">
                      Invited Guest Ready: {invitedGuest.guestName} · {invitedGuest.topicTitle}
                    </span>
                  </div>
                  <div className="text-[11px] text-white/75">
                    {invitedGuest.scheduledWindow} · {invitedGuest.moderationBufferSec}s Moderation Buffer Active · Host: {invitedGuest.hostName}
                  </div>
                </div>
                <span className="font-mono-num text-[11px] font-bold text-amber-300 shrink-0">
                  {invitedGuest.status.toUpperCase()}
                </span>
              </div>
            )}

            {/* Interactive Live AI Radio Presenter Console (Available on ALL Channels) */}
            {activeChannel && (
              <div className="w-full max-w-lg rounded-2xl bg-white/[0.06] border border-amber-400/25 p-3.5 space-y-2.5 shadow-lg">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-amber-200 flex items-center gap-1.5">
                      <span className={`h-2 w-2 rounded-full shrink-0 ${liveInterviewActive || presenterSending || isDuckingForVoice ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
                      <span className="truncate">
                        Talk Live to {activeHostsText}
                      </span>
                    </div>
                    <div className="text-[11px] text-white/65 truncate">
                      {liveStatusText ||
                        (presenterSending
                          ? `${activePresenterLabel} is coming onto the mic...`
                          : isPodcastChannel
                          ? 'Ask the host, weigh in on the topic, or call in live on mic'
                          : 'Send a shout-out, ask about the song, request a vibe, or call in live')}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {(liveInterviewActive || liveInterviewConnecting || callPhase === 'ringing') && (
                      <button
                        type="button"
                        onClick={() => stopLiveInterview(true)}
                        className="min-h-[38px] px-3 rounded-xl bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <PhoneOff className="h-3.5 w-3.5" />
                        <span>Hang Up</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void startLiveInterview()}
                      className={`min-h-[38px] px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 shrink-0 whitespace-nowrap transition-all ${
                        liveInterviewActive || liveInterviewConnecting
                          ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                          : 'bg-sky-400 text-slate-950 hover:bg-sky-300'
                      }`}
                    >
                      {liveInterviewActive ? <PhoneCall className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                      <span>
                        {liveInterviewConnecting
                          ? 'Ringing Studio...'
                          : liveInterviewActive
                          ? 'Open Live Call Studio'
                          : 'Call In Live (Mic)'}
                      </span>
                    </button>
                  </div>
                </div>

                {/* 1-Tap Listener Engagement Prompts */}
                {!liveInterviewActive && (
                  <div className="flex flex-wrap gap-1.5">
                    {(isPodcastChannel
                      ? [
                          {
                            label: 'Ask the host',
                            intent: 'question' as const,
                            msg: `Hey ${activeChannel.hostOneName}, explain the biggest practical takeaway on "${displayedTopic?.title || activeChannel.name}" for Zambian listeners right now!`,
                          },
                          {
                            label: `Time Shout (${syncedCatTimeStr})`,
                            intent: 'shoutout' as const,
                            msg: `Give Zambia a live ${syncedCatTimeStr} time check shout-out for ${guestName.trim() || 'your listener'} tuned into ${activeChannel.name}!`,
                          },
                          {
                            label: 'Give my take',
                            intent: 'vibe_check' as const,
                            msg: `Big respect to the studio! Bring me into the conversation on ${displayedTopic?.title || activeChannel.name}.`,
                          },
                          {
                            label: 'Shout me out',
                            intent: 'shoutout' as const,
                            msg: `Shout-out from ${guestName.trim() || 'your listener'} locked into ${activeChannel.name} across Zambia at ${syncedCatTimeStr}!`,
                          },
                        ]
                      : [
                          {
                            label: `Time Shout (${syncedCatTimeStr})`,
                            intent: 'shoutout' as const,
                            msg: `Give Zambia an exact ${syncedCatTimeStr} time check shout-out from ${guestName.trim() || 'your listener'} tuned into ${activeChannel.name}!`,
                          },
                          {
                            label: 'Shout me out',
                            intent: 'shoutout' as const,
                            msg: `Big shout-out from ${guestName.trim() || 'your listener'} locked into ${activeChannel.name} at ${syncedCatTimeStr}!`,
                          },
                          {
                            label: 'About this song',
                            intent: 'question' as const,
                            msg: `Tell me the vibe and story behind "${activeTrack?.title || 'this track'}" playing right now!`,
                          },
                          {
                            label: 'Play fresh Zed hit',
                            intent: 'song_request' as const,
                            msg: `Switch it up and queue a fresh upbeat Zambian groove for us next!`,
                          },
                          {
                            label: 'Vibe check',
                            intent: 'vibe_check' as const,
                            msg: `Checking in live on ${activeChannel.name} at ${syncedCatTimeStr} — how is the studio energy right now?`,
                          },
                        ]
                    ).map((chip) => (
                      <button
                        key={chip.label}
                        type="button"
                        disabled={presenterSending}
                        onClick={() =>
                          void handleInteractWithPresenter({ customMessage: chip.msg, intent: chip.intent })
                        }
                        className="min-h-[32px] px-2.5 rounded-lg bg-white/8 border border-white/15 hover:bg-amber-400/15 hover:border-amber-400/45 text-[11px] font-semibold text-white/90 disabled:opacity-50"
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>
                )}

                {/* Combined Interactive Presenter Dialogue + Live Mic Transcript */}
                {(presenterChatLog.length > 0 || interviewLog.length > 0) && (
                  <div className="max-h-36 overflow-y-auto space-y-2 rounded-xl bg-black/40 border border-white/10 p-2.5 text-xs">
                    {presenterChatLog.map((entry) => (
                      <div
                        key={`p-${entry.id}`}
                        className={`flex items-start justify-between gap-2 ${
                          entry.speaker === 'presenter' ? 'text-amber-100' : 'text-emerald-200'
                        }`}
                      >
                        <div className="min-w-0">
                          <span className="font-bold">{entry.author}: </span>
                          <span>{entry.text}</span>
                        </div>
                        {entry.speaker === 'presenter' && entry.audioBase64 && (
                          <button
                            type="button"
                            onClick={() => playInteractivePresenterAudio(entry.audioBase64!, entry.author)}
                            className="h-7 w-7 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0"
                            aria-label="Replay AI presenter voice"
                            title="Replay voice"
                          >
                            <Volume2 className="h-3.5 w-3.5 text-amber-300" />
                          </button>
                        )}
                      </div>
                    ))}
                    {interviewLog.map((entry) => (
                      <div key={`i-${entry.id}`} className={entry.speaker === 'ai' ? 'text-sky-200' : 'text-amber-200'}>
                        <span className="font-bold">
                          {entry.speaker === 'ai' ? `${activeChannel.hostOneName}: ` : `${guestName || 'You'}: `}
                        </span>
                        <span>{entry.text}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Listener Name + Message / Question / Song Request Input */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleInteractWithPresenter();
                  }}
                  className="flex flex-wrap sm:flex-nowrap items-center gap-2"
                >
                  <input
                    type="text"
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    placeholder="Your name"
                    disabled={liveInterviewActive}
                    aria-label="Your on-air name"
                    className="w-28 min-h-[42px] rounded-xl bg-black/40 border border-white/15 px-2.5 text-xs text-white placeholder:text-white/40 shrink-0"
                  />
                  <input
                    type="text"
                    value={presenterMessageText}
                    onChange={(e) => setPresenterMessageText(e.target.value)}
                    placeholder={`Ask ${activeChannel.hostOneName}, request a song, or send a shout-out...`}
                    className="flex-1 min-w-[160px] min-h-[42px] rounded-xl bg-black/40 border border-white/15 px-3 text-xs text-white placeholder:text-white/45"
                  />
                  <button
                    type="submit"
                    disabled={presenterSending || !presenterMessageText.trim()}
                    className="min-h-[42px] px-3.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 text-xs font-bold flex items-center gap-1.5 shrink-0 disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>{presenterSending ? 'Replying...' : 'Talk'}</span>
                  </button>
                </form>

                {((isPodcastChannel && effectiveInteractionMode === 'ai_live_interview') ||
                  (invitedGuest && activeChannel?.id === invitedGuest.channelId)) &&
                  interviewLog.length === 0 &&
                  !liveInterviewActive && (
                    <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px] text-sky-200/85">
                      <span>Want host-led studio interview Q&A?</span>
                      <button
                        type="button"
                        disabled={interviewSending}
                        onClick={() => void submitInterviewTurn(undefined, true)}
                        className="px-2.5 py-1 rounded-lg bg-sky-500/20 border border-sky-400/40 text-sky-100 font-semibold hover:bg-sky-500/30 disabled:opacity-50"
                      >
                        {interviewSending ? 'Prompting Host...' : 'Start Interview Q&A'}
                      </button>
                    </div>
                  )}
              </div>
            )}

            {feedback && (
              <div className="rounded-xl bg-emerald-500/15 border border-emerald-400/35 px-3.5 py-2 text-xs text-emerald-200 font-medium text-center max-w-md">
                {feedback}
              </div>
            )}

            {/* Streaming Auto-Earn Reward Gate Bar */}
            <div
              ref={autoEarnBarRef}
              className="w-full max-w-lg rounded-2xl bg-white/5 border border-white/10 px-4 py-2.5 space-y-2"
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2.5">
                  <span className="text-white/90 font-semibold">
                    Earn <span className="text-emerald-400 font-mono-num">+{gbuzzPerMin} GBuzz</span>/min
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={autoEarnEnabled}
                    onClick={() => setAutoEarnEnabled((prev) => !prev)}
                    className={`min-h-[30px] px-2.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 transition-all ${
                      autoEarnEnabled
                        ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                        : 'bg-white/5 border-white/15 text-white/60'
                    }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${
                        autoEarnEnabled && isPlaying
                          ? 'bg-emerald-400'
                          : autoEarnEnabled
                          ? 'bg-amber-300'
                          : 'bg-white/30'
                      }`}
                    />
                    <span>
                      {autoEarnEnabled
                        ? isPlaying
                          ? 'Auto-Earn Streaming'
                          : 'Auto-Earn Armed'
                        : 'Auto-Earn Off'}
                    </span>
                  </button>
                </div>
                <span className="font-mono-num text-white/60">
                  {data.userData?.dailyUsage.radioMinsToday || 0}/{dailyMinCap}m · {minuteProgressSec}s
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all duration-300"
                  style={{ width: `${autoEarnEnabled && isPlaying ? Math.round((minuteProgressSec / 60) * 100) : 0}%` }}
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                {!user ? (
                  <button
                    type="button"
                    onClick={() => onOpenAuth('login')}
                    className="text-amber-300 font-semibold underline"
                  >
                    Sign in with active Juzzup to earn GBuzz while streaming
                  </button>
                ) : user.phone_verified !== 1 ? (
                  <button
                    type="button"
                    onClick={() => onOpenAuth('verify_phone')}
                    className="text-amber-300 font-semibold underline"
                  >
                    Verify +260 phone to unlock listening rewards
                  </button>
                ) : activeJuzzupBalances.length === 0 ? (
                  <span className="text-orange-300">Scan a receipt or claim an advert code to unlock earning.</span>
                ) : (
                  <div className="flex items-center justify-between gap-2 w-full">
                    <select
                      value={selectedCampId || activeJuzzupBalances[0]?.campaign_id}
                      onChange={(e) => setSelectedCampId(Number(e.target.value))}
                      className="min-h-[34px] rounded-lg bg-[#140C20] border border-white/15 px-2 text-xs text-white"
                    >
                      {activeJuzzupBalances.map((b) => (
                        <option key={b.campaign_id} value={b.campaign_id}>
                          {b.campaign_title} ({b.juzzup_balance} Juzzup)
                        </option>
                      ))}
                    </select>
                    <span className="text-[11px] text-white/55">
                      {isPlaying && autoEarnEnabled
                        ? 'Earning automatically'
                        : !isPlaying
                        ? 'Press Play to stream & earn'
                        : 'Paused auto-earn'}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Channels Directory, Hourly Topics & Music Mix */}
        {radioView === 'stations' && (
          <div className="space-y-6 py-2 max-w-4xl mx-auto w-full">
            {channels.length > 0 && (
              <div className="space-y-3">
                <div>
                  <h2 className="font-display text-2xl font-extrabold text-white">Zoin Radio & Podcast Channels</h2>
                  <p className="text-xs text-white/60">
                    Zoin Live Music Mix streams 24/7 Zambian music. All other stations run dedicated hourly Admin-posted podcast topics with sponsor breaks or live AI interviews.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {channels.map((ch) => {
                    const selected = ch.id === activeChannel?.id;
                    const chSchedule = getSyncedChannelScheduleBlock(ch.slug);
                    const chIsLiveNow = Boolean(chSchedule && chSchedule.hourIndex === syncedCatHour);
                    const hosts =
                      ch.interactionMode === 'ai_live_interview'
                        ? `${ch.hostOneName} (Interviews You)`
                        : ch.dualHost && ch.hostTwoName
                        ? `${ch.hostOneName} & ${ch.hostTwoName}`
                        : ch.hostOneName;
                    return (
                      <div
                        key={ch.id}
                        className={`group rounded-2xl overflow-hidden border text-left transition-all bg-[#1B1426] flex flex-col ${
                          selected
                            ? 'border-amber-400 shadow-[0_0_24px_rgba(249,115,22,0.25)]'
                            : 'border-white/15 hover:border-white/30'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleSelectChannel(ch)}
                          className="text-left flex-1 flex flex-col"
                        >
                          <div className="relative h-28 w-full overflow-hidden">
                            <img
                              src={ch.coverImageUrl || DEFAULT_FALLBACK_COVER}
                              alt={ch.name}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-[#1B1426] via-black/35 to-black/20" />
                            <div className="absolute top-2.5 inset-x-2.5 flex items-center justify-between text-[10px] font-bold">
                              <span
                                className="px-2 py-0.5 rounded-lg bg-black/65 backdrop-blur-sm border border-white/15 text-white"
                                style={{ borderColor: `${ch.accentColor}66` }}
                              >
                                {ch.category}
                              </span>
                              <span className="px-2 py-0.5 rounded-lg bg-black/65 backdrop-blur-sm text-amber-200">
                                {ch.format === 'music_mix'
                                  ? 'Music Only'
                                  : ch.interactionMode === 'ai_live_interview'
                                  ? 'AI Live Interview'
                                  : 'AI+AI Podcast'}
                              </span>
                            </div>
                            {chSchedule && (
                              <div className="absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between text-[10px] font-mono-num">
                                <span
                                  className={`px-2 py-0.5 rounded-md border backdrop-blur-sm font-bold ${
                                    chIsLiveNow
                                      ? 'bg-emerald-500/30 border-emerald-400/60 text-emerald-100'
                                      : 'bg-black/65 border-white/15 text-amber-200'
                                  }`}
                                >
                                  {chIsLiveNow
                                    ? `LIVE NOW · ${chSchedule.timeWindowLabel}`
                                    : `Clock ${syncedCatTimeStr} · Slot ${chSchedule.timeWindowLabel}`}
                                </span>
                              </div>
                            )}
                          </div>
                          <div className="p-3.5 space-y-1.5 flex-1 flex flex-col justify-between w-full">
                            <div>
                              <div className="font-display text-sm font-bold text-white truncate">
                                {ch.name}
                                {ch.sponsorName && (
                                  <span className="text-amber-300 font-semibold text-xs"> · Powered by {ch.sponsorName}</span>
                                )}
                              </div>
                              <p className="text-[11px] text-white/65 line-clamp-2 mt-0.5 leading-snug">{ch.description}</p>
                            </div>
                            <div className="pt-1 flex items-center justify-between text-[11px] text-emerald-300 font-medium">
                              <span className="truncate">{ch.languageFocus || 'English'} · {hosts}</span>
                              {selected && <span className="text-amber-300 font-bold shrink-0">Active</span>}
                            </div>
                          </div>
                        </button>

                        {ch.format === 'podcast_talk' && (ch.topics?.length || 0) > 0 && (
                          <div className="px-3.5 pb-3 pt-1.5 border-t border-white/10 space-y-1">
                            <div className="text-[10px] font-bold uppercase tracking-wider text-white/45">
                              Hourly Topics ({ch.topics!.length})
                            </div>
                            <div className="space-y-1">
                              {ch.topics!.slice(0, 3).map((tp) => (
                                <button
                                  key={tp.id}
                                  type="button"
                                  onClick={() => {
                                    activeChannelIdRef.current = ch.id;
                                    setSelectedChannelId(ch.id);
                                    setSelectedTopicIdOverride(tp.id);
                                    const idx = ch.topics!.findIndex((x) => x.id === tp.id);
                                    setTopicOffset(idx >= 0 ? idx : 0);
                                    setDeckIndex(0);
                                    setRadioView('playing');
                                    if (isPlaying) startAudioEngine(ch, { topicId: tp.id, offset: idx });
                                  }}
                                  className="w-full text-left text-[11px] text-white/80 hover:text-amber-300 truncate flex items-center justify-between gap-1.5"
                                >
                                  <span className="truncate">· {tp.title}</span>
                                  {tp.hourSlot && <span className="text-[10px] font-mono-num text-white/45 shrink-0">{tp.hourSlot}</span>}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Community Playlists & Music Catalog (Plays on Zoin Live Music Mix) */}
            {data.playlists.some((pl) => pl.radio_status === 'approved' || pl.radio_status === 'submitted') && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-bold uppercase tracking-wider text-amber-300">
                    Community Playlists (Zoin Live Music Mix)
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {data.playlists
                    .filter((pl) => pl.radio_status === 'approved' || pl.radio_status === 'submitted')
                    .map((pl) => {
                      const plTracks = (() => {
                        try {
                          return JSON.parse(pl.track_ids_json || '[]') as number[];
                        } catch {
                          return [];
                        }
                      })();
                      return (
                        <button
                          key={pl.id}
                          type="button"
                          onClick={() => {
                            if (musicMixChannel) {
                              activeChannelIdRef.current = musicMixChannel.id;
                              setSelectedChannelId(musicMixChannel.id);
                            }
                            const firstId = plTracks[0];
                            const foundIdx = rotationTracks.findIndex((t) => t.id === firstId);
                            if (foundIdx >= 0) {
                              const baseIdx = Math.floor((syncedSecondsIntoHour % 1800) / 180) % rotationTracks.length;
                              setTrackOffset(foundIdx - baseIdx);
                            }
                            setDeckIndex(0);
                            setRadioView('playing');
                            if (isPlaying && musicMixChannel) startAudioEngine(musicMixChannel);
                          }}
                          className="relative aspect-[3/4] rounded-2xl overflow-hidden border border-emerald-400/30 text-left bg-[#1A1324]"
                        >
                          <img
                            src={pl.cover_image_url || DEFAULT_PLAYLIST_COVER}
                            alt={pl.title}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/25 to-transparent" />
                          <span className="absolute top-2.5 left-2.5 rounded-lg bg-emerald-500/90 px-2 py-0.5 text-[10px] font-bold text-slate-950">
                            Music Mix
                          </span>
                          <div className="absolute bottom-3 inset-x-3">
                            <div className="font-display text-sm font-bold text-white truncate">{pl.title}</div>
                            <div className="text-[11px] text-white/75 truncate">By {pl.curator_name}</div>
                          </div>
                        </button>
                      );
                    })}
                </div>
              </div>
            )}

            <div className="space-y-2.5">
              <div className="text-xs font-bold uppercase tracking-wider text-orange-300">
                Music Rotation & Sponsor Commercial Adverts
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
                {rotationTracks.map((tr, idx) => (
                  <button
                    key={tr.id}
                    type="button"
                    onClick={() => {
                      if (musicMixChannel) {
                        activeChannelIdRef.current = musicMixChannel.id;
                        setSelectedChannelId(musicMixChannel.id);
                      }
                      const baseIdx = Math.floor((syncedSecondsIntoHour % 1800) / 180) % rotationTracks.length;
                      setTrackOffset(idx - baseIdx);
                      setDeckIndex(0);
                      setRadioView('playing');
                      if (isPlaying && musicMixChannel) startAudioEngine(musicMixChannel);
                    }}
                    className="group relative aspect-[3/4] rounded-2xl overflow-hidden border border-white/15 text-left"
                  >
                    <img
                      src={tr.cover_image_url || DEFAULT_FALLBACK_COVER}
                      alt={tr.title}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent" />
                    <div className="absolute top-2.5 right-2.5 h-8 w-8 rounded-full bg-black/50 border border-white/15 flex items-center justify-center">
                      <Heart className={`h-4 w-4 ${liked ? 'fill-rose-400 text-rose-400' : 'text-white/80'}`} />
                    </div>
                    <div className="absolute bottom-3 inset-x-3">
                      <div className="font-display text-sm font-bold text-white truncate">{tr.title}</div>
                      <div className="text-[11px] text-white/70 truncate">
                        {tr.artist_name} · {tr.artist_city}
                      </div>
                    </div>
                  </button>
                ))}

                {correlatedAdverts.map(({ advert: ad, score, matchedLabel }, idx) => {
                  const galleryCount = getAdvertGalleryImages(ad).length;
                  const slideOffset = isPodcastChannel || activeTrack ? 1 + idx : idx;
                  return (
                    <button
                      key={ad.id}
                      type="button"
                      onClick={() => {
                        setDeckIndex(slideOffset);
                        setRadioView('playing');
                      }}
                      className={`group relative aspect-[3/4] rounded-2xl overflow-hidden border text-left ${
                        score >= 15 ? 'border-emerald-400/50' : 'border-orange-400/30'
                      }`}
                    >
                      <img
                        src={ad.imageUrl}
                        alt={ad.title}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/25 to-transparent" />
                      <div className="absolute top-2.5 inset-x-2.5 flex items-center justify-between gap-1">
                        <span className="rounded-lg bg-orange-500/90 px-2 py-0.5 text-[10px] font-bold text-slate-950 truncate">
                          {ad.claimCode ? `Code ${ad.claimCode}` : 'Sponsor'}
                        </span>
                        {galleryCount > 1 && (
                          <span className="rounded-lg bg-black/70 border border-white/20 px-1.5 py-0.5 text-[10px] font-mono-num text-white shrink-0">
                            {galleryCount} pics
                          </span>
                        )}
                      </div>
                      <div className="absolute bottom-3 inset-x-3 space-y-0.5">
                        {score >= 15 && matchedLabel && (
                          <div className="text-[10px] font-semibold text-emerald-300 truncate">
                            Synced · {matchedLabel}
                          </div>
                        )}
                        <div className="font-display text-sm font-bold text-white truncate">{ad.title}</div>
                        <div className="text-[11px] text-orange-200 truncate">{ad.brandName}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Chat, Shout-outs & Show Archive */}
        {radioView === 'chat' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 py-2 max-w-4xl mx-auto w-full">
            <div className="rounded-3xl bg-white/5 border border-white/10 p-5 space-y-4">
              <div className="flex items-center gap-2 font-display text-base font-bold text-white">
                <MessageSquare className="h-4 w-4 text-orange-400" />
                <span>Live comments & shout-outs</span>
              </div>

              {liveShoutouts.length > 0 && (
                <div className="rounded-2xl bg-orange-500/10 border border-orange-400/20 px-3.5 py-2.5 text-xs text-orange-200 space-y-1">
                  <div className="flex items-center justify-between gap-2 font-bold text-orange-300">
                    <span className="inline-flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Live On-Air Shout-Outs</span>
                    </span>
                    <span className="font-mono-num text-[11px] text-amber-200">{syncedCatClockFullStr}</span>
                  </div>
                  <div className="space-y-1 max-h-28 overflow-y-auto">
                    {liveShoutouts.map((s, idx) => (
                      <div key={idx} className="text-[11px] text-orange-100/90 leading-snug">
                        • {s}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <form onSubmit={submitShoutout} className="flex gap-2">
                <input
                  type="text"
                  value={shoutoutText}
                  onChange={(e) => setShoutoutText(e.target.value)}
                  placeholder="Send a shout-out for the studio hosts..."
                  className="flex-1 min-h-[44px] rounded-xl bg-white/5 border border-white/15 px-3 text-xs text-white placeholder:text-white/40"
                />
                <button
                  type="submit"
                  className="min-h-[44px] px-3.5 rounded-xl bg-orange-500 text-slate-950 text-xs font-bold shrink-0"
                >
                  Shout-out
                </button>
              </form>

              <form onSubmit={submitComment} className="flex gap-2">
                <input
                  type="text"
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="Comment on this podcast topic or music set..."
                  className="flex-1 min-h-[44px] rounded-xl bg-white/5 border border-white/15 px-3 text-xs text-white placeholder:text-white/40"
                />
                <button
                  type="submit"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-white/15 text-white hover:bg-white/25"
                  aria-label="Send comment"
                >
                  <Send className="h-4 w-4" />
                </button>
              </form>

              <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
                {data.radio.comments.length === 0 ? (
                  <p className="text-xs text-white/50">No listener comments yet — start the conversation.</p>
                ) : (
                  data.radio.comments.map((c) => (
                    <div key={c.id} className="border-b border-white/10 pb-2 text-xs">
                      <span className="font-semibold text-white">{c.display_name}</span>
                      <span className="text-white/45 mx-1.5">·</span>
                      <span className="text-white/80">{c.body}</span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="rounded-3xl bg-white/5 border border-white/10 p-5 space-y-3">
              <div className="flex items-center gap-2 font-display text-base font-bold text-white">
                <Radio className="h-4 w-4 text-emerald-400" />
                <span>Show archive & news briefs</span>
              </div>
              <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                {data.radio.archiveShows.map((s) => (
                  <div key={s.id} className="border-b border-white/10 pb-2.5 text-xs">
                    <div className="text-white/50 font-mono-num">
                      {s.hour_slot} · {s.presenter_name}
                    </div>
                    <div className="text-sm font-semibold text-white truncate">{s.title}</div>
                    <div className="text-white/70 line-clamp-2 mt-0.5">{s.news_summary}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Bottom Mode Dock */}
      <footer className="w-full max-w-md mx-auto px-4 pb-4 pt-1.5 pb-safe shrink-0">
        <div className="grid grid-cols-3 rounded-2xl bg-black/50 backdrop-blur-md border border-white/10 p-1">
          <button
            type="button"
            onClick={() => setRadioView('playing')}
            className={`min-h-[42px] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 ${
              radioView === 'playing' ? 'bg-orange-500/20 text-orange-300' : 'text-white/60 hover:text-white'
            }`}
          >
            <Radio className="h-4 w-4" />
            <span>Playing</span>
          </button>
          <button
            type="button"
            onClick={() => setRadioView('stations')}
            className={`min-h-[42px] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 ${
              radioView === 'stations' ? 'bg-orange-500/20 text-orange-300' : 'text-white/60 hover:text-white'
            }`}
          >
            <ListMusic className="h-4 w-4" />
            <span>Channels</span>
          </button>
          <button
            type="button"
            onClick={() => setRadioView('chat')}
            className={`min-h-[42px] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 ${
              radioView === 'chat' ? 'bg-orange-500/20 text-orange-300' : 'text-white/60 hover:text-white'
            }`}
          >
            <MessageSquare className="h-4 w-4" />
            <span>Chat</span>
          </button>
        </div>
      </footer>

      {/* ==================== FULL-SCREEN BROADCAST CLOCK & VERIFIED FACTS OVERLAY ==================== */}
      {showClockPanel && data.broadcast24h && activeCatScheduleBlock && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="24-Hour Broadcast Clock & Verified Facts"
          className="fixed inset-0 z-[65] bg-[#0B0912]/97 backdrop-blur-2xl flex flex-col justify-between text-white overflow-y-auto"
        >
          <div className="w-full max-w-4xl mx-auto px-5 pt-5 pb-3 flex items-center justify-between gap-3 border-b border-white/10">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-2">
                <Clock className="h-4 w-4" />
                <span>{data.broadcast24h.packDate} · Live Synchronized CAT</span>
              </div>
              <h2 className="font-display text-lg sm:text-xl font-extrabold text-white mt-0.5">
                {activeCatScheduleBlock.showTitle} ({activeCatScheduleBlock.hostsLabel})
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setShowClockPanel(false)}
              className="min-h-[44px] min-w-[44px] px-3 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/15 flex items-center justify-center gap-1.5 text-xs font-bold"
              aria-label="Close broadcast clock"
            >
              <X className="h-4 w-4" />
              <span>Close</span>
            </button>
          </div>

          <div className="flex-1 w-full max-w-4xl mx-auto px-5 py-6 space-y-6">
            <div className="rounded-3xl bg-white/[0.04] border border-amber-400/25 p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-xs text-white/60 uppercase tracking-wider font-semibold">Lusaka Studio Clock</div>
                <div className="font-mono-num text-3xl sm:text-4xl font-extrabold text-amber-300 mt-1">
                  {syncedCatClockFullStr}
                </div>
                <div className="text-xs text-white/75 mt-1">
                  Slot {activeCatScheduleBlock.timeWindowLabel} · {activeCatScheduleBlock.languageFocus}
                </div>
              </div>
              {activeCatScheduleBlock.isVoiceTrack && (
                <span className="px-3 py-1.5 rounded-xl bg-sky-500/20 border border-sky-400/35 text-xs font-bold text-sky-200">
                  Voice-Track Rotation
                </span>
              )}
            </div>

            <div className="space-y-3">
              <div className="text-xs font-bold uppercase tracking-wider text-white/60">
                60-Minute Broadcast Clock &amp; Ad Pods
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {data.broadcast24h.sixtyMinClock.map((seg) => {
                  const isActiveSlice = activeClockSlice?.id === seg.id;
                  return (
                    <div
                      key={seg.id}
                      className={`rounded-2xl border p-3.5 text-xs ${
                        isActiveSlice
                          ? 'bg-emerald-500/15 border-emerald-400/60 text-emerald-100 shadow-lg'
                          : seg.kind === 'ad_pod'
                          ? 'bg-amber-500/10 border-amber-400/25 text-amber-100/90'
                          : 'bg-white/5 border-white/10 text-white/80'
                      }`}
                    >
                      <span className="font-mono-num font-bold">{seg.window}</span> · {seg.label}
                    </div>
                  );
                })}
              </div>
              <div className="text-xs text-white/65 font-mono-num">
                Pods — A: {activeCatScheduleBlock.podA} | B: {activeCatScheduleBlock.podB} | C: {activeCatScheduleBlock.podC}
              </div>
            </div>

            <div className="space-y-3 border-t border-white/10 pt-5">
              <div className="text-xs font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4" />
                <span>Verified Zambian Facts On Air</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {data.broadcast24h.verifiedFacts.map((fact) => (
                  <div key={fact.id} className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 text-xs text-white/85 leading-relaxed">
                    <div className="font-bold text-amber-200 mb-1">{fact.headline}</div>
                    <div>{fact.body}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="w-full max-w-4xl mx-auto px-5 pb-6">
            <button
              type="button"
              onClick={() => setShowClockPanel(false)}
              className="w-full min-h-[48px] rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 text-sm font-bold text-white"
            >
              Return to Live Player
            </button>
          </div>
        </div>
      )}

      {/* ==================== FULL-SCREEN LIVE CALL-IN STUDIO OVERLAY ==================== */}
      {callOverlayOpen && activeChannel && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Zoin Live Studio Call-In"
          className="fixed inset-0 z-[70] bg-[#090710]/98 backdrop-blur-2xl flex flex-col justify-between text-white overflow-y-auto"
        >
          {/* Studio Top Status Header */}
          <header className="w-full max-w-4xl mx-auto px-4 sm:px-6 pt-4 pb-3 flex items-center justify-between gap-3 border-b border-white/10 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wider shrink-0 ${
                  callPhase === 'on_air'
                    ? 'bg-emerald-500/25 border border-emerald-400/60 text-emerald-200'
                    : callPhase === 'ringing'
                    ? 'bg-amber-500/25 border border-amber-400/60 text-amber-200'
                    : 'bg-rose-500/25 border border-rose-400/60 text-rose-200'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    callPhase === 'on_air'
                      ? 'bg-emerald-400 animate-pulse'
                      : callPhase === 'ringing'
                      ? 'bg-amber-400 animate-ping'
                      : 'bg-rose-400'
                  }`}
                />
                <span>
                  {callPhase === 'on_air'
                    ? 'On Air'
                    : callPhase === 'ringing'
                    ? 'Calling Studio'
                    : callPhase === 'reconnecting'
                    ? 'Reconnecting'
                    : 'Line Interrupted'}
                </span>
              </span>
              <span className="font-mono-num text-xs font-bold text-amber-200 truncate">
                {syncedCatClockFullStr}
                {callPhase === 'on_air' &&
                  ` · ${String(Math.floor(callElapsedSec / 60)).padStart(2, '0')}:${String(
                    callElapsedSec % 60
                  ).padStart(2, '0')}`}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setCallOverlayOpen(false)}
                className="min-h-[40px] px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white"
              >
                Minimize View
              </button>
              <button
                type="button"
                onClick={() => stopLiveInterview(true)}
                className="min-h-[40px] px-3.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-bold flex items-center gap-1.5"
              >
                <PhoneOff className="h-3.5 w-3.5" />
                <span>End Call</span>
              </button>
            </div>
          </header>

          {/* Studio Main Stage */}
          <div className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 py-5 flex flex-col justify-between space-y-5">
            {/* Caller <-> Presenter Live Visual Card */}
            <div className="rounded-3xl bg-gradient-to-br from-white/[0.06] to-white/[0.02] border border-white/15 p-5 sm:p-6 text-center space-y-4 shadow-2xl">
              <div className="flex items-center justify-center gap-5 sm:gap-8">
                {/* Caller Node */}
                <div className="flex flex-col items-center space-y-1.5">
                  <div className="relative flex items-center justify-center">
                    {!micMuted && micLevel > 10 && callPhase === 'on_air' && (
                      <div className="absolute -inset-2 rounded-full border-2 border-emerald-400/50 animate-ping" />
                    )}
                    <div className="h-16 w-16 sm:h-20 sm:w-20 rounded-full bg-emerald-500/20 border-2 border-emerald-400/60 flex items-center justify-center text-emerald-200">
                      {micMuted ? <MicOff className="h-7 w-7 text-rose-300" /> : <Mic className="h-7 w-7" />}
                    </div>
                  </div>
                  <div className="text-xs font-bold text-white truncate max-w-[110px]">
                    {guestName.trim() || 'You (Caller)'}
                  </div>
                  <div className="w-20 h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-emerald-400 transition-all duration-100"
                      style={{ width: `${micMuted ? 0 : micLevel}%` }}
                    />
                  </div>
                </div>

                {/* Signal Bridge */}
                <div className="flex flex-col items-center gap-1">
                  <PhoneCall
                    className={`h-6 w-6 ${
                      callPhase === 'ringing'
                        ? 'text-amber-300 animate-bounce'
                        : callPhase === 'on_air'
                        ? 'text-emerald-300'
                        : 'text-rose-300'
                    }`}
                  />
                  <span className="text-[10px] font-mono-num uppercase tracking-wider text-white/60">
                    {callPhase === 'ringing' ? 'Ringing...' : callPhase === 'on_air' ? 'Studio Line 1' : 'Signal Check'}
                  </span>
                </div>

                {/* Studio Presenter Node */}
                <div className="flex flex-col items-center space-y-1.5">
                  <div className="relative flex items-center justify-center">
                    {hostSpeaking && (
                      <div className="absolute -inset-2 rounded-full border-2 border-amber-400/65 animate-ping" />
                    )}
                    <img
                      src={currentCoverImageUrl}
                      alt={activeHostsText}
                      referrerPolicy="no-referrer"
                      className="h-16 w-16 sm:h-20 sm:w-20 rounded-full object-cover border-2 border-amber-400/70 shadow-lg"
                    />
                  </div>
                  <div className="text-xs font-bold text-amber-200 truncate max-w-[130px]">{activeHostsText}</div>
                  <div className="text-[10px] text-white/60">
                    {hostSpeaking ? 'Presenter Speaking' : callPhase === 'ringing' ? 'Answering...' : 'Listening Live'}
                  </div>
                </div>
              </div>

              <div>
                <div className="text-sm sm:text-base font-bold text-white">
                  {liveStatusText || `${activeChannel.name} · ${activeHostsText}`}
                </div>
                <div className="text-xs text-white/65 mt-1">
                  {isPlaying
                    ? `Radio continues softly in background (${Math.round(bgRadioVol * 100)}% volume) so you stay synced with "${currentTitle}"`
                    : 'Background radio is currently paused — tap below if you want the station bed playing softly behind your call'}
                </div>
              </div>

              {/* Background Radio Ducking Volume Controls (Zero Pause!) */}
              <div className="rounded-2xl bg-black/40 border border-white/10 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={togglePlay}
                    className="min-h-[36px] px-3 rounded-xl bg-amber-400/20 border border-amber-400/40 text-amber-200 font-bold flex items-center gap-1.5"
                  >
                    {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                    <span>{isPlaying ? 'Radio Streaming' : 'Play Radio Bed'}</span>
                  </button>
                  <span className="text-white/60 hidden sm:inline">Background Bed:</span>
                </div>
                <div className="flex items-center gap-1.5">
                  {[
                    { label: 'Studio 14%', val: 0.14, icon: Volume1 },
                    { label: 'Whisper 6%', val: 0.06, icon: Volume1 },
                    { label: 'Bed Off', val: 0, icon: VolumeX },
                  ].map((opt) => {
                    const Icon = opt.icon;
                    const active = Math.abs(bgRadioVol - opt.val) < 0.02;
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => {
                          setBgRadioVol(opt.val);
                          bgRadioVolRef.current = opt.val;
                          if (isPlayingRef.current) setBackgroundRadioDuck(opt.val);
                        }}
                        className={`min-h-[34px] px-2.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1 ${
                          active
                            ? 'bg-emerald-500/25 border-emerald-400/60 text-emerald-200'
                            : 'bg-white/5 border-white/10 text-white/70 hover:text-white'
                        }`}
                      >
                        <Icon className="h-3 w-3" />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {liveCallError && (
                <div className="rounded-2xl bg-rose-500/15 border border-rose-400/40 p-3 text-xs text-rose-100 flex flex-wrap items-center justify-between gap-2 text-left">
                  <div className="flex items-center gap-2 min-w-0">
                    <WifiOff className="h-4 w-4 text-rose-300 shrink-0" />
                    <span>{liveCallError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      stopLiveInterview(false);
                      void startLiveInterview();
                    }}
                    className="min-h-[36px] px-3 rounded-xl bg-amber-400 text-slate-950 font-bold flex items-center gap-1.5 shrink-0"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Reconnect Line</span>
                  </button>
                </div>
              )}
            </div>

            {/* Live Transcript Feed */}
            <div className="rounded-3xl bg-white/[0.04] border border-white/10 p-4 space-y-2.5 max-h-56 overflow-y-auto">
              <div className="text-[11px] font-bold uppercase tracking-wider text-white/55 flex items-center justify-between">
                <span>Live Studio Transcript</span>
                <span className="font-mono-num text-emerald-300">{syncedCatClockFullStr}</span>
              </div>
              {interviewLog.length === 0 ? (
                <p className="text-xs text-white/55">
                  {callPhase === 'ringing'
                    ? `Connecting you to ${activeHostsText}... speak naturally as soon as the presenter picks up.`
                    : `You're live on air with ${activeHostsText}! Speak into your mic or send an instant live shout-out below.`}
                </p>
              ) : (
                interviewLog.map((entry) => (
                  <div
                    key={entry.id}
                    className={`rounded-xl px-3 py-2 text-xs ${
                      entry.speaker === 'ai'
                        ? 'bg-amber-400/10 border border-amber-400/20 text-amber-100'
                        : 'bg-emerald-500/10 border border-emerald-400/20 text-emerald-100'
                    }`}
                  >
                    <span className="font-bold">
                      {entry.speaker === 'ai' ? `${activeChannel.hostOneName}: ` : `${guestName || 'You'}: `}
                    </span>
                    <span>{entry.text}</span>
                  </div>
                ))
              )}
            </div>

            {/* Live Instant Shout-Out & On-Air Message Controls */}
            <div className="space-y-2.5">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!liveShoutoutInput.trim()) return;
                  const txt = liveShoutoutInput.trim();
                  setLiveShoutoutInput('');
                  void dispatchLiveShoutout(txt);
                }}
                className="flex flex-wrap sm:flex-nowrap gap-2"
              >
                <input
                  type="text"
                  value={liveShoutoutInput}
                  onChange={(e) => setLiveShoutoutInput(e.target.value)}
                  placeholder={`Send instant live shout-out or message to ${activeChannel.hostOneName}...`}
                  className="flex-1 min-w-[200px] min-h-[46px] rounded-2xl bg-white/5 border border-white/15 px-3.5 text-xs text-white placeholder:text-white/45"
                />
                <button
                  type="button"
                  onClick={() =>
                    void dispatchLiveShoutout(
                      `Exact ${syncedCatClockFullStr} live time check shout-out from ${
                        guestName.trim() || 'Lusaka Caller'
                      } on ${activeChannel.name}!`
                    )
                  }
                  className="min-h-[46px] px-3.5 rounded-2xl bg-amber-400/20 border border-amber-400/45 text-amber-200 text-xs font-bold flex items-center gap-1.5 shrink-0"
                >
                  <Clock className="h-3.5 w-3.5" />
                  <span>Time Shout</span>
                </button>
                <button
                  type="submit"
                  disabled={!liveShoutoutInput.trim()}
                  className="min-h-[46px] px-4 rounded-2xl bg-gradient-to-r from-emerald-400 to-amber-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 shrink-0 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>Go Live</span>
                </button>
              </form>

              {/* Bottom Call Action Bar */}
              <div className="grid grid-cols-2 gap-3 pt-1 pb-safe">
                <button
                  type="button"
                  onClick={() => setMicMuted((m) => !m)}
                  className={`min-h-[52px] rounded-2xl border font-bold text-sm flex items-center justify-center gap-2 ${
                    micMuted
                      ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                      : 'bg-white/10 border-white/20 text-white hover:bg-white/15'
                  }`}
                >
                  {micMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4 text-emerald-300" />}
                  <span>{micMuted ? 'Unmute Mic' : 'Mute Mic'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => stopLiveInterview(true)}
                  className="min-h-[52px] rounded-2xl bg-rose-500 hover:bg-rose-400 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg shadow-rose-500/25"
                >
                  <PhoneOff className="h-4 w-4" />
                  <span>Hang Up &amp; Return</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});

RadioTab.displayName = 'RadioTab';

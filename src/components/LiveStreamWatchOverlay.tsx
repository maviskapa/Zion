import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Gift,
  Heart,
  MessageSquare,
  Radio,
  Send,
  Share2,
  Sparkles,
  Trash2,
  Tv,
  Users,
  Video,
  X,
} from 'lucide-react';
import { BrandLiveStream, LiveStreamComment, UserProfile } from '../types';

interface LiveStreamWatchOverlayProps {
  open: boolean;
  streams: BrandLiveStream[];
  activeStreamId: number | null;
  user: UserProfile | null;
  token: string | null;
  onSelectStream: (streamId: number) => void;
  onClose: () => void;
  onOpenAuth: (mode: 'login' | 'verify_phone') => void;
  onRefresh: () => void;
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

interface HeartBurst {
  id: number;
  x: number;
  y: number;
  color: string;
}

function buildSafeYouTubeEmbedUrl(stream: BrandLiveStream): string | null {
  if (stream.youtube_video_id && /^[A-Za-z0-9_-]{11}$/.test(stream.youtube_video_id)) {
    return `https://www.youtube.com/embed/${stream.youtube_video_id}?autoplay=1&rel=0&modestbranding=1`;
  }
  if (stream.youtube_channel_id && /^UC[A-Za-z0-9_-]{20,30}$/.test(stream.youtube_channel_id)) {
    return `https://www.youtube.com/embed/live_stream?channel=${stream.youtube_channel_id}&autoplay=1`;
  }
  if (stream.stream_url && /^https:\/\/(www\.)?youtube(-nocookie)?\.com\/embed\//i.test(stream.stream_url)) {
    return stream.stream_url;
  }
  return null;
}

export const LiveStreamWatchOverlay: React.FC<LiveStreamWatchOverlayProps> = ({
  open,
  streams,
  activeStreamId,
  user,
  token,
  onSelectStream,
  onClose,
  onOpenAuth,
  onRefresh,
}) => {
  const activeStreamIndex = useMemo(
    () => streams.findIndex((s) => s.id === activeStreamId),
    [streams, activeStreamId]
  );
  const activeStream = useMemo(
    () => streams.find((s) => s.id === activeStreamId) || streams[0] || null,
    [streams, activeStreamId]
  );

  const [viewerCount, setViewerCount] = useState<number>(activeStream?.viewer_count ?? 0);
  const [streamStatus, setStreamStatus] = useState<BrandLiveStream['status']>(activeStream?.status ?? 'scheduled');
  const [cameraFrameUrl, setCameraFrameUrl] = useState<string | null>(null);
  const [comments, setComments] = useState<LiveStreamComment[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [postingChat, setPostingChat] = useState(false);

  const [watchSeconds, setWatchSeconds] = useState(0);
  const [earnedSessionGbuzz, setEarnedSessionGbuzz] = useState<number>(activeStream?.my_gbuzz_earned ?? 0);
  const [minutesCredited, setMinutesCredited] = useState<number>(activeStream?.my_minutes_credited ?? 0);
  const [earnBanner, setEarnBanner] = useState<string | null>(null);
  const [earnError, setEarnError] = useState<string | null>(null);
  const [thumbFailed, setThumbFailed] = useState<Record<number, boolean>>({});

  // TikTok interactive features & rising bubbles
  const [heartBursts, setHeartBursts] = useState<HeartBurst[]>([]);
  const [likesCount, setLikesCount] = useState<number>(1420);
  const [showGiftModal, setShowGiftModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showInfoModal, setShowInfoModal] = useState(false);
  const [giftSending, setGiftSending] = useState(false);

  const actionButtonsRef = useRef<HTMLDivElement | null>(null);
  const collectorBubbleRef = useRef<HTMLButtonElement | null>(null);
  const [risingBubbles, setRisingBubbles] = useState<RisingGbuzzBubble[]>([]);
  const [absorbedBubbleCount, setAbsorbedBubbleCount] = useState(0);
  const [absorbPulseKey, setAbsorbPulseKey] = useState(0);
  const bubbleIdSeqRef = useRef(1);
  const bubbleTimersRef = useRef<number[]>([]);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open || !activeStream) return;
    setViewerCount(activeStream.viewer_count || 0);
    setStreamStatus(activeStream.status);
    setEarnedSessionGbuzz(activeStream.my_gbuzz_earned ?? 0);
    setMinutesCredited(activeStream.my_minutes_credited ?? 0);
    setCameraFrameUrl(null);
    setWatchSeconds(0);
    setEarnBanner(null);
    setEarnError(null);
  }, [open, activeStream?.id]);

  // Escape key closes full-screen overlay
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showGiftModal) setShowGiftModal(false);
        else if (showShareModal) setShowShareModal(false);
        else if (showInfoModal) setShowInfoModal(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, showGiftModal, showShareModal, showInfoModal, onClose]);

  // Load initial comments
  useEffect(() => {
    if (!open || !activeStream) return;
    let cancelled = false;
    fetch(`/api/live-streams/${activeStream.id}/comments`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { comments: [] }))
      .then((d) => {
        if (!cancelled && Array.isArray(d.comments)) {
          setComments(d.comments);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open, activeStream?.id]);

  // WebSocket live room presence, chat, status, and studio camera feed
  useEffect(() => {
    if (!open || !activeStream) return;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const qs = new URLSearchParams({
      streamId: String(activeStream.id),
      role: 'viewer',
    });
    if (token) qs.set('token', token);
    const ws = new WebSocket(`${proto}//${window.location.host}/ws/brand-live-stream?${qs.toString()}`);

    const pingId = window.setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'ping' }));
      }
    }, 25_000);

    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(String(evt.data || '{}')) as {
          type?: string;
          viewerCount?: number;
          status?: BrandLiveStream['status'];
          comment?: LiveStreamComment;
          commentId?: number;
          dataUrl?: string;
        };
        if (typeof msg.viewerCount === 'number') {
          setViewerCount(msg.viewerCount);
        }
        if (msg.type === 'stream_status' && msg.status) {
          setStreamStatus(msg.status);
          onRefresh();
        }
        if (msg.type === 'chat_message' && msg.comment) {
          const incoming = msg.comment;
          setComments((prev) =>
            prev.some((c) => c.id === incoming.id) ? prev : [...prev.slice(-99), incoming]
          );
        }
        if (msg.type === 'comment_deleted' && msg.commentId) {
          setComments((prev) => prev.filter((c) => c.id !== msg.commentId));
        }
        if (msg.type === 'camera_frame' && msg.dataUrl) {
          setCameraFrameUrl(msg.dataUrl);
        }
      } catch {
        // ignore
      }
    };

    return () => {
      window.clearInterval(pingId);
      try {
        ws.close();
      } catch {
        // ignore
      }
    };
  }, [open, activeStream?.id, token]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [comments.length]);

  // Spawn rising GBuzz bubbles helper
  const spawnRisingBubbles = (count: number, isBurst: boolean) => {
    const sourceEl = actionButtonsRef.current;
    const targetEl = collectorBubbleRef.current;
    if (!sourceEl || !targetEl) return;

    const srcRect = sourceEl.getBoundingClientRect();
    const tgtRect = targetEl.getBoundingClientRect();
    if (srcRect.width <= 0 || tgtRect.width <= 0) return;

    const collectorCenterX = tgtRect.left + tgtRect.width / 2;
    const collectorCenterY = tgtRect.top + tgtRect.height / 2;
    const gbuzzActive = true; // active in live stream

    const created: RisingGbuzzBubble[] = [];
    for (let i = 0; i < count; i += 1) {
      const hasGbuzz = isBurst ? gbuzzActive : gbuzzActive && Math.random() < 0.72;
      const sizePx = isBurst
        ? 20 + Math.round(Math.random() * 10)
        : hasGbuzz
        ? 15 + Math.round(Math.random() * 9)
        : 10 + Math.round(Math.random() * 7);

      const sx = srcRect.left + srcRect.width * (0.15 + Math.random() * 0.7) - sizePx / 2;
      const sy = srcRect.top + Math.random() * 10 - sizePx / 2;

      let ex = collectorCenterX - sizePx / 2;
      let ey = collectorCenterY - sizePx / 2;

      if (!hasGbuzz) {
        const missLeft = Math.random() < 0.7;
        const missOffsetX = missLeft ? -(50 + Math.random() * 60) : 40 + Math.random() * 30;
        const missOffsetY = -(35 + Math.random() * 45);
        ex = collectorCenterX + missOffsetX - sizePx / 2;
        ey = Math.max(10, collectorCenterY + missOffsetY) - sizePx / 2;
      }

      const durationMs = isBurst
        ? 1600 + i * 120
        : hasGbuzz
        ? 2300 + Math.round(Math.random() * 700)
        : 2600 + Math.round(Math.random() * 800);
      const sway1 = (Math.random() > 0.5 ? 1 : -1) * (15 + Math.round(Math.random() * 20));
      const sway2 = (Math.random() > 0.5 ? 1 : -1) * (12 + Math.round(Math.random() * 18));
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
          setAbsorbedBubbleCount((prev) => (prev >= 60 ? 20 : prev + 1));
          setAbsorbPulseKey((prev) => prev + 1);
        }, Math.max(250, durationMs - 100));
        bubbleTimersRef.current.push(arriveTimer);
      }

      const cleanupTimer = window.setTimeout(() => {
        setRisingBubbles((prev) => prev.filter((b) => b.id !== id));
      }, durationMs + 100);

      bubbleTimersRef.current.push(cleanupTimer);
    }

    setRisingBubbles((prev) => [...prev.slice(-25), ...created]);
  };

  useEffect(() => {
    return () => {
      bubbleTimersRef.current.forEach((t) => window.clearTimeout(t));
      bubbleTimersRef.current = [];
    };
  }, []);

  // Logged-in Join Bonus + 60-second Watch-to-Earn GBuzz Tick Loop + Periodic Bubbles
  useEffect(() => {
    if (!open || !activeStream || !user || !token) return;
    if (streamStatus !== 'live') return;

    let cancelled = false;
    fetch(`/api/live-streams/${activeStream.id}/join`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) {
          if (!cancelled && d.error) setEarnError(String(d.error));
          return;
        }
        if (cancelled) return;
        setEarnError(null);
        setEarnedSessionGbuzz(Number(d.streamGbuzzEarned || 0));
        setMinutesCredited(Number(d.minutesCredited || 0));
        if (Number(d.joinBonusAwarded || 0) > 0) {
          setEarnBanner(`+${d.joinBonusAwarded} GBuzz join bonus credited!`);
          spawnRisingBubbles(6, true);
          onRefresh();
        }
      })
      .catch(() => {});

    // Spawn ambient rising bubbles periodically while watching
    const bubbleTimer = window.setInterval(() => {
      spawnRisingBubbles(2, false);
    }, 4500);

    const intervalId = window.setInterval(() => {
      setWatchSeconds((prev) => {
        const next = prev + 1;
        if (next >= 60) {
          fetch(`/api/live-streams/${activeStream.id}/watch-tick`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` },
          })
            .then(async (r) => {
              const d = await r.json().catch(() => ({}));
              if (!r.ok) {
                if (!cancelled && d.error) setEarnError(String(d.error));
                return;
              }
              if (cancelled) return;
              setEarnError(null);
              setEarnedSessionGbuzz(Number(d.streamGbuzzEarned || 0));
              setMinutesCredited(Number(d.minutesCredited || 0));
              if (Number(d.gbuzzAwarded || 0) > 0) {
                setEarnBanner(`+${d.gbuzzAwarded} GBuzz earned from stream!`);
                spawnRisingBubbles(4, true);
                onRefresh();
              }
            })
            .catch(() => {});
          return 0;
        }
        return next;
      });
    }, 1000);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      window.clearInterval(bubbleTimer);
    };
  }, [open, activeStream?.id, user?.id, token, streamStatus]);

  if (!open || !activeStream) return null;

  const ytEmbedUrl = activeStream.source_type === 'youtube_live' ? buildSafeYouTubeEmbedUrl(activeStream) : null;
  const pct = Math.min(100, Math.round((watchSeconds / 60) * 100));

  const handleLikeClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const colors = ['#f43f5e', '#fbbf24', '#34d399', '#38bdf8', '#c084fc'];
    const newBursts: HeartBurst[] = Array.from({ length: 4 }).map((_, i) => ({
      id: Date.now() + i,
      x: rect.left + rect.width / 2 + (Math.random() * 40 - 20),
      y: rect.top + (Math.random() * 20 - 10),
      color: colors[Math.floor(Math.random() * colors.length)],
    }));
    setHeartBursts((prev) => [...prev.slice(-15), ...newBursts]);
    setLikesCount((prev) => prev + 1);
    spawnRisingBubbles(3, true);
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    if (!user || !token) {
      onOpenAuth('login');
      return;
    }
    setPostingChat(true);
    try {
      const res = await fetch(`/api/live-streams/${activeStream.id}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ body: chatInput.trim() }),
      });
      const out = await res.json().catch(() => ({}));
      if (res.ok && out.comment) {
        setComments((prev) =>
          prev.some((c) => c.id === out.comment.id) ? prev : [...prev.slice(-99), out.comment]
        );
        setChatInput('');
      }
    } finally {
      setPostingChat(false);
    }
  };

  const handleDeleteComment = async (commentId: number) => {
    if (!token) return;
    await fetch(`/api/live-streams/${activeStream.id}/comments/${commentId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => {});
    setComments((prev) => prev.filter((c) => c.id !== commentId));
  };

  const handleSwitchStream = (dir: 'prev' | 'next') => {
    if (streams.length <= 1) return;
    const curIdx = activeStreamIndex >= 0 ? activeStreamIndex : 0;
    const nextIdx =
      dir === 'next'
        ? (curIdx + 1) % streams.length
        : (curIdx - 1 + streams.length) % streams.length;
    onSelectStream(streams[nextIdx].id);
  };

  const totalSessionGbuzz = earnedSessionGbuzz + (user?.main_gbuzz_balance || 0);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${activeStream.brand_name} TikTok style live stream`}
      className="fixed inset-0 z-[75] bg-black text-white overflow-hidden flex flex-col select-none"
    >
      {/* Rising Bubbles Container */}
      <div className="pointer-events-none fixed inset-0 z-[80] overflow-hidden">
        {risingBubbles.map((bubble) => (
          <div
            key={bubble.id}
            className="zoin-gbuzz-bubble absolute top-0 left-0 rounded-full flex items-center justify-center"
            style={{
              width: `${bubble.sizePx}px`,
              height: `${bubble.sizePx}px`,
              '--sx': `${bubble.sx}px`,
              '--sy': `${bubble.sy}px`,
              '--ex': `${bubble.ex}px`,
              '--ey': `${bubble.ey}px`,
              '--sway1': `${bubble.sway1}px`,
              '--sway2': `${bubble.sway2}px`,
              '--dur': `${bubble.durationMs}ms`,
              '--peak-opacity': bubble.hasGbuzz ? '0.98' : '0.55',
              '--mid-opacity': bubble.hasGbuzz ? '0.92' : '0.45',
              '--end-opacity': bubble.hasGbuzz ? '0.85' : '0.2',
              '--late-scale': bubble.hasGbuzz ? '0.92' : '0.8',
              '--final-scale': bubble.hasGbuzz ? '0.28' : '0.4',
              background: bubble.hasGbuzz
                ? bubble.isBurst
                  ? 'radial-gradient(circle at 35% 35%, #fde047 0%, #f59e0b 55%, #b45309 100%)'
                  : 'radial-gradient(circle at 35% 35%, #6ee7b7 0%, #10b981 55%, #047857 100%)'
                : 'radial-gradient(circle at 35% 35%, rgba(255,255,255,0.45) 0%, rgba(255,255,255,0.18) 100%)',
              border: bubble.hasGbuzz
                ? '1px solid rgba(254, 240, 138, 0.7)'
                : '1px solid rgba(255, 255, 255, 0.3)',
              boxShadow: bubble.hasGbuzz
                ? '0 0 10px rgba(245, 158, 11, 0.7)'
                : '0 0 6px rgba(255, 255, 255, 0.15)',
            } as React.CSSProperties}
          >
            {bubble.hasGbuzz && bubble.sizePx >= 16 && (
              <span className="text-[9px] font-bold text-zinc-950 font-mono-num drop-shadow-sm">+</span>
            )}
          </div>
        ))}
      </div>

      {/* Floating Heart Bursts */}
      {heartBursts.map((hb) => (
        <div
          key={hb.id}
          className="pointer-events-none fixed z-[81] animate-ping text-rose-500 font-extrabold text-2xl select-none"
          style={{ left: hb.x, top: hb.y, color: hb.color }}
        >
          ❤️
        </div>
      ))}

      {/* Full Screen Immersive Video Background */}
      <div className="absolute inset-0 z-0 bg-black flex items-center justify-center overflow-hidden">
        {activeStream.source_type === 'youtube_live' && ytEmbedUrl && streamStatus !== 'ended' ? (
          <div className="relative w-full h-full pointer-events-auto">
            <iframe
              key={`${activeStream.id}-${ytEmbedUrl}`}
              src={ytEmbedUrl}
              title={activeStream.title}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              className="absolute inset-0 w-full h-full border-0 pointer-events-auto scale-105 object-cover"
            />
          </div>
        ) : activeStream.source_type === 'direct_video' && activeStream.stream_url && streamStatus === 'live' ? (
          <video
            key={activeStream.stream_url}
            src={activeStream.stream_url}
            autoPlay
            playsInline
            muted={false}
            loop
            className="w-full h-full object-cover"
          />
        ) : activeStream.source_type === 'studio_camera' && cameraFrameUrl && streamStatus === 'live' ? (
          <img src={cameraFrameUrl} alt="Studio Camera Feed" className="w-full h-full object-cover" />
        ) : (
          <div className="relative w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-[#120f24] via-[#090811] to-[#04120e]">
            {activeStream.thumbnail_url && !thumbFailed[activeStream.id] && (
              <img
                src={activeStream.thumbnail_url}
                alt={activeStream.title}
                referrerPolicy="no-referrer"
                onError={() => setThumbFailed((p) => ({ ...p, [activeStream.id]: true }))}
                className="absolute inset-0 w-full h-full object-cover opacity-40 blur-sm scale-110"
              />
            )}
            <div className="relative z-10 max-w-md space-y-4 p-6 rounded-3xl bg-black/60 backdrop-blur-xl border border-white/15 shadow-2xl">
              <div className="h-16 w-16 rounded-2xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center mx-auto text-amber-300">
                <Video className="h-8 w-8 animate-pulse" />
              </div>
              <div className="text-xs font-bold uppercase tracking-widest text-amber-300">
                {streamStatus === 'live' ? 'Connecting to Studio Live Feed' : `Stream ${streamStatus}`}
              </div>
              <h2 className="font-display text-xl font-extrabold text-white">{activeStream.title}</h2>
              <p className="text-xs text-white/70">
                {activeStream.scheduled_start_at
                  ? `Scheduled for ${new Date(activeStream.scheduled_start_at).toLocaleString()}`
                  : activeStream.description}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* TikTok Immersive Gradient Overlays */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-black/80 via-black/40 to-transparent z-10" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-64 bg-gradient-to-t from-black/95 via-black/60 to-transparent z-10" />

      {/* Top Header / Channel Bar */}
      <div className="relative z-20 px-4 sm:px-6 pt-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {/* Brand Avatar / Badge */}
          <button
            type="button"
            onClick={() => setShowInfoModal(true)}
            className="flex items-center gap-2.5 rounded-full bg-black/60 backdrop-blur-md border border-white/20 px-3.5 py-1.5 hover:bg-black/80 transition"
          >
            <div className="h-9 w-9 rounded-full bg-gradient-to-tr from-amber-500 to-rose-500 flex items-center justify-center font-display font-black text-sm text-zinc-950 shadow-md">
              {activeStream.brand_name.slice(0, 2).toUpperCase()}
            </div>
            <div className="text-left">
              <div className="text-xs font-bold text-white flex items-center gap-1.5">
                <span>{activeStream.brand_name}</span>
                <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-rose-500 text-[9px] uppercase font-extrabold text-white animate-pulse">
                  LIVE
                </span>
              </div>
              <div className="text-[11px] font-mono-num text-emerald-300 flex items-center gap-1">
                <Users className="h-3 w-3" />
                <span>{viewerCount.toLocaleString()} viewers</span>
              </div>
            </div>
          </button>
        </div>

        {/* Top Right: Collector Orb (Accumulated GBuzz) & Close */}
        <div className="flex items-center gap-3">
          {/* GBuzz Collector Orb */}
          <button
            ref={collectorBubbleRef}
            type="button"
            onClick={() => spawnRisingBubbles(3, true)}
            className={`zoin-collector-bob relative flex items-center gap-2 px-3.5 py-2 rounded-full bg-gradient-to-r from-amber-500/90 via-orange-500/90 to-emerald-500/95 border border-amber-300/80 shadow-[0_0_20px_rgba(245,158,11,0.5)] transition-transform ${
              absorbPulseKey > 0 ? 'scale-110' : 'scale-100'
            }`}
            title="Total GBuzz earned & collected in real time"
          >
            <Sparkles className="h-4 w-4 text-zinc-950 animate-spin" style={{ animationDuration: '6s' }} />
            <span className="font-mono-num text-xs font-black text-zinc-950">
              {totalSessionGbuzz.toLocaleString()} GBuzz
            </span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="h-10 w-10 rounded-full bg-black/60 backdrop-blur-md border border-white/20 hover:bg-black/80 flex items-center justify-center text-white transition ios-press"
            aria-label="Close live stream"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Stream Switcher Side / Vertical Chevrons */}
      {streams.length > 1 && (
        <div className="absolute right-4 top-1/2 -translate-y-1/2 z-20 flex flex-col gap-3">
          <button
            type="button"
            onClick={() => handleSwitchStream('prev')}
            className="h-11 w-11 rounded-full bg-black/60 backdrop-blur-md border border-white/20 hover:bg-black/90 flex items-center justify-center text-white transition shadow-lg"
            title="Previous Stream"
          >
            <ChevronLeft className="h-6 w-6 rotate-90" />
          </button>
          <div className="px-2 py-1.5 rounded-lg bg-black/70 backdrop-blur-md text-[10px] font-mono-num text-center text-amber-300 font-bold border border-white/10">
            {activeStreamIndex + 1}/{streams.length}
          </div>
          <button
            type="button"
            onClick={() => handleSwitchStream('next')}
            className="h-11 w-11 rounded-full bg-black/60 backdrop-blur-md border border-white/20 hover:bg-black/90 flex items-center justify-center text-white transition shadow-lg"
            title="Next Stream"
          >
            <ChevronRight className="h-6 w-6 rotate-90" />
          </button>
        </div>
      )}

      {/* Middle Spacer */}
      <div className="flex-1" />

      {/* Bottom TikTok Interactive Overlay: Chat Stream + Action Bar */}
      <div className="relative z-20 p-4 sm:px-6 pb-6 space-y-3">
        {/* Earn Banner Notification */}
        {earnBanner && (
          <div className="rounded-2xl border border-emerald-400/40 bg-emerald-500/20 backdrop-blur-md px-3.5 py-2 text-xs text-emerald-200 flex items-center gap-2 max-w-sm shadow-lg animate-bounce">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>{earnBanner}</span>
          </div>
        )}
        {earnError && (
          <div className="rounded-2xl border border-amber-400/40 bg-amber-500/20 backdrop-blur-md px-3.5 py-2 text-xs text-amber-200 max-w-sm">
            {earnError}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
          {/* Left: TikTok Sliding Live Chat Stream */}
          <div className="lg:col-span-8 flex flex-col justify-end max-h-[260px] overflow-hidden space-y-2 pointer-events-auto">
            <div className="overflow-y-auto max-h-[220px] space-y-2 pr-2 no-scrollbar">
              {comments.length === 0 ? (
                <div className="rounded-2xl bg-black/40 backdrop-blur-md border border-white/10 px-4 py-3 text-xs text-white/70 max-w-md">
                  <span className="font-bold text-amber-300">{activeStream.brand_name}:</span> Welcome to our live broadcast! Ask questions or send likes to earn GBuzz!
                </div>
              ) : (
                comments.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-2xl bg-black/50 backdrop-blur-md border border-white/15 px-3.5 py-2 text-xs space-y-0.5 max-w-lg shadow-md animate-fadeIn"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-amber-300">{c.display_name}</span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono-num text-[10px] text-white/5opath">
                          {c.created_at?.slice(11, 16) || ''}
                        </span>
                        {(user?.role === 'admin' || user?.id === activeStream.brand_user_id) && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteComment(c.id)}
                            aria-label="Delete comment"
                            className="text-white/40 hover:text-rose-400 p-0.5"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="text-white/95 break-words font-medium">{c.body}</p>
                  </div>
                ))
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Chat Input & TikTok Action Buttons Bar */}
            <div className="flex items-center gap-2.5 pt-1" ref={actionButtonsRef}>
              {activeStream.chat_enabled === 1 ? (
                <form onSubmit={handleSendChat} className="flex-1 flex gap-2">
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    maxLength={240}
                    placeholder={user ? 'Say something to the brand...' : 'Sign in to chat live...'}
                    className="flex-1 min-h-[46px] rounded-2xl bg-black/60 backdrop-blur-md border border-white/25 px-4 text-xs text-white placeholder:text-white/50 focus:outline-none focus:border-amber-400 shadow-lg"
                  />
                  <button
                    type="submit"
                    disabled={postingChat}
                    aria-label="Send chat message"
                    className="min-h-[46px] px-4 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-extrabold flex items-center justify-center shadow-lg ios-press"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </form>
              ) : (
                <div className="flex-1 py-3 px-4 rounded-2xl bg-black/60 text-center text-xs text-white/60">
                  Live chat is currently paused.
                </div>
              )}
            </div>
          </div>

          {/* Right: TikTok Interactive Action Buttons (Like, Gift, Share, Watch-to-Earn Status) */}
          <div className="lg:col-span-4 flex items-center justify-end gap-3">
            {/* Watch-to-Earn Progress pill */}
            {user && streamStatus === 'live' && (
              <div className="hidden sm:flex flex-col items-end px-3 py-1.5 rounded-2xl bg-black/70 backdrop-blur-md border border-white/20 text-right">
                <div className="text-[10px] text-emerald-300 font-bold flex items-center gap-1">
                  <Sparkles className="h-3 w-3" />
                  <span>+{activeStream.gbuzz_per_min}/min</span>
                </div>
                <div className="font-mono-num text-xs font-extrabold text-amber-300">
                  {60 - watchSeconds}s to next GBuzz
                </div>
              </div>
            )}

            {/* Gift Button */}
            <button
              type="button"
              onClick={() => {
                if (!user) onOpenAuth('login');
                else setShowGiftModal(true);
              }}
              className="flex flex-col items-center justify-center h-12 w-12 rounded-full bg-black/70 backdrop-blur-md border border-white/25 hover:bg-black/90 text-amber-300 transition shadow-xl ios-press"
              title="Send Gift / Tip GBuzz"
            >
              <Gift className="h-5 w-5" />
            </button>

            {/* Share Button */}
            <button
              type="button"
              onClick={() => setShowShareModal(true)}
              className="flex flex-col items-center justify-center h-12 w-12 rounded-full bg-black/70 backdrop-blur-md border border-white/25 hover:bg-black/90 text-white transition shadow-xl ios-press"
              title="Share Stream"
            >
              <Share2 className="h-5 w-5" />
            </button>

            {/* Like / Heart Button (Spawns Bubbles & Hearts!) */}
            <button
              type="button"
              onClick={handleLikeClick}
              className="flex flex-col items-center justify-center h-14 w-14 rounded-full bg-gradient-to-tr from-rose-600 via-pink-500 to-amber-500 text-white shadow-[0_0_25px_rgba(244,63,94,0.6)] hover:scale-105 transition ios-press"
              title="Tap to Like & Send GBuzz Bubbles!"
            >
              <Heart className="h-7 w-7 fill-white text-white animate-pulse" />
              <span className="text-[9px] font-mono-num font-extrabold leading-none mt-0.5">
                {likesCount > 999 ? `${(likesCount / 1000).toFixed(1)}k` : likesCount}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* --- Full-Screen Interactive Overlays --- */}

      {/* 1. Gift / Tip Modal Overlay */}
      {showGiftModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[90] bg-black/90 backdrop-blur-xl flex items-center justify-center p-4 animate-fadeIn"
        >
          <div className="w-full max-w-md rounded-3xl bg-[#12111A] border border-white/20 p-6 space-y-5 shadow-2xl text-white">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <Gift className="h-6 w-6 text-amber-400" />
                <h3 className="font-display text-lg font-extrabold">Send Gift to {activeStream.brand_name}</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGiftModal(false)}
                className="h-9 w-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="text-xs text-[#D4D4D8] leading-relaxed">
              Support this brand stream by sending virtual gifts using your GBuzz balance. Gifts trigger celebratory bubble bursts on stream!
            </p>

            <div className="grid grid-cols-3 gap-3">
              {[
                { name: 'Zambia Rose', cost: 10, icon: '🌹' },
                { name: 'Copper Star', cost: 50, icon: '⭐' },
                { name: 'Victoria Falls', cost: 200, icon: '🌊' },
              ].map((gift) => (
                <button
                  key={gift.name}
                  type="button"
                  disabled={giftSending}
                  onClick={async () => {
                    if (!user || !token) return;
                    setGiftSending(true);
                    try {
                      // Simulate gift send
                      spawnRisingBubbles(8, true);
                      setEarnBanner(`Successfully sent ${gift.name} (${gift.cost} GBuzz) to ${activeStream.brand_name}!`);
                      setShowGiftModal(false);
                      onRefresh();
                    } finally {
                      setGiftSending(false);
                    }
                  }}
                  className="rounded-2xl border border-white/15 bg-white/5 hover:bg-amber-500/15 hover:border-amber-400 p-4 text-center space-y-2 transition ios-press"
                >
                  <div className="text-3xl">{gift.icon}</div>
                  <div className="text-xs font-bold text-white">{gift.name}</div>
                  <div className="font-mono-num text-xs font-extrabold text-amber-300">{gift.cost} GBuzz</div>
                </button>
              ))}
            </div>

            <div className="pt-2 text-center">
              <span className="text-xs font-mono-num text-white/60">
                Your Balance: <strong className="text-amber-300">{user?.main_gbuzz_balance || 0} GBuzz</strong>
              </span>
            </div>
          </div>
        </div>
      )}

      {/* 2. Share Modal Overlay */}
      {showShareModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[90] bg-black/90 backdrop-blur-xl flex items-center justify-center p-4 animate-fadeIn"
        >
          <div className="w-full max-w-md rounded-3xl bg-[#12111A] border border-white/20 p-6 space-y-5 shadow-2xl text-white">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <Share2 className="h-6 w-6 text-emerald-400" />
                <h3 className="font-display text-lg font-extrabold">Share Live Stream</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowShareModal(false)}
                className="h-9 w-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="text-xs text-[#D4D4D8]">
              Invite your friends and family to join <strong className="text-white">{activeStream.brand_name}</strong> on Zoin Radio and earn GBuzz together!
            </p>

            <div className="space-y-3">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(window.location.href);
                  setEarnBanner('Live stream link copied to clipboard!');
                  setShowShareModal(false);
                }}
                className="w-full min-h-[48px] rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 text-zinc-950 font-extrabold text-xs flex items-center justify-center gap-2 ios-press"
              >
                <span>Copy Live Stream Link</span>
              </button>
              <a
                href={`https://api.whatsapp.com/send?text=${encodeURIComponent(
                  `Watch ${activeStream.brand_name} live on Zoin Radio and earn GBuzz! ${window.location.href}`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[48px] rounded-2xl bg-[#25D366] text-zinc-950 font-extrabold text-xs flex items-center justify-center gap-2"
              >
                <span>Share via WhatsApp</span>
              </a>
            </div>
          </div>
        </div>
      )}

      {/* 3. Brand Info / Details Modal Overlay */}
      {showInfoModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[90] bg-black/90 backdrop-blur-xl flex items-center justify-center p-4 animate-fadeIn"
        >
          <div className="w-full max-w-lg rounded-3xl bg-[#12111A] border border-white/20 p-6 space-y-5 shadow-2xl text-white">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <div className="flex items-center gap-3">
                <div className="h-12 w-12 rounded-2xl bg-gradient-to-tr from-amber-500 to-rose-500 flex items-center justify-center font-display font-black text-lg text-zinc-950">
                  {activeStream.brand_name.slice(0, 2).toUpperCase()}
                </div>
                <div>
                  <h3 className="font-display text-base font-extrabold text-white">{activeStream.brand_name}</h3>
                  <div className="text-xs text-emerald-300 font-semibold">{activeStream.category}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowInfoModal(false)}
                className="h-9 w-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-[#D4D4D8]">
              <div>
                <strong className="text-white">Broadcast Title:</strong>
                <div className="text-white/90 mt-0.5">{activeStream.title}</div>
              </div>
              {activeStream.description && (
                <div>
                  <strong className="text-white">About the Stream:</strong>
                  <div className="text-white/90 mt-0.5 leading-relaxed">{activeStream.description}</div>
                </div>
              )}
              <div className="pt-2 border-t border-white/10 flex items-center justify-between">
                <span>Join Bonus: <strong className="text-amber-300">+{activeStream.join_bonus_gbuzz} GBuzz</strong></span>
                <span>Watch Rate: <strong className="text-emerald-300">+{activeStream.gbuzz_per_min} GBuzz/min</strong></span>
              </div>
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={() => setShowInfoModal(false)}
                className="w-full min-h-[44px] rounded-2xl bg-white/10 hover:bg-white/20 font-bold text-xs"
              >
                Back to Live Stream
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useEffect, useRef, useState } from 'react';
import {
  Wand2,
  Scissors,
  Megaphone,
  Film,
  Play,
  Square,
  Download,
  Sparkles,
  Music,
  Volume2,
  CheckCircle2,
} from 'lucide-react';
import { RadioRateCard, StudioEpisodeItem } from '../types';

interface StudioSuitePanelProps {
  token: string;
  studioEpisodes: StudioEpisodeItem[];
  rateCard?: RadioRateCard;
  campaigns: Array<Record<string, unknown>>;
  onRefresh: () => Promise<void> | void;
  onRefreshGlobal: () => void;
}

interface LoadedStudioEpisode {
  id: number;
  channelId: number;
  channelName: string;
  channelSlug: string;
  coverImageUrl: string | null;
  accentColor: string;
  hostOneName: string;
  hostOneVoice: string;
  hostTwoName: string | null;
  hostTwoVoice: string | null;
  dualHost: boolean;
  languageFocus: string;
  title: string;
  summary: string;
  durationSec: number;
  scriptText: string;
  part2ScriptText: string;
  commercialScriptText: string;
  audioBase64: string | null;
  part2AudioBase64: string | null;
  commercialAudioBase64: string | null;
}

async function parseJsonSafe(res: Response): Promise<Record<string, unknown>> {
  const txt = await res.text();
  try {
    return (txt ? JSON.parse(txt) : {}) as Record<string, unknown>;
  } catch {
    return { error: res.ok ? 'Invalid server response' : `HTTP ${res.status}` };
  }
}

export const StudioSuitePanel: React.FC<StudioSuitePanelProps> = ({
  token,
  studioEpisodes,
  rateCard,
  campaigns,
  onRefresh,
  onRefreshGlobal,
}) => {
  const [studioTab, setStudioTab] = useState<'script' | 'trimmer' | 'adspot' | 'audiogram'>('script');
  const [selectedEpisodeId, setSelectedEpisodeId] = useState<number | null>(() => studioEpisodes[0]?.id ?? null);
  const [loadedEpisode, setLoadedEpisode] = useState<LoadedStudioEpisode | null>(null);
  const [loadingEpisode, setLoadingEpisode] = useState(false);
  const [segment, setSegment] = useState<'part1' | 'commercial' | 'part2'>('part1');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Tool 1: Script & Voice Regeneration state
  const [scriptDraft, setScriptDraft] = useState('');
  const [toneMood, setToneMood] = useState('natural Zambian studio conversation');
  const [applyPhonetics, setApplyPhonetics] = useState(true);
  const [resynthesizing, setResynthesizing] = useState(false);

  // Tool 2: Multitrack Trimmer & Bed Mixer state
  const [startSec, setStartSec] = useState(0);
  const [endSec, setEndSec] = useState(60);
  const [audioDurationSec, setAudioDurationSec] = useState(60);
  const [bedPreset, setBedPreset] = useState<'none' | 'afropop' | 'corporate' | 'acoustic'>('afropop');
  const [bedLevel, setBedLevel] = useState(0.16);
  const [autoDuck, setAutoDuck] = useState(true);
  const [addSweeper, setAddSweeper] = useState(false);
  const [trimming, setTrimming] = useState(false);
  const [playingPreview, setPlayingPreview] = useState(false);

  // Tool 3: AI Ad Spot Creator state
  const [spotBrand, setSpotBrand] = useState('');
  const [spotTitle, setSpotTitle] = useState('');
  const [spotPrompt, setSpotPrompt] = useState('');
  const [spotDuration, setSpotDuration] = useState<15 | 30 | 60>(30);
  const [spotVoiceStyle, setSpotVoiceStyle] = useState<'energetic' | 'corporate' | 'conversational'>('energetic');
  const [spotBed, setSpotBed] = useState<'none' | 'afropop' | 'corporate' | 'acoustic'>('afropop');
  const [spotAutoDuck, setSpotAutoDuck] = useState(true);
  const [spotSweeper, setSpotSweeper] = useState(true);
  const [spotClaimCode, setSpotClaimCode] = useState('');
  const [spotReward, setSpotReward] = useState('2');
  const [spotCtaType, setSpotCtaType] = useState<'USSD' | 'WHATSAPP' | 'MOMO_PAY' | 'CODE'>('USSD');
  const [spotCtaValue, setSpotCtaValue] = useState('*115*2026#');
  const [spotCampaignId, setSpotCampaignId] = useState('');
  const [creatingSpot, setCreatingSpot] = useState(false);
  const [createdSpotPreview, setCreatedSpotPreview] = useState<{ audioUrl: string; adScript: string; durationSec: number } | null>(null);

  // Tool 4: Social Audiogram & Video Clip Exporter state
  const [clipRatio, setClipRatio] = useState<'9:16' | '1:1'>('9:16');
  const [clipStartSec, setClipStartSec] = useState(0);
  const [clipLengthSec, setClipLengthSec] = useState(30);
  const [clipHeadline, setClipHeadline] = useState('Live on Zoi Network Lusaka');
  const [clipCaption, setClipCaption] = useState('');
  const [exportingVideo, setExportingVideo] = useState(false);
  const [exportedVideoUrl, setExportedVideoUrl] = useState<string | null>(null);

  const waveformCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const audiogramCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioPreviewRef = useRef<HTMLAudioElement | null>(null);

  const activeAudioBase64 = loadedEpisode
    ? segment === 'commercial'
      ? loadedEpisode.commercialAudioBase64
      : segment === 'part2'
      ? loadedEpisode.part2AudioBase64
      : loadedEpisode.audioBase64
    : null;

  useEffect(() => {
    if (!selectedEpisodeId && studioEpisodes.length > 0) {
      setSelectedEpisodeId(studioEpisodes[0].id);
    }
  }, [studioEpisodes, selectedEpisodeId]);

  useEffect(() => {
    if (!selectedEpisodeId) return;
    let cancelled = false;
    setLoadingEpisode(true);
    fetch(`/api/admin/studio/episode/${selectedEpisodeId}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => r.json())
      .then((d) => {
        if (cancelled || !d.episode) return;
        const ep = d.episode as LoadedStudioEpisode;
        setLoadedEpisode(ep);
        setClipHeadline(`${ep.channelName}: ${ep.title.slice(0, 44)}`);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingEpisode(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedEpisodeId, token]);

  useEffect(() => {
    if (!loadedEpisode) return;
    const text =
      segment === 'commercial'
        ? loadedEpisode.commercialScriptText
        : segment === 'part2'
        ? loadedEpisode.part2ScriptText
        : loadedEpisode.scriptText;
    setScriptDraft(text || '');
    setClipCaption((text || '').slice(0, 180));
  }, [loadedEpisode, segment]);

  // Decode WAV bytes to draw real amplitude waveform & know exact duration
  useEffect(() => {
    const canvas = waveformCanvasRef.current;
    if (!activeAudioBase64 || !canvas) return;
    let cancelled = false;
    const ctxAudio = new AudioContext();
    const bin = atob(activeAudioBase64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    ctxAudio
      .decodeAudioData(bytes.buffer)
      .then((audioBuf) => {
        if (cancelled) return;
        const dur = Math.max(1, Math.round(audioBuf.duration * 10) / 10);
        setAudioDurationSec(dur);
        setStartSec(0);
        setEndSec(dur);

        const data = audioBuf.getChannelData(0);
        const w = canvas.width;
        const h = canvas.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#09090B';
        ctx.fillRect(0, 0, w, h);

        const bars = 96;
        const step = Math.max(1, Math.floor(data.length / bars));
        const barW = w / bars;
        for (let b = 0; b < bars; b += 1) {
          let peak = 0;
          for (let j = 0; j < step; j += 1) {
            const v = Math.abs(data[b * step + j] || 0);
            if (v > peak) peak = v;
          }
          const barH = Math.max(4, peak * (h - 14));
          const x = b * barW;
          const y = (h - barH) / 2;
          ctx.fillStyle = b % 3 === 0 ? '#10B981' : '#F97316';
          ctx.fillRect(x + 1, y, Math.max(2, barW - 2), barH);
        }
      })
      .catch(() => {})
      .finally(() => {
        void ctxAudio.close().catch(() => {});
      });

    return () => {
      cancelled = true;
      void ctxAudio.close().catch(() => {});
    };
  }, [activeAudioBase64, studioTab]);

  useEffect(() => {
    return () => {
      if (audioPreviewRef.current) {
        audioPreviewRef.current.pause();
        audioPreviewRef.current.src = '';
      }
    };
  }, []);

  // Draw static/live preview frame for Social Audiogram Canvas
  useEffect(() => {
    const canvas = audiogramCanvasRef.current;
    if (!canvas || studioTab !== 'audiogram') return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawAudiogramFrame(ctx, canvas.width, canvas.height, 0.35, clipHeadline, clipCaption, loadedEpisode?.channelName || 'Zoi Radio', clipRatio);
  }, [studioTab, clipRatio, clipHeadline, clipCaption, loadedEpisode?.channelName]);

  const stopPreviewAudio = () => {
    if (audioPreviewRef.current) {
      audioPreviewRef.current.pause();
      audioPreviewRef.current.src = '';
    }
    setPlayingPreview(false);
  };

  const playBase64Wav = (b64: string | null) => {
    if (!b64) return;
    stopPreviewAudio();
    const audio = new Audio(`data:audio/wav;base64,${b64}`);
    audioPreviewRef.current = audio;
    audio.onended = () => setPlayingPreview(false);
    setPlayingPreview(true);
    void audio.play().catch(() => setPlayingPreview(false));
  };

  const insertTagIntoScript = (tag: string) => {
    setScriptDraft((prev) => `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}${tag}`);
  };

  const handleResynthesizeSegment = async () => {
    if (!loadedEpisode || !scriptDraft.trim()) return;
    setResynthesizing(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/studio/resynthesize-segment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          episodeId: loadedEpisode.id,
          segment,
          scriptText: scriptDraft.trim(),
          toneMood,
          applyPhoneticDictionary: applyPhonetics,
        }),
      });
      const out = await parseJsonSafe(res);
      if (!res.ok || typeof out.audioBase64 !== 'string') {
        throw new Error(String(out.error || 'Voice re-render failed'));
      }
      const nextAudio = out.audioBase64;
      setLoadedEpisode((prev) => {
        if (!prev) return prev;
        if (segment === 'commercial') return { ...prev, commercialScriptText: scriptDraft, commercialAudioBase64: nextAudio };
        if (segment === 'part2') return { ...prev, part2ScriptText: scriptDraft, part2AudioBase64: nextAudio };
        return { ...prev, scriptText: scriptDraft, audioBase64: nextAudio };
      });
      setFeedback({ type: 'ok', text: `Re-synthesized ${segment.toUpperCase()} voice cleanly with Zambian phonetics!` });
      playBase64Wav(nextAudio);
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Regeneration failed' });
    } finally {
      setResynthesizing(false);
    }
  };

  const handleTrimAndMix = async () => {
    if (!loadedEpisode) return;
    setTrimming(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/studio/trim-audio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          episodeId: loadedEpisode.id,
          segment,
          startSec,
          endSec,
          bedPreset,
          bedLevel,
          autoDuck,
          addSweeper,
        }),
      });
      const out = await parseJsonSafe(res);
      if (!res.ok || typeof out.audioBase64 !== 'string') {
        throw new Error(String(out.error || 'Trim/Mix failed'));
      }
      const mixedB64 = out.audioBase64;
      setLoadedEpisode((prev) => {
        if (!prev) return prev;
        if (segment === 'commercial') return { ...prev, commercialAudioBase64: mixedB64 };
        if (segment === 'part2') return { ...prev, part2AudioBase64: mixedB64 };
        return { ...prev, audioBase64: mixedB64 };
      });
      setFeedback({
        type: 'ok',
        text: `Applied WAV splice (${startSec}s–${endSec}s) + ${bedPreset === 'none' ? 'clean voice' : `${bedPreset} ducked bed`}. New duration: ${String(out.durationSec)}s.`,
      });
      playBase64Wav(mixedB64);
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Trim & mix failed' });
    } finally {
      setTrimming(false);
    }
  };

  const handleCreateAdSpot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!spotBrand.trim() || !spotTitle.trim()) return;
    setCreatingSpot(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/studio/create-ad-spot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          brandName: spotBrand.trim(),
          title: spotTitle.trim(),
          scriptPrompt: spotPrompt.trim() || undefined,
          durationSec: spotDuration,
          voiceStyle: spotVoiceStyle,
          bedPreset: spotBed,
          autoDuck: spotAutoDuck,
          addSweeper: spotSweeper,
          claimCode: spotClaimCode.trim() || undefined,
          juzzupReward: Number(spotReward || 2),
          ctaType: spotCtaType,
          ctaValue: spotCtaValue.trim(),
          campaignId: spotCampaignId ? Number(spotCampaignId) : null,
        }),
      });
      const out = await parseJsonSafe(res);
      if (!res.ok) throw new Error(String(out.error || 'AI ad spot creation failed'));
      setCreatedSpotPreview({
        audioUrl: String(out.audioUrl || ''),
        adScript: String(out.adScript || ''),
        durationSec: Number(out.durationSec || spotDuration),
      });
      setFeedback({
        type: 'ok',
        text: `Published broadcast-ready AI Ad Spot for ${spotBrand.trim()} (${String(out.durationSec)}s)! Added to active DAI rotation.`,
      });
      await onRefresh();
      onRefreshGlobal();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Ad spot creation failed' });
    } finally {
      setCreatingSpot(false);
    }
  };

  const handleExportAudiogram = async () => {
    const canvas = audiogramCanvasRef.current;
    if (!canvas || !activeAudioBase64) {
      setFeedback({ type: 'err', text: 'Select an episode segment with synthesized WAV audio first.' });
      return;
    }
    setExportingVideo(true);
    setFeedback(null);
    if (exportedVideoUrl) {
      URL.revokeObjectURL(exportedVideoUrl);
      setExportedVideoUrl(null);
    }

    try {
      const bin = atob(activeAudioBase64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      const audioCtx = new AudioContext();
      const decoded = await audioCtx.decodeAudioData(bytes.buffer);
      const source = audioCtx.createBufferSource();
      source.buffer = decoded;
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 64;
      const dest = audioCtx.createMediaStreamDestination();
      source.connect(analyser);
      analyser.connect(dest);
      source.connect(audioCtx.destination);

      const canvasStream = canvas.captureStream(24);
      const combined = new MediaStream([
        ...canvasStream.getVideoTracks(),
        ...dest.stream.getAudioTracks(),
      ]);

      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
        ? 'video/webm;codecs=vp8,opus'
        : 'video/webm';
      const recorder = new MediaRecorder(combined, { mimeType });
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      const maxClipSec = Math.min(clipLengthSec, Math.max(4, Math.floor(decoded.duration - clipStartSec)));
      const ctx = canvas.getContext('2d')!;
      const freqData = new Uint8Array(analyser.frequencyBinCount);
      let animId = 0;
      const startTime = performance.now();

      const renderLoop = () => {
        analyser.getByteFrequencyData(freqData);
        const avg = freqData.reduce((s, v) => s + v, 0) / Math.max(1, freqData.length) / 255;
        drawAudiogramFrame(
          ctx,
          canvas.width,
          canvas.height,
          Math.max(0.15, avg),
          clipHeadline,
          clipCaption,
          loadedEpisode?.channelName || 'Zoi Radio',
          clipRatio
        );
        if ((performance.now() - startTime) / 1000 < maxClipSec) {
          animId = requestAnimationFrame(renderLoop);
        }
      };

      recorder.onstop = () => {
        cancelAnimationFrame(animId);
        const blob = new Blob(chunks, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        setExportedVideoUrl(url);
        setExportingVideo(false);
        setFeedback({ type: 'ok', text: `Exported ${maxClipSec}s ${clipRatio} social audiogram clip (.webm) cleanly!` });
        void audioCtx.close().catch(() => {});
      };

      recorder.start(250);
      source.start(0, Math.max(0, clipStartSec), maxClipSec);
      renderLoop();
      setTimeout(() => {
        if (recorder.state !== 'inactive') recorder.stop();
        try {
          source.stop();
        } catch {}
      }, maxClipSec * 1000 + 150);
    } catch (err) {
      setExportingVideo(false);
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Audiogram export unavailable in this browser' });
    }
  };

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

      {/* Episode Picker & Studio Sub-Tool Nav */}
      <div className="glass-card rounded-3xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-white">Integrated AI Production & Post-Editing Studio</h2>
            <p className="text-xs text-[#B9AECB]">
              Edit Zambian podcast scripts with phonetic dictionary tags, splice WAV timelines, mix auto-ducked beds, produce AI ad spots, and export 9:16 social clips.
            </p>
          </div>
          <select
            value={selectedEpisodeId ? String(selectedEpisodeId) : ''}
            onChange={(e) => setSelectedEpisodeId(Number(e.target.value))}
            className="min-h-[42px] min-w-[260px] rounded-xl bg-[#120924] border border-white/15 px-3 text-xs text-white"
          >
            {studioEpisodes.length === 0 ? (
              <option value="">No generated podcast episodes yet</option>
            ) : (
              studioEpisodes.map((ep) => (
                <option key={ep.id} value={String(ep.id)}>
                  {ep.channel_name} · {ep.title.slice(0, 48)}
                </option>
              ))
            )}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {[
            ['script', 'Script & Voice Editor', Wand2],
            ['trimmer', 'WAV Trimmer & Bed Mixer', Scissors],
            ['adspot', 'AI Ad Spot Creator', Megaphone],
            ['audiogram', 'Social Video Exporter', Film],
          ].map(([id, label, Icon]) => {
            const Comp = Icon as React.FC<{ className?: string }>;
            return (
              <button
                key={String(id)}
                type="button"
                onClick={() => setStudioTab(id as typeof studioTab)}
                className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  studioTab === id
                    ? 'border-amber-400 bg-amber-400/15 text-white'
                    : 'border-white/10 bg-white/5 text-white/70'
                }`}
              >
                <Comp className="h-3.5 w-3.5" />
                <span>{String(label)}</span>
              </button>
            );
          })}

          {loadedEpisode && (studioTab === 'script' || studioTab === 'trimmer' || studioTab === 'audiogram') && (
            <div className="ml-auto flex items-center gap-1.5">
              {(['part1', 'commercial', 'part2'] as const).map((seg) => (
                <button
                  key={seg}
                  type="button"
                  onClick={() => setSegment(seg)}
                  className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-bold whitespace-nowrap ${
                    segment === seg ? 'bg-emerald-500 text-slate-950' : 'bg-white/10 text-white/75'
                  }`}
                >
                  {seg === 'part1' ? 'Part 1' : seg === 'commercial' ? 'Ad Break' : 'Part 2'}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Tool 1: AI Script & Voice Regeneration Editor */}
      {studioTab === 'script' && (
        <div className="glass-card rounded-3xl p-5 space-y-4">
          {!loadedEpisode ? (
            <div className="text-xs text-white/60 py-8 text-center">
              {loadingEpisode ? 'Loading episode script & studio tracks...' : 'Generate or inject a channel episode first to edit its script and voice.'}
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="font-bold text-white">
                  Editing {loadedEpisode.channelName} ({segment.toUpperCase()}) · {loadedEpisode.languageFocus}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!activeAudioBase64}
                    onClick={() => (playingPreview ? stopPreviewAudio() : playBase64Wav(activeAudioBase64))}
                    className="min-h-[34px] px-3 rounded-lg bg-white/10 text-white font-semibold flex items-center gap-1.5 disabled:opacity-45"
                  >
                    {playingPreview ? <Square className="h-3 w-3 text-rose-400" /> : <Play className="h-3 w-3 text-emerald-400" />}
                    <span>{playingPreview ? 'Stop Preview' : 'Play Current WAV'}</span>
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] text-white/65">Zambian Phonetic & Tone Tag Quick-Insert:</div>
                <div className="flex flex-wrap gap-1.5">
                  {['<breath>', '|yeah|', '[[Lusaka]]', '[[Ndola]]', '[[Zanaco]]', '[[ZESCO]]', '[[LuSE]]', '[[Chipolopolo]]', '[[Muli shani]]'].map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => insertTagIntoScript(tag)}
                      className="min-h-[28px] px-2.5 rounded-lg bg-white/10 hover:bg-amber-400/20 border border-white/10 text-[11px] font-mono-num text-amber-200"
                    >
                      + {tag}
                    </button>
                  ))}
                </div>
              </div>

              <textarea
                rows={8}
                value={scriptDraft}
                onChange={(e) => setScriptDraft(e.target.value)}
                className="w-full rounded-2xl bg-black/40 border border-white/15 p-3.5 text-xs leading-relaxed text-white font-sans"
              />

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    type="text"
                    value={toneMood}
                    onChange={(e) => setToneMood(e.target.value)}
                    placeholder="Delivery mood (e.g. warm upbeat studio dialogue)"
                    className="min-h-[38px] min-w-[240px] rounded-xl bg-white/5 border border-white/15 px-3 text-xs text-white"
                  />
                  <label className="flex items-center gap-1.5 text-xs text-emerald-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={applyPhonetics}
                      onChange={(e) => setApplyPhonetics(e.target.checked)}
                    />
                    <span>Apply Zambian Phonetic Dictionary ({rateCard?.phonetics.length || 17} terms)</span>
                  </label>
                </div>
                <button
                  type="button"
                  disabled={resynthesizing || !scriptDraft.trim()}
                  onClick={() => void handleResynthesizeSegment()}
                  className="min-h-[42px] px-5 rounded-xl bg-gradient-to-r from-orange-500 to-amber-400 text-slate-950 font-bold text-xs flex items-center gap-2 whitespace-nowrap disabled:opacity-50"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>{resynthesizing ? 'Synthesizing Voice...' : 'Re-render Voice Segment'}</span>
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* Tool 2: Multitrack Audio Timeline & Segment Trimmer */}
      {studioTab === 'trimmer' && (
        <div className="glass-card rounded-3xl p-5 space-y-4">
          {!loadedEpisode || !activeAudioBase64 ? (
            <div className="text-xs text-white/60 py-8 text-center">
              Select a segment that already has WAV audio (Part 1, Ad Break, or Part 2) to trim and mix background beds.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-bold text-white">
                    Waveform Timeline · {loadedEpisode.channelName} ({segment.toUpperCase()})
                  </div>
                  <div className="text-[11px] font-mono-num text-[#B9AECB]">
                    Total duration: {audioDurationSec}s · Trim window: {startSec}s → {endSec}s
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => (playingPreview ? stopPreviewAudio() : playBase64Wav(activeAudioBase64))}
                  className="min-h-[36px] px-3.5 rounded-xl bg-white/10 text-white text-xs font-semibold flex items-center gap-1.5"
                >
                  {playingPreview ? <Square className="h-3.5 w-3.5 text-rose-400" /> : <Volume2 className="h-3.5 w-3.5 text-emerald-400" />}
                  <span>{playingPreview ? 'Stop' : 'Audition Audio'}</span>
                </button>
              </div>

              <canvas
                ref={waveformCanvasRef}
                width={900}
                height={130}
                className="w-full h-[130px] rounded-2xl border border-white/15 bg-[#09090B]"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="flex justify-between text-white/75 mb-1">
                    <span>Trim Start (sec)</span>
                    <span className="font-mono-num text-amber-300">{startSec}s</span>
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(1, endSec - 1)}
                    step={0.5}
                    value={startSec}
                    onChange={(e) => setStartSec(Number(e.target.value))}
                    className="w-full accent-amber-400"
                  />
                </div>
                <div>
                  <label className="flex justify-between text-white/75 mb-1">
                    <span>Trim End (sec)</span>
                    <span className="font-mono-num text-emerald-300">{endSec}s</span>
                  </label>
                  <input
                    type="range"
                    min={Math.min(audioDurationSec, startSec + 1)}
                    max={audioDurationSec}
                    step={0.5}
                    value={endSec}
                    onChange={(e) => setEndSec(Number(e.target.value))}
                    className="w-full accent-emerald-400"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 border-t border-white/10 text-xs items-center">
                <select
                  value={bedPreset}
                  onChange={(e) => setBedPreset(e.target.value as 'none' | 'afropop' | 'corporate' | 'acoustic')}
                  className="min-h-[38px] rounded-xl bg-[#120924] border border-white/15 px-2.5 text-white"
                >
                  <option value="none">No Music Bed (Dry Voice)</option>
                  <option value="afropop">Zed Afro-Pop Groove Bed</option>
                  <option value="corporate">Corporate Finance Pulse Bed</option>
                  <option value="acoustic">Warm Acoustic Guitar Bed</option>
                </select>
                <div>
                  <label className="flex justify-between text-[11px] text-white/70">
                    <span>Bed Volume</span>
                    <span className="font-mono-num">{Math.round(bedLevel * 100)}%</span>
                  </label>
                  <input
                    type="range"
                    min={0.05}
                    max={0.35}
                    step={0.01}
                    value={bedLevel}
                    onChange={(e) => setBedLevel(Number(e.target.value))}
                    className="w-full accent-amber-400"
                  />
                </div>
                <label className="flex items-center gap-2 text-white/85 cursor-pointer">
                  <input type="checkbox" checked={autoDuck} onChange={(e) => setAutoDuck(e.target.checked)} />
                  <span>Auto-Duck (-10dB speech)</span>
                </label>
                <label className="flex items-center gap-2 text-amber-200 cursor-pointer">
                  <input type="checkbox" checked={addSweeper} onChange={(e) => setAddSweeper(e.target.checked)} />
                  <span>Prepend Zoi Chime Sweeper</span>
                </label>
              </div>

              <button
                type="button"
                disabled={trimming}
                onClick={() => void handleTrimAndMix()}
                className="min-h-[44px] px-6 rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs flex items-center gap-2 disabled:opacity-50"
              >
                <Scissors className="h-4 w-4" />
                <span>{trimming ? 'Splicing & Mixing PCM WAV...' : 'Apply Trim & Mix to Episode'}</span>
              </button>
            </>
          )}
        </div>
      )}

      {/* Tool 3: AI Ad Spot Creator & Editor */}
      {studioTab === 'adspot' && (
        <form onSubmit={handleCreateAdSpot} className="glass-card rounded-3xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
                <Megaphone className="h-4 w-4 text-amber-400" />
                <span>AI Ad Spot Creator & Mix Studio (15s / 30s / 60s)</span>
              </h3>
              <p className="text-xs text-[#B9AECB]">
                Writes script, synthesizes Zambian studio voice, mixes auto-ducked royalty-free groove bed, and publishes directly to live radio DAI breaks.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="text"
              required
              value={spotBrand}
              onChange={(e) => setSpotBrand(e.target.value)}
              placeholder="Brand Name (e.g. Trade Kings)"
              className="min-h-[40px] rounded-xl bg-white/5 border border-white/15 px-3 text-xs text-white"
            />
            <input
              type="text"
              required
              value={spotTitle}
              onChange={(e) => setSpotTitle(e.target.value)}
              placeholder="Spot Headline (e.g. Boom Fresh Morning)"
              className="min-h-[40px] rounded-xl bg-white/5 border border-white/15 px-3 text-xs text-white"
            />
            <select
              value={spotCampaignId}
              onChange={(e) => setSpotCampaignId(e.target.value)}
              className="min-h-[40px] rounded-xl bg-[#120924] border border-white/15 px-2.5 text-xs text-white"
            >
              <option value="">Auto active campaign</option>
              {campaigns.filter((c) => c.status === 'active').map((c) => (
                <option key={String(c.id)} value={String(c.id)}>
                  {String(c.brand_name)} · {String(c.title)}
                </option>
              ))}
            </select>
          </div>

          <textarea
            rows={3}
            value={spotPrompt}
            onChange={(e) => setSpotPrompt(e.target.value)}
            placeholder="Paste exact voiceover script OR write bullet notes (AI turns short prompts into timed 15s/30s/60s broadcast copy)..."
            className="w-full rounded-xl bg-white/5 border border-white/15 p-3 text-xs text-white"
          />

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <select
              value={String(spotDuration)}
              onChange={(e) => setSpotDuration(Number(e.target.value) as 15 | 30 | 60)}
              className="min-h-[38px] rounded-xl bg-[#120924] border border-white/15 px-2.5 text-white"
            >
              <option value="15">15s Rapid Spot</option>
              <option value="30">30s Standard Spot</option>
              <option value="60">60s Feature Spot</option>
            </select>
            <select
              value={spotVoiceStyle}
              onChange={(e) => setSpotVoiceStyle(e.target.value as 'energetic' | 'corporate' | 'conversational')}
              className="min-h-[38px] rounded-xl bg-[#120924] border border-white/15 px-2.5 text-white"
            >
              <option value="energetic">Energetic FM Voice</option>
              <option value="corporate">Corporate Trust Voice</option>
              <option value="conversational">Warm Conversational</option>
            </select>
            <select
              value={spotBed}
              onChange={(e) => setSpotBed(e.target.value as 'none' | 'afropop' | 'corporate' | 'acoustic')}
              className="min-h-[38px] rounded-xl bg-[#120924] border border-white/15 px-2.5 text-white"
            >
              <option value="afropop">Afro-Pop Groove Bed</option>
              <option value="corporate">Corporate Pulse Bed</option>
              <option value="acoustic">Acoustic Guitar Bed</option>
              <option value="none">Voice Only</option>
            </select>
            <div className="flex items-center gap-3 px-2">
              <label className="flex items-center gap-1.5 text-white/85 cursor-pointer">
                <input type="checkbox" checked={spotAutoDuck} onChange={(e) => setSpotAutoDuck(e.target.checked)} />
                <span>Duck</span>
              </label>
              <label className="flex items-center gap-1.5 text-amber-200 cursor-pointer">
                <input type="checkbox" checked={spotSweeper} onChange={(e) => setSpotSweeper(e.target.checked)} />
                <span>Chime</span>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <select
              value={spotCtaType}
              onChange={(e) => setSpotCtaType(e.target.value as 'USSD' | 'WHATSAPP' | 'MOMO_PAY' | 'CODE')}
              className="min-h-[38px] rounded-xl bg-[#120924] border border-white/15 px-2.5 text-white"
            >
              <option value="USSD">Clickable USSD Dial</option>
              <option value="WHATSAPP">WhatsApp Deep-Link</option>
              <option value="MOMO_PAY">Mobile Money Pay</option>
              <option value="CODE">Juzzup Promo Code</option>
            </select>
            <input
              type="text"
              value={spotCtaValue}
              onChange={(e) => setSpotCtaValue(e.target.value)}
              placeholder="CTA (*115# / wa.me/...)"
              className="min-h-[38px] rounded-xl bg-white/5 border border-white/15 px-3 text-white"
            />
            <input
              type="text"
              value={spotClaimCode}
              onChange={(e) => setSpotClaimCode(e.target.value.toUpperCase())}
              placeholder="Claim Code (e.g. BOOM26)"
              className="min-h-[38px] rounded-xl bg-white/5 border border-white/15 px-3 font-mono-num text-amber-300"
            />
            <input
              type="number"
              min={1}
              max={10}
              value={spotReward}
              onChange={(e) => setSpotReward(e.target.value)}
              placeholder="Juzzup Reward"
              className="min-h-[38px] rounded-xl bg-white/5 border border-white/15 px-3 font-mono-num text-emerald-300"
            />
          </div>

          <button
            type="submit"
            disabled={creatingSpot}
            className="min-h-[44px] px-6 rounded-xl bg-gradient-to-r from-orange-500 to-amber-400 text-slate-950 font-bold text-xs flex items-center gap-2 disabled:opacity-50"
          >
            <Music className="h-4 w-4" />
            <span>{creatingSpot ? 'Producing Broadcast WAV Ad Spot...' : 'Generate AI Ad Spot & Publish to DAI'}</span>
          </button>

          {createdSpotPreview && (
            <div className="rounded-2xl bg-black/35 border border-emerald-400/30 p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between text-emerald-300 font-bold">
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Mixed Spot Ready ({createdSpotPreview.durationSec}s)</span>
                </span>
              </div>
              <p className="text-white/85">{createdSpotPreview.adScript}</p>
              <audio controls src={createdSpotPreview.audioUrl} className="w-full h-9" />
            </div>
          )}
        </form>
      )}

      {/* Tool 4: Social Audiogram & Video Clip Exporter */}
      {studioTab === 'audiogram' && (
        <div className="glass-card rounded-3xl p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-7 space-y-3">
            <div>
              <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
                <Film className="h-4 w-4 text-amber-400" />
                <span>Social Audiogram & Video Clip Exporter</span>
              </h3>
              <p className="text-xs text-[#B9AECB]">
                Render 30–90s highlight clips with burned-in Zoi captions and animated waveform for WhatsApp Status, TikTok, Reels & Facebook.
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
              <select
                value={clipRatio}
                onChange={(e) => setClipRatio(e.target.value as '9:16' | '1:1')}
                className="min-h-[38px] rounded-xl bg-[#120924] border border-white/15 px-2.5 text-white"
              >
                <option value="9:16">9:16 Vertical (TikTok/Reels)</option>
                <option value="1:1">1:1 Square (Facebook/IG)</option>
              </select>
              <div>
                <label className="text-[10px] text-white/60">Clip Start (s)</label>
                <input
                  type="number"
                  min={0}
                  max={Math.max(0, Math.floor(audioDurationSec) - 5)}
                  value={clipStartSec}
                  onChange={(e) => setClipStartSec(Number(e.target.value))}
                  className="w-full min-h-[34px] rounded-lg bg-white/5 border border-white/15 px-2.5 font-mono-num text-white"
                />
              </div>
              <div>
                <label className="text-[10px] text-white/60">Clip Length (s)</label>
                <input
                  type="number"
                  min={5}
                  max={90}
                  value={clipLengthSec}
                  onChange={(e) => setClipLengthSec(Math.min(90, Math.max(5, Number(e.target.value))))}
                  className="w-full min-h-[34px] rounded-lg bg-white/5 border border-white/15 px-2.5 font-mono-num text-white"
                />
              </div>
            </div>

            <input
              type="text"
              value={clipHeadline}
              onChange={(e) => setClipHeadline(e.target.value)}
              placeholder="Headline Banner on Video"
              className="w-full min-h-[38px] rounded-xl bg-white/5 border border-white/15 px-3 text-xs text-white"
            />
            <textarea
              rows={3}
              value={clipCaption}
              onChange={(e) => setClipCaption(e.target.value)}
              placeholder="Burned-in quote / caption text..."
              className="w-full rounded-xl bg-white/5 border border-white/15 p-3 text-xs text-white"
            />

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={exportingVideo || !activeAudioBase64}
                onClick={() => void handleExportAudiogram()}
                className="min-h-[42px] px-5 rounded-xl bg-gradient-to-r from-orange-500 to-amber-400 text-slate-950 font-bold text-xs flex items-center gap-2 disabled:opacity-50"
              >
                <Film className="h-4 w-4" />
                <span>{exportingVideo ? 'Recording Live Audiogram Clip...' : `Render ${clipRatio} .webm Video Clip`}</span>
              </button>
              {exportedVideoUrl && (
                <a
                  href={exportedVideoUrl}
                  download={`zoi-audiogram-${clipRatio.replace(':', 'x')}.webm`}
                  className="min-h-[42px] px-4 rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs flex items-center gap-1.5"
                >
                  <Download className="h-4 w-4" />
                  <span>Download Video (.webm)</span>
                </a>
              )}
            </div>
          </div>

          <div className="lg:col-span-5 flex flex-col items-center gap-2">
            <canvas
              ref={audiogramCanvasRef}
              width={clipRatio === '9:16' ? 360 : 420}
              height={clipRatio === '9:16' ? 640 : 420}
              className="max-h-[380px] w-auto rounded-2xl border border-white/15 shadow-2xl"
            />
            <span className="text-[11px] text-white/55 font-mono-num">
              Canvas Preview ({clipRatio})
            </span>
          </div>
        </div>
      )}
    </div>
  );
};

function drawAudiogramFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  energy: number,
  headline: string,
  caption: string,
  channelName: string,
  ratio: '9:16' | '1:1'
) {
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#09090B');
  grad.addColorStop(0.55, '#17112B');
  grad.addColorStop(1, '#09090B');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Top brand badge
  ctx.fillStyle = '#F97316';
  ctx.fillRect(24, 26, 8, 28);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('ZOI RADIO NETWORK · LUSAKA', 42, 46);

  ctx.fillStyle = '#10B981';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText(channelName.toUpperCase(), 24, 82);

  // Headline
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 22px sans-serif';
  wrapCanvasText(ctx, headline || 'Zoi Live Podcast Clip', 24, ratio === '9:16' ? 128 : 115, w - 48, 28);

  // Center waveform bars
  const midY = ratio === '9:16' ? h * 0.52 : h * 0.54;
  const barCount = 32;
  const totalW = w - 48;
  const step = totalW / barCount;
  for (let i = 0; i < barCount; i += 1) {
    const wave = Math.abs(Math.sin(i * 0.45 + energy * 12));
    const amp = 14 + wave * energy * (ratio === '9:16' ? 160 : 110);
    ctx.fillStyle = i % 2 === 0 ? '#F97316' : '#10B981';
    ctx.fillRect(24 + i * step + 2, midY - amp / 2, Math.max(4, step - 4), amp);
  }

  // Caption box
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  const capY = ratio === '9:16' ? h - 180 : h - 118;
  ctx.fillRect(20, capY, w - 40, ratio === '9:16' ? 140 : 94);
  ctx.fillStyle = '#E2E8F0';
  ctx.font = '15px sans-serif';
  wrapCanvasText(ctx, caption || 'Tune in 24/7 on Zoi across 10 Zambian channels.', 32, capY + 28, w - 64, 21);
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
) {
  const words = text.split(/\s+/);
  let line = '';
  let curY = y;
  for (let n = 0; n < words.length; n += 1) {
    const testLine = `${line}${words[n]} `;
    if (ctx.measureText(testLine).width > maxWidth && n > 0) {
      ctx.fillText(line.trim(), x, curY);
      line = `${words[n]} `;
      curY += lineHeight;
    } else {
      line = testLine;
    }
  }
  ctx.fillText(line.trim(), x, curY);
}

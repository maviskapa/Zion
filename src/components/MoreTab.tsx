import React, { useRef, useState } from 'react';
import {
  Music,
  ListMusic,
  User,
  HelpCircle,
  Play,
  Pause,
  Heart,
  Award,
  Download,
  Wifi,
  Globe,
  PhoneCall,
  Upload,
  ImagePlus,
  Sparkles,
  Share2,
  AlertTriangle,
} from 'lucide-react';
import { BootstrapResponse, Language, Track } from '../types';
import { formatKwacha } from '../i18n';
import { TrackCoverArt } from './ArtworkMotifs';
import { usePWAInstall } from '../hooks/usePWAInstall';

function readFileDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

interface MoreTabProps {
  data: BootstrapResponse;
  token: string | null;
  lang: Language;
  lowData: boolean;
  onChangeLang: (lang: Language) => void;
  onToggleLowData: () => void;
  onRefresh: () => void;
  onOpenAuth: (mode: 'login' | 'verify_phone') => void;
}

const HOW_IT_WORKS_STEPS = [
  '1. Shop everyday Zambian brands at participating supermarkets like Shoprite, Pick n Pay, or Choppies.',
  '2. Open the Scan tab and photograph your till slip — AI reads the store, date, receipt number, and matched items.',
  '3. Every verified participating product unit awards 1 Juzzup tied to that brand campaign.',
  '4. Active Juzzup unlocks your earning gate on Zoin Radio, our clock-synchronised AI music & talk station.',
  '5. Each qualifying minute you listen spends active Juzzup and earns real GBuzz rewards.',
  '6. Spend GBuzz in the sealed-bid Marketplace to win smartphones, powerbanks, mealie meal hampers, and bundles.',
  '7. Or settle campaigns into your Main wallet and cash out Main GBuzz directly to MTN MoMo or Airtel Money (+260).',
  '8. Curate Zambian music playlists, submit them to Zoin Radio, and tip local artists directly with GBuzz.',
];

export const MoreTab: React.FC<MoreTabProps> = ({
  data,
  token,
  lang,
  lowData,
  onChangeLang,
  onToggleLowData,
  onRefresh,
  onOpenAuth,
}) => {
  const [section, setSection] = useState<'music' | 'playlists' | 'profile' | 'help'>('music');
  const [playingTrackId, setPlayingTrackId] = useState<number | null>(null);
  const [tipFeedback, setTipFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Local Artist Music Upload state
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadArtist, setUploadArtist] = useState('');
  const [uploadCity, setUploadCity] = useState('Lusaka');
  const [uploadGenre, setUploadGenre] = useState('Zed Afro-Pop');
  const [uploadAudioFile, setUploadAudioFile] = useState<File | null>(null);
  const [uploadAudioName, setUploadAudioName] = useState<string>('');
  const [uploadCoverDataUrl, setUploadCoverDataUrl] = useState<string>('');
  const [generateAiCover, setGenerateAiCover] = useState(true);
  const [createPromoPlaylistTitle, setCreatePromoPlaylistTitle] = useState('');
  const [uploadingMusic, setUploadingMusic] = useState(false);

  // Playlist & Playlist Album Cover state
  const [playlistTitle, setPlaylistTitle] = useState('');
  const [playlistDesc, setPlaylistDesc] = useState('');
  const [playlistCoverDataUrl, setPlaylistCoverDataUrl] = useState('');
  const [selectedTracks, setSelectedTracks] = useState<number[]>(data.tracks.slice(0, 2).map((t) => t.id));
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const timerRef = useRef<number | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  const user = data.userData?.user || null;
  const gbuzzPerKwacha = Number(data.settings.gbuzz_per_kwacha || 10);
  const minTip = Number(data.settings.artist_tip_min_gbuzz || 5);
  const cardSurface = lowData ? 'glass-card-lowdata' : 'glass-card';

  const stopPreview = () => {
    if (timerRef.current) { window.clearInterval(timerRef.current); timerRef.current = null; }
    if (audioCtxRef.current) { audioCtxRef.current.close().catch(() => {}); audioCtxRef.current = null; }
    if (previewAudioRef.current) { previewAudioRef.current.pause(); previewAudioRef.current = null; }
  };

  const toggleTrackPreview = (tr: Track) => {
    stopPreview();
    if (playingTrackId === tr.id) {
      setPlayingTrackId(null);
      return;
    }

    setPlayingTrackId(tr.id);
    const streamUrl = lowData ? tr.low_data_audio_url || tr.audio_url : tr.audio_url || tr.low_data_audio_url;
    if (streamUrl) {
      const audio = new Audio(streamUrl);
      audio.preload = lowData ? 'metadata' : 'auto';
      audio.onended = () => setPlayingTrackId(null);
      audio.onerror = () => setPlayingTrackId(null);
      audio.play().catch(() => setPlayingTrackId(null));
      previewAudioRef.current = audio;
      return;
    }

    try {
      const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioContextClass();
      audioCtxRef.current = ctx;
      const notes = [293.66, 329.63, 392.0, 440.0, 523.25];
      let idx = 0;
      timerRef.current = window.setInterval(() => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.value = notes[(idx + tr.id) % notes.length];
        gain.gain.setValueAtTime(0.05, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.28);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.3);
        idx += 1;
      }, Math.round(60000 / Math.max(80, tr.bpm) / 2));
    } catch {
      // ignore
    }
  };

  const handleTipArtist = async (artistId: number, artistName: string) => {
    if (!token || !user) { onOpenAuth('login'); return; }
    setTipFeedback(null);
    const res = await fetch('/api/music/tip', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ artistId, amountGbuzz: minTip }),
    });
    const out = await res.json();
    if (!res.ok) {
      setTipFeedback({ type: 'err', text: out.error || 'Tip failed' });
    } else {
      setTipFeedback({ type: 'ok', text: `Tipped ${minTip} GBuzz (${formatKwacha(minTip, gbuzzPerKwacha)}) to ${artistName}!` });
      onRefresh();
    }
  };

  const handleUploadLocalMusic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !user) { onOpenAuth('login'); return; }
    setTipFeedback(null);
    setUploadingMusic(true);
    try {
      let audioUrl: string | undefined;
      let lowDataAudioUrl: string | undefined;
      let durationSec: number | undefined;
      let audioSizeBytes: number | undefined;
      let lowDataSizeBytes: number | undefined;

      if (uploadAudioFile) {
        const upRes = await fetch('/api/media/upload', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/octet-stream',
            'x-upload-folder': 'music',
            'x-file-name': encodeURIComponent(uploadAudioFile.name),
            'x-mime-type': uploadAudioFile.type || 'application/octet-stream',
          },
          body: uploadAudioFile,
        });
        const upOut = await upRes.json();
        if (!upRes.ok || !upOut.url) {
          throw new Error(upOut.error || 'Failed to upload & optimize audio');
        }
        audioUrl = upOut.url;
        lowDataAudioUrl = upOut.lowDataUrl || undefined;
        durationSec = upOut.durationSec || undefined;
        audioSizeBytes = upOut.optimizedBytes || undefined;
        lowDataSizeBytes = upOut.lowDataBytes || undefined;
      }

      const res = await fetch('/api/music/tracks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          title: uploadTitle,
          artistName: uploadArtist || user.display_name,
          artistCity: uploadCity,
          genre: uploadGenre,
          audioUrl,
          lowDataAudioUrl,
          durationSec,
          audioSizeBytes,
          lowDataSizeBytes,
          coverDataUrl: uploadCoverDataUrl || undefined,
          generateAiCover: !uploadCoverDataUrl && generateAiCover,
          createPlaylistTitle: createPromoPlaylistTitle.trim() || undefined,
        }),
      });
      const out = await res.json();
      if (!res.ok) {
        setTipFeedback({ type: 'err', text: out.error || 'Music upload failed' });
      } else {
        const kbLow = lowDataSizeBytes ? ` (Low-data stream: ${Math.round(lowDataSizeBytes / 1024)} KB)` : '';
        setTipFeedback({ type: 'ok', text: `Published "${uploadTitle}" permanently to Zoin Radio${kbLow}!` });
        setUploadTitle('');
        setUploadAudioFile(null);
        setUploadAudioName('');
        setUploadCoverDataUrl('');
        setCreatePromoPlaylistTitle('');
        onRefresh();
      }
    } catch (err) {
      setTipFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Network error uploading music' });
    } finally {
      setUploadingMusic(false);
    }
  };

  const handleCreatePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !user) { onOpenAuth('login'); return; }
    const res = await fetch('/api/playlists', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        title: playlistTitle,
        description: playlistDesc,
        trackIds: selectedTracks,
        coverDataUrl: playlistCoverDataUrl || undefined,
        submitToRadio: true,
      }),
    });
    if (res.ok) {
      setPlaylistTitle('');
      setPlaylistDesc('');
      setPlaylistCoverDataUrl('');
      setTipFeedback({ type: 'ok', text: 'Playlist with album cover submitted to Zoin Radio rotation!' });
      onRefresh();
    } else {
      const errOut = await res.json().catch(() => ({}));
      setTipFeedback({ type: 'err', text: errOut.error || 'Playlist creation failed' });
    }
  };

  const handleUpdatePlaylistCover = async (playlistId: number, file: File | null) => {
    if (!file || !token) return;
    const coverDataUrl = await readFileDataUrl(file);
    const res = await fetch(`/api/playlists/${playlistId}/cover`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ coverDataUrl }),
    });
    if (res.ok) {
      setTipFeedback({ type: 'ok', text: 'Playlist album cover updated!' });
      onRefresh();
    }
  };

  const handleUpvote = async (playlistId: number) => {
    if (!token) { onOpenAuth('login'); return; }
    await fetch(`/api/playlists/${playlistId}/upvote`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    onRefresh();
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <button
          type="button"
          onClick={() => setSection('music')}
          className={`min-h-[44px] rounded-2xl border text-xs font-semibold flex items-center justify-center gap-1.5 ${
            section === 'music' ? 'border-orange-400 bg-orange-500/15 text-white' : 'border-white/10 bg-white/5 text-white/70'
          }`}
        >
          <Music className="h-4 w-4" /> Zambian Music
        </button>
        <button
          type="button"
          onClick={() => setSection('playlists')}
          className={`min-h-[44px] rounded-2xl border text-xs font-semibold flex items-center justify-center gap-1.5 ${
            section === 'playlists' ? 'border-emerald-400 bg-emerald-500/15 text-white' : 'border-white/10 bg-white/5 text-white/70'
          }`}
        >
          <ListMusic className="h-4 w-4" /> Playlists
        </button>
        <button
          type="button"
          onClick={() => setSection('profile')}
          className={`min-h-[44px] rounded-2xl border text-xs font-semibold flex items-center justify-center gap-1.5 ${
            section === 'profile' ? 'border-white/40 bg-white/15 text-white' : 'border-white/10 bg-white/5 text-white/70'
          }`}
        >
          <User className="h-4 w-4" /> Profile & App
        </button>
        <button
          type="button"
          onClick={() => setSection('help')}
          className={`min-h-[44px] rounded-2xl border text-xs font-semibold flex items-center justify-center gap-1.5 ${
            section === 'help' ? 'border-white/40 bg-white/15 text-white' : 'border-white/10 bg-white/5 text-white/70'
          }`}
        >
          <HelpCircle className="h-4 w-4" /> How zoin works
        </button>
      </div>

      {section === 'music' && (
        <div className="space-y-4">
          {tipFeedback && (
            <div
              className={`rounded-2xl border p-3 text-xs flex items-center gap-2 ${
                tipFeedback.type === 'err'
                  ? 'border-rose-400/35 bg-rose-500/15 text-rose-200'
                  : 'border-emerald-400/30 bg-emerald-500/15 text-emerald-200'
              }`}
            >
              {tipFeedback.type === 'err' && <AlertTriangle className="h-4 w-4 shrink-0" />}
              <span>{tipFeedback.text}</span>
            </div>
          )}

          {/* Local Artist Music & Cover Upload Card */}
          <form onSubmit={handleUploadLocalMusic} className={`${cardSurface} rounded-3xl p-5 space-y-3`}>
            {(!user || !token) && (
              <div className="rounded-2xl border border-amber-400/35 bg-amber-500/10 p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-100">
                <span>Sign in first so your uploaded music stays linked to your artist profile.</span>
                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="min-h-[36px] px-3.5 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs"
                >
                  Sign in to upload
                </button>
              </div>
            )}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                  <Upload className="h-4 w-4 text-orange-400" />
                  <span>Promote Your Music on Zoin Radio (Local Artists)</span>
                </h2>
                <p className="text-xs text-[#B9AECB]">
                  Upload your track and album cover so AI radio presenters pick & play your music on internet radio.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <input
                type="text"
                required
                value={uploadTitle}
                onChange={(e) => setUploadTitle(e.target.value)}
                placeholder="Song title"
                className="min-h-[42px] rounded-xl bg-white/5 border border-white/15 px-3 text-xs text-white"
              />
              <input
                type="text"
                required
                value={uploadArtist}
                onChange={(e) => setUploadArtist(e.target.value)}
                placeholder="Artist / stage name"
                className="min-h-[42px] rounded-xl bg-white/5 border border-white/15 px-3 text-xs text-white"
              />
              <input
                type="text"
                value={uploadCity}
                onChange={(e) => setUploadCity(e.target.value)}
                placeholder="City (e.g. Lusaka, Kitwe)"
                className="min-h-[42px] rounded-xl bg-white/5 border border-white/15 px-3 text-xs text-white"
              />
              <input
                type="text"
                value={uploadGenre}
                onChange={(e) => setUploadGenre(e.target.value)}
                placeholder="Genre (e.g. Kalindula, Zed Hip-Hop)"
                className="min-h-[42px] rounded-xl bg-white/5 border border-white/15 px-3 text-xs text-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <label className="min-h-[44px] px-3 rounded-xl bg-white/5 border border-white/15 flex items-center justify-center gap-2 text-xs text-white/85 cursor-pointer hover:bg-white/10 truncate">
                <Music className="h-4 w-4 text-orange-400 shrink-0" />
                <span className="truncate">{uploadAudioName || 'Upload Audio File (MP3/WAV)'}</span>
                <input
                  type="file"
                  accept="audio/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    setUploadAudioName(f.name);
                    setUploadAudioFile(f);
                  }}
                />
              </label>

              <label className="min-h-[44px] px-3 rounded-xl bg-white/5 border border-white/15 flex items-center justify-center gap-2 text-xs text-white/85 cursor-pointer hover:bg-white/10 truncate">
                <ImagePlus className="h-4 w-4 text-emerald-400 shrink-0" />
                <span className="truncate">{uploadCoverDataUrl ? 'Album Cover Attached' : 'Upload Album Cover'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    setUploadCoverDataUrl(await readFileDataUrl(f));
                  }}
                />
              </label>

              <input
                type="text"
                value={createPromoPlaylistTitle}
                onChange={(e) => setCreatePromoPlaylistTitle(e.target.value)}
                placeholder="Optional: create playlist (e.g. Kitwe Mix)"
                className="min-h-[44px] rounded-xl bg-white/5 border border-white/15 px-3 text-xs text-white"
              />
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <label className="flex items-center gap-2 text-xs text-white/75 cursor-pointer">
                <input
                  type="checkbox"
                  checked={generateAiCover}
                  onChange={(e) => setGenerateAiCover(e.target.checked)}
                />
                <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                <span>If no cover uploaded, let AI create album cover artwork</span>
              </label>
              <button
                type="submit"
                disabled={uploadingMusic}
                className="min-h-[44px] px-5 rounded-xl bg-gradient-to-r from-orange-500 to-emerald-500 text-slate-950 font-bold text-xs shrink-0 disabled:opacity-50"
              >
                {uploadingMusic ? 'Uploading...' : 'Publish Track to Radio'}
              </button>
            </div>
          </form>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className={`${cardSurface} rounded-3xl p-5 space-y-3`}>
              <h2 className="font-display text-lg font-bold text-white">Zambian artists</h2>
              <div className="space-y-3">
                {data.artists.map((a) => (
                  <div key={a.id} className="border-b border-white/10 pb-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-semibold text-white text-sm">{a.name}</div>
                      <div className="text-xs text-[#B9AECB]">{a.city} · {a.genre}</div>
                      <div className="text-xs text-white/65 mt-0.5 line-clamp-2">{a.bio}</div>
                      <div className="font-mono-num text-[11px] text-emerald-400 mt-1">
                        Total tips: {a.total_tips_gbuzz} GBuzz ({formatKwacha(a.total_tips_gbuzz, gbuzzPerKwacha)})
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleTipArtist(a.id, a.name)}
                      className="min-h-[44px] px-3.5 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-xs font-bold text-emerald-300 shrink-0 whitespace-nowrap hover:bg-emerald-500/30"
                    >
                      Tip {minTip} GBuzz
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className={`${cardSurface} rounded-3xl p-5 space-y-3`}>
              <h2 className="font-display text-lg font-bold text-white">Featured & community tracks</h2>
              <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                {data.tracks.map((tr) => {
                  const isPlaying = playingTrackId === tr.id;
                  return (
                    <div key={tr.id} className="flex items-center justify-between gap-3 border-b border-white/10 pb-2.5">
                      <div className="flex items-center gap-3 min-w-0">
                        <TrackCoverArt accent={tr.accent_color} title={tr.title} coverImageUrl={tr.cover_image_url} />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-white truncate">{tr.title}</div>
                          <div className="text-xs text-[#B9AECB] truncate">
                            {tr.artist_name} · {tr.artist_city} {tr.audio_url ? '· Full Track' : ''}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <a
                          href={`https://wa.me/?text=${encodeURIComponent(`Listen to "${tr.title}" by ${tr.artist_name} on Zoin Radio Zambia! ${window.location.origin}`)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[44px] min-w-[44px] rounded-xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center text-emerald-300 hover:bg-emerald-500/25"
                          aria-label={`Share ${tr.title} on WhatsApp`}
                          title="Share on WhatsApp"
                        >
                          <Share2 className="h-4 w-4" />
                        </a>
                        <button
                          type="button"
                          onClick={() => toggleTrackPreview(tr)}
                          className="min-h-[44px] min-w-[44px] rounded-xl bg-white/10 flex items-center justify-center text-white hover:bg-white/20"
                          aria-label={isPlaying ? 'Stop preview' : 'Play preview'}
                        >
                          {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {section === 'playlists' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form onSubmit={handleCreatePlaylist} className={`lg:col-span-5 ${cardSurface} rounded-3xl p-5 space-y-3`}>
            <h2 className="font-display text-lg font-bold text-white">Create & submit playlist</h2>
            <p className="text-xs text-[#B9AECB]">
              Include a playlist album cover and pick tracks — Zoin Radio AI randomly selects songs from community playlists for hours!
            </p>
            {tipFeedback && (
              <div
                className={`rounded-xl border p-2.5 text-xs ${
                  tipFeedback.type === 'err'
                    ? 'border-rose-400/35 bg-rose-500/15 text-rose-200'
                    : 'border-emerald-400/30 bg-emerald-500/15 text-emerald-200'
                }`}
              >
                {tipFeedback.text}
              </div>
            )}
            <input
              type="text"
              required
              value={playlistTitle}
              onChange={(e) => setPlaylistTitle(e.target.value)}
              placeholder="Playlist title (e.g. Ndola Drive)"
              className="w-full min-h-[44px] rounded-xl bg-white/5 border border-white/15 px-3 text-sm text-white"
            />
            <input
              type="text"
              value={playlistDesc}
              onChange={(e) => setPlaylistDesc(e.target.value)}
              placeholder="Short vibe description"
              className="w-full min-h-[44px] rounded-xl bg-white/5 border border-white/15 px-3 text-sm text-white"
            />

            <div className="flex items-center gap-3">
              <label className="flex-1 min-h-[44px] px-3 rounded-xl bg-white/5 border border-white/15 flex items-center justify-center gap-2 text-xs text-white/85 cursor-pointer hover:bg-white/10">
                <ImagePlus className="h-4 w-4 text-amber-300" />
                <span>{playlistCoverDataUrl ? 'Playlist Album Cover Ready' : 'Upload Playlist Album Cover'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    setPlaylistCoverDataUrl(await readFileDataUrl(f));
                  }}
                />
              </label>
              {playlistCoverDataUrl && (
                <img
                  src={playlistCoverDataUrl}
                  alt="Playlist cover preview"
                  className="h-11 w-11 rounded-xl object-cover border border-white/20 shrink-0"
                />
              )}
            </div>

            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
              <div className="text-xs text-white/70">Select tracks</div>
              {data.tracks.map((t) => {
                const checked = selectedTracks.includes(t.id);
                return (
                  <label key={t.id} className="flex items-center gap-2 text-xs text-white/85 py-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedTracks((prev) =>
                          checked ? prev.filter((id) => id !== t.id) : [...prev, t.id]
                        )
                      }
                    />
                    <span className="truncate">{t.title} — {t.artist_name}</span>
                  </label>
                );
              })}
            </div>
            <button
              type="submit"
              className="w-full min-h-[46px] rounded-xl bg-emerald-500 text-slate-950 font-bold text-sm"
            >
              Submit to Zoin Radio
            </button>
          </form>

          <div className={`lg:col-span-7 ${cardSurface} rounded-3xl p-5 space-y-3`}>
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <Award className="h-4 w-4 text-amber-400" />
              Curator leaderboard & radio playlists
            </h2>
            <div className="space-y-2.5">
              {data.playlists.map((pl, idx) => (
                <div key={pl.id} className="flex items-center justify-between gap-3 border-b border-white/10 pb-2.5 text-xs">
                  <div className="flex items-center gap-3 min-w-0">
                    {pl.cover_image_url ? (
                      <img
                        src={pl.cover_image_url}
                        alt={pl.title}
                        referrerPolicy="no-referrer"
                        className="h-12 w-12 rounded-xl object-cover border border-white/15 shrink-0"
                      />
                    ) : (
                      <div className="h-12 w-12 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center shrink-0">
                        <ListMusic className="h-5 w-5 text-white/40" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="font-semibold text-white text-sm truncate">
                        #{idx + 1} {pl.title}
                      </div>
                      <div className="text-[#B9AECB] truncate">
                        By {pl.curator_name} · Radio status: <span className="capitalize text-white/90">{pl.radio_status}</span>
                      </div>
                      {user && (user.id === pl.user_id || user.role === 'admin') && (
                        <label className="inline-block mt-1 text-[11px] text-amber-300 underline cursor-pointer">
                          Update album cover
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            className="hidden"
                            onChange={(e) => void handleUpdatePlaylistCover(pl.id, e.target.files?.[0] || null)}
                          />
                        </label>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleUpvote(pl.id)}
                    className="min-h-[40px] px-3 rounded-xl bg-white/10 text-white font-mono-num flex items-center gap-1.5 hover:bg-white/20 shrink-0"
                  >
                    <Heart className="h-3.5 w-3.5 text-orange-400" />
                    <span>{pl.upvotes}</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {section === 'profile' && (
        <div className={`${cardSurface} rounded-3xl p-5 space-y-5 max-w-xl`}>
          <div>
            <h2 className="font-display text-lg font-bold text-white">Profile & preferences</h2>
            <p className="text-xs text-[#B9AECB] mt-0.5">
              {user ? `${user.display_name} · ${user.phone || user.email || 'Account'}` : 'Not signed in'}
            </p>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium text-white/80 flex items-center gap-1.5">
              <Globe className="h-3.5 w-3.5" /> Language
            </div>
            <div className="grid grid-cols-3 gap-2">
              {([['en', 'English'], ['bem', 'Bemba'], ['nya', 'Nyanja']] as Array<[Language, string]>).map(([code, label]) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => onChangeLang(code)}
                  className={`min-h-[44px] rounded-xl border text-xs font-semibold ${
                    lang === code ? 'border-emerald-400 bg-emerald-500/15 text-white' : 'border-white/10 bg-white/5 text-white/70'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 pt-2 border-t border-white/10">
            <div>
              <div className="text-sm font-semibold text-white flex items-center gap-1.5">
                <Wifi className="h-4 w-4 text-emerald-400" /> Low-data mode
              </div>
              <div className="text-xs text-[#B9AECB]">Smaller receipt uploads, lower radio audio bitrate, simpler surfaces.</div>
            </div>
            <button
              type="button"
              onClick={onToggleLowData}
              className={`min-h-[40px] px-4 rounded-xl text-xs font-bold ${
                lowData ? 'bg-emerald-500 text-slate-950' : 'bg-white/10 text-white'
              }`}
            >
              {lowData ? 'On' : 'Off'}
            </button>
          </div>

          {user && (
            <div className="flex items-center justify-between gap-4 pt-2 border-t border-white/10">
              <div>
                <div className="text-sm font-semibold text-white flex items-center gap-1.5">
                  <PhoneCall className="h-4 w-4 text-amber-400" /> SMS phone verification
                </div>
                <div className="text-xs text-[#B9AECB]">
                  {user.phone_verified === 1 ? `Verified: ${user.phone}` : 'Required to earn GBuzz, bid, or cash out.'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onOpenAuth('verify_phone')}
                className="min-h-[40px] px-4 rounded-xl bg-white/10 text-xs font-semibold text-white"
              >
                {user.phone_verified === 1 ? 'Change' : 'Verify now'}
              </button>
            </div>
          )}

          {!isInstalled && (isInstallable || isIOS) && (
            <div className="pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => (isIOS ? setShowIOSGuide(true) : void install())}
                className="w-full min-h-[46px] rounded-xl bg-gradient-to-r from-orange-500 to-emerald-500 text-slate-950 font-bold text-sm flex items-center justify-center gap-2"
              >
                <Download className="h-4 w-4" />
                <span>{isIOS ? 'Install zoin on iOS' : 'Install zoin app (PWA)'}</span>
              </button>
            </div>
          )}

          {showIOSGuide && (
            <div className="rounded-2xl border border-white/15 bg-white/5 p-4 text-xs text-white/85 space-y-2">
              <div className="font-bold text-white">Install on iPhone / iPad</div>
              <p>1. Tap the Share button in Safari.</p>
              <p>2. Scroll down and tap Add to Home Screen.</p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="min-h-[36px] px-3 rounded-lg bg-white/10 text-white"
              >
                Close
              </button>
            </div>
          )}
        </div>
      )}

      {section === 'help' && (
        <div className={`${cardSurface} rounded-3xl p-5 space-y-3`}>
          <h2 className="font-display text-lg font-bold text-white">How zoin works in 8 steps</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {HOW_IT_WORKS_STEPS.map((step, i) => (
              <div key={i} className="rounded-2xl bg-white/5 border border-white/10 p-3.5 text-xs text-white/85 leading-relaxed">
                {step}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

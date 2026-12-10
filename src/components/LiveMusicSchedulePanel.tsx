import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CalendarClock,
  CheckCircle2,
  Clock,
  Disc3,
  ListMusic,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Save,
  Shuffle,
  Trash2,
} from 'lucide-react';
import { LiveMusicQueueMode, LiveMusicScheduleState, MusicDaypartRecord } from '../types';
import { AdminTrackItem } from './RadioAdminWorkspace';
import { CANONICAL_MUSIC_GENRES } from '../../shared/musicGenres';

interface LiveMusicSchedulePanelProps {
  token: string;
  schedule?: LiveMusicScheduleState;
  tracks: AdminTrackItem[];
  onReloadOverview: () => Promise<void>;
  onRefreshGlobal: () => void;
}

const GENRE_OPTIONS = [...CANONICAL_MUSIC_GENRES];

function formatDuration(sec: number): string {
  const safe = Math.max(0, Math.round(sec || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const LiveMusicSchedulePanel: React.FC<LiveMusicSchedulePanelProps> = ({
  token,
  schedule,
  tracks,
  onReloadOverview,
  onRefreshGlobal,
}) => {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [modeDraft, setModeDraft] = useState<LiveMusicQueueMode>(schedule?.mode || 'scheduled');
  const [manualQueueDraft, setManualQueueDraft] = useState<number[]>(schedule?.manualQueueIds || []);
  const [overrideIdDraft, setOverrideIdDraft] = useState<string>(
    schedule?.daypartOverrideId ? String(schedule.daypartOverrideId) : ''
  );
  const [trackToAddId, setTrackToAddId] = useState<string>(() => (tracks[0] ? String(tracks[0].id) : ''));

  // Daypart editor state
  const [editingDaypartId, setEditingDaypartId] = useState<number | null>(null);
  const [dpName, setDpName] = useState('');
  const [dpStartHour, setDpStartHour] = useState('6');
  const [dpEndHour, setDpEndHour] = useState('12');
  const [dpGenres, setDpGenres] = useState<string[]>(['Zed Afro-Pop']);
  const [dpShuffle, setDpShuffle] = useState(false);
  const [dpActive, setDpActive] = useState(true);
  const [showDaypartForm, setShowDaypartForm] = useState(false);

  // Sync local drafts when schedule prop changes noticeably
  const scheduleSignature = `${schedule?.mode || ''}:${(schedule?.manualQueueIds || []).join(',')}:${
    schedule?.daypartOverrideId ?? ''
  }`;
  const [lastSig, setLastSig] = useState(scheduleSignature);
  if (scheduleSignature !== lastSig && schedule) {
    setLastSig(scheduleSignature);
    setModeDraft(schedule.mode);
    setManualQueueDraft(schedule.manualQueueIds || []);
    setOverrideIdDraft(schedule.daypartOverrideId ? String(schedule.daypartOverrideId) : '');
  }

  const trackById = useMemo(() => new Map(tracks.map((t) => [t.id, t])), [tracks]);
  const currentTrack = schedule?.currentTrackId ? trackById.get(schedule.currentTrackId) || null : null;
  const nextTrack = schedule?.nextTrackId ? trackById.get(schedule.nextTrackId) || null : null;
  const dayparts = schedule?.dayparts || [];
  const orderedIds = schedule?.orderedTrackIds || [];

  const apiCall = async (url: string, method: string, body: unknown, okText: string) => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const out = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(out.error || 'Could not update live music schedule');
      setFeedback({ type: 'ok', text: okText });
      await onReloadOverview();
      onRefreshGlobal();
    } catch (e) {
      setFeedback({ type: 'err', text: e instanceof Error ? e.message : 'Update failed' });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveQueueSettings = async (resetAnchor = false) => {
    await apiCall(
      '/api/admin/music-schedule/queue',
      'PUT',
      {
        mode: modeDraft,
        manualQueueIds: manualQueueDraft,
        daypartOverrideId: overrideIdDraft ? Number(overrideIdDraft) : null,
        resetAnchor,
      },
      resetAnchor ? 'Saved schedule and synced live broadcast clock.' : 'Live music schedule and queue saved.'
    );
  };

  const handleSkipToTrack = async (trackId: number, title: string) => {
    await apiCall(
      '/api/admin/music-schedule/skip-to',
      'POST',
      { trackId },
      `Switched Zoin Live Music Mix immediately to "${title}".`
    );
  };

  const moveQueueItem = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= manualQueueDraft.length) return;
    const copy = [...manualQueueDraft];
    [copy[index], copy[target]] = [copy[target], copy[index]];
    setManualQueueDraft(copy);
  };

  const addTrackToManualQueue = () => {
    const id = Number(trackToAddId);
    if (!id || manualQueueDraft.includes(id)) return;
    setManualQueueDraft((prev) => [...prev, id]);
  };

  const startEditDaypart = (dp: MusicDaypartRecord) => {
    setEditingDaypartId(dp.id);
    setDpName(dp.name);
    setDpStartHour(String(dp.startHour));
    setDpEndHour(String(dp.endHour));
    setDpGenres(dp.genres);
    setDpShuffle(dp.shuffleMode);
    setDpActive(dp.isActive);
    setShowDaypartForm(true);
  };

  const startNewDaypart = () => {
    setEditingDaypartId(null);
    setDpName('');
    setDpStartHour('12');
    setDpEndHour('16');
    setDpGenres(['Zed Afro-Pop']);
    setDpShuffle(false);
    setDpActive(true);
    setShowDaypartForm(true);
  };

  const handleSaveDaypart = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dpName.trim()) return;
    const payload = {
      name: dpName.trim(),
      startHour: Number(dpStartHour),
      endHour: Number(dpEndHour),
      genres: dpGenres,
      shuffleMode: dpShuffle,
      isActive: dpActive,
    };
    if (editingDaypartId) {
      await apiCall(
        `/api/admin/music-schedule/dayparts/${editingDaypartId}`,
        'PATCH',
        payload,
        `Updated daypart "${dpName.trim()}".`
      );
    } else {
      await apiCall('/api/admin/music-schedule/dayparts', 'POST', payload, `Added daypart "${dpName.trim()}".`);
    }
    setShowDaypartForm(false);
    setEditingDaypartId(null);
  };

  const handleToggleDaypartActive = async (dp: MusicDaypartRecord) => {
    await apiCall(
      `/api/admin/music-schedule/dayparts/${dp.id}`,
      'PATCH',
      { isActive: !dp.isActive },
      `${dp.name} ${!dp.isActive ? 'activated' : 'paused'}.`
    );
  };

  const handleDeleteDaypart = async (dp: MusicDaypartRecord) => {
    await apiCall(`/api/admin/music-schedule/dayparts/${dp.id}`, 'DELETE', undefined, `Removed daypart "${dp.name}".`);
  };

  return (
    <div className="space-y-5">
      {feedback && (
        <div
          className={`rounded-2xl border p-3.5 text-xs flex items-center gap-2 ${
            feedback.type === 'err'
              ? 'border-rose-400/35 bg-rose-500/15 text-rose-200'
              : 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
          }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Live On-Air Broadcast Deck */}
      <div className="rounded-3xl bg-[#12121A] border border-white/10 p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-white/10">
          <div className="flex items-start gap-3">
            <div className="h-11 w-11 rounded-2xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center shrink-0">
              <CalendarClock className="h-5 w-5 text-emerald-400" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-white">Live Music Schedule & Queue Control</h2>
              <p className="text-xs text-[#9E97B0] mt-0.5">
                Control what plays live on Zoin Live Music Mix across all listeners using Central Africa Time (CAT) dayparts or a pinned song queue.
              </p>
            </div>
          </div>
          <div className="text-xs font-mono-num px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-emerald-300 shrink-0">
            {schedule?.catTimeLabel || 'Lusaka CAT'} · {schedule?.activeDaypart?.name || 'All Genres'}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-2xl bg-[#171722] border border-emerald-400/25 p-4 flex items-center gap-3.5">
            <div className="h-12 w-12 rounded-xl bg-emerald-500/15 flex items-center justify-center shrink-0">
              <Radio className="h-6 w-6 text-emerald-400" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">On Air Right Now</div>
              <div className="text-sm font-bold text-white truncate mt-0.5">
                {currentTrack ? currentTrack.title : 'No playable tracks yet'}
              </div>
              <div className="text-xs text-[#B9AECB] truncate">
                {currentTrack
                  ? `${currentTrack.artist_name} · ${currentTrack.genre || 'Music'} · ${formatDuration(
                      schedule?.trackElapsedSec || 0
                    )} / ${formatDuration(currentTrack.duration_sec)}`
                  : 'Upload tracks in Music Library'}
              </div>
            </div>
          </div>

          <div className="rounded-2xl bg-[#171722] border border-white/10 p-4 flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">Next Scheduled Song</div>
              <div className="text-sm font-bold text-white truncate mt-0.5">
                {nextTrack ? nextTrack.title : 'Waiting on queue'}
              </div>
              <div className="text-xs text-[#B9AECB] truncate">
                {nextTrack ? `${nextTrack.artist_name} · ${nextTrack.genre || 'Music'}` : '—'}
              </div>
            </div>
            {nextTrack && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSkipToTrack(nextTrack.id, nextTrack.title)}
                className="min-h-[40px] px-3.5 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 shrink-0 disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>Play Now</span>
              </button>
            )}
          </div>
        </div>

        {/* Rotation Mode + Override Controls */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
          <div className="lg:col-span-6 space-y-1.5">
            <label className="text-xs font-semibold text-white/80 block">Live Station Mode</label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'scheduled' as const, label: 'CAT Schedule', Icon: Clock },
                { id: 'manual' as const, label: 'Manual Queue', Icon: ListMusic },
                { id: 'all_shuffled' as const, label: 'Hourly Shuffle', Icon: Shuffle },
              ].map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setModeDraft(id)}
                  className={`min-h-[42px] px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 ${
                    modeDraft === id
                      ? 'bg-emerald-500 text-slate-950 border-emerald-400 font-bold'
                      : 'bg-white/5 border-white/10 text-white/75 hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-3 space-y-1.5">
            <label className="text-xs font-semibold text-white/80 block">Active Daypart Override</label>
            <select
              value={overrideIdDraft}
              onChange={(e) => setOverrideIdDraft(e.target.value)}
              className="w-full min-h-[42px] rounded-xl bg-[#171722] border border-white/15 px-3 text-xs text-white"
            >
              <option value="">Auto (Follow CAT Clock)</option>
              {dayparts.map((dp) => (
                <option key={dp.id} value={String(dp.id)}>
                  {dp.name} ({String(dp.startHour).padStart(2, '0')}:00–{String(dp.endHour).padStart(2, '0')}:00)
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-3 flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSaveQueueSettings(false)}
              className="flex-1 min-h-[42px] px-4 rounded-xl bg-white text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              <span>Save Live</span>
            </button>
            <button
              type="button"
              disabled={busy}
              title="Reset live clock anchor to start from top of rotation now"
              onClick={() => void handleSaveQueueSettings(true)}
              className="min-h-[42px] px-3 rounded-xl bg-white/10 border border-white/15 text-white text-xs font-semibold flex items-center justify-center gap-1 hover:bg-white/15 disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Pinned Queue & Full Live Rotation */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-6 rounded-3xl bg-[#12121A] border border-white/10 p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-bold text-white">Pinned Live Queue</h3>
              <p className="text-xs text-[#9E97B0]">
                Pinned songs play first in exact order before daypart rotation. Click Play Now on any song to put it live immediately.
              </p>
            </div>
            {manualQueueDraft.length > 0 && (
              <button
                type="button"
                onClick={() => setManualQueueDraft([])}
                className="min-h-[34px] px-2.5 rounded-lg bg-white/5 border border-white/10 text-[11px] text-white/75 hover:text-white shrink-0"
              >
                Clear
              </button>
            )}
          </div>

          <div className="flex gap-2">
            <select
              value={trackToAddId}
              onChange={(e) => setTrackToAddId(e.target.value)}
              className="flex-1 min-h-[42px] rounded-xl bg-[#171722] border border-white/15 px-3 text-xs text-white"
            >
              {tracks.map((tr) => (
                <option key={tr.id} value={String(tr.id)}>
                  {tr.title} — {tr.artist_name} ({tr.genre || 'Music'})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={addTrackToManualQueue}
              className="min-h-[42px] px-4 rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs flex items-center gap-1.5 shrink-0"
            >
              <Plus className="h-4 w-4" />
              <span>Pin Song</span>
            </button>
          </div>

          <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
            {manualQueueDraft.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/15 p-5 text-center text-xs text-[#9E97B0]">
                No pinned songs right now. The station is following your active CAT Daypart schedule automatically.
              </div>
            ) : (
              manualQueueDraft.map((id, idx) => {
                const tr = trackById.get(id);
                if (!tr) return null;
                const isLiveNow = schedule?.currentTrackId === id;
                return (
                  <div
                    key={id}
                    className={`rounded-2xl border p-3 flex items-center justify-between gap-2 text-xs ${
                      isLiveNow ? 'border-emerald-400/45 bg-emerald-500/10' : 'border-white/10 bg-[#171722]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-mono-num text-[11px] font-bold text-white/50 w-5">{idx + 1}.</span>
                      <div className="min-w-0">
                        <div className="font-semibold text-white truncate">{tr.title}</div>
                        <div className="text-[11px] text-[#9E97B0] truncate">
                          {tr.artist_name} · {tr.genre || 'Music'}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSkipToTrack(tr.id, tr.title)}
                        className="h-8 px-2.5 rounded-lg bg-amber-400/15 border border-amber-400/35 text-amber-200 font-semibold text-[11px] hover:bg-amber-400/25"
                      >
                        Go Live
                      </button>
                      <button
                        type="button"
                        onClick={() => moveQueueItem(idx, -1)}
                        disabled={idx === 0}
                        aria-label="Move up"
                        className="h-8 w-8 rounded-lg bg-white/5 hover:bg-white/10 flex items-center justify-center disabled:opacity-30"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveQueueItem(idx, 1)}
                        disabled={idx === manualQueueDraft.length - 1}
                        aria-label="Move down"
                        className="h-8 w-8 rounded-lg bg-white/5 hover:bg-white/10 flex items-center justify-center disabled:opacity-30"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setManualQueueDraft((prev) => prev.filter((item) => item !== id))}
                        aria-label="Remove from queue"
                        className="h-8 w-8 rounded-lg bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 flex items-center justify-center"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="pt-2 border-t border-white/10">
            <div className="text-[11px] font-semibold text-white/70 mb-2">
              Effective Live Order ({orderedIds.length} songs)
            </div>
            <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
              {orderedIds.slice(0, 12).map((id, i) => {
                const tr = trackById.get(id);
                if (!tr) return null;
                const live = schedule?.currentTrackId === id;
                return (
                  <button
                    key={id}
                    type="button"
                    disabled={busy}
                    onClick={() => void handleSkipToTrack(id, tr.title)}
                    title="Click to jump Zoin Live Music Mix to this song"
                    className={`px-2.5 py-1 rounded-lg border text-[11px] flex items-center gap-1 ${
                      live
                        ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200 font-bold'
                        : 'border-white/10 bg-white/5 text-white/75 hover:bg-white/10'
                    }`}
                  >
                    <Disc3 className={`h-3 w-3 ${live ? 'animate-spin' : ''}`} />
                    <span className="truncate max-w-[140px]">
                      {i + 1}. {tr.title}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* CAT Daypart Programming Schedule */}
        <div className="xl:col-span-6 rounded-3xl bg-[#12121A] border border-white/10 p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-bold text-white">CAT Daypart Music Blocks</h3>
              <p className="text-xs text-[#9E97B0]">Automatically shift genres by Lusaka time of day.</p>
            </div>
            <button
              type="button"
              onClick={startNewDaypart}
              className="min-h-[38px] px-3.5 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Block</span>
            </button>
          </div>

          {showDaypartForm && (
            <form onSubmit={handleSaveDaypart} className="rounded-2xl bg-[#171722] border border-amber-400/30 p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  required
                  value={dpName}
                  onChange={(e) => setDpName(e.target.value)}
                  placeholder="Block name (e.g. Weekend Praise)"
                  className="sm:col-span-1 min-h-[40px] rounded-xl bg-white/5 border border-white/15 px-3 text-xs text-white"
                />
                <div className="flex items-center gap-2">
                  <label className="text-[11px] text-white/65 shrink-0">From</label>
                  <input
                    type="number"
                    min={0}
                    max={23}
                    value={dpStartHour}
                    onChange={(e) => setDpStartHour(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl bg-white/5 border border-white/15 px-2.5 text-xs font-mono-num text-white"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <label className="text-[11px] text-white/65 shrink-0">To</label>
                  <input
                    type="number"
                    min={0}
                    max={23}
                    value={dpEndHour}
                    onChange={(e) => setDpEndHour(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl bg-white/5 border border-white/15 px-2.5 text-xs font-mono-num text-white"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] text-white/70">Select matching genres:</div>
                <div className="flex flex-wrap gap-1.5">
                  {GENRE_OPTIONS.map((g) => {
                    const selected = dpGenres.includes(g);
                    return (
                      <button
                        key={g}
                        type="button"
                        onClick={() =>
                          setDpGenres((prev) =>
                            selected ? prev.filter((item) => item !== g) : [...prev, g]
                          )
                        }
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium ${
                          selected
                            ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                            : 'bg-white/5 border-white/10 text-white/65'
                        }`}
                      >
                        {g}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-4 text-xs text-white/80">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={dpShuffle} onChange={(e) => setDpShuffle(e.target.checked)} />
                    <span>Hourly shuffle</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={dpActive} onChange={(e) => setDpActive(e.target.checked)} />
                    <span>Active</span>
                  </label>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowDaypartForm(false)}
                    className="min-h-[36px] px-3 rounded-xl bg-white/10 text-xs text-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="min-h-[36px] px-4 rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs"
                  >
                    {editingDaypartId ? 'Update Block' : 'Create Block'}
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="space-y-2.5">
            {dayparts.map((dp) => {
              const isCurrent = schedule?.activeDaypart?.id === dp.id;
              return (
                <div
                  key={dp.id}
                  className={`rounded-2xl border p-3.5 space-y-2 text-xs ${
                    isCurrent ? 'border-emerald-400/45 bg-emerald-500/10' : 'border-white/10 bg-[#171722]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-white truncate">{dp.name}</span>
                        {isCurrent && (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-500/25 text-emerald-200 text-[10px] font-bold">
                            Active Now
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono-num text-amber-300 mt-0.5">
                        {String(dp.startHour).padStart(2, '0')}:00 – {String(dp.endHour).padStart(2, '0')}:00 CAT
                        {dp.shuffleMode ? ' · Shuffled' : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => startEditDaypart(dp)}
                        className="h-8 px-2.5 rounded-lg bg-white/10 text-white text-[11px] font-semibold hover:bg-white/15"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleToggleDaypartActive(dp)}
                        className={`h-8 px-2.5 rounded-lg text-[11px] font-semibold ${
                          dp.isActive ? 'bg-emerald-500/20 text-emerald-200' : 'bg-white/5 text-white/60'
                        }`}
                      >
                        {dp.isActive ? 'On' : 'Paused'}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDeleteDaypart(dp)}
                        aria-label={`Delete ${dp.name}`}
                        className="h-8 w-8 rounded-lg bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 flex items-center justify-center"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  {dp.genres.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {dp.genres.map((g) => (
                        <span key={g} className="px-2 py-0.5 rounded-md bg-white/5 border border-white/10 text-[10px] text-white/75">
                          {g}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

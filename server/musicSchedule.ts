import { Router, Request, Response, NextFunction } from 'express';
import { DatabaseSync } from 'node:sqlite';
import { getCatClockSnapshot } from './clock.ts';
import { getSettingString } from './ledger.ts';
import { normalizeCanonicalGenre } from '../shared/musicGenres.ts';

export type LiveMusicQueueMode = 'scheduled' | 'manual' | 'all_shuffled';

export interface MusicDaypartRecord {
  id: number;
  name: string;
  startHour: number;
  endHour: number;
  genres: string[];
  trackIds: number[];
  shuffleMode: boolean;
  isActive: boolean;
  sortOrder: number;
}

export interface LiveMusicScheduleState {
  mode: LiveMusicQueueMode;
  catHour: number;
  catTimeLabel: string;
  activeDaypart: MusicDaypartRecord | null;
  daypartOverrideId: number | null;
  manualQueueIds: number[];
  orderedTrackIds: number[];
  anchorEpochSec: number;
  currentTrackId: number | null;
  currentTrackIndex: number;
  trackElapsedSec: number;
  nextTrackId: number | null;
  dayparts: MusicDaypartRecord[];
}

interface TrackScheduleRow {
  id: number;
  duration_sec: number;
  genre: string | null;
  plays_count: number;
}

interface DaypartRow {
  id: number;
  name: string;
  start_hour: number;
  end_hour: number;
  genres_json: string;
  track_ids_json: string;
  shuffle_mode: number;
  is_active: number;
  sort_order: number;
}

function parseJsonNumArray(raw: string | null | undefined): number[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown[];
    if (!Array.isArray(parsed)) return [];
    return parsed.map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0);
  } catch {
    return [];
  }
}

function parseJsonStringArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown[];
    if (!Array.isArray(parsed)) return [];
    return parsed.map((x) => String(x).trim()).filter(Boolean);
  } catch {
    return [];
  }
}

function mapDaypartRow(r: DaypartRow): MusicDaypartRecord {
  return {
    id: r.id,
    name: r.name,
    startHour: r.start_hour,
    endHour: r.end_hour,
    genres: parseJsonStringArray(r.genres_json),
    trackIds: parseJsonNumArray(r.track_ids_json),
    shuffleMode: r.shuffle_mode === 1,
    isActive: r.is_active === 1,
    sortOrder: r.sort_order,
  };
}

function hourMatchesDaypart(catHour: number, startHour: number, endHour: number): boolean {
  if (startHour === endHour) return true;
  if (startHour < endHour) {
    return catHour >= startHour && catHour < endHour;
  }
  return catHour >= startHour || catHour < endHour;
}

function deterministicSeededOrder(ids: number[], seed: number): number[] {
  const arr = [...ids];
  let s = seed >>> 0;
  for (let i = arr.length - 1; i > 0; i -= 1) {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    const j = s % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function resolveLiveMusicSchedule(db: DatabaseSync): LiveMusicScheduleState {
  const rawHourOverride = getSettingString(db, 'broadcast_cat_hour_override', '').trim();
  const parsedHourOverride = Number(rawHourOverride);
  const catHourOverride =
    rawHourOverride !== '' &&
    Number.isInteger(parsedHourOverride) &&
    parsedHourOverride >= 0 &&
    parsedHourOverride <= 23
      ? parsedHourOverride
      : null;
  const cat = getCatClockSnapshot(new Date(), catHourOverride);
  const modeRaw = getSettingString(db, 'live_music_queue_mode', 'scheduled');
  const mode: LiveMusicQueueMode =
    modeRaw === 'manual' || modeRaw === 'all_shuffled' ? modeRaw : 'scheduled';

  const manualRaw = getSettingString(db, 'live_music_manual_queue', '[]');
  const manualQueueIds = parseJsonNumArray(manualRaw);

  const anchorEpochSec = Math.max(0, Number(getSettingString(db, 'live_music_anchor_epoch', '0')) || 0);
  const overrideRaw = getSettingString(db, 'live_music_daypart_override_id', '').trim();
  const daypartOverrideId = overrideRaw ? Number(overrideRaw) || null : null;

  const daypartRows = db
    .prepare('SELECT * FROM radio_music_dayparts ORDER BY sort_order ASC, id ASC')
    .all() as unknown as DaypartRow[];
  const dayparts = daypartRows.map(mapDaypartRow);

  const activeDayparts = dayparts.filter((d) => d.isActive);
  let activeDaypart: MusicDaypartRecord | null = null;
  if (daypartOverrideId) {
    activeDaypart = activeDayparts.find((d) => d.id === daypartOverrideId) || null;
  }
  if (!activeDaypart) {
    activeDaypart =
      activeDayparts.find((d) => hourMatchesDaypart(cat.catHour, d.startHour, d.endHour)) ||
      activeDayparts[0] ||
      null;
  }

  const allTracks = db
    .prepare("SELECT id, duration_sec, genre, plays_count FROM tracks WHERE COALESCE(status, 'approved') = 'approved' ORDER BY id DESC")
    .all() as unknown as TrackScheduleRow[];
  const trackById = new Map(allTracks.map((t) => [t.id, t]));

  const orderedSet = new Set<number>();
  const pushValid = (id: number) => {
    if (trackById.has(id) && !orderedSet.has(id)) {
      orderedSet.add(id);
    }
  };

  if (mode === 'manual') {
    for (const id of manualQueueIds) pushValid(id);
    for (const tr of allTracks) pushValid(tr.id);
  } else if (mode === 'all_shuffled') {
    const hourBucket = Math.floor(Date.now() / 3600_000);
    const shuffled = deterministicSeededOrder(
      allTracks.map((t) => t.id),
      hourBucket + anchorEpochSec
    );
    for (const id of shuffled) pushValid(id);
  } else {
    // 'scheduled': pinned manual items first if present, then active CAT daypart tracks/genres, then remainder
    for (const id of manualQueueIds) pushValid(id);

    if (activeDaypart) {
      let daypartExplicit = [...activeDaypart.trackIds];
      if (activeDaypart.shuffleMode && daypartExplicit.length > 1) {
        daypartExplicit = deterministicSeededOrder(daypartExplicit, cat.catHour + activeDaypart.id);
      }
      for (const id of daypartExplicit) pushValid(id);

      const lowerGenres = activeDaypart.genres.map((g) => normalizeCanonicalGenre(g).toLowerCase());
      if (lowerGenres.length > 0) {
        const genreMatches = allTracks
          .filter((tr) => {
            const rawTg = (tr.genre || '').toLowerCase();
            const canonTg = normalizeCanonicalGenre(tr.genre).toLowerCase();
            return (
              (rawTg || canonTg) &&
              lowerGenres.some(
                (g) => canonTg === g || rawTg.includes(g) || g.includes(rawTg) || canonTg.includes(g)
              )
            );
          })
          .map((t) => t.id);

        const orderedGenreIds = activeDaypart.shuffleMode
          ? deterministicSeededOrder(genreMatches, cat.catHour + activeDaypart.id)
          : genreMatches;
        for (const id of orderedGenreIds) pushValid(id);
      }
    }

    // Also include tracks from approved/submitted playlists before fallback tracks
    const approvedPlaylists = db
      .prepare(`SELECT track_ids_json FROM playlists WHERE radio_status IN ('approved', 'submitted') ORDER BY upvotes DESC, id DESC`)
      .all() as Array<{ track_ids_json: string }>;
    for (const pl of approvedPlaylists) {
      for (const id of parseJsonNumArray(pl.track_ids_json)) pushValid(id);
    }

    for (const tr of allTracks) pushValid(tr.id);
  }

  const orderedTrackIds = Array.from(orderedSet);

  let currentTrackId: number | null = null;
  let currentTrackIndex = 0;
  let trackElapsedSec = 0;
  let nextTrackId: number | null = null;

  if (orderedTrackIds.length > 0) {
    const durations = orderedTrackIds.map((id) => {
      const raw = Number(trackById.get(id)?.duration_sec || 180);
      return Math.max(45, Math.min(900, raw));
    });
    const totalCycleSec = durations.reduce((acc, d) => acc + d, 0) || 180;
    const nowEpochSec = Math.floor(Date.now() / 1000);
    const effectiveElapsed = Math.max(0, nowEpochSec - anchorEpochSec);
    let cursor = effectiveElapsed % totalCycleSec;

    for (let i = 0; i < orderedTrackIds.length; i += 1) {
      const dur = durations[i];
      if (cursor < dur) {
        currentTrackIndex = i;
        currentTrackId = orderedTrackIds[i];
        trackElapsedSec = cursor;
        nextTrackId = orderedTrackIds[(i + 1) % orderedTrackIds.length] ?? null;
        break;
      }
      cursor -= dur;
    }

    if (currentTrackId === null) {
      currentTrackId = orderedTrackIds[0];
      currentTrackIndex = 0;
      trackElapsedSec = 0;
      nextTrackId = orderedTrackIds[1 % orderedTrackIds.length] ?? null;
    }
  }

  return {
    mode,
    catHour: cat.catHour,
    catTimeLabel: cat.catTimeStr,
    activeDaypart,
    daypartOverrideId,
    manualQueueIds,
    orderedTrackIds,
    anchorEpochSec,
    currentTrackId,
    currentTrackIndex,
    trackElapsedSec,
    nextTrackId,
    dayparts,
  };
}

function upsertSetting(db: DatabaseSync, key: string, value: string, description: string) {
  db.prepare(
    `INSERT INTO settings (key, value, description, updated_at)
     VALUES (?, ?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  ).run(key, value, description);
}

interface AuthLikeRequest extends Request {
  user?: { id: number };
}

export function createMusicScheduleRouter(
  db: DatabaseSync,
  requireAdmin: (req: Request, res: Response, next: NextFunction) => void,
  checkpointDb: (db: DatabaseSync) => void,
  writeAuditLog: (
    db: DatabaseSync,
    actorUserId: number | null,
    actorRole: string,
    action: string,
    targetType: string,
    targetId: string | number,
    details?: Record<string, unknown>
  ) => void
): Router {
  const router = Router();
  router.use(requireAdmin);

  router.get('/', (_req, res) => {
    res.json({ ok: true, schedule: resolveLiveMusicSchedule(db) });
  });

  router.put('/queue', (req: AuthLikeRequest, res) => {
    try {
      const { mode, manualQueueIds, daypartOverrideId, resetAnchor } = req.body as {
        mode?: LiveMusicQueueMode;
        manualQueueIds?: number[];
        daypartOverrideId?: number | null;
        resetAnchor?: boolean;
      };

      if (mode && (mode === 'scheduled' || mode === 'manual' || mode === 'all_shuffled')) {
        upsertSetting(db, 'live_music_queue_mode', mode, 'Live music rotation mode');
      }

      if (Array.isArray(manualQueueIds)) {
        const cleanIds = manualQueueIds
          .map((x) => Number(x))
          .filter((n) => Number.isInteger(n) && n > 0);
        const deduped = Array.from(new Set(cleanIds));
        upsertSetting(db, 'live_music_manual_queue', JSON.stringify(deduped), 'Ordered JSON array of track IDs pinned for live music');
      }

      if (daypartOverrideId !== undefined) {
        upsertSetting(
          db,
          'live_music_daypart_override_id',
          daypartOverrideId ? String(Number(daypartOverrideId)) : '',
          'Optional active daypart ID overriding CAT time-of-day music schedule'
        );
      }

      if (resetAnchor) {
        upsertSetting(
          db,
          'live_music_anchor_epoch',
          String(Math.floor(Date.now() / 1000)),
          'Unix epoch seconds anchoring synchronized live music playback'
        );
      }

      writeAuditLog(db, req.user?.id ?? null, 'admin', 'UPDATE_MUSIC_SCHEDULE_QUEUE', 'radio_music_schedule', 'live', {
        mode,
        count: Array.isArray(manualQueueIds) ? manualQueueIds.length : undefined,
        daypartOverrideId,
      });
      checkpointDb(db);

      res.json({ ok: true, schedule: resolveLiveMusicSchedule(db) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Could not update music queue' });
    }
  });

  router.post('/skip-to', (req: AuthLikeRequest, res) => {
    try {
      const { trackId } = req.body as { trackId?: number };
      const targetId = Number(trackId);
      if (!Number.isInteger(targetId) || targetId <= 0) {
        res.status(400).json({ error: 'Valid trackId is required' });
        return;
      }

      const exists = db
        .prepare("SELECT id, title, COALESCE(status, 'approved') as status FROM tracks WHERE id = ?")
        .get(targetId) as { id: number; title: string; status: string } | undefined;
      if (!exists) {
        res.status(404).json({ error: 'Track not found' });
        return;
      }
      if (exists.status !== 'approved') {
        res.status(400).json({ error: 'Only approved tracks can be aired live. Approve this track first.' });
        return;
      }

      const current = resolveLiveMusicSchedule(db);
      const nextQueue = [targetId, ...current.orderedTrackIds.filter((id) => id !== targetId)];
      upsertSetting(db, 'live_music_manual_queue', JSON.stringify(nextQueue), 'Ordered JSON array of track IDs pinned for live music');
      upsertSetting(db, 'live_music_queue_mode', 'manual', 'Live music rotation mode');
      upsertSetting(db, 'live_music_anchor_epoch', String(Math.floor(Date.now() / 1000)), 'Synchronized live music anchor');

      writeAuditLog(db, req.user?.id ?? null, 'admin', 'LIVE_MUSIC_SKIP_TO_TRACK', 'track', targetId, {
        title: exists.title,
      });
      checkpointDb(db);

      res.json({ ok: true, schedule: resolveLiveMusicSchedule(db) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Could not switch live track' });
    }
  });

  router.post('/pin', (req: AuthLikeRequest, res) => {
    try {
      const { trackId } = req.body as { trackId?: number };
      const targetId = Number(trackId);
      if (!Number.isInteger(targetId) || targetId <= 0) {
        res.status(400).json({ error: 'Valid trackId is required' });
        return;
      }

      const exists = db
        .prepare("SELECT id, title, COALESCE(status, 'approved') as status FROM tracks WHERE id = ?")
        .get(targetId) as { id: number; title: string; status: string } | undefined;
      if (!exists) {
        res.status(404).json({ error: 'Track not found' });
        return;
      }
      if (exists.status !== 'approved') {
        res.status(400).json({ error: 'Only approved tracks can be pinned to the live queue.' });
        return;
      }

      const current = resolveLiveMusicSchedule(db);
      const nextManual = Array.from(new Set([...current.manualQueueIds.filter((id) => id !== targetId), targetId]));
      upsertSetting(
        db,
        'live_music_manual_queue',
        JSON.stringify(nextManual),
        'Ordered JSON array of track IDs pinned for live music'
      );

      writeAuditLog(db, req.user?.id ?? null, 'admin', 'PIN_TRACK_TO_LIVE_QUEUE', 'track', targetId, {
        title: exists.title,
      });
      checkpointDb(db);

      res.json({ ok: true, schedule: resolveLiveMusicSchedule(db) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Could not pin track to queue' });
    }
  });

  router.post('/dayparts', (req: AuthLikeRequest, res) => {
    try {
      const { name, startHour, endHour, genres, trackIds, shuffleMode, isActive } = req.body as {
        name?: string;
        startHour?: number;
        endHour?: number;
        genres?: string[];
        trackIds?: number[];
        shuffleMode?: boolean;
        isActive?: boolean;
      };

      if (!name || !name.trim()) {
        res.status(400).json({ error: 'Daypart name is required' });
        return;
      }

      const sh = Math.max(0, Math.min(23, Number(startHour ?? 6)));
      const eh = Math.max(0, Math.min(23, Number(endHour ?? 12)));
      const cleanGenres = Array.isArray(genres) ? genres.map((g) => String(g).trim()).filter(Boolean) : [];
      const cleanTracks = Array.isArray(trackIds)
        ? Array.from(new Set(trackIds.map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0)))
        : [];
      const maxOrder = (db.prepare('SELECT COALESCE(MAX(sort_order), 0) as m FROM radio_music_dayparts').get() as { m: number }).m;

      const ins = db
        .prepare(
          `INSERT INTO radio_music_dayparts (name, start_hour, end_hour, genres_json, track_ids_json, shuffle_mode, is_active, sort_order)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          name.trim(),
          sh,
          eh,
          JSON.stringify(cleanGenres),
          JSON.stringify(cleanTracks),
          shuffleMode ? 1 : 0,
          isActive === false ? 0 : 1,
          maxOrder + 1
        );

      writeAuditLog(db, req.user?.id ?? null, 'admin', 'CREATE_MUSIC_DAYPART', 'radio_music_daypart', Number(ins.lastInsertRowid), {
        name: name.trim(),
        sh,
        eh,
      });
      checkpointDb(db);

      res.json({ ok: true, id: Number(ins.lastInsertRowid), schedule: resolveLiveMusicSchedule(db) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Could not create music daypart' });
    }
  });

  router.patch('/dayparts/:id', (req: AuthLikeRequest, res) => {
    try {
      const id = Number(req.params.id);
      const existing = db.prepare('SELECT * FROM radio_music_dayparts WHERE id = ?').get(id) as DaypartRow | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Daypart not found' });
        return;
      }

      const { name, startHour, endHour, genres, trackIds, shuffleMode, isActive } = req.body as {
        name?: string;
        startHour?: number;
        endHour?: number;
        genres?: string[];
        trackIds?: number[];
        shuffleMode?: boolean;
        isActive?: boolean;
      };

      const nextName = name !== undefined && name.trim() ? name.trim() : existing.name;
      const nextStart = startHour !== undefined ? Math.max(0, Math.min(23, Number(startHour))) : existing.start_hour;
      const nextEnd = endHour !== undefined ? Math.max(0, Math.min(23, Number(endHour))) : existing.end_hour;
      const nextGenres = Array.isArray(genres)
        ? JSON.stringify(genres.map((g) => String(g).trim()).filter(Boolean))
        : existing.genres_json;
      const nextTracks = Array.isArray(trackIds)
        ? JSON.stringify(Array.from(new Set(trackIds.map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0))))
        : existing.track_ids_json;
      const nextShuffle = shuffleMode !== undefined ? (shuffleMode ? 1 : 0) : existing.shuffle_mode;
      const nextActive = isActive !== undefined ? (isActive ? 1 : 0) : existing.is_active;

      db.prepare(
        `UPDATE radio_music_dayparts
         SET name = ?, start_hour = ?, end_hour = ?, genres_json = ?, track_ids_json = ?, shuffle_mode = ?, is_active = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(nextName, nextStart, nextEnd, nextGenres, nextTracks, nextShuffle, nextActive, id);

      writeAuditLog(db, req.user?.id ?? null, 'admin', 'UPDATE_MUSIC_DAYPART', 'radio_music_daypart', id, { name: nextName });
      checkpointDb(db);

      res.json({ ok: true, schedule: resolveLiveMusicSchedule(db) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Could not update music daypart' });
    }
  });

  router.delete('/dayparts/:id', (req: AuthLikeRequest, res) => {
    const id = Number(req.params.id);
    db.prepare('DELETE FROM radio_music_dayparts WHERE id = ?').run(id);
    const currentOverride = getSettingString(db, 'live_music_daypart_override_id', '');
    if (currentOverride === String(id)) {
      upsertSetting(db, 'live_music_daypart_override_id', '', 'Cleared deleted daypart override');
    }
    writeAuditLog(db, req.user?.id ?? null, 'admin', 'DELETE_MUSIC_DAYPART', 'radio_music_daypart', id);
    checkpointDb(db);
    res.json({ ok: true, schedule: resolveLiveMusicSchedule(db) });
  });

  return router;
}

import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, SQLInputValue } from 'node:sqlite';
import { withTransaction } from './ledger.ts';

export interface DuplicateTrackMatch {
  id: number;
  title: string;
  artist_name: string;
  matchedBy: 'sha256' | 'artist_title';
}

export function findDuplicateTrack(
  db: DatabaseSync,
  opts: {
    audioSha256?: string | null;
    title?: string | null;
    artistName?: string | null;
    excludeTrackId?: number | null;
  }
): DuplicateTrackMatch | null {
  const cleanHash = opts.audioSha256?.trim().toLowerCase();
  if (cleanHash && /^[a-f0-9]{64}$/.test(cleanHash)) {
    const hashRow = db
      .prepare(
        `SELECT t.id, t.title, COALESCE(a.name, 'Zambian Artist') as artist_name
         FROM tracks t LEFT JOIN artists a ON a.id = t.artist_id
         WHERE lower(t.audio_sha256) = ?
           AND (? IS NULL OR t.id != ?)
         LIMIT 1`
      )
      .get(cleanHash, opts.excludeTrackId ?? null, opts.excludeTrackId ?? null) as
      | { id: number; title: string; artist_name: string }
      | undefined;
    if (hashRow) {
      return { ...hashRow, matchedBy: 'sha256' };
    }
  }

  const cleanTitle = opts.title?.trim();
  const cleanArtist = opts.artistName?.trim();
  if (
    cleanTitle &&
    cleanArtist &&
    cleanTitle.toLowerCase() !== 'untitled track' &&
    cleanArtist.toLowerCase() !== 'zambian artist'
  ) {
    const nameRow = db
      .prepare(
        `SELECT t.id, t.title, COALESCE(a.name, 'Zambian Artist') as artist_name
         FROM tracks t JOIN artists a ON a.id = t.artist_id
         WHERE lower(trim(t.title)) = lower(trim(?))
           AND lower(trim(a.name)) = lower(trim(?))
           AND (? IS NULL OR t.id != ?)
         LIMIT 1`
      )
      .get(cleanTitle, cleanArtist, opts.excludeTrackId ?? null, opts.excludeTrackId ?? null) as
      | { id: number; title: string; artist_name: string }
      | undefined;
    if (nameRow) {
      return { ...nameRow, matchedBy: 'artist_title' };
    }
  }

  return null;
}

export function safeDeleteUnreferencedUpload(
  db: DatabaseSync,
  fileUrl: string | null | undefined,
  uploadsDir: string
): void {
  if (!fileUrl || !fileUrl.startsWith('/uploads/')) return;
  const normalizedRel = fileUrl.replace(/^\/uploads\//, '').replace(/\\/g, '/');
  const uploadsRoot = path.resolve(uploadsDir);
  const candidate = path.resolve(uploadsRoot, normalizedRel);
  if (!candidate.startsWith(uploadsRoot + path.sep)) return;

  const refTrack = db
    .prepare('SELECT id FROM tracks WHERE audio_url = ? OR low_data_audio_url = ? OR cover_image_url = ? LIMIT 1')
    .get(fileUrl, fileUrl, fileUrl) as { id: number } | undefined;
  if (refTrack) return;

  const refChannel = db
    .prepare('SELECT id FROM radio_channels WHERE cover_image_url = ? LIMIT 1')
    .get(fileUrl) as { id: number } | undefined;
  if (refChannel) return;

  const refPlaylist = db
    .prepare('SELECT id FROM playlists WHERE cover_image_url = ? LIMIT 1')
    .get(fileUrl) as { id: number } | undefined;
  if (refPlaylist) return;

  const refAdvert = db
    .prepare('SELECT id FROM radio_adverts WHERE image_url = ? OR audio_url = ? OR gallery_images_json LIKE ? LIMIT 1')
    .get(fileUrl, fileUrl, `%${fileUrl}%`) as { id: number } | undefined;
  if (refAdvert) return;

  try {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      fs.unlinkSync(candidate);
    }
  } catch {
    // Non-fatal filesystem cleanup
  }
}

export function scrubTrackIdsFromLiveQueuesInTx(db: DatabaseSync, targetIdSet: Set<number>): void {
  if (targetIdSet.size === 0) return;

  const scrubJsonArray = (raw: string | null | undefined): string | null => {
    try {
      const parsed = JSON.parse(raw || '[]') as unknown[];
      if (!Array.isArray(parsed)) return null;
      const filtered = parsed.filter((tid) => !targetIdSet.has(Number(tid)));
      if (filtered.length !== parsed.length) {
        return JSON.stringify(filtered);
      }
    } catch {
      // ignore invalid JSON
    }
    return null;
  };

  const manualQueueSetting = db
    .prepare("SELECT value FROM settings WHERE key = 'live_music_manual_queue'")
    .get() as { value: string } | undefined;
  if (manualQueueSetting) {
    const nextVal = scrubJsonArray(manualQueueSetting.value);
    if (nextVal !== null) {
      db.prepare("UPDATE settings SET value = ?, updated_at = datetime('now') WHERE key = 'live_music_manual_queue'").run(
        nextVal
      );
    }
  }

  const dayparts = db.prepare('SELECT id, track_ids_json FROM radio_music_dayparts').all() as Array<{
    id: number;
    track_ids_json: string;
  }>;
  for (const dp of dayparts) {
    const nextVal = scrubJsonArray(dp.track_ids_json);
    if (nextVal !== null) {
      db.prepare("UPDATE radio_music_dayparts SET track_ids_json = ?, updated_at = datetime('now') WHERE id = ?").run(
        nextVal,
        dp.id
      );
    }
  }
}

export function deleteTracksInDb(
  db: DatabaseSync,
  trackIds: number[],
  uploadsDir: string
): Array<{ id: number; title: string }> {
  const uniqueIds = Array.from(new Set(trackIds.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n > 0)));
  if (uniqueIds.length === 0) return [];

  const placeholders = uniqueIds.map(() => '?').join(',');
  const targets = db
    .prepare(`SELECT id, title, audio_url, low_data_audio_url, cover_image_url FROM tracks WHERE id IN (${placeholders})`)
    .all(...uniqueIds) as Array<{
    id: number;
    title: string;
    audio_url: string | null;
    low_data_audio_url: string | null;
    cover_image_url: string | null;
  }>;

  if (targets.length === 0) return [];
  const targetIdSet = new Set(targets.map((t) => t.id));

  withTransaction(db, () => {
    const playlists = db.prepare('SELECT id, track_ids_json FROM playlists').all() as Array<{
      id: number;
      track_ids_json: string;
    }>;
    for (const pl of playlists) {
      try {
        const parsed = JSON.parse(pl.track_ids_json || '[]') as unknown[];
        if (Array.isArray(parsed)) {
          const filtered = parsed.filter((tid) => !targetIdSet.has(Number(tid)));
          if (filtered.length !== parsed.length) {
            db.prepare('UPDATE playlists SET track_ids_json = ? WHERE id = ?').run(JSON.stringify(filtered), pl.id);
          }
        }
      } catch {
        // Ignore invalid JSON
      }
    }

    const shows = db.prepare('SELECT id, track_ids_json FROM radio_shows').all() as Array<{
      id: number;
      track_ids_json: string;
    }>;
    for (const sh of shows) {
      try {
        const parsed = JSON.parse(sh.track_ids_json || '[]') as unknown[];
        if (Array.isArray(parsed)) {
          const filtered = parsed.filter((tid) => !targetIdSet.has(Number(tid)));
          if (filtered.length !== parsed.length) {
            db.prepare('UPDATE radio_shows SET track_ids_json = ? WHERE id = ?').run(JSON.stringify(filtered), sh.id);
          }
        }
      } catch {
        // Ignore invalid JSON
      }
    }

    scrubTrackIdsFromLiveQueuesInTx(db, targetIdSet);

    const delStmt = db.prepare('DELETE FROM tracks WHERE id = ?');
    for (const t of targets) {
      delStmt.run(t.id);
    }
  });

  for (const t of targets) {
    safeDeleteUnreferencedUpload(db, t.audio_url, uploadsDir);
    safeDeleteUnreferencedUpload(db, t.low_data_audio_url, uploadsDir);
    safeDeleteUnreferencedUpload(db, t.cover_image_url, uploadsDir);
  }

  return targets.map((t) => ({ id: t.id, title: t.title }));
}

export type AdminTrackFilter =
  | 'all'
  | 'approved'
  | 'pending_review'
  | 'archived'
  | 'uploaded'
  | 'needs_low_data'
  | 'missing_cover';

export type AdminTrackSort = 'newest' | 'plays' | 'title' | 'duration';

export interface AdminTrackStats {
  total: number;
  approved: number;
  pendingReview: number;
  archived: number;
  withAudio: number;
  lowDataReady: number;
  pendingOpt: number;
  withCover: number;
  missingCover: number;
  totalPlays: number;
  totalStdBytes: number;
  totalLowBytes: number;
}

export function queryAdminTracks(
  db: DatabaseSync,
  params: {
    q?: string;
    filter?: string;
    sort?: string;
    page?: number;
    limit?: number;
  }
): {
  tracks: Array<Record<string, unknown>>;
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  stats: AdminTrackStats;
} {
  const statsRow = db
    .prepare(
      `SELECT
         COUNT(*) as total,
         SUM(CASE WHEN COALESCE(status, 'approved') = 'approved' THEN 1 ELSE 0 END) as approved,
         SUM(CASE WHEN status = 'pending_review' THEN 1 ELSE 0 END) as pending_review,
         SUM(CASE WHEN status = 'archived' THEN 1 ELSE 0 END) as archived,
         SUM(CASE WHEN audio_url IS NOT NULL AND trim(audio_url) != '' THEN 1 ELSE 0 END) as with_audio,
         SUM(CASE WHEN low_data_audio_url IS NOT NULL AND trim(low_data_audio_url) != '' THEN 1 ELSE 0 END) as low_data_ready,
         SUM(CASE WHEN audio_url IS NOT NULL AND trim(audio_url) != '' AND (low_data_audio_url IS NULL OR trim(low_data_audio_url) = '') THEN 1 ELSE 0 END) as pending_opt,
         SUM(CASE WHEN cover_image_url IS NOT NULL AND trim(cover_image_url) != '' THEN 1 ELSE 0 END) as with_cover,
         SUM(CASE WHEN cover_image_url IS NULL OR trim(cover_image_url) = '' THEN 1 ELSE 0 END) as missing_cover,
         COALESCE(SUM(plays_count), 0) as total_plays,
         COALESCE(SUM(audio_size_bytes), 0) as total_std_bytes,
         COALESCE(SUM(low_data_size_bytes), 0) as total_low_bytes
       FROM tracks`
    )
    .get() as Record<string, number | null>;

  const stats: AdminTrackStats = {
    total: Number(statsRow.total || 0),
    approved: Number(statsRow.approved || 0),
    pendingReview: Number(statsRow.pending_review || 0),
    archived: Number(statsRow.archived || 0),
    withAudio: Number(statsRow.with_audio || 0),
    lowDataReady: Number(statsRow.low_data_ready || 0),
    pendingOpt: Number(statsRow.pending_opt || 0),
    withCover: Number(statsRow.with_cover || 0),
    missingCover: Number(statsRow.missing_cover || 0),
    totalPlays: Number(statsRow.total_plays || 0),
    totalStdBytes: Number(statsRow.total_std_bytes || 0),
    totalLowBytes: Number(statsRow.total_low_bytes || 0),
  };

  const whereClauses: string[] = [];
  const bindValues: SQLInputValue[] = [];

  const filter = (params.filter || 'all').trim();
  if (filter === 'approved') {
    whereClauses.push("COALESCE(t.status, 'approved') = 'approved'");
  } else if (filter === 'pending_review') {
    whereClauses.push("t.status = 'pending_review'");
  } else if (filter === 'archived') {
    whereClauses.push("t.status = 'archived'");
  } else if (filter === 'uploaded') {
    whereClauses.push("t.audio_url IS NOT NULL AND trim(t.audio_url) != ''");
  } else if (filter === 'needs_low_data') {
    whereClauses.push("t.audio_url IS NOT NULL AND trim(t.audio_url) != '' AND (t.low_data_audio_url IS NULL OR trim(t.low_data_audio_url) = '')");
  } else if (filter === 'missing_cover') {
    whereClauses.push("(t.cover_image_url IS NULL OR trim(t.cover_image_url) = '')");
  }

  const q = (params.q || '').trim().toLowerCase();
  if (q) {
    const like = `%${q}%`;
    whereClauses.push(
      `(lower(t.title) LIKE ? OR lower(COALESCE(a.name, '')) LIKE ? OR lower(COALESCE(a.city, '')) LIKE ? OR lower(COALESCE(t.genre, '')) LIKE ? OR lower(COALESCE(t.album_name, '')) LIKE ?)`
    );
    bindValues.push(like, like, like, like, like);
  }

  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

  const sort = (params.sort || 'newest').trim();
  const orderSql =
    sort === 'plays'
      ? 'ORDER BY t.plays_count DESC, t.id DESC'
      : sort === 'title'
      ? 'ORDER BY lower(t.title) ASC, t.id DESC'
      : sort === 'duration'
      ? 'ORDER BY t.duration_sec DESC, t.id DESC'
      : 'ORDER BY CASE WHEN t.status = \'pending_review\' THEN 0 ELSE 1 END, t.id DESC';

  const total = Number(
    (
      db
        .prepare(`SELECT COUNT(*) as c FROM tracks t LEFT JOIN artists a ON a.id = t.artist_id ${whereSql}`)
        .get(...bindValues) as { c: number }
    ).c || 0
  );

  const limit = Math.max(1, Math.min(100, Number(params.limit || 24)));
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const page = Math.max(1, Math.min(totalPages, Number(params.page || 1)));
  const offset = (page - 1) * limit;

  const tracks = db
    .prepare(
      `SELECT t.*, COALESCE(a.name, 'Zambian Artist') as artist_name, COALESCE(a.city, 'Lusaka') as artist_city, a.accent_color
       FROM tracks t
       LEFT JOIN artists a ON a.id = t.artist_id
       ${whereSql}
       ${orderSql}
       LIMIT ? OFFSET ?`
    )
    .all(...bindValues, limit, offset) as Array<Record<string, unknown>>;

  return {
    tracks,
    total,
    page,
    limit,
    totalPages,
    stats,
  };
}

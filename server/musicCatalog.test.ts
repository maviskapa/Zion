import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createDatabase } from './db.ts';
import { findDuplicateTrack, deleteTracksInDb, queryAdminTracks } from './musicCatalog.ts';
import { resolveLiveMusicSchedule } from './musicSchedule.ts';
import {
  designateZambianGenre,
  cleanTrackFilename,
  isPlaceholderTrackTitle,
  isUuidOrHashString,
  searchOnlineTrackMetadata,
} from './musicMetadata.ts';
import { CANONICAL_MUSIC_GENRES, normalizeCanonicalGenre } from '../shared/musicGenres.ts';
import type { DatabaseSync } from 'node:sqlite';

function upsertSetting(db: DatabaseSync, key: string, value: string) {
  db.prepare(
    "INSERT INTO settings (key, value, description, updated_at) VALUES (?, ?, 'Test setting', datetime('now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')"
  ).run(key, value);
}

function setupTempDb() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoin-catalog-'));
  const dbPath = path.join(tmpDir, 'test.db');
  const uploadsDir = path.join(tmpDir, 'uploads');
  fs.mkdirSync(path.join(uploadsDir, 'music'), { recursive: true });
  fs.mkdirSync(path.join(uploadsDir, 'covers'), { recursive: true });
  const db = createDatabase(dbPath);
  return { tmpDir, uploadsDir, db };
}

test('findDuplicateTrack detects identical SHA-256 and case-insensitive (title, artist) pairs', () => {
  const { tmpDir, db } = setupTempDb();
  try {
    const artistRes = db.prepare("INSERT INTO artists (name, city, genre, bio) VALUES ('Yo Maps', 'Lusaka', 'Zed Afro-Pop', 'Bio')").run();
    const artistId = Number(artistRes.lastInsertRowid);
    const sha = 'a'.repeat(64);
    const ins = db
      .prepare(
        `INSERT INTO tracks (artist_id, title, genre, duration_sec, bpm, motif, audio_sha256, status)
         VALUES (?, 'Condition', 'Zed Afro-Pop', 210, 108, 'copperbelt', ?, 'approved')`
      )
      .run(artistId, sha);
    const trackId = Number(ins.lastInsertRowid);

    const byHash = findDuplicateTrack(db, { audioSha256: sha.toUpperCase() });
    assert.ok(byHash);
    assert.equal(byHash.id, trackId);
    assert.equal(byHash.matchedBy, 'sha256');

    const byName = findDuplicateTrack(db, { title: '  condition ', artistName: 'yo maps' });
    assert.ok(byName);
    assert.equal(byName.id, trackId);
    assert.equal(byName.matchedBy, 'artist_title');

    const excluded = findDuplicateTrack(db, { audioSha256: sha, title: 'Condition', artistName: 'Yo Maps', excludeTrackId: trackId });
    assert.equal(excluded, null);

    db.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('deleteTracksInDb scrubs playlists, shows, live_music_manual_queue, and daypart track_ids_json', () => {
  const { tmpDir, uploadsDir, db } = setupTempDb();
  try {
    const existingUser = db.prepare('SELECT id FROM users LIMIT 1').get() as { id: number } | undefined;
    const userId =
      existingUser?.id ||
      Number(
        db
          .prepare("INSERT INTO users (display_name, email, role, password_hash, password_salt) VALUES ('Admin', 'a@zoin.zm', 'admin', 'h', 's')")
          .run().lastInsertRowid
      );
    const artistRes = db.prepare("INSERT INTO artists (name, city, genre, bio) VALUES ('Chef 187', 'Kitwe', 'Zambian Hip-Hop', 'Bio')").run();
    const artistId = Number(artistRes.lastInsertRowid);

    const audioFile = path.join(uploadsDir, 'music', 'track_del.mp3');
    fs.writeFileSync(audioFile, Buffer.from('dummy-mp3'));

    const t1 = Number(
      db
        .prepare("INSERT INTO tracks (artist_id, title, genre, duration_sec, bpm, motif, audio_url, status) VALUES (?, 'Keep Track', 'Zambian Hip-Hop', 180, 105, 'copperbelt', '/uploads/music/keep.mp3', 'approved')")
        .run(artistId).lastInsertRowid
    );
    const t2 = Number(
      db
        .prepare("INSERT INTO tracks (artist_id, title, genre, duration_sec, bpm, motif, audio_url, status) VALUES (?, 'Delete Track', 'Zambian Hip-Hop', 180, 105, 'copperbelt', '/uploads/music/track_del.mp3', 'approved')")
        .run(artistId).lastInsertRowid
    );

    const plId = Number(
      db
        .prepare("INSERT INTO playlists (user_id, title, description, track_ids_json) VALUES (?, 'Test PL', 'Desc', ?)")
        .run(userId, JSON.stringify([t1, t2])).lastInsertRowid
    );
    const showId = Number(
      db
        .prepare("INSERT INTO radio_shows (hour_slot, title, presenter_name, script_text, news_summary, track_ids_json) VALUES ('23:00 CAT', 'Show', 'Host', 'Script', 'News', ?)")
        .run(JSON.stringify([t2, t1])).lastInsertRowid
    );
    upsertSetting(db, 'live_music_manual_queue', JSON.stringify([t2, t1]));
    const dpId = Number(
      db
        .prepare("INSERT INTO radio_music_dayparts (name, start_hour, end_hour, genres_json, track_ids_json) VALUES ('Test DP', 0, 23, '[\"Zambian Hip-Hop\"]', ?)")
        .run(JSON.stringify([t1, t2])).lastInsertRowid
    );

    const deleted = deleteTracksInDb(db, [t2], uploadsDir);
    assert.equal(deleted.length, 1);
    assert.equal(deleted[0].id, t2);
    assert.equal(fs.existsSync(audioFile), false, 'Unreferenced deleted audio file should be removed from uploads');

    const plRow = db.prepare('SELECT track_ids_json FROM playlists WHERE id = ?').get(plId) as { track_ids_json: string };
    const showRow = db.prepare('SELECT track_ids_json FROM radio_shows WHERE id = ?').get(showId) as { track_ids_json: string };
    const queueRow = db.prepare("SELECT value FROM settings WHERE key = 'live_music_manual_queue'").get() as { value: string };
    const dpRow = db.prepare('SELECT track_ids_json FROM radio_music_dayparts WHERE id = ?').get(dpId) as { track_ids_json: string };

    assert.deepEqual(JSON.parse(plRow.track_ids_json), [t1]);
    assert.deepEqual(JSON.parse(showRow.track_ids_json), [t1]);
    assert.deepEqual(JSON.parse(queueRow.value), [t1]);
    assert.deepEqual(JSON.parse(dpRow.track_ids_json), [t1]);

    db.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('resolveLiveMusicSchedule excludes pending_review and archived tracks until approved', () => {
  const { tmpDir, db } = setupTempDb();
  try {
    const artistRes = db.prepare("INSERT INTO artists (name, city, genre, bio) VALUES ('Pompi', 'Lusaka', 'Gospel', 'Bio')").run();
    const artistId = Number(artistRes.lastInsertRowid);

    const approvedId = Number(
      db
        .prepare("INSERT INTO tracks (artist_id, title, genre, duration_sec, bpm, motif, status) VALUES (?, 'Approved Song', 'Gospel', 200, 100, 'copperbelt', 'approved')")
        .run(artistId).lastInsertRowid
    );
    const pendingId = Number(
      db
        .prepare("INSERT INTO tracks (artist_id, title, genre, duration_sec, bpm, motif, status) VALUES (?, 'Pending Song', 'Gospel', 200, 100, 'copperbelt', 'pending_review')")
        .run(artistId).lastInsertRowid
    );
    const archivedId = Number(
      db
        .prepare("INSERT INTO tracks (artist_id, title, genre, duration_sec, bpm, motif, status) VALUES (?, 'Archived Song', 'Gospel', 200, 100, 'copperbelt', 'archived')")
        .run(artistId).lastInsertRowid
    );

    upsertSetting(db, 'live_music_queue_mode', 'manual');
    upsertSetting(db, 'live_music_manual_queue', JSON.stringify([pendingId, archivedId, approvedId]));

    const state1 = resolveLiveMusicSchedule(db);
    assert.ok(state1.orderedTrackIds.includes(approvedId));
    assert.equal(state1.orderedTrackIds.includes(pendingId), false);
    assert.equal(state1.orderedTrackIds.includes(archivedId), false);

    db.prepare("UPDATE tracks SET status = 'approved' WHERE id = ?").run(pendingId);
    const state2 = resolveLiveMusicSchedule(db);
    assert.ok(state2.orderedTrackIds.includes(pendingId));
    assert.equal(state2.orderedTrackIds[0], pendingId);

    db.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('queryAdminTracks filters, paginates, and computes accurate stats', () => {
  const { tmpDir, db } = setupTempDb();
  try {
    const baseline = queryAdminTracks(db, { page: 1, limit: 5 });
    const artistRes = db.prepare("INSERT INTO artists (name, city, genre, bio) VALUES ('Wezi', 'Ndola', 'R&B / Soul', 'Bio')").run();
    const artistId = Number(artistRes.lastInsertRowid);

    for (let i = 1; i <= 5; i += 1) {
      db.prepare(
        "INSERT INTO tracks (artist_id, title, genre, duration_sec, bpm, motif, status) VALUES (?, ?, 'R&B / Soul', 190, 96, 'copperbelt', ?)"
      ).run(artistId, `Moderation Test ${i}`, i <= 2 ? 'pending_review' : 'archived');
    }

    const pendingPage = queryAdminTracks(db, { filter: 'pending_review', q: 'Moderation Test', page: 1, limit: 1 });
    assert.equal(pendingPage.total, 2);
    assert.equal(pendingPage.totalPages, 2);
    assert.equal(pendingPage.tracks.length, 1);
    assert.equal(pendingPage.stats.pendingReview, baseline.stats.pendingReview + 2);
    assert.equal(pendingPage.stats.archived, baseline.stats.archived + 3);
    assert.equal(pendingPage.stats.total, baseline.stats.total + 5);

    db.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('designateZambianGenre and normalizeCanonicalGenre always return canonical genres', () => {
  const samples = [
    designateZambianGenre('Yo Maps', 'Aweah'),
    designateZambianGenre('Chef 187', 'Coordinate'),
    designateZambianGenre('Chanda Na Kay', 'Bulongo'),
    designateZambianGenre('Pompi', 'Magdalene'),
    designateZambianGenre('PK Chishala', 'Church Elder'),
    designateZambianGenre('Unknown Artist', 'Track', 'Alternative Hip-Hop'),
    normalizeCanonicalGenre('zed pop'),
    normalizeCanonicalGenre('kalindula pop'),
    normalizeCanonicalGenre('Electronic Synthwave'),
  ];
  for (const g of samples) {
    assert.ok(
      CANONICAL_MUSIC_GENRES.includes(g as (typeof CANONICAL_MUSIC_GENRES)[number]),
      `Expected canonical genre, received: ${g}`
    );
  }
  assert.equal(normalizeCanonicalGenre('zed pop'), 'Zed Afro-Pop');
  assert.equal(normalizeCanonicalGenre('kalindula pop'), 'Kalindula');
});

test('UUID/hash filenames never become track titles and user titles stay preserved', async () => {
  assert.equal(isUuidOrHashString('981bf042 8d86 45d8 a910 52d9169d1828'), true);
  assert.equal(isUuidOrHashString('981bf042_8d86_45d8_a910_52d9169d1828'), true);
  assert.equal(isUuidOrHashString('trk_981bf042-8d86-45d8-a910-52d9169d1828'), true);
  assert.equal(isUuidOrHashString('Yo Maps - Condition'), false);

  assert.equal(cleanTrackFilename('981bf042_8d86_45d8_a910_52d9169d1828.mp3'), '');
  assert.equal(cleanTrackFilename('trk_981bf042-8d86-45d8-a910-52d9169d1828.m4a'), '');
  assert.equal(cleanTrackFilename('Chef_187_-_Coordinate_816b82ff.mp3'), 'Chef 187 - Coordinate');
  assert.equal(cleanTrackFilename('Yo_Maps_-_Condition_981bf042-8d86-45d8-a910-52d9169d1828.mp3'), 'Yo Maps - Condition');

  const uuidOnly = await searchOnlineTrackMetadata('981bf042_8d86_45d8_a910_52d9169d1828.mp3');
  assert.equal(uuidOnly.title, 'Untitled Track');
  assert.equal(isUuidOrHashString(uuidOnly.title), false);

  const userNamed = await searchOnlineTrackMetadata(
    '981bf042_8d86_45d8_a910_52d9169d1828.mp3',
    'Copperbelt Sunset',
    'Macky 2'
  );
  assert.equal(userNamed.title, 'Copperbelt Sunset');
  assert.equal(userNamed.artistName, 'Macky 2');
});

test('uploaded track titles and album covers are never overwritten by online enrichment or DB reload', async () => {
  assert.equal(isPlaceholderTrackTitle('Track 1'), false);
  assert.equal(isPlaceholderTrackTitle('2026'), false);

  const numbered = await searchOnlineTrackMetadata(
    'Track 1.mp3',
    'Track 1',
    'Yo Maps'
  );
  assert.equal(numbered.title, 'Track 1');
  assert.equal(numbered.coverImageUrl, undefined);

  const { tmpDir, db } = setupTempDb();
  const dbPath = path.join(tmpDir, 'test.db');
  try {
    const userRow = db.prepare('SELECT id FROM users LIMIT 1').get() as { id: number } | undefined;
    const uploaderId =
      userRow?.id ||
      Number(
        db
          .prepare("INSERT INTO users (display_name, email, role, password_hash, password_salt) VALUES ('Admin', 'admin@zoin.zm', 'admin', 'h', 's')")
          .run().lastInsertRowid
      );
    const artistId = Number(
      db.prepare("INSERT INTO artists (name, city, genre, bio) VALUES ('Lusaka Independent', 'Lusaka', 'Zed Afro-Pop', 'Bio')").run().lastInsertRowid
    );

    const customCoverId = Number(
      db
        .prepare(
          `INSERT INTO tracks (artist_id, title, genre, duration_sec, bpm, motif, cover_image_url, audio_url, uploaded_by, status)
           VALUES (?, 'Track 1', 'Zed Afro-Pop', 180, 108, 'sunset', '/uploads/covers/user_cover.jpg', '/uploads/music/t1.mp3', ?, 'approved')`
        )
        .run(artistId, uploaderId).lastInsertRowid
    );

    const noCoverUploadedId = Number(
      db
        .prepare(
          `INSERT INTO tracks (artist_id, title, genre, duration_sec, bpm, motif, cover_image_url, audio_url, uploaded_by, status)
           VALUES (?, '2026', 'Gospel', 200, 100, 'river', NULL, '/uploads/music/t2.mp3', ?, 'approved')`
        )
        .run(artistId, uploaderId).lastInsertRowid
    );

    db.close();

    // Reopen database (runs ensureRadioVisualDefaults & migrations on startup)
    const reopenedDb = createDatabase(dbPath);
    const row1 = reopenedDb.prepare('SELECT title, cover_image_url FROM tracks WHERE id = ?').get(customCoverId) as {
      title: string;
      cover_image_url: string | null;
    };
    const row2 = reopenedDb.prepare('SELECT title, cover_image_url FROM tracks WHERE id = ?').get(noCoverUploadedId) as {
      title: string;
      cover_image_url: string | null;
    };

    assert.equal(row1.title, 'Track 1');
    assert.equal(row1.cover_image_url, '/uploads/covers/user_cover.jpg');
    assert.equal(row2.title, '2026');
    assert.equal(row2.cover_image_url, null);

    reopenedDb.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});



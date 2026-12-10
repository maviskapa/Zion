import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createDatabase, checkpointDb } from './db.ts';
import { safeDeleteUnreferencedUpload } from './musicCatalog.ts';
import { detectZambianCarrier } from '../src/utils/zambiaPhone.ts';

test('Uploaded tracks and topic script_guidance persist cleanly across WAL checkpoint, close, and reopen', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoin-persist-'));
  const dbPath = path.join(tmpDir, 'test-zoin.db');

  try {
    // 1. Open DB, upload artist + track + playlist + custom topic script, then checkpoint & close
    const db1 = createDatabase(dbPath);
    const artistRes = db1
      .prepare('INSERT INTO artists (name, city, genre, bio) VALUES (?, ?, ?, ?)')
      .run('Chanda Mfula', 'Lusaka', 'Kalindula Pop', 'Zambian Kalindula fusion artist from Lusaka.');
    const artistId = Number(artistRes.lastInsertRowid);

    const trackRes = db1
      .prepare(
        `INSERT INTO tracks (artist_id, title, genre, album_name, duration_sec, bpm, motif, audio_url, low_data_audio_url, audio_size_bytes, low_data_size_bytes, cover_image_url)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        artistId,
        'Lusaka Dawn Upload',
        'Kalindula Pop',
        'Single',
        184,
        112,
        'copperbelt',
        '/uploads/music/test_lusaka_dawn.mp3',
        '/uploads/music/test_lusaka_dawn_20k.wav',
        120000,
        45000,
        '/uploads/covers/test_lusaka_dawn.png'
      );
    const trackId = Number(trackRes.lastInsertRowid);

    const firstChannel = db1
      .prepare("SELECT id FROM radio_channels WHERE format = 'podcast_talk' LIMIT 1")
      .get() as { id: number } | undefined;
    assert.ok(firstChannel, 'Expected at least one seeded podcast channel');

    const topicRes = db1
      .prepare(
        `INSERT INTO radio_channel_topics (channel_id, title, topic_brief, script_guidance, hour_slot, sort_order, is_active)
         VALUES (?, ?, ?, ?, '18:00 CAT', 99, 1)`
      )
      .run(
        firstChannel.id,
        'Zambian Maize Harvest & Cold Storage',
        'Discussing rural cold chain access',
        'OPENING HOOK: Welcome farmers from Chipata and Chongwe. KEY STAT: 18% post-harvest loss drop.'
      );
    const topicId = Number(topicRes.lastInsertRowid);

    checkpointDb(db1);
    db1.close();

    // 2. Reopen completely fresh database connection and verify records exist regardless of auth state
    const db2 = createDatabase(dbPath);
    const reloadedTrack = db2
      .prepare('SELECT id, title, audio_url, low_data_audio_url, cover_image_url FROM tracks WHERE id = ?')
      .get(trackId) as Record<string, unknown> | undefined;

    assert.ok(reloadedTrack, 'Uploaded track must survive database checkpoint and restart');
    assert.equal(reloadedTrack.title, 'Lusaka Dawn Upload');
    assert.equal(reloadedTrack.audio_url, '/uploads/music/test_lusaka_dawn.mp3');
    assert.equal(reloadedTrack.low_data_audio_url, '/uploads/music/test_lusaka_dawn_20k.wav');
    assert.equal(reloadedTrack.cover_image_url, '/uploads/covers/test_lusaka_dawn.png');

    const reloadedTopic = db2
      .prepare('SELECT id, title, script_guidance FROM radio_channel_topics WHERE id = ?')
      .get(topicId) as Record<string, unknown> | undefined;

    assert.ok(reloadedTopic, 'Scheduled podcast topic must survive database checkpoint and restart');
    assert.match(String(reloadedTopic.script_guidance), /OPENING HOOK: Welcome farmers/);

    db2.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Zambian carrier detection recognizes MTN, Airtel, and Zamtel prefixes cleanly', () => {
  assert.equal(detectZambianCarrier('+260961234567').carrier, 'MTN');
  assert.equal(detectZambianCarrier('0761234567').carrier, 'MTN');
  assert.equal(detectZambianCarrier('+260977654321').carrier, 'AIRTEL');
  assert.equal(detectZambianCarrier('0777654321').carrier, 'AIRTEL');
  assert.equal(detectZambianCarrier('+260955112233').carrier, 'ZAMTEL');
  assert.equal(detectZambianCarrier('+260955112233').momoSupported, false);
});

test('Startup recovery preserves uploaded tracks without deleting them and repairs strict UUID titles only', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoin-repair-'));
  const dbPath = path.join(tmpDir, 'repair-test.db');
  const uploadsDir = path.join(tmpDir, 'uploads');
  fs.mkdirSync(path.join(uploadsDir, 'music'), { recursive: true });
  fs.mkdirSync(path.join(uploadsDir, 'covers'), { recursive: true });
  const prevUploadsEnv = process.env.ZOIN_UPLOADS_DIR;
  process.env.ZOIN_UPLOADS_DIR = uploadsDir;

  try {
    const db1 = createDatabase(dbPath);
    const artistRes = db1
      .prepare("INSERT INTO artists (name, city, genre, bio) VALUES ('Lusaka Collective', 'Lusaka', 'Zed Beats', 'Bio')")
      .run();
    const customArtistId = Number(artistRes.lastInsertRowid);

    // Ensure no track depends on artist_id = 1 by removing artist 1 if seeded and unused
    const artist1Tracks = db1.prepare('SELECT COUNT(*) as c FROM tracks WHERE artist_id = 1').get() as { c: number };
    if (artist1Tracks.c === 0) {
      db1.prepare('DELETE FROM artists WHERE id = 1').run();
    }

    const keepTrackId = Number(
      db1
        .prepare(
          `INSERT INTO tracks (artist_id, title, genre, duration_sec, bpm, motif, audio_url, status)
           VALUES (?, 'Copperbelt Anthem', 'Zed Beats', 200, 108, 'copperbelt', '/uploads/music/std_missing_keep.m4a', 'approved')`
        )
        .run(customArtistId).lastInsertRowid
    );

    const uuidTrackId = Number(
      db1
        .prepare(
          `INSERT INTO tracks (artist_id, title, genre, duration_sec, bpm, motif, audio_url, status)
           VALUES (?, '981bf042 8d86 45d8 a910 52d9169d1828', 'Zed Beats', 200, 108, 'copperbelt', '/uploads/music/std_uuid.m4a', 'approved')`
        )
        .run(customArtistId).lastInsertRowid
    );

    // Write an unlinked optimized m4a file (> 1KB) to uploads/music
    fs.writeFileSync(path.join(uploadsDir, 'music', 'std_recovered_demo.m4a'), Buffer.alloc(2048, 1));

    checkpointDb(db1);
    db1.close();

    // Reopen triggers repairAndRecoverTracksDb
    const db2 = createDatabase(dbPath);
    const kept = db2.prepare('SELECT id, title, audio_url FROM tracks WHERE id = ?').get(keepTrackId) as
      | { id: number; title: string; audio_url: string }
      | undefined;
    assert.ok(kept, 'Track with missing optional upload file must NOT be deleted on reopen');
    assert.equal(kept.title, 'Copperbelt Anthem');

    const repairedUuid = db2.prepare('SELECT id, title FROM tracks WHERE id = ?').get(uuidTrackId) as
      | { id: number; title: string }
      | undefined;
    assert.ok(repairedUuid);
    assert.equal(repairedUuid.title, `Zambian Track #${uuidTrackId}`);

    const recovered = db2
      .prepare("SELECT id, title, audio_url FROM tracks WHERE audio_url = '/uploads/music/std_recovered_demo.m4a'")
      .get() as { id: number; title: string; audio_url: string } | undefined;
    assert.ok(recovered, 'Unlinked std_*.m4a file on disk should recover cleanly even without artist id 1');

    db2.close();
  } finally {
    if (prevUploadsEnv === undefined) {
      delete process.env.ZOIN_UPLOADS_DIR;
    } else {
      process.env.ZOIN_UPLOADS_DIR = prevUploadsEnv;
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Multi-image brand adverts with music correlation persist and protect referenced gallery files', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoin-adverts-'));
  const dbPath = path.join(tmpDir, 'adverts-test.db');
  const uploadsDir = path.join(tmpDir, 'uploads');
  const advertsUploadDir = path.join(uploadsDir, 'adverts');
  fs.mkdirSync(advertsUploadDir, { recursive: true });

  const prevUploadsEnv = process.env.ZOIN_UPLOADS_DIR;
  process.env.ZOIN_UPLOADS_DIR = uploadsDir;

  try {
    const img1Path = path.join(advertsUploadDir, 'adv_brand_one.png');
    const img2Path = path.join(advertsUploadDir, 'adv_brand_two.png');
    fs.writeFileSync(img1Path, Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    fs.writeFileSync(img2Path, Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));

    const db1 = createDatabase(dbPath);
    const advertId = Number(
      db1
        .prepare(
          `INSERT INTO radio_adverts (
             brand_name, title, body, image_url, gallery_images_json,
             matched_genres_json, music_correlation_note, cta_type, cta_value,
             juzzup_reward, claim_code, is_active
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
        )
        .run(
          'Zambezi Brew',
          'Sunset Groove Iced Tea',
          'Cool citrus refreshment crafted for Lusaka afternoon drives.',
          '/uploads/adverts/adv_brand_one.png',
          JSON.stringify(['/uploads/adverts/adv_brand_one.png', '/uploads/adverts/adv_brand_two.png']),
          JSON.stringify(['Zed Afro-Pop', 'Kalindula']),
          'Pairs naturally with upbeat Zed Afro-Pop afternoon grooves.',
          'WHATSAPP',
          '+260971000222',
          25,
          'ZAMBEZI25'
        ).lastInsertRowid
    );

    checkpointDb(db1);
    db1.close();

    const db2 = createDatabase(dbPath);
    const saved = db2
      .prepare(
        `SELECT brand_name, image_url, gallery_images_json, matched_genres_json, music_correlation_note
         FROM radio_adverts WHERE id = ?`
      )
      .get(advertId) as
      | {
          brand_name: string;
          image_url: string;
          gallery_images_json: string;
          matched_genres_json: string;
          music_correlation_note: string | null;
        }
      | undefined;

    assert.ok(saved, 'Advert must survive WAL checkpoint and reopen');
    assert.equal(saved.brand_name, 'Zambezi Brew');
    assert.deepEqual(JSON.parse(saved.gallery_images_json), [
      '/uploads/adverts/adv_brand_one.png',
      '/uploads/adverts/adv_brand_two.png',
    ]);
    assert.deepEqual(JSON.parse(saved.matched_genres_json), ['Zed Afro-Pop', 'Kalindula']);
    assert.match(String(saved.music_correlation_note), /Zed Afro-Pop/);

    // Gallery image 2 is referenced ONLY in gallery_images_json and must NOT be deleted while active
    safeDeleteUnreferencedUpload(db2, '/uploads/adverts/adv_brand_two.png', uploadsDir);
    assert.equal(fs.existsSync(img2Path), true, 'Gallery image still referenced by advert must stay on disk');

    // Remove the advert, then verify safe cleanup removes unreferenced files
    db2.prepare('DELETE FROM radio_adverts WHERE id = ?').run(advertId);
    safeDeleteUnreferencedUpload(db2, '/uploads/adverts/adv_brand_one.png', uploadsDir);
    safeDeleteUnreferencedUpload(db2, '/uploads/adverts/adv_brand_two.png', uploadsDir);
    assert.equal(fs.existsSync(img1Path), false);
    assert.equal(fs.existsSync(img2Path), false);

    db2.close();
  } finally {
    if (prevUploadsEnv === undefined) {
      delete process.env.ZOIN_UPLOADS_DIR;
    } else {
      process.env.ZOIN_UPLOADS_DIR = prevUploadsEnv;
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});



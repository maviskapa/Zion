import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createDatabase, checkpointDb } from './db.ts';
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

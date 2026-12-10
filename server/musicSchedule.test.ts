import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createDatabase } from './db.ts';
import { resolveLiveMusicSchedule } from './musicSchedule.ts';

test('resolveLiveMusicSchedule seeds CAT dayparts and respects manual queue order and track timing', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoin-sched-'));
  const dbPath = path.join(tmpDir, 'sched.db');
  const db = createDatabase(dbPath);

  try {
    const initial = resolveLiveMusicSchedule(db);
    assert.ok(initial.dayparts.length >= 4, 'Expected seeded CAT dayparts');
    assert.ok(initial.orderedTrackIds.length > 0, 'Expected tracks in rotation');
    assert.ok(initial.currentTrackId !== null, 'Expected a synchronized current track ID');
    assert.ok(initial.trackElapsedSec >= 0, 'Elapsed seconds should be non-negative');

    const lastTrackId = initial.orderedTrackIds[initial.orderedTrackIds.length - 1];
    db.prepare("UPDATE settings SET value = 'manual' WHERE key = 'live_music_queue_mode'").run();
    db.prepare("UPDATE settings SET value = ? WHERE key = 'live_music_manual_queue'").run(
      JSON.stringify([lastTrackId])
    );
    db.prepare("UPDATE settings SET value = ? WHERE key = 'live_music_anchor_epoch'").run(
      String(Math.floor(Date.now() / 1000))
    );

    const updated = resolveLiveMusicSchedule(db);
    assert.equal(updated.mode, 'manual');
    assert.equal(updated.orderedTrackIds[0], lastTrackId);
    assert.equal(updated.currentTrackId, lastTrackId);
    assert.ok(updated.trackElapsedSec < 5, 'Just-anchored live track should start near 0s');
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

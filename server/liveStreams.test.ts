import test from 'node:test';
import assert from 'node:assert/strict';
import { createDatabase } from './db.ts';
import {
  creditLiveStreamJoinAndWatch,
  normalizeStreamInput,
  parseYouTubeLiveLink,
  updateLiveStreamStatus,
} from './liveStreams.ts';

test('parseYouTubeLiveLink accepts YouTube watch, live, embed, short links and rejects unsafe hosts/schemes', () => {
  const watch = parseYouTubeLiveLink('https://www.youtube.com/watch?v=jfKfPfyJRdk');
  assert.equal(watch.valid, true);
  assert.equal(watch.videoId, 'jfKfPfyJRdk');
  assert.equal(watch.embedUrl, 'https://www.youtube.com/embed/jfKfPfyJRdk');

  const shortUrl = parseYouTubeLiveLink('https://youtu.be/5qap5aO4i9A');
  assert.equal(shortUrl.valid, true);
  assert.equal(shortUrl.videoId, '5qap5aO4i9A');

  const liveUrl = parseYouTubeLiveLink('https://www.youtube.com/live/DWcJFNfaw9c?si=abc');
  assert.equal(liveUrl.valid, true);
  assert.equal(liveUrl.videoId, 'DWcJFNfaw9c');

  const chUrl = parseYouTubeLiveLink('https://www.youtube.com/channel/UC1234567890abcdefghij12/live');
  assert.equal(chUrl.valid, true);
  assert.equal(chUrl.channelId, 'UC1234567890abcdefghij12');

  const xss = parseYouTubeLiveLink('javascript:alert(1)');
  assert.equal(xss.valid, false);

  const evilHost = parseYouTubeLiveLink('https://evil-youtube.example.com/watch?v=jfKfPfyJRdk');
  assert.equal(evilHost.valid, false);
});

test('multi-company live streams award join bonus and watch-minute GBuzz within cooldown and viewer cap', () => {
  const db = createDatabase(':memory:');
  try {
    const shopper = db.prepare(`SELECT id, main_gbuzz_balance FROM users WHERE role = 'shopper' ORDER BY id ASC LIMIT 1`).get() as {
      id: number;
      main_gbuzz_balance: number;
    };
    const streams = db.prepare(`SELECT id, brand_user_id, campaign_id FROM brand_live_streams ORDER BY id ASC`).all() as Array<{
      id: number;
      brand_user_id: number;
      campaign_id: number | null;
    }>;

    // Seed guarantees multiple companies with live/scheduled streams
    assert.ok(streams.length >= 3);
    const distinctBrandUsers = new Set(streams.map((s) => s.brand_user_id));
    assert.ok(distinctBrandUsers.size >= 2);

    const liveStream = streams[0];

    // Joining a live stream awards join bonus once
    const join1 = creditLiveStreamJoinAndWatch(db, {
      userId: shopper.id,
      streamId: liveStream.id,
      action: 'join',
    });
    assert.equal(join1.ok, true);
    assert.equal(join1.joinBonusAwarded, 2);

    const join2 = creditLiveStreamJoinAndWatch(db, {
      userId: shopper.id,
      streamId: liveStream.id,
      action: 'join',
    });
    assert.equal(join2.joinBonusAwarded, 0);

    // First minute watch tick succeeds, immediate second tick is blocked by cooldown
    const tick1 = creditLiveStreamJoinAndWatch(db, {
      userId: shopper.id,
      streamId: liveStream.id,
      action: 'tick',
    });
    assert.equal(tick1.gbuzzAwarded, 2);
    assert.equal(tick1.minutesCredited, 1);

    assert.throws(
      () =>
        creditLiveStreamJoinAndWatch(db, {
          userId: shopper.id,
          streamId: liveStream.id,
          action: 'tick',
        }),
      /full minute/i
    );

    // Multiple streams for the same brand + unlinked campaign fallback credits main wallet
    const norm = normalizeStreamInput(db, {
      brandUserId: liveStream.brand_user_id,
      title: 'Second Concurrent Brand Live Room',
      sourceType: 'youtube_live',
      youtubeUrl: 'https://youtu.be/dQw4w9WgXcQ',
      status: 'live',
      gbuzzPerMin: 5,
      joinBonusGbuzz: 3,
      maxGbuzzPerViewer: 10,
      campaignId: null,
    });

    const ins = db
      .prepare(
        `INSERT INTO brand_live_streams (
           brand_user_id, brand_name, campaign_id, title, description, category,
           source_type, youtube_url, youtube_video_id, stream_url, status,
           gbuzz_per_min, join_bonus_gbuzz, max_gbuzz_per_viewer
         ) VALUES (?, ?, NULL, ?, '', 'Showcase', ?, ?, ?, ?, 'live', ?, ?, ?)`
      )
      .run(
        norm.brandUserId,
        norm.brandName,
        norm.title,
        norm.sourceType,
        norm.youtubeUrl,
        norm.youtubeVideoId,
        norm.streamUrl,
        norm.gbuzzPerMin,
        norm.joinBonusGbuzz,
        norm.maxGbuzzPerViewer
      );
    const secondStreamId = Number(ins.lastInsertRowid);

    const beforeMain = (db.prepare('SELECT main_gbuzz_balance FROM users WHERE id = ?').get(shopper.id) as {
      main_gbuzz_balance: number;
    }).main_gbuzz_balance;

    creditLiveStreamJoinAndWatch(db, { userId: shopper.id, streamId: secondStreamId, action: 'join' });
    const t2 = creditLiveStreamJoinAndWatch(db, {
      userId: shopper.id,
      streamId: secondStreamId,
      action: 'tick',
      bypassCooldownMsForTest: true,
    });
    assert.equal(t2.streamGbuzzEarned, 8);

    // Remaining viewer cap allows +2 out of 5 requested
    const t3 = creditLiveStreamJoinAndWatch(db, {
      userId: shopper.id,
      streamId: secondStreamId,
      action: 'tick',
      bypassCooldownMsForTest: true,
    });
    assert.equal(t3.gbuzzAwarded, 2);
    assert.equal(t3.streamGbuzzEarned, 10);

    const afterMain = (db.prepare('SELECT main_gbuzz_balance FROM users WHERE id = ?').get(shopper.id) as {
      main_gbuzz_balance: number;
    }).main_gbuzz_balance;
    assert.equal(afterMain - beforeMain, 10);

    // Ended stream rejects earning
    updateLiveStreamStatus(db, liveStream.brand_user_id, 'brand', secondStreamId, 'ended');
    assert.throws(
      () =>
        creditLiveStreamJoinAndWatch(db, {
          userId: shopper.id,
          streamId: secondStreamId,
          action: 'tick',
          bypassCooldownMsForTest: true,
        }),
      /not currently live/i
    );
  } finally {
    db.close();
  }
});

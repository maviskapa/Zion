import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createDatabase, ensure24HourBroadcastSchedule, get24HourScheduleRows, getEffectiveCatHourOverride } from './db.ts';
import {
  DEFAULT_24H_BROADCAST_PACK,
  STANDARD_60MIN_CLOCK_DEFAULT,
  VERIFIED_DEC_2026_FACTS,
  composeFullPodcastScriptsFromHourBlock,
  findActiveScheduleBlockForChannel,
  getLusakaCatParts,
} from './broadcastSchedulePack.ts';
import { getCatClockSnapshot } from './clock.ts';
import { resolveLiveMusicSchedule } from './musicSchedule.ts';

test('DEFAULT_24H_BROADCAST_PACK covers all 24 hours CAT, all 10 channels, and Ad Pods A/B/C', () => {
  assert.equal(DEFAULT_24H_BROADCAST_PACK.length, 24);
  const hourSet = new Set(DEFAULT_24H_BROADCAST_PACK.map((h) => h.hourIndex));
  for (let i = 0; i < 24; i += 1) {
    assert.ok(hourSet.has(i), `Missing CAT hour ${i}`);
  }

  const requiredChannels = [
    'zoin-music',
    'finance',
    'agribusiness',
    'tech-startups',
    'campus-youth',
    'copper-energy',
    'sports-arena',
    'gospel-inspiration',
    'wellness-hustle',
    'town-hall',
  ];
  const coveredChannels = new Set(DEFAULT_24H_BROADCAST_PACK.map((h) => h.channelSlug));
  for (const slug of requiredChannels) {
    assert.ok(coveredChannels.has(slug), `Missing official channel coverage for ${slug}`);
  }

  for (const blk of DEFAULT_24H_BROADCAST_PACK) {
    assert.ok(blk.segment1Script.length > 40, `Hour ${blk.hourIndex} segment1 empty`);
    assert.ok(blk.segment2Script.length > 40, `Hour ${blk.hourIndex} segment2 empty`);
    assert.ok(blk.segment3Script.length > 40, `Hour ${blk.hourIndex} segment3 empty`);
    assert.ok(blk.segment4Script.length > 40, `Hour ${blk.hourIndex} segment4 empty`);
    assert.ok(blk.podA.length > 5 && blk.podB.length > 5 && blk.podC.length > 5);
  }

  assert.equal(STANDARD_60MIN_CLOCK_DEFAULT.length, 7);
});

test('Verified December 2026 Zambian facts appear in pack and facts array', () => {
  const combinedFactsText = VERIFIED_DEC_2026_FACTS.map((f) => `${f.headline} ${f.body}`).join(' ');
  const combinedScriptsText = DEFAULT_24H_BROADCAST_PACK.map(
    (h) => `${h.segment1Script} ${h.segment2Script} ${h.segment3Script} ${h.segment4Script}`
  ).join(' ');

  for (const needle of [
    'K21.1420',
    '6.4%',
    '10.75%',
    '44 Starlink kits',
    'Children First Software',
    '$250 million',
    'Mercuria',
    'Nkana FC',
    '25 points',
    'Green Eagles',
    '22 points',
    'ZESCO United',
  ]) {
    assert.ok(combinedFactsText.includes(needle), `Fact bullet missing "${needle}"`);
  }

  for (const spokenNeedle of [
    'K21.1420',
    '6.4 percent',
    '10.75 percent',
    '44 Starlink kits',
    'Children First Software',
    '250 million dollar',
    'Mercuria',
    'Nkana FC',
    '25 points',
    'Green Eagles',
    '22 points',
    'ZESCO United',
  ]) {
    assert.ok(combinedScriptsText.includes(spokenNeedle), `24h script pack missing "${spokenNeedle}"`);
  }
});

test('Database seeds 24h broadcast schedule, verified bulletins, and MTN advert idempotently', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoin-24h-'));
  const dbPath = path.join(tmpDir, 'pack.db');
  const db = createDatabase(dbPath);

  try {
    ensure24HourBroadcastSchedule(db);
    ensure24HourBroadcastSchedule(db);

    const rows = get24HourScheduleRows(db);
    assert.equal(rows.length, 24);
    assert.equal(rows[0].showTitle, 'Midnight Roots & Kalindula: After-Midnight Session');
    assert.equal(rows[0].channelSlug, 'gospel-inspiration');
    assert.equal(rows[9].channelSlug, 'finance');
    assert.equal(rows[19].channelSlug, 'sports-arena');

    const bozBulletins = db
      .prepare(`SELECT COUNT(*) as c FROM news_bulletins WHERE headline = ?`)
      .get(VERIFIED_DEC_2026_FACTS[0].headline) as { c: number };
    assert.equal(bozBulletins.c, 1, 'Verified bulletin should never be duplicated');

    const mtnAdverts = db
      .prepare(`SELECT COUNT(*) as c FROM radio_adverts WHERE claim_code = 'MTNZOIN'`)
      .get() as { c: number };
    assert.equal(mtnAdverts.c, 1, 'MTN Zambia advert should be seeded once');

    assert.equal(getEffectiveCatHourOverride(db), null);
    db.prepare(`UPDATE settings SET value = '14' WHERE key = 'broadcast_cat_hour_override'`).run();
    assert.equal(getEffectiveCatHourOverride(db), 14);
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('CAT clock helpers and script composer respect hour override and preserve speakers', () => {
  const parts = getLusakaCatParts(new Date('2026-12-10T01:15:00Z'), 12);
  assert.equal(parts.catHour, 12);
  assert.equal(parts.shortHourStr, '12:00');
  assert.equal(parts.timeWindowLabel, '12:00 – 13:00 CAT');

  const snap = getCatClockSnapshot(new Date('2026-12-10T01:15:00Z'), 12);
  assert.equal(snap.catHour, 12);
  assert.equal(snap.currentBlock.tierKey, 'lunch_peak');

  const composed = composeFullPodcastScriptsFromHourBlock(DEFAULT_24H_BROADCAST_PACK[0]);
  assert.ok(composed.part1Script.includes('Bungu:'));
  assert.ok(composed.part1Script.includes('Chipo:'));
  assert.ok(composed.part2Script.includes('Bungu:'));
  assert.ok(composed.fullTranscript.includes('Ad Pod A'));
});

test('Channel schedule block lookup and off-slot liveSync preserve exact CAT time shouts', () => {
  const financeAt9 = findActiveScheduleBlockForChannel('finance', 9, DEFAULT_24H_BROADCAST_PACK);
  assert.ok(financeAt9);
  assert.equal(financeAt9.hourIndex, 9);

  const agriAt9 = findActiveScheduleBlockForChannel('agribusiness', 9, DEFAULT_24H_BROADCAST_PACK);
  assert.ok(agriAt9);
  assert.equal(agriAt9.hourIndex, 5);

  const sportsBlock = DEFAULT_24H_BROADCAST_PACK[19];
  assert.equal(sportsBlock.channelSlug, 'sports-arena');

  const offSlotComposed = composeFullPodcastScriptsFromHourBlock(sportsBlock, null, {
    catHour: 9,
    catMinute: 8,
    catTimeStr: '09:08 CAT',
  });
  assert.ok(offSlotComposed.part1Script.includes('09:08 Central African Time'));
  assert.ok(offSlotComposed.part1Script.includes('scheduled at 19:00 – 20:00 CAT'));
  assert.equal(/Nineteen hours Central African Time/i.test(offSlotComposed.part1Script), false);

  const exactSlotComposed = composeFullPodcastScriptsFromHourBlock(sportsBlock, null, {
    catHour: 19,
    catMinute: 5,
    catTimeStr: '19:05 CAT',
  });
  assert.ok(exactSlotComposed.part1Script.includes('Nineteen hours Central African Time'));
});

test('resolveLiveMusicSchedule honors broadcast_cat_hour_override setting', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoin-musicsync-'));
  const dbPath = path.join(tmpDir, 'sched.db');
  const db = createDatabase(dbPath);
  try {
    db.prepare(`UPDATE settings SET value = '17' WHERE key = 'broadcast_cat_hour_override'`).run();
    const state = resolveLiveMusicSchedule(db);
    assert.equal(state.catHour, 17);
    assert.ok(state.catTimeLabel.startsWith('17:'));
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

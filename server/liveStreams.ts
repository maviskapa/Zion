import { DatabaseSync } from 'node:sqlite';
import { getSettingNumber, getUserDailyGBuzzEarned, withTransaction, writeAuditLog } from './ledger.ts';

export type LiveStreamSourceType = 'youtube_live' | 'direct_video' | 'studio_camera';
export type LiveStreamStatus = 'draft' | 'scheduled' | 'live' | 'paused' | 'ended';

export interface ParsedYouTubeLink {
  valid: boolean;
  kind: 'video' | 'channel_live' | null;
  videoId: string | null;
  channelId: string | null;
  watchUrl: string | null;
  embedUrl: string | null;
  thumbnailUrl: string | null;
  error?: string;
}

const ALLOWED_YT_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);

const YT_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const YT_CHANNEL_ID_RE = /^UC[A-Za-z0-9_-]{20,30}$/;

export function parseYouTubeLiveLink(rawInput: string | null | undefined): ParsedYouTubeLink {
  const trimmed = (rawInput || '').trim();
  if (!trimmed) {
    return {
      valid: false,
      kind: null,
      videoId: null,
      channelId: null,
      watchUrl: null,
      embedUrl: null,
      thumbnailUrl: null,
      error: 'Enter a Google YouTube Live URL or 11-character video ID.',
    };
  }

  // Direct 11-character YouTube video ID support
  if (YT_VIDEO_ID_RE.test(trimmed)) {
    return {
      valid: true,
      kind: 'video',
      videoId: trimmed,
      channelId: null,
      watchUrl: `https://www.youtube.com/watch?v=${trimmed}`,
      embedUrl: `https://www.youtube.com/embed/${trimmed}`,
      thumbnailUrl: `https://i.ytimg.com/vi/${trimmed}/hqdefault.jpg`,
    };
  }

  // Direct UC... YouTube channel ID support
  if (YT_CHANNEL_ID_RE.test(trimmed)) {
    return {
      valid: true,
      kind: 'channel_live',
      videoId: null,
      channelId: trimmed,
      watchUrl: `https://www.youtube.com/channel/${trimmed}/live`,
      embedUrl: `https://www.youtube.com/embed/live_stream?channel=${trimmed}`,
      thumbnailUrl: null,
    };
  }

  let parsed: URL;
  try {
    const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    parsed = new URL(candidate);
  } catch {
    return {
      valid: false,
      kind: null,
      videoId: null,
      channelId: null,
      watchUrl: null,
      embedUrl: null,
      thumbnailUrl: null,
      error: 'Invalid YouTube URL format.',
    };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return {
      valid: false,
      kind: null,
      videoId: null,
      channelId: null,
      watchUrl: null,
      embedUrl: null,
      thumbnailUrl: null,
      error: 'Only HTTPS/HTTP YouTube URLs are permitted.',
    };
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_YT_HOSTS.has(host)) {
    return {
      valid: false,
      kind: null,
      videoId: null,
      channelId: null,
      watchUrl: null,
      embedUrl: null,
      thumbnailUrl: null,
      error: 'Host must be youtube.com, youtu.be, or youtube-nocookie.com.',
    };
  }

  let videoId: string | null = null;
  let channelId: string | null = null;

  if (host === 'youtu.be') {
    const seg = parsed.pathname.split('/').filter(Boolean)[0] || '';
    if (YT_VIDEO_ID_RE.test(seg)) videoId = seg;
  } else {
    const vParam = parsed.searchParams.get('v') || '';
    const chParam = parsed.searchParams.get('channel') || '';
    const parts = parsed.pathname.split('/').filter(Boolean);

    if (YT_VIDEO_ID_RE.test(vParam)) {
      videoId = vParam;
    } else if (parts[0] === 'embed' && parts[1] === 'live_stream' && YT_CHANNEL_ID_RE.test(chParam)) {
      channelId = chParam;
    } else if (
      (parts[0] === 'live' || parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'v') &&
      parts[1] &&
      YT_VIDEO_ID_RE.test(parts[1])
    ) {
      videoId = parts[1];
    } else if (parts[0] === 'channel' && parts[1] && YT_CHANNEL_ID_RE.test(parts[1])) {
      channelId = parts[1];
    }
  }

  if (videoId) {
    return {
      valid: true,
      kind: 'video',
      videoId,
      channelId: null,
      watchUrl: `https://www.youtube.com/watch?v=${videoId}`,
      embedUrl: `https://www.youtube.com/embed/${videoId}`,
      thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    };
  }

  if (channelId) {
    return {
      valid: true,
      kind: 'channel_live',
      videoId: null,
      channelId,
      watchUrl: `https://www.youtube.com/channel/${channelId}/live`,
      embedUrl: `https://www.youtube.com/embed/live_stream?channel=${channelId}`,
      thumbnailUrl: null,
    };
  }

  return {
    valid: false,
    kind: null,
    videoId: null,
    channelId: null,
    watchUrl: null,
    embedUrl: null,
    thumbnailUrl: null,
    error: 'Could not find a YouTube video ID or UC... channel ID in that URL. Paste a YouTube Watch, Live, or Embed link.',
  };
}

export function validateSafeMediaUrl(rawUrl: string | null | undefined): string | null {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/uploads/') || trimmed.startsWith('/src/assets/')) {
    if (trimmed.includes('..')) throw new Error('Invalid local media path');
    return trimmed;
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Invalid media URL');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Media URL must use HTTPS or HTTP');
  }
  return parsed.toString();
}

export function maskStreamKey(rawKey: string | null | undefined): string | null {
  const k = (rawKey || '').trim();
  if (!k) return null;
  if (k.length <= 6) return `••••${k.slice(-2)}`;
  return `${k.slice(0, 4)}-••••-${k.slice(-4)}`;
}

export interface LiveStreamRowRecord {
  id: number;
  brand_user_id: number;
  brand_name: string;
  campaign_id: number | null;
  campaign_title?: string | null;
  title: string;
  description: string;
  category: string;
  source_type: LiveStreamSourceType;
  youtube_url: string | null;
  youtube_video_id: string | null;
  youtube_channel_id: string | null;
  stream_url: string | null;
  rtmp_ingest_url: string | null;
  stream_key_masked: string | null;
  thumbnail_url: string | null;
  status: LiveStreamStatus;
  scheduled_start_at: string | null;
  started_at: string | null;
  ended_at: string | null;
  gbuzz_per_min: number;
  join_bonus_gbuzz: number;
  max_gbuzz_per_viewer: number;
  require_phone_verified: number;
  is_featured: number;
  chat_enabled: number;
  viewer_count: number;
  peak_viewers: number;
  total_gbuzz_awarded: number;
  moderation_notes: string | null;
  created_by: number | null;
  created_at: string;
  updated_at: string;
  my_gbuzz_earned?: number;
  my_minutes_credited?: number;
  my_join_bonus_claimed?: boolean;
}

export function mapStreamRow(
  r: Record<string, unknown>,
  liveViewerCountOverride?: number,
  viewerStats?: { gbuzz_earned: number; minutes_credited: number; join_bonus_claimed: number } | null
): LiveStreamRowRecord {
  const liveCount = liveViewerCountOverride !== undefined ? liveViewerCountOverride : Number(r.viewer_count || 0);
  return {
    id: Number(r.id),
    brand_user_id: Number(r.brand_user_id),
    brand_name: String(r.brand_name || 'Partner Brand'),
    campaign_id: r.campaign_id ? Number(r.campaign_id) : null,
    campaign_title: r.campaign_title ? String(r.campaign_title) : null,
    title: String(r.title || ''),
    description: String(r.description || ''),
    category: String(r.category || 'Brand Showcase'),
    source_type: (String(r.source_type || 'youtube_live') as LiveStreamSourceType),
    youtube_url: r.youtube_url ? String(r.youtube_url) : null,
    youtube_video_id: r.youtube_video_id ? String(r.youtube_video_id) : null,
    youtube_channel_id: r.youtube_channel_id ? String(r.youtube_channel_id) : null,
    stream_url: r.stream_url ? String(r.stream_url) : null,
    rtmp_ingest_url: r.rtmp_ingest_url ? String(r.rtmp_ingest_url) : null,
    stream_key_masked: r.stream_key_masked ? String(r.stream_key_masked) : null,
    thumbnail_url: r.thumbnail_url ? String(r.thumbnail_url) : null,
    status: (String(r.status || 'scheduled') as LiveStreamStatus),
    scheduled_start_at: r.scheduled_start_at ? String(r.scheduled_start_at) : null,
    started_at: r.started_at ? String(r.started_at) : null,
    ended_at: r.ended_at ? String(r.ended_at) : null,
    gbuzz_per_min: Number(r.gbuzz_per_min ?? 2),
    join_bonus_gbuzz: Number(r.join_bonus_gbuzz ?? 2),
    max_gbuzz_per_viewer: Number(r.max_gbuzz_per_viewer ?? 40),
    require_phone_verified: Number(r.require_phone_verified ?? 0),
    is_featured: Number(r.is_featured ?? 0),
    chat_enabled: Number(r.chat_enabled ?? 1),
    viewer_count: liveCount,
    peak_viewers: Math.max(Number(r.peak_viewers || 0), liveCount),
    total_gbuzz_awarded: Number(r.total_gbuzz_awarded || 0),
    moderation_notes: r.moderation_notes ? String(r.moderation_notes) : null,
    created_by: r.created_by ? Number(r.created_by) : null,
    created_at: String(r.created_at || ''),
    updated_at: String(r.updated_at || ''),
    my_gbuzz_earned: viewerStats ? Number(viewerStats.gbuzz_earned || 0) : 0,
    my_minutes_credited: viewerStats ? Number(viewerStats.minutes_credited || 0) : 0,
    my_join_bonus_claimed: Boolean(viewerStats && Number(viewerStats.join_bonus_claimed) === 1),
  };
}

export interface UpsertLiveStreamInput {
  brandUserId: number;
  brandName?: string | null;
  campaignId?: number | null;
  title: string;
  description?: string | null;
  category?: string | null;
  sourceType: LiveStreamSourceType;
  youtubeUrl?: string | null;
  streamUrl?: string | null;
  rtmpIngestUrl?: string | null;
  streamKey?: string | null;
  thumbnailUrl?: string | null;
  status?: LiveStreamStatus;
  scheduledStartAt?: string | null;
  gbuzzPerMin?: number;
  joinBonusGbuzz?: number;
  maxGbuzzPerViewer?: number;
  requirePhoneVerified?: boolean;
  isFeatured?: boolean;
  chatEnabled?: boolean;
  moderationNotes?: string | null;
}

export function normalizeStreamInput(db: DatabaseSync, input: UpsertLiveStreamInput) {
  const title = (input.title || '').trim();
  if (title.length < 3 || title.length > 140) {
    throw new Error('Stream title must be between 3 and 140 characters.');
  }

  const brandUser = db
    .prepare('SELECT id, display_name, company_name, role FROM users WHERE id = ?')
    .get(input.brandUserId) as { id: number; display_name: string; company_name: string | null; role: string } | undefined;
  if (!brandUser) {
    throw new Error('Selected company/brand account does not exist.');
  }

  const brandName = (input.brandName || brandUser.company_name || brandUser.display_name).trim().slice(0, 100);
  const sourceType: LiveStreamSourceType =
    input.sourceType === 'direct_video' || input.sourceType === 'studio_camera'
      ? input.sourceType
      : 'youtube_live';

  let youtubeUrl: string | null = null;
  let youtubeVideoId: string | null = null;
  let youtubeChannelId: string | null = null;
  let resolvedStreamUrl: string | null = null;
  let resolvedThumbnailUrl = validateSafeMediaUrl(input.thumbnailUrl);

  if (sourceType === 'youtube_live') {
    const yt = parseYouTubeLiveLink(input.youtubeUrl || input.streamUrl);
    if (!yt.valid) {
      throw new Error(yt.error || 'Invalid Google YouTube Live URL.');
    }
    youtubeUrl = yt.watchUrl;
    youtubeVideoId = yt.videoId;
    youtubeChannelId = yt.channelId;
    resolvedStreamUrl = yt.embedUrl;
    if (!resolvedThumbnailUrl && yt.thumbnailUrl) {
      resolvedThumbnailUrl = yt.thumbnailUrl;
    }
  } else if (sourceType === 'direct_video') {
    resolvedStreamUrl = validateSafeMediaUrl(input.streamUrl);
    if (!resolvedStreamUrl) {
      throw new Error('Provide a valid HTTPS video or HLS stream URL.');
    }
  } else {
    // studio_camera streams via live WebSocket media/frame relay
    resolvedStreamUrl = null;
  }

  let campaignId: number | null = null;
  if (input.campaignId) {
    const camp = db.prepare('SELECT id FROM campaigns WHERE id = ?').get(Number(input.campaignId)) as
      | { id: number }
      | undefined;
    if (!camp) throw new Error('Linked campaign not found.');
    campaignId = camp.id;
  }

  const status: LiveStreamStatus =
    input.status && ['draft', 'scheduled', 'live', 'paused', 'ended'].includes(input.status)
      ? input.status
      : 'scheduled';

  const gbuzzPerMin = Math.max(0, Math.min(50, Math.round(Number(input.gbuzzPerMin ?? 2))));
  const joinBonusGbuzz = Math.max(0, Math.min(50, Math.round(Number(input.joinBonusGbuzz ?? 2))));
  const maxGbuzzPerViewer = Math.max(0, Math.min(500, Math.round(Number(input.maxGbuzzPerViewer ?? 40))));

  const rtmpIngestUrl = input.rtmpIngestUrl ? validateSafeMediaUrlOrRtmp(input.rtmpIngestUrl) : null;
  const streamKeyMasked = maskStreamKey(input.streamKey);

  return {
    brandUserId: brandUser.id,
    brandName,
    campaignId,
    title,
    description: (input.description || '').trim().slice(0, 600),
    category: (input.category || 'Brand Showcase').trim().slice(0, 60) || 'Brand Showcase',
    sourceType,
    youtubeUrl,
    youtubeVideoId,
    youtubeChannelId,
    streamUrl: resolvedStreamUrl,
    rtmpIngestUrl,
    streamKeyMasked,
    thumbnailUrl: resolvedThumbnailUrl,
    status,
    scheduledStartAt: input.scheduledStartAt ? String(input.scheduledStartAt).trim() : null,
    gbuzzPerMin,
    joinBonusGbuzz,
    maxGbuzzPerViewer,
    requirePhoneVerified: input.requirePhoneVerified ? 1 : 0,
    isFeatured: input.isFeatured ? 1 : 0,
    chatEnabled: input.chatEnabled === false ? 0 : 1,
    moderationNotes: input.moderationNotes ? String(input.moderationNotes).trim().slice(0, 400) : null,
  };
}

function validateSafeMediaUrlOrRtmp(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (!['rtmp:', 'rtmps:', 'https:', 'http:'].includes(parsed.protocol)) {
      throw new Error('RTMP/Stream ingest URL must use rtmp://, rtmps://, or https://');
    }
    return parsed.toString();
  } catch (err) {
    throw new Error(err instanceof Error ? err.message : 'Invalid RTMP ingest URL');
  }
}

function creditStreamGbuzzInTx(
  db: DatabaseSync,
  params: {
    userId: number;
    streamId: number;
    brandName: string;
    streamTitle: string;
    campaignId: number | null;
    amount: number;
    note: string;
  }
): { credited: number; source: 'campaign' | 'main' } {
  if (params.amount <= 0) return { credited: 0, source: 'main' };

  if (params.campaignId) {
    const camp = db
      .prepare(
        `SELECT id, status, pool_gbuzz_total, pool_gbuzz_issued, pool_gbuzz_inventory_spent
         FROM campaigns WHERE id = ?`
      )
      .get(params.campaignId) as
      | {
          id: number;
          status: string;
          pool_gbuzz_total: number;
          pool_gbuzz_issued: number;
          pool_gbuzz_inventory_spent: number;
        }
      | undefined;

    if (
      camp &&
      camp.status === 'active' &&
      camp.pool_gbuzz_issued + camp.pool_gbuzz_inventory_spent + params.amount <= camp.pool_gbuzz_total
    ) {
      db.prepare('UPDATE campaigns SET pool_gbuzz_issued = pool_gbuzz_issued + ? WHERE id = ?').run(
        params.amount,
        camp.id
      );

      db.prepare(`
        INSERT INTO campaign_balances (user_id, campaign_id, juzzup_balance, gbuzz_balance)
        VALUES (?, ?, 0, ?)
        ON CONFLICT(user_id, campaign_id) DO UPDATE SET
          gbuzz_balance = gbuzz_balance + excluded.gbuzz_balance,
          updated_at = datetime('now')
      `).run(params.userId, camp.id, params.amount);

      const bal = db
        .prepare('SELECT gbuzz_balance FROM campaign_balances WHERE user_id = ? AND campaign_id = ?')
        .get(params.userId, camp.id) as { gbuzz_balance: number };

      db.prepare(`
        INSERT INTO ledger_entries (user_id, campaign_id, currency, delta, balance_after, entry_type, ref_type, ref_id, note)
        VALUES (?, ?, 'GBUZZ', ?, ?, 'BRAND_LIVE_WATCH', 'brand_live_stream', ?, ?)
      `).run(params.userId, camp.id, params.amount, bal.gbuzz_balance, String(params.streamId), params.note);

      return { credited: params.amount, source: 'campaign' };
    }
  }

  db.prepare('UPDATE users SET main_gbuzz_balance = main_gbuzz_balance + ? WHERE id = ?').run(
    params.amount,
    params.userId
  );

  const userRow = db
    .prepare('SELECT main_gbuzz_balance FROM users WHERE id = ?')
    .get(params.userId) as { main_gbuzz_balance: number };

  db.prepare(`
    INSERT INTO ledger_entries (user_id, campaign_id, currency, delta, balance_after, entry_type, ref_type, ref_id, note)
    VALUES (?, NULL, 'GBUZZ', ?, ?, 'BRAND_LIVE_WATCH', 'brand_live_stream', ?, ?)
  `).run(params.userId, params.amount, userRow.main_gbuzz_balance, String(params.streamId), params.note);

  return { credited: params.amount, source: 'main' };
}

export interface LiveEarnResult {
  ok: boolean;
  gbuzzAwarded: number;
  joinBonusAwarded: number;
  streamGbuzzEarned: number;
  minutesCredited: number;
  minsToday: number;
  dailyLiveMinsCap: number;
  reason?: string;
}

export function creditLiveStreamJoinAndWatch(
  db: DatabaseSync,
  params: {
    userId: number;
    streamId: number;
    action: 'join' | 'tick';
    bypassCooldownMsForTest?: boolean;
  }
): LiveEarnResult {
  return withTransaction(db, () => {
    const stream = db
      .prepare('SELECT * FROM brand_live_streams WHERE id = ?')
      .get(params.streamId) as LiveStreamRowRecord | undefined;

    if (!stream) {
      throw new Error('Live stream not found.');
    }
    if (stream.status !== 'live') {
      throw new Error('This brand broadcast is not currently live.');
    }

    const user = db
      .prepare('SELECT id, phone_verified FROM users WHERE id = ?')
      .get(params.userId) as { id: number; phone_verified: number } | undefined;
    if (!user) throw new Error('User not found.');

    const globalRequirePhone = getSettingNumber(db, 'live_video_require_phone_verified', 0) === 1;
    if ((stream.require_phone_verified === 1 || globalRequirePhone) && user.phone_verified !== 1) {
      throw new Error('Verify your +260 phone number to earn GBuzz while watching this live stream.');
    }

    const dayKey = new Date().toISOString().slice(0, 10);
    const dailyGbuzzCap = getSettingNumber(db, 'daily_gbuzz_cap', 150);
    const dailyLiveMinsCap = getSettingNumber(db, 'daily_live_video_minutes_cap', 60);

    db.prepare(`
      INSERT INTO live_stream_viewers (stream_id, user_id, day_key)
      VALUES (?, ?, ?)
      ON CONFLICT(stream_id, user_id) DO UPDATE SET
        last_heartbeat_at = datetime('now'),
        day_key = excluded.day_key
    `).run(stream.id, user.id, dayKey);

    const viewer = db
      .prepare('SELECT * FROM live_stream_viewers WHERE stream_id = ? AND user_id = ?')
      .get(stream.id, user.id) as {
      id: number;
      minutes_credited: number;
      gbuzz_earned: number;
      join_bonus_claimed: number;
      last_credited_at: string | null;
    };

    const minsTodayRow = db
      .prepare(
        `SELECT COALESCE(SUM(minutes_credited), 0) as c FROM live_stream_viewers WHERE user_id = ? AND day_key = ?`
      )
      .get(user.id, dayKey) as { c: number };
    const minsToday = Number(minsTodayRow.c || 0);
    const earnedToday = getUserDailyGBuzzEarned(db, user.id, dayKey);

    const streamCap = Number(stream.max_gbuzz_per_viewer || 0);
    const remainingViewerAllowance =
      streamCap > 0 ? Math.max(0, streamCap - Number(viewer.gbuzz_earned || 0)) : Number.MAX_SAFE_INTEGER;
    const remainingDailyAllowance = Math.max(0, dailyGbuzzCap - earnedToday);

    if (params.action === 'join') {
      const bonusRate = Number(stream.join_bonus_gbuzz || 0);
      if (viewer.join_bonus_claimed === 1 || bonusRate <= 0) {
        return {
          ok: true,
          gbuzzAwarded: 0,
          joinBonusAwarded: 0,
          streamGbuzzEarned: Number(viewer.gbuzz_earned || 0),
          minutesCredited: Number(viewer.minutes_credited || 0),
          minsToday,
          dailyLiveMinsCap,
        };
      }

      const award = Math.min(bonusRate, remainingViewerAllowance, remainingDailyAllowance);
      if (award <= 0) {
        return {
          ok: true,
          gbuzzAwarded: 0,
          joinBonusAwarded: 0,
          streamGbuzzEarned: Number(viewer.gbuzz_earned || 0),
          minutesCredited: Number(viewer.minutes_credited || 0),
          minsToday,
          dailyLiveMinsCap,
          reason:
            remainingDailyAllowance <= 0
              ? `Daily GBuzz cap of ${dailyGbuzzCap} reached.`
              : 'Viewer GBuzz cap for this broadcast reached.',
        };
      }

      const { credited } = creditStreamGbuzzInTx(db, {
        userId: user.id,
        streamId: stream.id,
        brandName: stream.brand_name,
        streamTitle: stream.title,
        campaignId: stream.campaign_id,
        amount: award,
        note: `Joined ${stream.brand_name} Live Stream (+${award} GBuzz): ${stream.title}`,
      });

      db.prepare(`
        UPDATE live_stream_viewers
        SET join_bonus_claimed = 1, gbuzz_earned = gbuzz_earned + ?, last_heartbeat_at = datetime('now')
        WHERE id = ?
      `).run(credited, viewer.id);

      db.prepare(`
        UPDATE brand_live_streams
        SET total_gbuzz_awarded = total_gbuzz_awarded + ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(credited, stream.id);

      return {
        ok: true,
        gbuzzAwarded: credited,
        joinBonusAwarded: credited,
        streamGbuzzEarned: Number(viewer.gbuzz_earned || 0) + credited,
        minutesCredited: Number(viewer.minutes_credited || 0),
        minsToday,
        dailyLiveMinsCap,
      };
    }

    // Watch-minute tick
    if (viewer.last_credited_at && !params.bypassCooldownMsForTest) {
      const normalizedIso = viewer.last_credited_at.includes('T')
        ? viewer.last_credited_at
        : viewer.last_credited_at.replace(' ', 'T') + 'Z';
      const elapsedMs = Date.now() - new Date(normalizedIso).getTime();
      if (Number.isFinite(elapsedMs) && elapsedMs < 50_000) {
        throw new Error('Please watch for a full minute before claiming the next live stream GBuzz tick.');
      }
    }

    if (minsToday >= dailyLiveMinsCap) {
      throw new Error(`Daily live video earning limit of ${dailyLiveMinsCap} minutes reached.`);
    }

    const perMinRate = Number(stream.gbuzz_per_min || 0);
    if (perMinRate <= 0) {
      return {
        ok: true,
        gbuzzAwarded: 0,
        joinBonusAwarded: 0,
        streamGbuzzEarned: Number(viewer.gbuzz_earned || 0),
        minutesCredited: Number(viewer.minutes_credited || 0),
        minsToday,
        dailyLiveMinsCap,
      };
    }

    const award = Math.min(perMinRate, remainingViewerAllowance, remainingDailyAllowance);
    if (award <= 0) {
      throw new Error(
        remainingDailyAllowance <= 0
          ? `Daily GBuzz cap of ${dailyGbuzzCap} reached.`
          : `Maximum ${streamCap} GBuzz per viewer reached for this live stream.`
      );
    }

    const { credited } = creditStreamGbuzzInTx(db, {
      userId: user.id,
      streamId: stream.id,
      brandName: stream.brand_name,
      streamTitle: stream.title,
      campaignId: stream.campaign_id,
      amount: award,
      note: `Watched ${stream.brand_name} Live Stream (+${award} GBuzz): ${stream.title}`,
    });

    db.prepare(`
      UPDATE live_stream_viewers
      SET minutes_credited = minutes_credited + 1,
          gbuzz_earned = gbuzz_earned + ?,
          last_credited_at = datetime('now'),
          last_heartbeat_at = datetime('now')
      WHERE id = ?
    `).run(credited, viewer.id);

    db.prepare(`
      UPDATE brand_live_streams
      SET total_gbuzz_awarded = total_gbuzz_awarded + ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(credited, stream.id);

    return {
      ok: true,
      gbuzzAwarded: credited,
      joinBonusAwarded: 0,
      streamGbuzzEarned: Number(viewer.gbuzz_earned || 0) + credited,
      minutesCredited: Number(viewer.minutes_credited || 0) + 1,
      minsToday: minsToday + 1,
      dailyLiveMinsCap,
    };
  });
}

export function updateLiveStreamStatus(
  db: DatabaseSync,
  actorUserId: number,
  actorRole: string,
  streamId: number,
  nextStatus: LiveStreamStatus
): LiveStreamRowRecord {
  const row = db.prepare('SELECT * FROM brand_live_streams WHERE id = ?').get(streamId) as
    | Record<string, unknown>
    | undefined;
  if (!row) throw new Error('Live stream not found.');
  if (actorRole !== 'admin' && Number(row.brand_user_id) !== actorUserId) {
    throw new Error('Forbidden: only this company or an admin can update stream status.');
  }

  const startedExpr = nextStatus === 'live' ? `COALESCE(started_at, datetime('now'))` : 'started_at';
  const endedExpr = nextStatus === 'ended' ? `datetime('now')` : nextStatus === 'live' ? 'NULL' : 'ended_at';

  db.prepare(`
    UPDATE brand_live_streams
    SET status = ?,
        started_at = ${startedExpr},
        ended_at = ${endedExpr},
        updated_at = datetime('now')
    WHERE id = ?
  `).run(nextStatus, streamId);

  writeAuditLog(db, actorUserId, actorRole, 'LIVE_STREAM_STATUS', 'brand_live_stream', streamId, {
    status: nextStatus,
  });

  const updated = db
    .prepare(
      `SELECT s.*, c.title as campaign_title
       FROM brand_live_streams s
       LEFT JOIN campaigns c ON c.id = s.campaign_id
       WHERE s.id = ?`
    )
    .get(streamId) as Record<string, unknown>;
  return mapStreamRow(updated);
}

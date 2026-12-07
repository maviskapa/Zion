import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import http from 'node:http';
import zlib from 'node:zlib';
import { WebSocketServer, WebSocket } from 'ws';
import { Modality, LiveServerMessage } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import { createDatabase, checkpointDb, hashPassword, verifyPassword, UserRole } from './server/db.ts';
import {
  approveCampaign,
  awardJuzzup,
  buyInventoryAgainstPool,
  closeMarketplaceRound,
  createCampaignDraft,
  deductGBuzzCampaignFirstInTx,
  earnGBuzzSpendingJuzzup,
  getBackedLiabilitySummary,
  getSettingNumber,
  getSettingString,
  payCampaignWithLovable,
  placeOrRaiseBid,
  processCashoutAdmin,
  requestCashout,
  settleCampaign,
  withTransaction,
  writeAuditLog,
} from './server/ledger.ts';
import {
  fetchSafeUrlBriefText,
  findOrGenerateAlbumCoverWithGemini,
  generateAiAdSpotWithGemini,
  generateChannelPodcastEpisodeWithGemini,
  generateChannelThemeCoverWithGemini,
  generateLiveInterviewTurnWithGemini,
  generateLivePresenterBreakWithGemini,
  generateRadioAdvertWithGemini,
  generateRadioShowWithGemini,
  getLiveAiClient,
  parseReceiptWithGemini,
  pickPresenterPersona,
  RADIO_PRESENTERS,
  resynthesizeScriptSegmentWithGemini,
  runAdminAssistant,
  synthesizeNaturalPresenterVoice,
} from './server/ai.ts';
import {
  mixVoiceWithMusicBedWav,
  optimizeAudioForStreaming,
  optimizeUnoptimizedTracks,
  probeAudioDurationSec,
  trimWavAudioBase64,
} from './server/audio.ts';
import {
  COMMERCIAL_PACKAGES,
  computeBookingPriceZmw,
  getCatClockSnapshot,
  STANDARD_SPOT_RATES,
  ZAMBIAN_LANGUAGES,
  ZAMBIAN_PHONETIC_DICTIONARY,
} from './server/clock.ts';
import {
  evaluateReceiptSecurity,
  ExistingReceiptRow,
} from './server/receiptSecurity.ts';
import { searchOnlineTrackMetadata, designateZambianGenre } from './server/musicMetadata.ts';

interface AuthUser {
  id: number;
  display_name: string;
  email: string | null;
  phone: string | null;
  phone_verified: number;
  role: UserRole;
  language: 'en' | 'bem' | 'nya';
  low_data_mode: number;
  main_gbuzz_balance: number;
  company_name: string | null;
  company_sector: string | null;
  is_flagged: number;
  qr_token: string;
}

interface AuthRequest extends Request {
  user?: AuthUser;
  sessionToken?: string;
}

const db = createDatabase();
const app = express();
app.use(express.json({ limit: '35mb' }));

// Compress /api/* JSON payloads (> 1KB) with gzip for low-bandwidth 2G/3G networks
// and prevent stale HTTP caching across login/logout or music upload mutations.
app.use('/api', (req: Request, res: Response, next: NextFunction) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  if (!/\bgzip\b/i.test(acceptEncoding)) {
    next();
    return;
  }
  const origJson = res.json.bind(res);
  res.json = ((body: unknown) => {
    try {
      const payload = JSON.stringify(body);
      if (payload.length < 1024 || res.headersSent) {
        return origJson(body);
      }
      const compressed = zlib.gzipSync(Buffer.from(payload, 'utf8'), { level: 6 });
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Content-Length', String(compressed.length));
      return res.send(compressed);
    } catch {
      return origJson(body);
    }
  }) as typeof res.json;
  next();
});

const uploadsDir = path.resolve(process.cwd(), 'public', 'uploads');
fs.mkdirSync(uploadsDir, { recursive: true });
app.use(
  '/uploads',
  express.static(uploadsDir, {
    acceptRanges: true,
    maxAge: '1d',
    setHeaders: (res, filePath) => {
      res.setHeader('Accept-Ranges', 'bytes');
      if (filePath.endsWith('.m4a')) {
        res.setHeader('Content-Type', 'audio/mp4');
      }
      if (/\.(m4a|mp3|ogg|opus|aac)$/i.test(filePath)) {
        res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
      }
    },
  })
);

const ALLOWED_IMAGE_MIME = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const ALLOWED_AUDIO_MIME = new Set([
  'audio/mpeg',
  'audio/x-mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/ogg',
  'application/ogg',
  'audio/opus',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/aac',
  'audio/aacp',
  'audio/webm',
  'audio/flac',
  'audio/x-flac',
  'audio/3gpp',
  'audio/amr',
]);
const ALLOWED_AUDIO_EXT = new Set(['mp3', 'wav', 'm4a', 'mp4', 'ogg', 'opus', 'aac', 'flac', 'webm', '3gp']);
const ALLOWED_IMAGE_EXT = new Set(['jpg', 'jpeg', 'png', 'webp']);

function inferMediaExt(folder: 'music' | 'covers', mimeRaw: string, fileNameRaw?: string): string {
  const mime = mimeRaw.split(';')[0].trim().toLowerCase();
  const rawExt = (fileNameRaw || '').split('.').pop()?.trim().toLowerCase().replace(/[^a-z0-9]/g, '') || '';

  if (folder === 'covers') {
    if (ALLOWED_IMAGE_MIME.has(mime)) {
      const sub = mime.split('/')[1];
      return sub === 'jpeg' ? 'jpg' : sub;
    }
    if (ALLOWED_IMAGE_EXT.has(rawExt)) {
      return rawExt === 'jpeg' ? 'jpg' : rawExt;
    }
    throw new Error('Cover image must be JPEG, PNG, or WebP');
  }

  if (ALLOWED_AUDIO_MIME.has(mime)) {
    let sub = mime.split('/')[1] || 'mp3';
    if (sub === 'mpeg' || sub === 'x-mpeg') sub = 'mp3';
    if (sub === 'x-wav' || sub === 'wave') sub = 'wav';
    if (sub === 'x-m4a' || sub === 'mp4') sub = 'm4a';
    if (sub === 'x-flac') sub = 'flac';
    if (sub === 'aacp') sub = 'aac';
    if (sub === '3gpp') sub = '3gp';
    return sub;
  }
  if (ALLOWED_AUDIO_EXT.has(rawExt)) {
    return rawExt === 'mp4' ? 'm4a' : rawExt;
  }
  throw new Error(`Unsupported audio format (${mime || rawExt || 'unknown'}). Use MP3, WAV, M4A, OGG, AAC, or FLAC.`);
}

function writeUploadedBuffer(buf: Buffer, folder: 'music' | 'covers', mime: string, fileName?: string): string {
  if (!buf.length) {
    throw new Error('Uploaded file is empty');
  }
  if (folder === 'covers' && buf.length > 8 * 1024 * 1024) {
    throw new Error('Cover image exceeds 8MB limit');
  }
  if (folder === 'music' && buf.length > 28 * 1024 * 1024) {
    throw new Error('Audio track exceeds 28MB limit');
  }
  const ext = inferMediaExt(folder, mime, fileName);
  const targetDir = path.join(uploadsDir, folder);
  fs.mkdirSync(targetDir, { recursive: true });
  const filename = `${folder === 'covers' ? 'cov' : 'trk'}_${crypto.randomUUID()}.${ext}`;
  fs.writeFileSync(path.join(targetDir, filename), buf);
  return `/uploads/${folder}/${filename}`;
}

function saveBase64Media(dataUrl: string, folder: 'music' | 'covers'): string {
  const match = /^data:([^;,]*)(?:;[^,]*)*;base64,(.+)$/s.exec(dataUrl.trim());
  if (!match) {
    throw new Error(`Invalid base64 data URL for ${folder}`);
  }
  const mime = (match[1] || 'application/octet-stream').toLowerCase();
  const base64Body = match[2];
  const buf = Buffer.from(base64Body, 'base64');
  return writeUploadedBuffer(buf, folder, mime);
}

function resolveMediaUrl(value: string | undefined | null, folder: 'music' | 'covers'): string | null {
  if (!value || !value.trim()) return null;
  const trimmed = value.trim();
  if (trimmed.startsWith('data:')) {
    return saveBase64Media(trimmed, folder);
  }
  if (trimmed.startsWith('/uploads/') || trimmed.startsWith('/src/assets/') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  throw new Error(`Unsupported ${folder} URL format`);
}

app.post(
  '/api/media/upload',
  requireAuth,
  express.raw({ type: '*/*', limit: '30mb' }),
  async (req: AuthRequest, res: Response) => {
    try {
      const folderHeader = String(req.headers['x-upload-folder'] || 'music').toLowerCase();
      const folder: 'music' | 'covers' = folderHeader === 'covers' ? 'covers' : 'music';
      const fileName = decodeURIComponent(String(req.headers['x-file-name'] || ''));
      const mime = String(req.headers['x-mime-type'] || req.headers['content-type'] || 'application/octet-stream');
      const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.from(req.body || '');
      const url = writeUploadedBuffer(buf, folder, mime, fileName);

      if (folder === 'music') {
        const opt = await optimizeAudioForStreaming(url, uploadsDir);
        res.json({
          ok: true,
          url: opt.audioUrl,
          lowDataUrl: opt.lowDataAudioUrl,
          durationSec: opt.durationSec,
          originalBytes: opt.originalBytes,
          optimizedBytes: opt.optimizedBytes,
          lowDataBytes: opt.lowDataBytes,
          optimized: opt.optimized,
        });
        return;
      }

      res.json({ ok: true, url });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Media upload failed' });
    }
  }
);

function getOrCreateArtistId(artistName: string, city?: string | null, genre?: string | null): number {
  const cleanName = artistName.trim() || 'Zambian Artist';
  const existing = db.prepare('SELECT id FROM artists WHERE lower(name) = lower(?) LIMIT 1').get(cleanName) as
    | { id: number }
    | undefined;
  if (existing) return existing.id;

  const palette = ['#FB923C', '#10B981', '#F59E0B', '#A855F7', '#38BDF8'];
  const accent = palette[Math.floor(Math.random() * palette.length)];
  const ins = db
    .prepare('INSERT INTO artists (name, city, genre, bio, accent_color) VALUES (?, ?, ?, ?, ?)')
    .run(
      cleanName,
      city?.trim() || 'Lusaka',
      genre?.trim() || 'Zed Afro-Pop',
      `${cleanName} — featured on Zoin Radio community rotation.`,
      accent
    );
  return Number(ins.lastInsertRowid);
}

function createSession(userId: number): string {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 7 * 86400_000).toISOString();
  db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(token, userId, expiresAt);
  return token;
}

function getUserByToken(token: string | undefined): AuthUser | undefined {
  if (!token) return undefined;
  const row = db.prepare(`
    SELECT u.id, u.display_name, u.email, u.phone, u.phone_verified, u.role,
           u.language, u.low_data_mode, u.main_gbuzz_balance,
           u.company_name, u.company_sector, u.is_flagged, u.qr_token, s.expires_at
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token = ?
  `).get(token) as (AuthUser & { expires_at: string }) | undefined;

  if (!row) return undefined;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return undefined;
  }
  return {
    id: row.id,
    display_name: row.display_name,
    email: row.email,
    phone: row.phone,
    phone_verified: row.phone_verified,
    role: row.role,
    language: row.language,
    low_data_mode: row.low_data_mode,
    main_gbuzz_balance: row.main_gbuzz_balance,
    company_name: row.company_name,
    company_sector: row.company_sector,
    is_flagged: row.is_flagged,
    qr_token: row.qr_token,
  };
}

function optionalAuth(req: AuthRequest, _res: Response, next: NextFunction) {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    const token = auth.slice(7).trim();
    const user = getUserByToken(token);
    if (user) {
      req.user = user;
      req.sessionToken = token;
    }
  }
  next();
}

function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  optionalAuth(req, res, () => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    next();
  });
}

function requireRole(...roles: UserRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    requireAuth(req, res, () => {
      if (!req.user || !roles.includes(req.user.role)) {
        res.status(403).json({ error: 'Insufficient permissions' });
        return;
      }
      next();
    });
  };
}

function normalizeZambianPhone(input: string): string {
  const cleaned = input.replace(/[\s-]/g, '');
  if (/^\+260\d{9}$/.test(cleaned)) return cleaned;
  if (/^0(9[567]|7[567])\d{7}$/.test(cleaned)) return '+260' + cleaned.slice(1);
  if (/^260\d{9}$/.test(cleaned)) return '+' + cleaned;
  return cleaned;
}

// Background scheduler: auto-close expired marketplace rounds + ensure current hour radio show exists
function runScheduledMaintenance() {
  try {
    const nowIso = new Date().toISOString();
    const expired = db.prepare(`SELECT id FROM marketplace_items WHERE status = 'open' AND round_ends_at <= ?`).all(nowIso) as Array<{ id: number }>;
    for (const item of expired) {
      closeMarketplaceRound(db, { itemId: item.id, actorUserId: null, actorRole: 'scheduler' });
    }

    const currentHourSlot = new Date().toISOString().slice(0, 13) + ':00';
    const existingShow = db.prepare('SELECT id FROM radio_shows WHERE hour_slot = ?').get(currentHourSlot);
    if (!existingShow) {
      const mood = getSettingString(db, 'radio_preset_mood', 'Lusaka Evening Groove');
      const campaigns = db.prepare(`
        SELECT id, brand_name, sponsor_slide_title, sponsor_slide_body, sponsor_audio_copy
        FROM campaigns WHERE status = 'active'
      `).all() as Array<{ id: number; brand_name: string; sponsor_slide_title: string | null; sponsor_slide_body: string | null; sponsor_audio_copy: string | null }>;
      const shoutouts = db.prepare(`SELECT message FROM radio_shoutouts WHERE status IN ('approved', 'aired') ORDER BY id DESC LIMIT 4`).all() as Array<{ message: string }>;
      const news = db.prepare(`SELECT headline, body FROM news_bulletins ORDER BY id DESC LIMIT 2`).all() as Array<{ headline: string; body: string }>;
      const tracks = db.prepare(`SELECT id FROM tracks ORDER BY id ASC LIMIT 6`).all() as Array<{ id: number }>;

      const slides = campaigns
        .filter((c) => c.sponsor_slide_title)
        .map((c, idx) => ({
          campaignId: c.id,
          brandName: c.brand_name,
          title: c.sponsor_slide_title,
          body: c.sponsor_slide_body || '',
          accent: idx % 2 === 0 ? '#FB923C' : '#10B981',
        }));

      const script = `Muli shani Zambia! You are locked into ${mood} for the ${currentHourSlot.slice(11)} hour on Zoin Radio. ${campaigns
        .map((c) => c.sponsor_audio_copy)
        .filter(Boolean)
        .join(' ')} ${shoutouts.map((s) => `Shout-out: ${s.message}`).join(' ')}`;

      db.prepare(`
        INSERT OR IGNORE INTO radio_shows (hour_slot, title, presenter_name, preset_mood, script_text, news_summary, shoutouts_json, slides_json, track_ids_json, duration_sec)
        VALUES (?, ?, 'DJ Mwape (AI)', ?, ?, ?, ?, ?, ?, 3600)
      `).run(
        currentHourSlot,
        mood,
        mood,
        script,
        news.map((n) => n.headline).join(' · '),
        JSON.stringify(shoutouts.map((s) => s.message)),
        JSON.stringify(slides),
        JSON.stringify(tracks.map((t) => t.id))
      );
    }
  } catch (err) {
    console.error('Scheduler maintenance error:', err);
  }
}

setInterval(runScheduledMaintenance, 60_000);
runScheduledMaintenance();

// ==================== AUTH ROUTES ====================

app.get('/api/auth/admin-status', (_req, res) => {
  const adminRow = db.prepare(`SELECT id FROM users WHERE role = 'admin' LIMIT 1`).get();
  res.json({
    hasAdminAccount: Boolean(adminRow),
    envPasscodeConfigured: Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0),
  });
});

app.post('/api/auth/admin-claim', (req, res) => {
  try {
    if (process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0) {
      res.status(403).json({ error: 'Admin access is managed via configured environment passcode' });
      return;
    }
    const existingAdmin = db.prepare(`SELECT id FROM users WHERE role = 'admin' LIMIT 1`).get();
    if (existingAdmin) {
      res.status(409).json({ error: 'Admin access has already been claimed' });
      return;
    }
    const { displayName, password } = req.body as { displayName?: string; password?: string };
    if (!password || password.length < 6) {
      res.status(400).json({ error: 'Admin password must be at least 6 characters' });
      return;
    }
    const { hash, salt } = hashPassword(password);
    const adminRes = db.prepare(`
      INSERT INTO users (display_name, email, phone, phone_verified, role, password_hash, password_salt, qr_token)
      VALUES (?, 'admin@zoin.zm', NULL, 1, 'admin', ?, ?, ?)
    `).run(displayName?.trim() || 'Zoin Admin', hash, salt, `ZOIN-ADM-${crypto.randomBytes(4).toString('hex')}`);

    const userId = Number(adminRes.lastInsertRowid);
    const token = createSession(userId);
    writeAuditLog(db, userId, 'admin', 'ADMIN_ACCOUNT_CLAIMED', 'user', userId, {});
    res.json({ token, user: getUserByToken(token) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to claim admin' });
  }
});

app.post('/api/auth/admin-login', (req, res) => {
  try {
    const { password } = req.body as { password?: string };
    if (!password) {
      res.status(400).json({ error: 'Password required' });
      return;
    }

    const envPass = process.env.ADMIN_PASSCODE?.trim();
    let admin = db.prepare(`SELECT * FROM users WHERE role = 'admin' LIMIT 1`).get() as
      | (AuthUser & { password_hash: string; password_salt: string })
      | undefined;

    if (envPass) {
      if (password.length !== envPass.length || !crypto.timingSafeEqual(Buffer.from(password), Buffer.from(envPass))) {
        res.status(401).json({ error: 'Invalid admin passcode' });
        return;
      }
      if (!admin) {
        const { hash, salt } = hashPassword(password);
        const r = db.prepare(`
          INSERT INTO users (display_name, email, phone_verified, role, password_hash, password_salt, qr_token)
          VALUES ('Zoin Admin', 'admin@zoin.zm', 1, 'admin', ?, ?, ?)
        `).run(hash, salt, `ZOIN-ADM-${crypto.randomBytes(4).toString('hex')}`);
        admin = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(r.lastInsertRowid)) as unknown as (AuthUser & {
          password_hash: string;
          password_salt: string;
        });
      }
    } else {
      if (!admin) {
        res.status(404).json({ error: 'Admin account not claimed yet' });
        return;
      }
      if (!verifyPassword(password, admin.password_hash, admin.password_salt)) {
        res.status(401).json({ error: 'Invalid admin password' });
        return;
      }
    }

    const token = createSession(admin.id);
    res.json({ token, user: getUserByToken(token) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Login failed' });
  }
});

const DESIGNATED_ADMIN_EMAILS = new Set(['hainsmart2222@gmail.com', 'admin@zoin.zm']);

app.post('/api/auth/register', (req, res) => {
  try {
    const { displayName, email, phone, password, role, companyName, companySector } = req.body as {
      displayName?: string;
      email?: string;
      phone?: string;
      password?: string;
      role?: 'shopper' | 'brand';
      companyName?: string;
      companySector?: string;
    };

    if (!displayName || !password || password.length < 6) {
      res.status(400).json({ error: 'Display name and password (min 6 chars) are required' });
      return;
    }
    const cleanEmail = email?.trim().toLowerCase() || null;
    const isAdminEmail = Boolean(cleanEmail && DESIGNATED_ADMIN_EMAILS.has(cleanEmail));
    const targetRole: UserRole = isAdminEmail ? 'admin' : role === 'brand' ? 'brand' : 'shopper';

    const rawPhone = phone && phone.trim() !== '+260' && phone.trim() !== '' ? phone.trim() : null;
    const normPhone = rawPhone ? normalizeZambianPhone(rawPhone) : null;
    if (normPhone && !/^\+260(9[567]|7[567])\d{7}$/.test(normPhone)) {
      res.status(400).json({ error: 'Enter a valid Zambian +260 phone number' });
      return;
    }
    if (!cleanEmail && !normPhone) {
      res.status(400).json({ error: 'Provide either an email or +260 phone number' });
      return;
    }
    if (targetRole === 'brand' && !companyName?.trim()) {
      res.status(400).json({ error: 'Company name is required for Brand accounts' });
      return;
    }

    const { hash, salt } = hashPassword(password);

    // If designated admin email already exists, seamlessly update password and promote to admin
    if (cleanEmail && isAdminEmail) {
      const existingAdmin = db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(cleanEmail) as { id: number } | undefined;
      if (existingAdmin) {
        db.prepare(`
          UPDATE users
          SET display_name = ?, password_hash = ?, password_salt = ?, role = 'admin', phone_verified = 1
          WHERE id = ?
        `).run(displayName.trim(), hash, salt, existingAdmin.id);
        const token = createSession(existingAdmin.id);
        res.json({ token, user: getUserByToken(token) });
        return;
      }
    }

    const qrToken = `ZOIN-${targetRole === 'admin' ? 'ADM' : targetRole === 'brand' ? 'BRD' : 'USR'}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    const r = db.prepare(`
      INSERT INTO users (display_name, email, phone, phone_verified, role, password_hash, password_salt, company_name, company_sector, qr_token)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      displayName.trim(),
      cleanEmail,
      normPhone,
      isAdminEmail ? 1 : 0,
      targetRole,
      hash,
      salt,
      companyName?.trim() || null,
      companySector?.trim() || null,
      qrToken
    );

    const token = createSession(Number(r.lastInsertRowid));
    res.json({ token, user: getUserByToken(token) });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Registration failed';
    if (msg.includes('UNIQUE')) {
      res.status(409).json({ error: 'An account with this phone number or email already exists (1 account per phone)' });
      return;
    }
    res.status(400).json({ error: msg });
  }
});

app.post('/api/auth/login', (req, res) => {
  try {
    const { identifier, password } = req.body as { identifier?: string; password?: string };
    if (!identifier || !password) {
      res.status(400).json({ error: 'Phone/email and password required' });
      return;
    }
    const cleanId = identifier.trim().toLowerCase();
    const normPhone = normalizeZambianPhone(identifier.trim());

    const user = db.prepare(`
      SELECT * FROM users WHERE (lower(email) = ? OR phone = ?) AND role IN ('shopper', 'brand', 'admin')
    `).get(cleanId, normPhone) as (AuthUser & { password_hash: string; password_salt: string }) | undefined;

    if (!user || !verifyPassword(password, user.password_hash, user.password_salt)) {
      res.status(401).json({ error: 'Invalid credentials' });
      return;
    }

    // Auto-promote designated admin emails to admin
    if (user.email && DESIGNATED_ADMIN_EMAILS.has(user.email.toLowerCase()) && user.role !== 'admin') {
      db.prepare(`UPDATE users SET role = 'admin', phone_verified = 1 WHERE id = ?`).run(user.id);
      user.role = 'admin';
    }

    const token = createSession(user.id);
    res.json({ token, user: getUserByToken(token) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Login failed' });
  }
});

app.post('/api/auth/demo', (req, res) => {
  const { role } = req.body as { role?: 'shopper' | 'brand' };
  const targetEmail = role === 'brand' ? 'campaigns@tradekings.zm' : 'chanda@zoin.zm';
  const user = db.prepare('SELECT id FROM users WHERE email = ?').get(targetEmail) as { id: number } | undefined;
  if (!user) {
    res.status(404).json({ error: 'Demo account unavailable' });
    return;
  }
  const token = createSession(user.id);
  res.json({ token, user: getUserByToken(token) });
});

app.post('/api/auth/logout', requireAuth, (req: AuthRequest, res) => {
  if (req.sessionToken) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(req.sessionToken);
  }
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthRequest, res) => {
  res.json({ user: req.user });
});

app.patch('/api/auth/preferences', requireAuth, (req: AuthRequest, res) => {
  const { language, lowDataMode, displayName } = req.body as {
    language?: 'en' | 'bem' | 'nya';
    lowDataMode?: boolean;
    displayName?: string;
  };
  if (language && ['en', 'bem', 'nya'].includes(language)) {
    db.prepare('UPDATE users SET language = ? WHERE id = ?').run(language, req.user!.id);
  }
  if (typeof lowDataMode === 'boolean') {
    db.prepare('UPDATE users SET low_data_mode = ? WHERE id = ?').run(lowDataMode ? 1 : 0, req.user!.id);
  }
  if (displayName && displayName.trim().length >= 2) {
    db.prepare('UPDATE users SET display_name = ? WHERE id = ?').run(displayName.trim(), req.user!.id);
  }
  res.json({ user: getUserByToken(req.sessionToken) });
});

// ==================== SMS PHONE VERIFICATION (+260) ====================

app.post('/api/phone/send-otp', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rawPhone = (req.body as { phone?: string }).phone || req.user!.phone || '';
    const phone = normalizeZambianPhone(rawPhone);
    if (!/^\+260(9[567]|7[567])\d{7}$/.test(phone)) {
      res.status(400).json({ error: 'Enter a valid Zambian MTN, Airtel, or Zamtel +260 number (e.g. +260971234567)' });
      return;
    }

    const otherUser = db.prepare('SELECT id FROM users WHERE phone = ? AND id != ?').get(phone, req.user!.id);
    if (otherUser) {
      res.status(409).json({ error: 'This +260 number is already linked to another zoin account (1 account per phone)' });
      return;
    }

    const otp = String(crypto.randomInt(100000, 999999));
    const otpHash = crypto.createHash('sha256').update(`${phone}:${otp}`).digest('hex');
    const expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();

    db.prepare(`
      INSERT INTO phone_verifications (user_id, phone, otp_hash, expires_at)
      VALUES (?, ?, ?, ?)
    `).run(req.user!.id, phone, otpHash, expiresAt);

    let providerMode: 'africas_talking_live' | 'africas_talking_pending' = 'africas_talking_pending';
    if (process.env.AFRICAS_TALKING_API_KEY && process.env.AFRICAS_TALKING_USERNAME) {
      const form = new URLSearchParams({
        username: process.env.AFRICAS_TALKING_USERNAME,
        to: phone,
        message: `Your zoin verification code is ${otp}. Valid for 10 minutes.`,
      });
      const atRes = await fetch('https://api.africastalking.com/version1/messaging', {
        method: 'POST',
        headers: {
          apiKey: process.env.AFRICAS_TALKING_API_KEY,
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
      });
      if (atRes.ok) {
        providerMode = 'africas_talking_live';
      }
    }

    res.json({
      sent: true,
      phone,
      providerMode,
      // When Africa's Talking credentials aren't yet connected, expose sandbox OTP to the authenticated user's flow
      sandboxOtp: providerMode === 'africas_talking_pending' ? otp : undefined,
      message:
        providerMode === 'africas_talking_live'
          ? `SMS code sent via Africa's Talking to ${phone}`
          : `Africa's Talking SMS provider ready to connect — use verification code ${otp} to complete this step.`,
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to send OTP' });
  }
});

app.post('/api/phone/verify-otp', requireAuth, (req: AuthRequest, res) => {
  try {
    const { phone: rawPhone, otp } = req.body as { phone?: string; otp?: string };
    const phone = normalizeZambianPhone(rawPhone || '');
    if (!otp || otp.trim().length !== 6) {
      res.status(400).json({ error: 'Enter the 6-digit verification code' });
      return;
    }

    const latest = db.prepare(`
      SELECT * FROM phone_verifications
      WHERE user_id = ? AND phone = ? AND verified_at IS NULL
      ORDER BY id DESC LIMIT 1
    `).get(req.user!.id, phone) as
      | { id: number; otp_hash: string; attempts: number; expires_at: string }
      | undefined;

    if (!latest) {
      res.status(400).json({ error: 'No pending OTP request found for this number' });
      return;
    }
    if (latest.attempts >= 5) {
      res.status(429).json({ error: 'Too many invalid attempts; request a new code' });
      return;
    }
    if (new Date(latest.expires_at).getTime() <= Date.now()) {
      res.status(400).json({ error: 'Verification code expired; request a new one' });
      return;
    }

    const expectedHash = crypto.createHash('sha256').update(`${phone}:${otp.trim()}`).digest('hex');
    if (expectedHash !== latest.otp_hash) {
      db.prepare('UPDATE phone_verifications SET attempts = attempts + 1 WHERE id = ?').run(latest.id);
      res.status(400).json({ error: 'Incorrect verification code' });
      return;
    }

    withTransaction(db, () => {
      db.prepare(`UPDATE phone_verifications SET verified_at = datetime('now') WHERE id = ?`).run(latest.id);
      db.prepare(`UPDATE users SET phone = ?, phone_verified = 1 WHERE id = ?`).run(phone, req.user!.id);
    });

    res.json({ verified: true, user: getUserByToken(req.sessionToken) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Verification failed' });
  }
});

// ==================== BOOTSTRAP & PUBLIC / SHOPPER DATA ====================

app.get('/api/bootstrap', optionalAuth, (req: AuthRequest, res) => {
  runScheduledMaintenance();

  const settingsRows = db.prepare('SELECT key, value FROM settings').all() as Array<{ key: string; value: string }>;
  const settingsMap: Record<string, string> = {};
  for (const r of settingsRows) settingsMap[r.key] = r.value;

  const highDemandThreshold = Number(settingsMap.high_demand_bidder_threshold || 3);

  const campaigns = db.prepare(`
    SELECT c.id, c.brand_name, c.title, c.description, c.status,
           c.budget_kwacha, c.reward_pool_kwacha, c.pool_gbuzz_total,
           c.pool_gbuzz_issued, c.pool_gbuzz_inventory_spent,
           c.juzzup_purchased, c.juzzup_issued, c.starts_at, c.ends_at,
           c.sponsor_slide_title, c.sponsor_slide_body, c.sponsor_audio_copy,
           (SELECT COUNT(*) FROM receipts r WHERE r.matched_campaign_id = c.id AND r.status = 'approved') as verified_receipts_count
    FROM campaigns c
    WHERE c.status = 'active'
    ORDER BY c.id ASC
  `).all() as Array<Record<string, unknown>>;

  const productsByCampaign = db.prepare('SELECT campaign_id, product_name, aliases_json, juzzup_per_unit FROM campaign_products').all() as Array<{
    campaign_id: number;
    product_name: string;
    aliases_json: string;
    juzzup_per_unit: number;
  }>;

  const enrichedCampaigns = campaigns.map((c) => ({
    ...c,
    pool_gbuzz_remaining: Math.max(
      0,
      Number(c.pool_gbuzz_total) - Number(c.pool_gbuzz_issued) - Number(c.pool_gbuzz_inventory_spent)
    ),
    juzzup_remaining: Math.max(0, Number(c.juzzup_purchased) - Number(c.juzzup_issued)),
    products: productsByCampaign
      .filter((p) => p.campaign_id === Number(c.id))
      .map((p) => ({
        productName: p.product_name,
        aliases: JSON.parse(p.aliases_json) as string[],
        juzzupPerUnit: p.juzzup_per_unit,
      })),
  }));

  // Marketplace items: show bidderCount, highDemand, time left, previous winning range. NEVER live bid amounts!
  const openItems = db.prepare(`
    SELECT m.*, c.brand_name, c.title as campaign_title
    FROM marketplace_items m
    JOIN campaigns c ON c.id = m.campaign_id
    WHERE m.status = 'open'
    ORDER BY m.round_ends_at ASC
  `).all() as Array<Record<string, unknown>>;

  const marketplaceItems = openItems.map((item) => {
    const bidderCount = (
      db.prepare(`SELECT COUNT(*) as c FROM bids WHERE item_id = ? AND round_number = ? AND status = 'active'`).get(
        Number(item.id),
        Number(item.round_number)
      ) as { c: number }
    ).c;

    const myBid = req.user
      ? (db.prepare(`SELECT id, amount_gbuzz, status, placed_at FROM bids WHERE item_id = ? AND round_number = ? AND user_id = ?`).get(
          Number(item.id),
          Number(item.round_number),
          req.user.id
        ) as { id: number; amount_gbuzz: number; status: string; placed_at: string } | undefined)
      : undefined;

    return {
      id: item.id,
      campaignId: item.campaign_id,
      brandName: item.brand_name,
      campaignTitle: item.campaign_title,
      title: item.title,
      description: item.description,
      category: item.category,
      imageMotif: item.image_motif,
      quantity: item.quantity,
      reserveGbuzz: item.reserve_gbuzz,
      roundNumber: item.round_number,
      roundEndsAt: item.round_ends_at,
      lastWinMinGbuzz: item.last_win_min_gbuzz,
      lastWinMaxGbuzz: item.last_win_max_gbuzz,
      bidderCount,
      isHighDemand: bidderCount >= highDemandThreshold || bidderCount >= Number(item.quantity),
      myBid: myBid || null,
    };
  });

  // Radio current show + archive + tracks + artists + playlists
  const currentHourSlot = new Date().toISOString().slice(0, 13) + ':00';
  const currentShow = db.prepare('SELECT * FROM radio_shows WHERE hour_slot = ?').get(currentHourSlot) as Record<string, unknown> | undefined;
  const archiveShows = db.prepare(`
    SELECT id, hour_slot, title, presenter_name, presenter_voice, preset_mood, news_summary, duration_sec, created_at
    FROM radio_shows ORDER BY hour_slot DESC LIMIT 12
  `).all();

  const artists = db.prepare('SELECT * FROM artists ORDER BY total_tips_gbuzz DESC').all();
  const tracks = db.prepare(`
    SELECT t.*, COALESCE(a.name, 'Zambian Artist') as artist_name, COALESCE(a.city, 'Lusaka') as artist_city, a.accent_color
    FROM tracks t LEFT JOIN artists a ON a.id = t.artist_id
    ORDER BY t.id DESC
  `).all() as Array<Record<string, unknown>>;

  const playlists = db.prepare(`
    SELECT p.*, u.display_name as curator_name
    FROM playlists p JOIN users u ON u.id = p.user_id
    ORDER BY p.upvotes DESC, p.id DESC
  `).all() as Array<Record<string, unknown>>;

  // Random community playlist rotation queue for multi-hour radio playback
  const radioTrackIdSet = new Set<number>();
  for (const pl of playlists) {
    if (pl.radio_status === 'approved' || pl.radio_status === 'submitted') {
      try {
        const ids = JSON.parse(String(pl.track_ids_json || '[]')) as number[];
        for (const tid of ids) {
          if (typeof tid === 'number') radioTrackIdSet.add(tid);
        }
      } catch {
        // ignore invalid json
      }
    }
  }
  for (const tr of tracks) {
    radioTrackIdSet.add(Number(tr.id));
  }
  const playlistQueue = Array.from(radioTrackIdSet);
  for (let i = playlistQueue.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [playlistQueue[i], playlistQueue[j]] = [playlistQueue[j], playlistQueue[i]];
  }

  const radioComments = currentShow
    ? db.prepare(`
        SELECT rc.id, rc.body, rc.created_at, u.display_name
        FROM radio_comments rc JOIN users u ON u.id = rc.user_id
        WHERE rc.show_id = ? AND rc.is_hidden = 0
        ORDER BY rc.id DESC LIMIT 25
      `).all(Number(currentShow.id))
    : [];

  let userData: Record<string, unknown> | null = null;
  if (req.user) {
    const campaignBalances = db.prepare(`
      SELECT cb.campaign_id, cb.juzzup_balance, cb.gbuzz_balance, c.title as campaign_title, c.brand_name, c.status as campaign_status, c.ends_at
      FROM campaign_balances cb
      JOIN campaigns c ON c.id = cb.campaign_id
      WHERE cb.user_id = ? AND (cb.juzzup_balance > 0 OR cb.gbuzz_balance > 0)
      ORDER BY c.ends_at ASC
    `).all(req.user.id);

    const ledger = db.prepare(`
      SELECT l.*, c.title as campaign_title
      FROM ledger_entries l
      LEFT JOIN campaigns c ON c.id = l.campaign_id
      WHERE l.user_id = ?
      ORDER BY l.id DESC LIMIT 40
    `).all(req.user.id);

    const myBids = db.prepare(`
      SELECT b.*, m.title as item_title, m.image_motif, m.collection_instructions, m.round_ends_at, m.status as item_status
      FROM bids b
      JOIN marketplace_items m ON m.id = b.item_id
      WHERE b.user_id = ?
      ORDER BY b.id DESC LIMIT 30
    `).all(req.user.id);

    const myCashouts = db.prepare(`
      SELECT * FROM cashout_requests WHERE user_id = ? ORDER BY id DESC LIMIT 20
    `).all(req.user.id);

    const myReceipts = db.prepare(`
      SELECT id, merchant_name, receipt_date, receipt_time, cashier_name, receipt_number, total_kwacha,
             matched_campaign_id, matched_units, juzzup_awarded, status, review_reason,
             is_torn_or_damaged, is_receipt_number_incomplete, security_flag_reason, created_at
      FROM receipts WHERE user_id = ? ORDER BY id DESC LIMIT 20
    `).all(req.user.id);

    const dayKey = new Date().toISOString().slice(0, 10);
    const scansToday = (
      db.prepare(`SELECT COUNT(*) as c FROM receipts WHERE user_id = ? AND substr(created_at, 1, 10) = ? AND status != 'rejected'`).get(
        req.user.id,
        dayKey
      ) as { c: number }
    ).c;

    const radioMinsToday = (
      db.prepare(`SELECT COALESCE(SUM(minutes_credited), 0) as c FROM radio_listening_logs WHERE user_id = ? AND day_key = ?`).get(
        req.user.id,
        dayKey
      ) as { c: number }
    ).c;

    const gbuzzToday = (
      db.prepare(`SELECT COALESCE(SUM(delta), 0) as c FROM ledger_entries WHERE user_id = ? AND currency = 'GBUZZ' AND delta > 0 AND entry_type IN ('RADIO_LISTEN', 'SPONSOR_ENGAGE') AND substr(created_at, 1, 10) = ?`).get(
        req.user.id,
        dayKey
      ) as { c: number }
    ).c;

    userData = {
      user: req.user,
      campaignBalances,
      ledger,
      myBids,
      myCashouts,
      myReceipts,
      dailyUsage: {
        scansToday,
        radioMinsToday,
        gbuzzToday,
      },
    };
  }

  const newsBulletins = db.prepare(`
    SELECT id, headline, body, region, published_at
    FROM news_bulletins
    ORDER BY id DESC LIMIT 10
  `).all();

  const rawAdverts = db.prepare(`
    SELECT a.*, c.title as campaign_title
    FROM radio_adverts a
    LEFT JOIN campaigns c ON c.id = a.campaign_id
    WHERE a.is_active = 1
    ORDER BY a.id DESC
  `).all() as Array<Record<string, unknown>>;

  const claimedSet = new Set<number>();
  if (req.user) {
    const claimedRows = db.prepare('SELECT advert_id FROM radio_advert_claims WHERE user_id = ?').all(req.user.id) as Array<{ advert_id: number }>;
    for (const r of claimedRows) claimedSet.add(r.advert_id);
  }

  const adverts = rawAdverts.map((a) => ({
    id: Number(a.id),
    campaignId: a.campaign_id ? Number(a.campaign_id) : null,
    campaignTitle: a.campaign_title ? String(a.campaign_title) : null,
    brandName: String(a.brand_name),
    title: String(a.title),
    body: String(a.body),
    imageUrl: String(a.image_url),
    audioUrl: a.audio_url ? String(a.audio_url) : null,
    durationSec: Number(a.duration_sec || 30),
    voiceStyle: a.voice_style ? String(a.voice_style) : 'energetic',
    ctaType: a.cta_type ? String(a.cta_type) : 'CODE',
    ctaValue: a.cta_value ? String(a.cta_value) : null,
    daypartTier: a.daypart_tier ? String(a.daypart_tier) : 'standard',
    impressionsCount: Number(a.impressions_count || 0),
    clicksCount: Number(a.clicks_count || 0),
    claimCode: a.claim_code ? String(a.claim_code) : null,
    juzzupReward: Number(a.juzzup_reward || 1),
    sourceUrls: JSON.parse(String(a.source_urls_json || '[]')),
    claimedByMe: claimedSet.has(Number(a.id)),
  }));

  const currentShowLikesCount = currentShow
    ? (
        db.prepare('SELECT COUNT(*) as c FROM radio_likes WHERE show_id = ?').get(Number(currentShow.id)) as { c: number }
      ).c
    : 0;
  const guestClientKey = typeof req.headers['x-radio-client-id'] === 'string' && req.headers['x-radio-client-id'].trim()
    ? `guest:${req.headers['x-radio-client-id'].trim().slice(0, 64)}`
    : null;
  const voterKey = req.user ? `user:${req.user.id}` : guestClientKey;
  const likedByMe = Boolean(
    currentShow &&
      voterKey &&
      db.prepare('SELECT id FROM radio_likes WHERE show_id = ? AND voter_key = ?').get(Number(currentShow.id), voterKey)
  );

  const allChannelTopics = db
    .prepare(
      `SELECT id, channel_id, title, topic_brief, script_guidance, hour_slot, interaction_mode, cover_image_url, sort_order, is_active
       FROM radio_channel_topics
       WHERE is_active = 1
       ORDER BY sort_order ASC, id ASC`
    )
    .all() as Array<Record<string, unknown>>;

  const utcHourNum = new Date().getUTCHours();
  const shortHour = currentHourSlot.slice(11, 16);

  const activeChannelsRaw = db.prepare(`
    SELECT c.*,
      e.id as episode_id,
      e.topic_id as episode_topic_id,
      e.title as episode_title,
      e.summary as episode_summary,
      e.interaction_mode as episode_interaction_mode,
      e.duration_sec as episode_duration_sec,
      e.commercial_advert_id as episode_commercial_advert_id,
      CASE WHEN e.audio_base64 IS NOT NULL AND length(e.audio_base64) > 0 THEN 1 ELSE 0 END as episode_has_audio,
      CASE WHEN e.part2_audio_base64 IS NOT NULL AND length(e.part2_audio_base64) > 0 THEN 1 ELSE 0 END as episode_has_part2,
      CASE WHEN e.commercial_audio_base64 IS NOT NULL AND length(e.commercial_audio_base64) > 0 THEN 1 ELSE 0 END as episode_has_commercial
    FROM radio_channels c
    LEFT JOIN radio_channel_episodes e
      ON e.channel_id = c.id AND e.hour_slot = ?
    WHERE c.is_active = 1
    ORDER BY c.sort_order ASC, c.id ASC
  `).all(currentHourSlot) as Array<Record<string, unknown>>;

  const channels = activeChannelsRaw.map((ch) => {
    const chId = Number(ch.id);
    const chSlug = String(ch.slug);
    const chFormat = (chSlug === 'zoin-music' && String(ch.format) === 'music_mix' ? 'music_mix' : 'podcast_talk') as
      | 'music_mix'
      | 'podcast_talk';
    const chInteractionMode = (String(ch.interaction_mode || 'ai_dual') === 'ai_live_interview'
      ? 'ai_live_interview'
      : 'ai_dual') as 'ai_dual' | 'ai_live_interview';

    const chTopics = allChannelTopics
      .filter((t) => Number(t.channel_id) === chId)
      .map((t) => ({
        id: Number(t.id),
        channelId: chId,
        title: String(t.title),
        topicBrief: String(t.topic_brief),
        scriptGuidance: t.script_guidance ? String(t.script_guidance) : null,
        hourSlot: t.hour_slot ? String(t.hour_slot) : null,
        interactionMode: t.interaction_mode
          ? (String(t.interaction_mode) as 'ai_dual' | 'ai_live_interview')
          : null,
        coverImageUrl: t.cover_image_url ? String(t.cover_image_url) : null,
        sortOrder: Number(t.sort_order || 0),
        isActive: Number(t.is_active) === 1,
      }));

    const slotMatch = chTopics.find((t) => t.hourSlot === currentHourSlot || t.hourSlot === shortHour);
    const activeTopic = slotMatch || (chTopics.length > 0 ? chTopics[utcHourNum % chTopics.length] : null);

    return {
      id: chId,
      slug: chSlug,
      name: String(ch.name),
      category: String(ch.category),
      description: String(ch.description),
      format: chFormat,
      interactionMode: chInteractionMode,
      dualHost: Number(ch.dual_host) === 1,
      hostOneName: String(ch.host_one_name || 'DJ Mwape'),
      hostOneVoice: String(ch.host_one_voice || 'Puck'),
      hostTwoName: ch.host_two_name ? String(ch.host_two_name) : null,
      hostTwoVoice: ch.host_two_voice ? String(ch.host_two_voice) : null,
      topicPrompt: String(ch.topic_prompt || ''),
      accentColor: String(ch.accent_color || '#FB923C'),
      coverImageUrl: ch.cover_image_url ? String(ch.cover_image_url) : null,
      sponsorName: ch.sponsor_name ? String(ch.sponsor_name) : null,
      languageFocus: ch.language_focus ? String(ch.language_focus) : 'English',
      activeListeners: Number(ch.active_listeners || 18),
      musicIntervalSec: Number(ch.music_interval_sec || 180),
      isActive: Number(ch.is_active) === 1,
      sortOrder: Number(ch.sort_order || 0),
      topics: chTopics,
      activeTopic,
      currentEpisode: ch.episode_id
        ? {
            id: Number(ch.episode_id),
            topicId: ch.episode_topic_id ? Number(ch.episode_topic_id) : activeTopic?.id || null,
            title: String(ch.episode_title || ''),
            summary: String(ch.episode_summary || ''),
            interactionMode: (String(ch.episode_interaction_mode || activeTopic?.interactionMode || chInteractionMode) ===
            'ai_live_interview'
              ? 'ai_live_interview'
              : 'ai_dual') as 'ai_dual' | 'ai_live_interview',
            durationSec: Number(ch.episode_duration_sec || 180),
            hasAudio: Number(ch.episode_has_audio) === 1,
            hasPart2Audio: Number(ch.episode_has_part2) === 1,
            hasCommercialAudio: Number(ch.episode_has_commercial) === 1,
            commercialAdvertId: ch.episode_commercial_advert_id ? Number(ch.episode_commercial_advert_id) : null,
          }
        : null,
    };
  });

  // Clock synchronization: seconds elapsed within current hour (0..3599)
  const nowDate = new Date();
  const secondsIntoHour = nowDate.getUTCMinutes() * 60 + nowDate.getUTCSeconds();
  const catClock = getCatClockSnapshot(nowDate);
  const liveGuestSlots = db
    .prepare(
      `SELECT g.id, g.channel_id, c.name as channel_name, c.slug as channel_slug,
              g.guest_name, g.guest_role, g.topic_title, g.scheduled_window, g.status
       FROM live_guest_bookings g
       JOIN radio_channels c ON c.id = g.channel_id
       WHERE g.status IN ('scheduled', 'waiting_room', 'on_air')
       ORDER BY CASE WHEN g.status = 'on_air' THEN 0 WHEN g.status = 'waiting_room' THEN 1 ELSE 2 END, g.id DESC
       LIMIT 10`
    )
    .all();

  res.json({
    serverTimeIso: nowDate.toISOString(),
    secondsIntoHour,
    catClock,
    rateCard: {
      standardRates: STANDARD_SPOT_RATES,
      packages: COMMERCIAL_PACKAGES,
      languages: ZAMBIAN_LANGUAGES,
      phonetics: ZAMBIAN_PHONETIC_DICTIONARY,
    },
    settings: settingsMap,
    campaigns: enrichedCampaigns,
    marketplaceItems,
    radio: {
      currentShow: currentShow
        ? {
            id: currentShow.id,
            hourSlot: currentShow.hour_slot,
            title: currentShow.title,
            presenterName: currentShow.presenter_name,
            presenterVoice: currentShow.presenter_voice || 'Kore',
            presetMood: currentShow.preset_mood,
            scriptText: currentShow.script_text,
            newsSummary: currentShow.news_summary,
            shoutouts: JSON.parse(String(currentShow.shoutouts_json || '[]')),
            slides: JSON.parse(String(currentShow.slides_json || '[]')),
            trackIds: JSON.parse(String(currentShow.track_ids_json || '[]')),
            hasAudio: Boolean(currentShow.audio_base64),
            likesCount: currentShowLikesCount,
            likedByMe,
          }
        : null,
      archiveShows,
      comments: radioComments,
      newsBulletins,
      adverts,
      channels,
      liveGuestSlots,
      radioPresenters: RADIO_PRESENTERS.map(({ name, voice, tagline }) => ({ name, voice, tagline })),
      playlistQueue,
    },
    artists,
    tracks,
    playlists,
    userData,
  });
});

// ==================== RECEIPT SCAN & CODE REDEMPTION ====================

const receiptPreviewCache = new Map<string, { userId: number; parsed: Awaited<ReturnType<typeof parseReceiptWithGemini>> }>();

app.post('/api/receipts/scan', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { imageDataUrl, previewOnly } = req.body as {
      imageDataUrl?: string;
      previewOnly?: boolean;
    };

    if (!imageDataUrl || !imageDataUrl.startsWith('data:image/')) {
      res.status(400).json({ error: 'Upload or photograph a receipt image first' });
      return;
    }

    const dayKey = new Date().toISOString().slice(0, 10);
    const dailyScanCap = getSettingNumber(db, 'daily_scan_cap', 5);
    const scansToday = (
      db.prepare(`SELECT COUNT(*) as c FROM receipts WHERE user_id = ? AND substr(created_at, 1, 10) = ? AND status != 'rejected'`).get(
        req.user!.id,
        dayKey
      ) as { c: number }
    ).c;

    if (scansToday >= dailyScanCap) {
      res.status(429).json({ error: `Daily scan cap of ${dailyScanCap} receipts reached. Try again tomorrow.` });
      return;
    }

    const match = imageDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (!match) {
      res.status(400).json({ error: 'Invalid image encoding' });
      return;
    }
    const mimeType = match[1];
    const base64Data = match[2];

    const imageHash = crypto.createHash('sha256').update(base64Data).digest('hex');
    const dupImage = db.prepare('SELECT id FROM receipts WHERE image_hash = ?').get(imageHash);
    if (dupImage) {
      res.status(409).json({ error: 'Duplicate receipt rejected: this exact receipt photo has already been submitted.' });
      return;
    }

    const cached = receiptPreviewCache.get(imageHash);
    let parsed: Awaited<ReturnType<typeof parseReceiptWithGemini>>;
    if (cached && cached.userId === req.user!.id) {
      parsed = cached.parsed;
    } else {
      const activeProducts = db.prepare(`
        SELECT cp.campaign_id as campaignId, c.title as campaignTitle, cp.product_name as productName, cp.aliases_json
        FROM campaign_products cp
        JOIN campaigns c ON c.id = cp.campaign_id
        WHERE c.status = 'active'
      `).all() as Array<{ campaignId: number; campaignTitle: string; productName: string; aliases_json: string }>;

      parsed = await parseReceiptWithGemini(
        base64Data,
        mimeType,
        activeProducts.map((p) => ({
          campaignId: p.campaignId,
          campaignTitle: p.campaignTitle,
          productName: p.productName,
          aliases: JSON.parse(p.aliases_json) as string[],
        }))
      );
      receiptPreviewCache.set(imageHash, { userId: req.user!.id, parsed });
    }

    const contentString = JSON.stringify({
      m: (parsed.merchantName || '').trim().toLowerCase(),
      d: parsed.receiptDate || '',
      n: (parsed.receiptNumber || '').trim().toLowerCase(),
      t: parsed.totalKwacha || 0,
      items: parsed.lineItems.map((i) => `${i.rawText}:${i.quantity}`),
    });
    const contentHash = parsed.merchantName && parsed.totalKwacha
      ? crypto.createHash('sha256').update(contentString).digest('hex')
      : null;

    if (contentHash) {
      const dupContent = db.prepare('SELECT id FROM receipts WHERE content_hash = ?').get(contentHash) as { id: number } | undefined;
      if (dupContent) {
        if (!previewOnly) {
          db.prepare(`INSERT INTO fraud_flags (user_id, reason, severity) VALUES (?, ?, 'high')`).run(
            req.user!.id,
            `Attempted duplicate receipt content submission matching stored receipt #${dupContent.id}.`
          );
        }
        res.status(409).json({
          flagged: true,
          error: `Duplicate receipt rejected & flagged: identical receipt contents already recorded (Receipt #${dupContent.id}).`,
        });
        return;
      }
    }

    if (parsed.merchantName && parsed.receiptDate && parsed.receiptNumber) {
      const dupCombo = db.prepare(`
        SELECT id FROM receipts
        WHERE lower(merchant_name) = lower(?) AND receipt_date = ? AND lower(receipt_number) = lower(?) AND status != 'rejected'
      `).get(parsed.merchantName, parsed.receiptDate, parsed.receiptNumber) as { id: number } | undefined;
      if (dupCombo) {
        if (!previewOnly) {
          db.prepare(`INSERT INTO fraud_flags (user_id, reason, severity) VALUES (?, ?, 'high')`).run(
            req.user!.id,
            `Attempted duplicate receipt #${parsed.receiptNumber} at ${parsed.merchantName} (${parsed.receiptDate}), matching Receipt #${dupCombo.id}.`
          );
        }
        res.status(409).json({
          flagged: true,
          error: `Duplicate receipt rejected & flagged: ${parsed.merchantName} receipt #${parsed.receiptNumber} on ${parsed.receiptDate} was already scanned.`,
        });
        return;
      }
    }

    const existingReceipts = db.prepare(`
      SELECT id, user_id, merchant_name, receipt_date, receipt_time, cashier_name,
             receipt_number, total_kwacha, extracted_json, status
      FROM receipts
      ORDER BY id DESC
      LIMIT 600
    `).all() as unknown as ExistingReceiptRow[];

    const securityCheck = evaluateReceiptSecurity(parsed, existingReceipts);

    // Tally matched participating products per campaign
    const matchedLines = parsed.lineItems.filter((li) => li.matchedCampaignId && li.quantity > 0);
    const primaryCampaignId = matchedLines[0]?.matchedCampaignId || null;
    const totalMatchedUnits = matchedLines
      .filter((li) => li.matchedCampaignId === primaryCampaignId)
      .reduce((sum, li) => sum + Math.max(1, li.quantity), 0);

    if (previewOnly) {
      res.json({
        preview: true,
        extracted: parsed,
        matchedCampaignId: primaryCampaignId,
        matchedUnits: totalMatchedUnits,
        securityCheck,
      });
      return;
    }

    receiptPreviewCache.delete(imageHash);

    const juzzupPerUnit = getSettingNumber(db, 'juzzup_per_unit', 1);

    // Security guarantee: incomplete, torn, or similarity-matched receipts can NEVER be auto-approved.
    let finalStatus: 'approved' | 'under_review' | 'rejected' = 'under_review';
    let reviewReason: string | null = null;
    let juzzupAwarded = 0;

    if (securityCheck.action === 'block_reject') {
      finalStatus = 'rejected';
      reviewReason = securityCheck.summaryReason || 'Security alert: receipt rejected due to suspicious similarity or incomplete number.';
    } else if (securityCheck.action === 'flag_review') {
      finalStatus = 'under_review';
      reviewReason = securityCheck.summaryReason || parsed.unclearReason || 'Receipt flagged for manual admin security review.';
    } else if (!parsed.isClear) {
      reviewReason = parsed.unclearReason || 'Receipt image unclear — queued for manual zoin admin review.';
    } else if (!parsed.merchantName || !parsed.receiptDate || !parsed.receiptNumber) {
      reviewReason = 'Missing merchant, date, or receipt number — queued for manual verification.';
    } else if (!primaryCampaignId || totalMatchedUnits <= 0) {
      reviewReason = 'No active participating campaign products matched automatically — queued for review.';
    } else {
      finalStatus = 'approved';
      juzzupAwarded = totalMatchedUnits * juzzupPerUnit;
    }

    const receiptId = withTransaction(db, () => {
      if (parsed.merchantName && finalStatus !== 'rejected') {
        db.prepare('INSERT OR IGNORE INTO merchants (name) VALUES (?)').run(parsed.merchantName);
      }

      const ins = db.prepare(`
        INSERT INTO receipts (
          user_id, merchant_name, receipt_date, receipt_time, cashier_name, receipt_number, total_kwacha,
          image_hash, content_hash, image_data_url, extracted_json,
          matched_campaign_id, matched_units, juzzup_awarded, status, review_reason,
          is_torn_or_damaged, is_receipt_number_incomplete, security_flag_reason, matched_similar_receipt_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        req.user!.id,
        parsed.merchantName,
        parsed.receiptDate,
        parsed.receiptTime,
        parsed.cashierName,
        parsed.receiptNumber,
        parsed.totalKwacha,
        imageHash,
        finalStatus === 'rejected' ? null : contentHash,
        imageDataUrl,
        JSON.stringify(parsed),
        primaryCampaignId,
        totalMatchedUnits,
        juzzupAwarded,
        finalStatus,
        reviewReason,
        securityCheck.isTornOrDamaged ? 1 : 0,
        securityCheck.isIncompleteReceiptNumber ? 1 : 0,
        securityCheck.summaryReason,
        securityCheck.matchedReceiptId
      );
      const insertedId = Number(ins.lastInsertRowid);

      if (securityCheck.action !== 'allow') {
        db.prepare(`INSERT INTO fraud_flags (user_id, reason, severity) VALUES (?, ?, ?)`).run(
          req.user!.id,
          `Receipt #${insertedId}: ${securityCheck.summaryReason || securityCheck.flags.join('; ')}`,
          securityCheck.severity
        );
        writeAuditLog(db, req.user!.id, req.user!.role, 'RECEIPT_SECURITY_FLAGGED', 'receipt', insertedId, {
          action: securityCheck.action,
          severity: securityCheck.severity,
          matchedReceiptId: securityCheck.matchedReceiptId,
          flags: securityCheck.flags,
        });
      }

      return insertedId;
    });

    if (finalStatus === 'rejected') {
      res.status(409).json({
        error: reviewReason || 'Receipt rejected & flagged by anti-tampering security check.',
        flagged: true,
        receiptId,
        status: finalStatus,
        securityCheck,
      });
      return;
    }

    if (finalStatus === 'approved' && primaryCampaignId && juzzupAwarded > 0) {
      try {
        awardJuzzup(db, {
          userId: req.user!.id,
          campaignId: primaryCampaignId,
          juzzupAmount: juzzupAwarded,
          entryType: 'RECEIPT_VERIFIED',
          refType: 'receipt',
          refId: String(receiptId),
          note: `${parsed.merchantName} #${parsed.receiptNumber} (${totalMatchedUnits} unit${totalMatchedUnits > 1 ? 's' : ''})`,
        });
      } catch (capErr) {
        // If campaign Juzzup cap reached, mark under review / note cap
        db.prepare(`UPDATE receipts SET status = 'under_review', juzzup_awarded = 0, review_reason = ? WHERE id = ?`).run(
          capErr instanceof Error ? capErr.message : 'Campaign Juzzup cap reached',
          receiptId
        );
        finalStatus = 'under_review';
        juzzupAwarded = 0;
        reviewReason = capErr instanceof Error ? capErr.message : 'Campaign Juzzup cap reached';
      }
    }

    res.json({
      receiptId,
      status: finalStatus,
      reviewReason,
      juzzupAwarded,
      extracted: parsed,
      matchedCampaignId: primaryCampaignId,
      matchedUnits: totalMatchedUnits,
      securityCheck,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Receipt analysis failed' });
  }
});

app.get('/api/receipts/:id/image', requireAuth, (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const rec = db.prepare('SELECT user_id, image_data_url FROM receipts WHERE id = ?').get(id) as
    | { user_id: number; image_data_url: string }
    | undefined;
  if (!rec) {
    res.status(404).json({ error: 'Not found' });
    return;
  }
  if (rec.user_id !== req.user!.id && req.user!.role !== 'admin') {
    res.status(403).json({ error: 'Private receipt image: access restricted to owner and admin' });
    return;
  }
  res.json({ imageDataUrl: rec.image_data_url });
});

app.post('/api/receipts/redeem-code', requireAuth, (req: AuthRequest, res) => {
  try {
    const code = String((req.body as { code?: string }).code || '').trim().toUpperCase();
    if (!code) {
      res.status(400).json({ error: 'Enter a receipt reward code' });
      return;
    }

    const row = db.prepare('SELECT * FROM receipt_codes WHERE upper(code) = ?').get(code) as
      | { id: number; code: string; campaign_id: number; juzzup_amount: number; redeemed_by: number | null }
      | undefined;

    if (!row) {
      res.status(404).json({ error: 'Invalid receipt code' });
      return;
    }
    if (row.redeemed_by !== null) {
      res.status(409).json({ error: 'This code has already been redeemed' });
      return;
    }

    const awarded = awardJuzzup(db, {
      userId: req.user!.id,
      campaignId: row.campaign_id,
      juzzupAmount: row.juzzup_amount,
      entryType: 'RECEIPT_CODE_REDEEMED',
      refType: 'receipt_code',
      refId: row.code,
      note: `Redeemed receipt code ${row.code}`,
    });

    db.prepare(`UPDATE receipt_codes SET redeemed_by = ?, redeemed_at = datetime('now') WHERE id = ?`).run(
      req.user!.id,
      row.id
    );

    res.json({ ok: true, juzzupAwarded: row.juzzup_amount, campaignId: row.campaign_id, ...awarded });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Code redemption failed' });
  }
});

// ==================== RADIO, AUDIO & MUSIC ====================

const pendingRadioVoiceSynthesis = new Map<number, Promise<string | null>>();

app.get('/api/radio/shows/:id/audio', async (req, res) => {
  try {
    const showId = Number(req.params.id);
    const show = db.prepare('SELECT id, presenter_voice, script_text, preset_mood, audio_base64 FROM radio_shows WHERE id = ?').get(showId) as
      | { id: number; presenter_voice: string | null; script_text: string; preset_mood: string; audio_base64: string | null }
      | undefined;

    if (!show) {
      res.status(404).json({ error: 'Radio show not found' });
      return;
    }

    let base64 = show.audio_base64;
    if (!base64) {
      let inflight = pendingRadioVoiceSynthesis.get(showId);
      if (!inflight) {
        inflight = (async () => {
          const isDual = /\b(mwape:|chipo:)/i.test(show.script_text);
          const generated = await synthesizeNaturalPresenterVoice(show.script_text, {
            dualHost: isDual,
            mood: show.preset_mood,
            voiceName: show.presenter_voice || undefined,
          });
          if (generated) {
            db.prepare('UPDATE radio_shows SET audio_base64 = ? WHERE id = ?').run(generated, showId);
          }
          return generated;
        })();
        pendingRadioVoiceSynthesis.set(showId, inflight);
      }
      try {
        base64 = await inflight;
      } finally {
        pendingRadioVoiceSynthesis.delete(showId);
      }
    }

    if (!base64) {
      res.status(503).json({ error: 'Presenter audio could not be synthesized' });
      return;
    }

    const wav = Buffer.from(base64, 'base64');
    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Content-Length', String(wav.length));
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(wav);
  } catch (err) {
    res.status(503).json({ error: err instanceof Error ? err.message : 'Unable to generate presenter voice' });
  }
});

interface ChannelEpisodePayload {
  id: number;
  topicId: number | null;
  title: string;
  summary: string;
  interactionMode: 'ai_dual' | 'ai_live_interview';
  coverImageUrl: string | null;
  hostOneName: string;
  hostTwoName: string | null;
  dualHost: boolean;
  audioBase64: string;
  part2AudioBase64: string | null;
  commercialAudioBase64: string | null;
  commercialAdvertId: number | null;
  durationSec: number;
  sources: Array<{ title: string; uri: string }>;
  nextTopicTitle: string | null;
}

interface ChannelTopicRow {
  id: number;
  channel_id: number;
  title: string;
  topic_brief: string;
  script_guidance: string | null;
  hour_slot: string | null;
  interaction_mode: 'ai_dual' | 'ai_live_interview' | null;
  cover_image_url: string | null;
  sort_order: number;
}

function resolveActiveChannelTopic(
  channelId: number,
  baseHourSlot: string,
  topicIdOverride?: number,
  topicOffset = 0
): { activeTopic: ChannelTopicRow | null; nextTopicTitle: string | null } {
  const topics = db
    .prepare(
      `SELECT id, channel_id, title, topic_brief, script_guidance, hour_slot, interaction_mode, cover_image_url, sort_order
       FROM radio_channel_topics
       WHERE channel_id = ? AND is_active = 1
       ORDER BY sort_order ASC, id ASC`
    )
    .all(channelId) as unknown as ChannelTopicRow[];

  if (topics.length === 0) {
    return { activeTopic: null, nextTopicTitle: null };
  }

  let idx = -1;
  if (topicIdOverride) {
    idx = topics.findIndex((t) => t.id === topicIdOverride);
  }
  if (idx < 0) {
    const shortHour = baseHourSlot.slice(11, 16);
    const slotIdx = topics.findIndex((t) => t.hour_slot === baseHourSlot || t.hour_slot === shortHour);
    const utcHour = new Date().getUTCHours();
    const baseIdx = slotIdx >= 0 ? slotIdx : utcHour % topics.length;
    idx = (baseIdx + Math.max(0, topicOffset)) % topics.length;
  }

  const activeTopic = topics[idx];
  const nextTopic = topics.length > 1 ? topics[(idx + 1) % topics.length] : null;
  return {
    activeTopic,
    nextTopicTitle: nextTopic ? nextTopic.title : null,
  };
}

const pendingChannelEpisodeSynthesis = new Map<string, Promise<ChannelEpisodePayload>>();

async function getOrGenerateChannelEpisode(
  channelId: number,
  forceRefresh = false,
  topicIdOverride?: number,
  topicOffset = 0
): Promise<ChannelEpisodePayload> {
  const ch = db.prepare('SELECT * FROM radio_channels WHERE id = ?').get(channelId) as
    | {
        id: number;
        slug: string;
        name: string;
        category: string;
        description: string;
        format: string;
        interaction_mode: string;
        dual_host: number;
        host_one_name: string;
        host_one_voice: string;
        host_two_name: string | null;
        host_two_voice: string | null;
        topic_prompt: string;
        cover_image_url: string | null;
        language_focus: string | null;
      }
    | undefined;
  if (!ch) throw new Error('Radio channel not found');

  const baseHourSlot = new Date().toISOString().slice(0, 13) + ':00';
  const { activeTopic, nextTopicTitle } = resolveActiveChannelTopic(channelId, baseHourSlot, topicIdOverride, topicOffset);
  const effectiveInteractionMode: 'ai_dual' | 'ai_live_interview' =
    activeTopic?.interaction_mode ||
    (ch.interaction_mode === 'ai_live_interview' ? 'ai_live_interview' : 'ai_dual');
  const effectiveCover = activeTopic?.cover_image_url || ch.cover_image_url || null;
  const episodeHourKey =
    !topicIdOverride && topicOffset === 0
      ? baseHourSlot
      : `${baseHourSlot}#t${activeTopic?.id || topicOffset}`;

  if (!forceRefresh) {
    const cached = db
      .prepare('SELECT * FROM radio_channel_episodes WHERE channel_id = ? AND hour_slot = ?')
      .get(channelId, episodeHourKey) as
      | {
          id: number;
          topic_id: number | null;
          title: string;
          summary: string;
          host_one_name: string;
          host_two_name: string | null;
          dual_host: number;
          interaction_mode: string;
          audio_base64: string | null;
          part2_audio_base64: string | null;
          commercial_audio_base64: string | null;
          commercial_advert_id: number | null;
          duration_sec: number;
          sources_json: string;
        }
      | undefined;

    if (cached && cached.audio_base64 && (!activeTopic || !cached.topic_id || cached.topic_id === activeTopic.id)) {
      return {
        id: cached.id,
        topicId: cached.topic_id || activeTopic?.id || null,
        title: cached.title,
        summary: cached.summary,
        interactionMode:
          cached.interaction_mode === 'ai_live_interview' ? 'ai_live_interview' : effectiveInteractionMode,
        coverImageUrl: effectiveCover,
        hostOneName: cached.host_one_name,
        hostTwoName: cached.host_two_name,
        dualHost: cached.dual_host === 1,
        audioBase64: cached.audio_base64,
        part2AudioBase64: cached.part2_audio_base64,
        commercialAudioBase64: cached.commercial_audio_base64,
        commercialAdvertId: cached.commercial_advert_id,
        durationSec: cached.duration_sec,
        sources: JSON.parse(cached.sources_json || '[]') as Array<{ title: string; uri: string }>,
        nextTopicTitle,
      };
    }
  }

  const key = `${channelId}:${episodeHourKey}${forceRefresh ? `:f${Date.now()}` : ''}`;
  let inflight = pendingChannelEpisodeSynthesis.get(key);
  if (!inflight) {
    inflight = (async () => {
      const bulletins = db
        .prepare('SELECT headline, body, region FROM news_bulletins ORDER BY id DESC LIMIT 5')
        .all() as Array<{ headline: string; body: string; region: string }>;

      const commercialAdvertRow = db
        .prepare(
          `SELECT id, brand_name, title, body, claim_code
           FROM radio_adverts
           WHERE is_active = 1
           ORDER BY RANDOM()
           LIMIT 1`
        )
        .get() as
        | { id: number; brand_name: string; title: string; body: string; claim_code: string | null }
        | undefined;

      const generated = await generateChannelPodcastEpisodeWithGemini({
        channelName: ch.name,
        channelCategory: ch.category,
        topicTitle: activeTopic?.title,
        topicPrompt: activeTopic?.topic_brief || ch.topic_prompt,
        scriptGuidance: activeTopic?.script_guidance || null,
        interactionMode: effectiveInteractionMode,
        dualHost: ch.dual_host === 1,
        hostOneName: ch.host_one_name,
        hostOneVoice: ch.host_one_voice,
        hostTwoName: ch.host_two_name,
        hostTwoVoice: ch.host_two_voice,
        languageFocus: ch.language_focus || 'English',
        newsBulletins: bulletins,
        commercialAdvert: commercialAdvertRow
          ? {
              id: commercialAdvertRow.id,
              brandName: commercialAdvertRow.brand_name,
              title: commercialAdvertRow.title,
              body: commercialAdvertRow.body,
              claimCode: commercialAdvertRow.claim_code,
            }
          : null,
      });

      const ins = db
        .prepare(`
          INSERT INTO radio_channel_episodes (
            channel_id, topic_id, hour_slot, title, summary,
            script_text, part2_script_text, commercial_script_text,
            host_one_name, host_two_name, dual_host, interaction_mode,
            audio_base64, part2_audio_base64, commercial_audio_base64, commercial_advert_id,
            sources_json, duration_sec
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(channel_id, hour_slot) DO UPDATE SET
            topic_id = excluded.topic_id,
            title = excluded.title,
            summary = excluded.summary,
            script_text = excluded.script_text,
            part2_script_text = excluded.part2_script_text,
            commercial_script_text = excluded.commercial_script_text,
            host_one_name = excluded.host_one_name,
            host_two_name = excluded.host_two_name,
            dual_host = excluded.dual_host,
            interaction_mode = excluded.interaction_mode,
            audio_base64 = excluded.audio_base64,
            part2_audio_base64 = excluded.part2_audio_base64,
            commercial_audio_base64 = excluded.commercial_audio_base64,
            commercial_advert_id = excluded.commercial_advert_id,
            sources_json = excluded.sources_json,
            duration_sec = excluded.duration_sec
        `)
        .run(
          ch.id,
          activeTopic?.id ?? null,
          episodeHourKey,
          generated.title,
          generated.summary,
          generated.scriptText,
          generated.part2ScriptText,
          generated.commercialScriptText,
          ch.host_one_name,
          ch.host_two_name,
          effectiveInteractionMode === 'ai_live_interview' ? 0 : ch.dual_host,
          effectiveInteractionMode,
          generated.audioBase64,
          generated.part2AudioBase64,
          generated.commercialAudioBase64,
          commercialAdvertRow?.id ?? null,
          JSON.stringify(generated.sources),
          generated.durationSec
        );

      const savedRow = db
        .prepare('SELECT id FROM radio_channel_episodes WHERE channel_id = ? AND hour_slot = ?')
        .get(ch.id, episodeHourKey) as { id: number } | undefined;

      return {
        id: savedRow?.id || Number(ins.lastInsertRowid),
        topicId: activeTopic?.id ?? null,
        title: generated.title,
        summary: generated.summary,
        interactionMode: effectiveInteractionMode,
        coverImageUrl: effectiveCover,
        hostOneName: ch.host_one_name,
        hostTwoName: ch.host_two_name,
        dualHost: effectiveInteractionMode === 'ai_dual' && ch.dual_host === 1,
        audioBase64: generated.audioBase64,
        part2AudioBase64: generated.part2AudioBase64,
        commercialAudioBase64: generated.commercialAudioBase64,
        commercialAdvertId: commercialAdvertRow?.id ?? null,
        durationSec: generated.durationSec,
        sources: generated.sources,
        nextTopicTitle,
      };
    })();
    pendingChannelEpisodeSynthesis.set(key, inflight);
  }

  try {
    return await inflight;
  } finally {
    pendingChannelEpisodeSynthesis.delete(key);
  }
}

app.get('/api/radio/channels/:id/episode', optionalAuth, async (req, res) => {
  try {
    const channelId = Number(req.params.id);
    const topicId = req.query.topicId ? Number(req.query.topicId) : undefined;
    const offset = req.query.offset ? Math.max(0, Number(req.query.offset)) : 0;
    const ep = await getOrGenerateChannelEpisode(channelId, false, topicId, offset);
    res.json({
      ok: true,
      episode: ep,
    });
  } catch (err) {
    res.status(503).json({ error: err instanceof Error ? err.message : 'Unable to load channel podcast episode' });
  }
});

app.get('/api/radio/channels/:id/audio', async (req, res) => {
  try {
    const channelId = Number(req.params.id);
    const topicId = req.query.topicId ? Number(req.query.topicId) : undefined;
    const offset = req.query.offset ? Math.max(0, Number(req.query.offset)) : 0;
    const ep = await getOrGenerateChannelEpisode(channelId, false, topicId, offset);
    const wav = Buffer.from(ep.audioBase64, 'base64');
    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Content-Length', String(wav.length));
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(wav);
  } catch (err) {
    res.status(503).json({ error: err instanceof Error ? err.message : 'Unable to stream channel audio' });
  }
});

app.post('/api/radio/channels/:id/interview-turn', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const channelId = Number(req.params.id);
    const { guestName, guestMessage, history, topicId } = req.body as {
      guestName?: string;
      guestMessage?: string;
      history?: Array<{ speaker: 'ai' | 'guest'; text: string }>;
      topicId?: number;
    };

    const ch = db.prepare('SELECT * FROM radio_channels WHERE id = ?').get(channelId) as
      | { id: number; name: string; category: string; topic_prompt: string; host_one_name: string; host_one_voice: string }
      | undefined;
    if (!ch) {
      res.status(404).json({ error: 'Channel not found' });
      return;
    }

    const baseHourSlot = new Date().toISOString().slice(0, 13) + ':00';
    const { activeTopic } = resolveActiveChannelTopic(channelId, baseHourSlot, topicId, 0);
    const presenterGuestName = guestName?.trim() || req.user?.display_name || 'Live Guest';

    const turn = await generateLiveInterviewTurnWithGemini({
      channelName: ch.name,
      channelCategory: ch.category,
      topicTitle: activeTopic?.title || ch.name,
      topicBrief: activeTopic?.topic_brief || ch.topic_prompt,
      presenterName: ch.host_one_name || 'Tasha Phiri',
      presenterVoice: ch.host_one_voice || 'Zephyr',
      guestName: presenterGuestName,
      guestMessage: guestMessage?.trim() || undefined,
      history: Array.isArray(history) ? history : [],
    });

    res.json({
      ok: true,
      presenterName: ch.host_one_name,
      presenterVoice: ch.host_one_voice,
      topicTitle: activeTopic?.title || ch.name,
      presenterReply: turn.presenterReply,
      audioBase64: turn.audioBase64,
    });
  } catch (err) {
    res.status(503).json({ error: err instanceof Error ? err.message : 'Live interview turn failed' });
  }
});

app.post('/api/radio/presenter-break', optionalAuth, async (req, res) => {
  try {
    const { trackId, segmentType, presenterVoice, showId, channelId } = req.body as {
      trackId?: number;
      segmentType?: 'song_intro_fact' | 'news_bridge' | 'shoutout_interaction';
      presenterVoice?: string;
      showId?: number;
      channelId?: number;
    };

    const track = trackId
      ? (db
          .prepare(
            `SELECT t.id, t.title, t.genre, a.name as artist_name, a.city as artist_city
             FROM tracks t JOIN artists a ON a.id = t.artist_id WHERE t.id = ?`
          )
          .get(Number(trackId)) as
          | { id: number; title: string; genre: string | null; artist_name: string; artist_city: string }
          | undefined)
      : (db
          .prepare(
            `SELECT t.id, t.title, t.genre, a.name as artist_name, a.city as artist_city
             FROM tracks t JOIN artists a ON a.id = t.artist_id ORDER BY t.id ASC LIMIT 1`
          )
          .get() as
          | { id: number; title: string; genre: string | null; artist_name: string; artist_city: string }
          | undefined);

    const showRow = showId
      ? (db.prepare('SELECT title, presenter_voice, presenter_name FROM radio_shows WHERE id = ?').get(Number(showId)) as
          | { title: string | null; presenter_voice: string | null; presenter_name: string | null }
          | undefined)
      : undefined;

    const channelRow = channelId
      ? (db
          .prepare(
            `SELECT name, topic_prompt, sponsor_name, dual_host, host_one_name, host_one_voice, host_two_name, host_two_voice
             FROM radio_channels WHERE id = ?`
          )
          .get(Number(channelId)) as
          | {
              name: string;
              topic_prompt: string;
              sponsor_name: string | null;
              dual_host: number;
              host_one_name: string;
              host_one_voice: string;
              host_two_name: string | null;
              host_two_voice: string | null;
            }
          | undefined)
      : undefined;

    const bulletins = db
      .prepare('SELECT headline, body, region FROM news_bulletins ORDER BY id DESC LIMIT 4')
      .all() as Array<{ headline: string; body: string; region: string }>;

    const shoutouts = db
      .prepare(
        `SELECT u.display_name as displayName, rs.message
         FROM radio_shoutouts rs
         JOIN users u ON u.id = rs.user_id
         WHERE rs.status != 'rejected'
         ORDER BY CASE WHEN rs.status = 'approved' THEN 0 ELSE 1 END, rs.id DESC
         LIMIT 5`
      )
      .all() as Array<{ displayName: string; message: string }>;

    const comments = db
      .prepare(
        `SELECT u.display_name as displayName, rc.body
         FROM radio_comments rc
         JOIN users u ON u.id = rc.user_id
         WHERE rc.is_hidden = 0
         ORDER BY rc.id DESC
         LIMIT 4`
      )
      .all() as Array<{ displayName: string; body: string }>;

    const chosenPersona = pickPresenterPersona(
      channelRow?.host_one_voice || presenterVoice || showRow?.presenter_voice
    );
    const resolvedSegmentType: 'song_intro_fact' | 'news_bridge' | 'shoutout_interaction' =
      segmentType === 'news_bridge'
        ? 'news_bridge'
        : segmentType === 'shoutout_interaction'
        ? 'shoutout_interaction'
        : 'song_intro_fact';

    const result = await generateLivePresenterBreakWithGemini({
      trackTitle: track?.title || 'Zambian Sunset Groove',
      artistName: track?.artist_name || 'Kalindula Collective',
      artistCity: track?.artist_city || 'Lusaka',
      genre: track?.genre || 'Zed Afro-Pop',
      presenterVoice: chosenPersona.voice,
      presenterName: channelRow?.host_one_name || chosenPersona.name,
      segmentType: resolvedSegmentType,
      newsBulletins: bulletins,
      shoutouts,
      comments,
      channelName: channelRow?.name,
      channelTopic: channelRow?.topic_prompt,
      sponsorName: channelRow?.sponsor_name,
      showTitle: showRow?.title,
      dualHost: channelRow ? channelRow.dual_host === 1 : false,
      hostTwoName: channelRow?.host_two_name,
      hostTwoVoice: channelRow?.host_two_voice,
    });

    res.json({
      ok: true,
      spokenText: result.spokenText,
      funFact: result.funFact,
      newsHeadline: result.newsHeadline,
      presenterName: result.presenterName,
      presenterVoice: result.presenterVoice,
      audioBase64: result.audioBase64,
      sources: result.sources,
    });
  } catch (err) {
    res.status(503).json({ error: err instanceof Error ? err.message : 'Live presenter break unavailable' });
  }
});

app.post('/api/radio/listen-tick', requireAuth, (req: AuthRequest, res) => {
  try {
    const { showId, campaignId } = req.body as { showId?: number; campaignId?: number };
    const dailyMinCap = getSettingNumber(db, 'daily_radio_minutes_cap', 60);
    const gbuzzPerMin = getSettingNumber(db, 'radio_gbuzz_per_min', 2);
    const juzzupCost = getSettingNumber(db, 'radio_juzzup_cost_per_min', 1);
    const dayKey = new Date().toISOString().slice(0, 10);

    const minsToday = (
      db.prepare(`SELECT COALESCE(SUM(minutes_credited), 0) as c FROM radio_listening_logs WHERE user_id = ? AND day_key = ?`).get(
        req.user!.id,
        dayKey
      ) as { c: number }
    ).c;

    if (minsToday >= dailyMinCap) {
      res.status(429).json({ error: `Daily listening cap of ${dailyMinCap} minutes reached` });
      return;
    }

    // Pick requested campaign or first active campaign where user holds >= juzzupCost
    let targetCampaignId = campaignId;
    if (!targetCampaignId) {
      const best = db.prepare(`
        SELECT cb.campaign_id
        FROM campaign_balances cb
        JOIN campaigns c ON c.id = cb.campaign_id
        WHERE cb.user_id = ? AND cb.juzzup_balance >= ? AND c.status = 'active'
        ORDER BY c.ends_at ASC LIMIT 1
      `).get(req.user!.id, juzzupCost) as { campaign_id: number } | undefined;
      targetCampaignId = best?.campaign_id;
    }

    if (!targetCampaignId) {
      res.status(400).json({ error: 'No active Juzzup available — scan a participating receipt to unlock GBuzz earning!' });
      return;
    }

    const activeShow = showId
      ? (db.prepare('SELECT id, title FROM radio_shows WHERE id = ?').get(showId) as { id: number; title: string } | undefined)
      : (db.prepare('SELECT id, title FROM radio_shows ORDER BY id DESC LIMIT 1').get() as { id: number; title: string } | undefined);
    if (!activeShow) {
      res.status(404).json({ error: 'No radio show active' });
      return;
    }

    const result = earnGBuzzSpendingJuzzup(db, {
      userId: req.user!.id,
      campaignId: targetCampaignId,
      gbuzzAmount: gbuzzPerMin,
      juzzupSpent: juzzupCost,
      entryType: 'RADIO_LISTEN',
      refType: 'radio_show',
      refId: String(activeShow.id),
      note: `Earned ${gbuzzPerMin} GBuzz on Zoin Radio (${activeShow.title})`,
    });

    db.prepare(`
      INSERT INTO radio_listening_logs (user_id, show_id, campaign_id, minutes_credited, gbuzz_earned, juzzup_spent, day_key)
      VALUES (?, ?, ?, 1, ?, ?, ?)
    `).run(req.user!.id, activeShow.id, targetCampaignId, gbuzzPerMin, juzzupCost, dayKey);

    res.json({
      ok: true,
      gbuzzEarned: gbuzzPerMin,
      juzzupSpent: juzzupCost,
      campaignId: targetCampaignId,
      minsToday: minsToday + 1,
      ...result,
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to credit listening reward' });
  }
});

app.post('/api/radio/comments', requireAuth, (req: AuthRequest, res) => {
  const { showId, body } = req.body as { showId?: number; body?: string };
  if (!showId || !body || !body.trim()) {
    res.status(400).json({ error: 'Comment text required' });
    return;
  }
  db.prepare('INSERT INTO radio_comments (show_id, user_id, body) VALUES (?, ?, ?)').run(showId, req.user!.id, body.trim().slice(0, 280));
  res.json({ ok: true });
});

app.post('/api/radio/shoutouts', requireAuth, (req: AuthRequest, res) => {
  const { message } = req.body as { message?: string };
  if (!message || !message.trim()) {
    res.status(400).json({ error: 'Shout-out message required' });
    return;
  }
  db.prepare(`INSERT INTO radio_shoutouts (user_id, message, status) VALUES (?, ?, 'pending')`).run(req.user!.id, message.trim().slice(0, 180));
  res.json({ ok: true, status: 'pending' });
});

app.post('/api/radio/like', optionalAuth, (req: AuthRequest, res) => {
  const { showId, trackId, clientKey } = req.body as {
    showId?: number;
    trackId?: number;
    clientKey?: string;
  };
  if (!showId) {
    res.status(400).json({ error: 'Show ID required' });
    return;
  }
  const showExists = db.prepare('SELECT id FROM radio_shows WHERE id = ?').get(Number(showId));
  if (!showExists) {
    res.status(404).json({ error: 'Radio show not found' });
    return;
  }

  const sanitizedClientKey = typeof clientKey === 'string' && clientKey.trim()
    ? `guest:${clientKey.trim().slice(0, 64)}`
    : null;
  const voterKey = req.user ? `user:${req.user.id}` : sanitizedClientKey;
  if (!voterKey) {
    res.status(400).json({ error: 'Listener identifier required' });
    return;
  }

  const existing = db.prepare('SELECT id FROM radio_likes WHERE show_id = ? AND voter_key = ?').get(Number(showId), voterKey) as
    | { id: number }
    | undefined;

  let liked = false;
  if (existing) {
    db.prepare('DELETE FROM radio_likes WHERE id = ?').run(existing.id);
    liked = false;
  } else {
    db.prepare('INSERT INTO radio_likes (show_id, track_id, user_id, voter_key) VALUES (?, ?, ?, ?)').run(
      Number(showId),
      trackId ? Number(trackId) : null,
      req.user ? req.user.id : null,
      voterKey
    );
    liked = true;
  }

  const likesCount = (
    db.prepare('SELECT COUNT(*) as c FROM radio_likes WHERE show_id = ?').get(Number(showId)) as { c: number }
  ).c;

  res.json({ ok: true, liked, likesCount });
});

app.post('/api/radio/adverts/:id/claim', requireAuth, (req: AuthRequest, res) => {
  try {
    const advertId = Number(req.params.id);
    const advert = db.prepare(`SELECT * FROM radio_adverts WHERE id = ? AND is_active = 1`).get(advertId) as
      | {
          id: number;
          campaign_id: number | null;
          brand_name: string;
          title: string;
          claim_code: string | null;
          juzzup_reward: number;
        }
      | undefined;

    if (!advert) {
      res.status(404).json({ error: 'Advert not found or no longer active' });
      return;
    }
    if (!advert.claim_code) {
      res.status(400).json({ error: 'This advert does not have a claimable promo code' });
      return;
    }

    const already = db.prepare('SELECT id FROM radio_advert_claims WHERE advert_id = ? AND user_id = ?').get(advertId, req.user!.id);
    if (already) {
      res.status(409).json({ error: `You already claimed ${advert.claim_code} on your account` });
      return;
    }

    const campaignId =
      advert.campaign_id ||
      ((db.prepare(`SELECT id FROM campaigns WHERE status = 'active' ORDER BY id ASC LIMIT 1`).get() as { id: number } | undefined)?.id ?? null);

    if (!campaignId) {
      res.status(400).json({ error: 'No active campaign available to back this promo code right now' });
      return;
    }

    const rewardAmt = Math.max(1, advert.juzzup_reward || 1);
    const out = awardJuzzup(db, {
      userId: req.user!.id,
      campaignId,
      juzzupAmount: rewardAmt,
      entryType: 'RADIO_ADVERT_CODE',
      refType: 'radio_advert',
      refId: String(advert.id),
      note: `Claimed radio advert code ${advert.claim_code} (${advert.brand_name})`,
    });

    db.prepare('INSERT INTO radio_advert_claims (advert_id, user_id, juzzup_awarded) VALUES (?, ?, ?)').run(
      advertId,
      req.user!.id,
      rewardAmt
    );

    res.json({
      ok: true,
      claimCode: advert.claim_code,
      juzzupAwarded: rewardAmt,
      campaignId,
      ...out,
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to claim advert code' });
  }
});

app.post('/api/radio/adverts/:id/track', optionalAuth, (req, res) => {
  const advertId = Number(req.params.id);
  const { event } = (req.body || {}) as { event?: 'impression' | 'click' };
  const advert = db.prepare('SELECT id, impressions_count, clicks_count FROM radio_adverts WHERE id = ?').get(advertId) as
    | { id: number; impressions_count: number; clicks_count: number }
    | undefined;
  if (!advert) {
    res.status(404).json({ error: 'Advert not found' });
    return;
  }
  if (event === 'click') {
    db.prepare('UPDATE radio_adverts SET clicks_count = clicks_count + 1 WHERE id = ?').run(advertId);
    res.json({ ok: true, impressionsCount: advert.impressions_count, clicksCount: advert.clicks_count + 1 });
    return;
  }
  db.prepare('UPDATE radio_adverts SET impressions_count = impressions_count + 1 WHERE id = ?').run(advertId);
  res.json({ ok: true, impressionsCount: advert.impressions_count + 1, clicksCount: advert.clicks_count });
});

app.get('/api/radio/guest-invite/:code', (req, res) => {
  const code = String(req.params.code || '')
    .trim()
    .toUpperCase();
  if (!code) {
    res.status(400).json({ error: 'Invite code required' });
    return;
  }
  const booking = db
    .prepare(
      `SELECT g.*, c.name as channel_name, c.slug as channel_slug, c.host_one_name, c.category as channel_category
       FROM live_guest_bookings g
       JOIN radio_channels c ON c.id = g.channel_id
       WHERE upper(g.invite_code) = ?`
    )
    .get(code) as Record<string, unknown> | undefined;
  if (!booking) {
    res.status(404).json({ error: 'Guest invite code not found or expired' });
    return;
  }
  res.json({
    ok: true,
    booking: {
      id: Number(booking.id),
      channelId: Number(booking.channel_id),
      channelName: String(booking.channel_name),
      channelSlug: String(booking.channel_slug),
      hostName: String(booking.host_one_name || 'AI Presenter'),
      guestName: String(booking.guest_name),
      guestRole: booking.guest_role ? String(booking.guest_role) : null,
      topicTitle: String(booking.topic_title),
      scheduledWindow: String(booking.scheduled_window),
      inviteCode: String(booking.invite_code),
      status: String(booking.status),
      moderationBufferSec: 3,
    },
  });
});

app.post('/api/music/tip', requireAuth, (req: AuthRequest, res) => {
  try {
    const { artistId, amountGbuzz } = req.body as { artistId?: number; amountGbuzz?: number };
    const minTip = getSettingNumber(db, 'artist_tip_min_gbuzz', 5);
    if (!artistId || !amountGbuzz || !Number.isInteger(amountGbuzz) || amountGbuzz < minTip) {
      res.status(400).json({ error: `Minimum tip is ${minTip} GBuzz` });
      return;
    }

    const artist = db.prepare('SELECT id, name FROM artists WHERE id = ?').get(artistId) as { id: number; name: string } | undefined;
    if (!artist) {
      res.status(404).json({ error: 'Artist not found' });
      return;
    }

    withTransaction(db, () => {
      deductGBuzzCampaignFirstInTx(db, {
        userId: req.user!.id,
        amountGbuzz,
        entryType: 'ARTIST_TIP',
        refType: 'artist',
        refId: String(artist.id),
        note: `Tipped ${amountGbuzz} GBuzz to ${artist.name}`,
      });
      db.prepare('UPDATE artists SET total_tips_gbuzz = total_tips_gbuzz + ? WHERE id = ?').run(amountGbuzz, artist.id);
      db.prepare('INSERT INTO creator_payouts (artist_id, amount_gbuzz, status) VALUES (?, ?, ?)').run(artist.id, amountGbuzz, 'accrued');
    });

    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Tip failed' });
  }
});

app.post('/api/music/tracks', requireAuth, async (req: AuthRequest, res) => {
  try {
    const {
      title,
      artistName,
      artistCity,
      genre,
      albumName,
      durationSec,
      bpm,
      audioDataUrl,
      audioUrl,
      lowDataAudioUrl,
      audioSizeBytes,
      lowDataSizeBytes,
      coverDataUrl,
      coverImageUrl,
      generateAiCover,
      addToPlaylistId,
      createPlaylistTitle,
    } = req.body as {
      title?: string;
      artistName?: string;
      artistCity?: string;
      genre?: string;
      albumName?: string;
      durationSec?: number;
      bpm?: number;
      audioDataUrl?: string;
      audioUrl?: string;
      lowDataAudioUrl?: string;
      audioSizeBytes?: number;
      lowDataSizeBytes?: number;
      coverDataUrl?: string;
      coverImageUrl?: string;
      generateAiCover?: boolean;
      addToPlaylistId?: number;
      createPlaylistTitle?: string;
    };

    if (!title || !title.trim() || !artistName || !artistName.trim()) {
      res.status(400).json({ error: 'Track title and artist name are required' });
      return;
    }

    let savedAudioUrl = resolveMediaUrl(audioDataUrl || audioUrl, 'music');
    let savedLowDataUrl = resolveMediaUrl(lowDataAudioUrl, 'music');
    let resolvedDurationSec = durationSec ? Number(durationSec) : null;
    let resolvedAudioBytes = audioSizeBytes ? Number(audioSizeBytes) : null;
    let resolvedLowDataBytes = lowDataSizeBytes ? Number(lowDataSizeBytes) : null;

    if (savedAudioUrl && savedAudioUrl.startsWith('/uploads/') && !savedLowDataUrl) {
      const opt = await optimizeAudioForStreaming(savedAudioUrl, uploadsDir);
      savedAudioUrl = opt.audioUrl;
      savedLowDataUrl = opt.lowDataAudioUrl;
      if (opt.durationSec) resolvedDurationSec = opt.durationSec;
      if (opt.optimizedBytes) resolvedAudioBytes = opt.optimizedBytes;
      if (opt.lowDataBytes) resolvedLowDataBytes = opt.lowDataBytes;
    }

    let savedCoverUrl = resolveMediaUrl(coverDataUrl || coverImageUrl, 'covers');

    if (!savedCoverUrl && generateAiCover) {
      const aiCover = await findOrGenerateAlbumCoverWithGemini({
        trackTitle: title.trim(),
        artistName: artistName.trim(),
        genre: genre?.trim(),
        city: artistCity?.trim(),
      });
      savedCoverUrl = aiCover.coverUrl;
    }

    const artistId = getOrCreateArtistId(artistName.trim(), artistCity, genre);
    const ins = db
      .prepare(
        `INSERT INTO tracks (
           artist_id, title, duration_sec, bpm, motif, plays_count,
           cover_image_url, audio_url, low_data_audio_url, audio_size_bytes, low_data_size_bytes,
           album_name, genre, uploaded_by
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        artistId,
        title.trim(),
        Math.max(30, Math.min(900, Number(resolvedDurationSec || 210))),
        Math.max(60, Math.min(180, Number(bpm || 108))),
        'copperbelt',
        0,
        savedCoverUrl,
        savedAudioUrl,
        savedLowDataUrl,
        resolvedAudioBytes,
        resolvedLowDataBytes,
        albumName?.trim() || null,
        genre?.trim() || 'Zed Afro-Pop',
        req.user!.id
      );

    const trackId = Number(ins.lastInsertRowid);

    if (addToPlaylistId) {
      const pl = db.prepare('SELECT id, user_id, track_ids_json FROM playlists WHERE id = ?').get(Number(addToPlaylistId)) as
        | { id: number; user_id: number; track_ids_json: string }
        | undefined;
      if (pl && (pl.user_id === req.user!.id || req.user!.role === 'admin')) {
        const ids = JSON.parse(pl.track_ids_json || '[]') as number[];
        if (!ids.includes(trackId)) ids.push(trackId);
        db.prepare('UPDATE playlists SET track_ids_json = ? WHERE id = ?').run(JSON.stringify(ids), pl.id);
      }
    } else if (createPlaylistTitle && createPlaylistTitle.trim()) {
      db.prepare(
        `INSERT INTO playlists (user_id, title, description, track_ids_json, radio_status, cover_image_url)
         VALUES (?, ?, ?, ?, 'submitted', ?)`
      ).run(
        req.user!.id,
        createPlaylistTitle.trim(),
        `Local artist showcase featuring ${artistName.trim()}`,
        JSON.stringify([trackId]),
        savedCoverUrl
      );
    }

    checkpointDb(db);
    res.json({
      ok: true,
      trackId,
      audioUrl: savedAudioUrl,
      lowDataAudioUrl: savedLowDataUrl,
      audioSizeBytes: resolvedAudioBytes,
      lowDataSizeBytes: resolvedLowDataBytes,
      coverImageUrl: savedCoverUrl,
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Music upload failed' });
  }
});

app.post('/api/music/tracks/:id/ai-cover', requireAuth, async (req: AuthRequest, res) => {
  try {
    const trackId = Number(req.params.id);
    const track = db
      .prepare(
        `SELECT t.id, t.title, t.genre, t.uploaded_by, a.name as artist_name, a.city as artist_city
         FROM tracks t JOIN artists a ON a.id = t.artist_id WHERE t.id = ?`
      )
      .get(trackId) as
      | { id: number; title: string; genre: string | null; uploaded_by: number | null; artist_name: string; artist_city: string }
      | undefined;

    if (!track) {
      res.status(404).json({ error: 'Track not found' });
      return;
    }
    if (req.user!.role !== 'admin' && track.uploaded_by !== req.user!.id) {
      res.status(403).json({ error: 'Only the uploader or admin can update this album cover' });
      return;
    }

    const aiCover = await findOrGenerateAlbumCoverWithGemini({
      trackTitle: track.title,
      artistName: track.artist_name,
      genre: track.genre,
      city: track.artist_city,
    });
    db.prepare('UPDATE tracks SET cover_image_url = ? WHERE id = ?').run(aiCover.coverUrl, trackId);
    res.json({ ok: true, coverImageUrl: aiCover.coverUrl, sourceType: aiCover.sourceType, sources: aiCover.sources });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'AI cover generation failed' });
  }
});

app.post('/api/playlists', requireAuth, (req: AuthRequest, res) => {
  try {
    const { title, description, trackIds, submitToRadio, coverDataUrl, coverImageUrl } = req.body as {
      title?: string;
      description?: string;
      trackIds?: number[];
      submitToRadio?: boolean;
      coverDataUrl?: string;
      coverImageUrl?: string;
    };
    if (!title || !title.trim() || !Array.isArray(trackIds) || trackIds.length === 0) {
      res.status(400).json({ error: 'Playlist title and at least one track are required' });
      return;
    }
    const savedCover = resolveMediaUrl(coverDataUrl || coverImageUrl, 'covers');
    const r = db
      .prepare(
        `INSERT INTO playlists (user_id, title, description, track_ids_json, radio_status, cover_image_url)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        req.user!.id,
        title.trim(),
        description?.trim() || '',
        JSON.stringify(trackIds),
        submitToRadio ? 'submitted' : 'draft',
        savedCover
      );
    res.json({ id: Number(r.lastInsertRowid), coverImageUrl: savedCover });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Playlist creation failed' });
  }
});

app.patch('/api/playlists/:id/cover', requireAuth, (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const pl = db.prepare('SELECT user_id FROM playlists WHERE id = ?').get(id) as { user_id: number } | undefined;
    if (!pl || (pl.user_id !== req.user!.id && req.user!.role !== 'admin')) {
      res.status(403).json({ error: 'Not allowed' });
      return;
    }
    const { coverDataUrl, coverImageUrl } = req.body as { coverDataUrl?: string; coverImageUrl?: string };
    const savedCover = resolveMediaUrl(coverDataUrl || coverImageUrl, 'covers');
    if (!savedCover) {
      res.status(400).json({ error: 'Album cover image is required' });
      return;
    }
    db.prepare('UPDATE playlists SET cover_image_url = ? WHERE id = ?').run(savedCover, id);
    res.json({ ok: true, coverImageUrl: savedCover });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Cover update failed' });
  }
});

app.post('/api/playlists/:id/submit', requireAuth, (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const pl = db.prepare('SELECT user_id FROM playlists WHERE id = ?').get(id) as { user_id: number } | undefined;
  if (!pl || pl.user_id !== req.user!.id) {
    res.status(403).json({ error: 'Not allowed' });
    return;
  }
  db.prepare(`UPDATE playlists SET radio_status = 'submitted' WHERE id = ?`).run(id);
  res.json({ ok: true });
});

app.post('/api/playlists/:id/upvote', requireAuth, (req: AuthRequest, res) => {
  db.prepare('UPDATE playlists SET upvotes = upvotes + 1 WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

// ==================== MARKETPLACE & WALLET ====================

app.post('/api/marketplace/bid', requireAuth, (req: AuthRequest, res) => {
  try {
    const { itemId, amountGbuzz } = req.body as { itemId?: number; amountGbuzz?: number };
    const result = placeOrRaiseBid(db, {
      userId: req.user!.id,
      itemId: Number(itemId),
      amountGbuzz: Number(amountGbuzz),
    });
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Bid failed' });
  }
});

app.post('/api/wallet/cashout', requireAuth, (req: AuthRequest, res) => {
  try {
    const { provider, phone, gbuzzAmount } = req.body as {
      provider?: 'MTN' | 'AIRTEL';
      phone?: string;
      gbuzzAmount?: number;
    };
    const normPhone = normalizeZambianPhone(phone || req.user!.phone || '');
    const result = requestCashout(db, {
      userId: req.user!.id,
      provider: provider === 'AIRTEL' ? 'AIRTEL' : 'MTN',
      phone: normPhone,
      gbuzzAmount: Number(gbuzzAmount),
    });
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Cash-out request failed' });
  }
});

// ==================== BRAND PORTAL ====================

app.get('/api/brand/dashboard', requireRole('brand', 'admin'), (req: AuthRequest, res) => {
  const filterClause = req.user!.role === 'admin' ? '' : 'WHERE c.brand_user_id = ?';
  const args = req.user!.role === 'admin' ? [] : [req.user!.id];

  const campaigns = db.prepare(`
    SELECT c.* FROM campaigns c ${filterClause} ORDER BY c.id DESC
  `).all(...args) as Array<Record<string, unknown>>;

  const enriched = campaigns.map((c) => {
    const cid = Number(c.id);
    const verifiedByStore = db.prepare(`
      SELECT COALESCE(merchant_name, 'Other Store') as store,
             COALESCE(receipt_date, substr(created_at, 1, 10)) as day,
             COUNT(*) as receipts,
             COALESCE(SUM(matched_units), 0) as units,
             COALESCE(SUM(total_kwacha), 0) as spend_kwacha
      FROM receipts
      WHERE matched_campaign_id = ? AND status = 'approved'
      GROUP BY store, day
      ORDER BY day DESC
    `).all(cid);

    const underReviewCount = (
      db.prepare(`SELECT COUNT(*) as c FROM receipts WHERE matched_campaign_id = ? AND status = 'under_review'`).get(cid) as { c: number }
    ).c;

    const listeningMinutes = (
      db.prepare(`SELECT COALESCE(SUM(minutes_credited), 0) as c FROM radio_listening_logs WHERE campaign_id = ?`).get(cid) as { c: number }
    ).c;

    const marketplaceResults = db.prepare(`
      SELECT m.id, m.title, m.round_number, m.last_win_min_gbuzz, m.last_win_max_gbuzz,
             (SELECT COUNT(*) FROM bids b WHERE b.item_id = m.id AND b.status = 'won') as items_won
      FROM marketplace_items m
      WHERE m.campaign_id = ?
    `).all(cid);

    const products = db.prepare('SELECT product_name, aliases_json FROM campaign_products WHERE campaign_id = ?').all(cid) as Array<{
      product_name: string;
      aliases_json: string;
    }>;

    return {
      ...c,
      pool_gbuzz_used: Number(c.pool_gbuzz_issued) + Number(c.pool_gbuzz_inventory_spent),
      pool_gbuzz_remaining: Math.max(
        0,
        Number(c.pool_gbuzz_total) - Number(c.pool_gbuzz_issued) - Number(c.pool_gbuzz_inventory_spent)
      ),
      verifiedByStore,
      underReviewCount,
      listeningMinutes,
      marketplaceResults,
      products: products.map((p) => ({ productName: p.product_name, aliases: JSON.parse(p.aliases_json) })),
    };
  });

  const bookingArgs = req.user!.role === 'admin' ? [] : [req.user!.company_name || req.user!.display_name];
  const adBookings = db
    .prepare(
      `SELECT b.*, c.name as channel_name
       FROM ad_bookings b
       LEFT JOIN radio_channels c ON c.id = b.channel_id
       ${req.user!.role === 'admin' ? '' : 'WHERE lower(b.brand_name) = lower(?)'}
       ORDER BY b.id DESC LIMIT 30`
    )
    .all(...bookingArgs);

  res.json({
    campaigns: enriched,
    adBookings,
    rateCard: {
      standardRates: STANDARD_SPOT_RATES,
      packages: COMMERCIAL_PACKAGES,
    },
  });
});

app.post('/api/brand/ad-bookings', requireRole('brand', 'admin'), (req: AuthRequest, res) => {
  try {
    const body = req.body as {
      campaignId?: number | null;
      brandName?: string;
      packageCode?: string | null;
      channelId?: number | null;
      daypartTier?: 'off_peak' | 'standard' | 'lunch_peak' | 'morning_peak' | 'evening_peak';
      durationSec?: 15 | 30 | 60 | 90;
      spotCount?: number;
      isLiveRead?: boolean;
      ctaType?: 'USSD' | 'WHATSAPP' | 'MOMO_PAY' | 'CODE';
      ctaValue?: string;
    };
    const finalBrand = body.brandName?.trim() || req.user!.company_name || req.user!.display_name;
    const tier = body.daypartTier || 'morning_peak';
    const dur = (body.durationSec || 30) as 15 | 30 | 60 | 90;
    const pkg = body.packageCode ? COMMERCIAL_PACKAGES.find((p) => p.code === body.packageCode) : null;
    const finalSpots = pkg ? pkg.defaultSpots : Math.max(1, Number(body.spotCount || 10));
    const authoritativePriceZmw = computeBookingPriceZmw({
      packageCode: pkg?.code || null,
      daypartTier: tier,
      durationSec: dur,
      spotCount: finalSpots,
      isLiveRead: Boolean(body.isLiveRead),
    });
    const ref = `DAI-ZMW-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const ins = db
      .prepare(
        `INSERT INTO ad_bookings (
           campaign_id, brand_name, package_code, channel_id, daypart_tier,
           duration_sec, spot_count, price_zmw, status, cta_type, cta_value, payment_ref
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`
      )
      .run(
        body.campaignId ? Number(body.campaignId) : null,
        finalBrand,
        pkg?.code || null,
        body.channelId ? Number(body.channelId) : null,
        tier,
        dur,
        finalSpots,
        authoritativePriceZmw,
        body.ctaType || 'USSD',
        body.ctaValue?.trim() || '*115#',
        ref
      );
    writeAuditLog(db, req.user!.id, req.user!.role, 'CREATE_AD_BOOKING', 'ad_booking', Number(ins.lastInsertRowid), {
      brandName: finalBrand,
      packageCode: pkg?.code || 'custom_spot',
      priceZmw: authoritativePriceZmw,
    });
    res.json({ ok: true, bookingId: Number(ins.lastInsertRowid), priceZmw: authoritativePriceZmw, paymentRef: ref });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create ad booking' });
  }
});

app.post('/api/brand/campaigns', requireRole('brand', 'admin'), (req: AuthRequest, res) => {
  try {
    const {
      title,
      description,
      budgetKwacha,
      juzzupPurchased,
      startsAt,
      endsAt,
      products,
      sponsorSlideTitle,
      sponsorSlideBody,
      sponsorAudioCopy,
    } = req.body as {
      title?: string;
      description?: string;
      budgetKwacha?: number;
      juzzupPurchased?: number;
      startsAt?: string;
      endsAt?: string;
      products?: Array<{ productName: string; aliases: string[] }>;
      sponsorSlideTitle?: string;
      sponsorSlideBody?: string;
      sponsorAudioCopy?: string;
    };

    if (!title || !description || !budgetKwacha || !juzzupPurchased || !products?.length) {
      res.status(400).json({ error: 'Title, description, budget, Juzzup quantity, and at least 1 product are required' });
      return;
    }

    const campaignId = createCampaignDraft(db, {
      brandUserId: req.user!.id,
      brandName: req.user!.company_name || req.user!.display_name,
      title: title.trim(),
      description: description.trim(),
      budgetKwacha: Number(budgetKwacha),
      juzzupPurchased: Number(juzzupPurchased),
      startsAt: startsAt || new Date().toISOString(),
      endsAt: endsAt || new Date(Date.now() + 30 * 86400_000).toISOString(),
      products,
      sponsorSlideTitle,
      sponsorSlideBody,
      sponsorAudioCopy,
    });

    res.json({ campaignId });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create campaign' });
  }
});

app.post('/api/brand/campaigns/:id/pay', requireRole('brand', 'admin'), (req: AuthRequest, res) => {
  try {
    const campaignId = Number(req.params.id);
    const paymentRef = `LP-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    payCampaignWithLovable(db, campaignId, req.user!.id, paymentRef);
    res.json({ ok: true, paymentRef, status: 'paid_pending_approval' });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Payment failed' });
  }
});

function csvSafeCell(val: unknown): string {
  const s = String(val ?? '');
  const sanitized = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return `"${sanitized.replace(/"/g, '""')}"`;
}

app.get('/api/brand/campaigns/:id/export.csv', requireRole('brand', 'admin'), (req: AuthRequest, res) => {
  const campaignId = Number(req.params.id);
  const camp = db.prepare('SELECT id, brand_user_id, title FROM campaigns WHERE id = ?').get(campaignId) as
    | { id: number; brand_user_id: number; title: string }
    | undefined;
  if (!camp) {
    res.status(404).json({ error: 'Campaign not found' });
    return;
  }
  if (req.user!.role !== 'admin' && camp.brand_user_id !== req.user!.id) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }

  const rows = db.prepare(`
    SELECT id, merchant_name, receipt_date, receipt_number, total_kwacha, matched_units, juzzup_awarded, status, created_at
    FROM receipts WHERE matched_campaign_id = ? ORDER BY id DESC
  `).all(campaignId) as Array<Record<string, unknown>>;

  const header = ['Receipt ID', 'Store', 'Receipt Date', 'Receipt Number', 'Total Kwacha', 'Verified Units', 'Juzzup Awarded', 'Status', 'Submitted At'];
  const lines = [
    header.map(csvSafeCell).join(','),
    ...rows.map((r) =>
      [r.id, r.merchant_name, r.receipt_date, r.receipt_number, r.total_kwacha, r.matched_units, r.juzzup_awarded, r.status, r.created_at]
        .map(csvSafeCell)
        .join(',')
    ),
  ];

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="zoin-campaign-${campaignId}.csv"`);
  res.send(lines.join('\n'));
});

// ==================== ADMIN PORTAL ====================

app.get('/api/admin/overview', requireRole('admin'), (_req, res) => {
  const campaigns = db.prepare('SELECT * FROM campaigns ORDER BY id DESC').all();
  const receiptQueue = db.prepare(`
    SELECT r.id, r.user_id, u.display_name as shopper_name, u.phone as shopper_phone,
           r.merchant_name, r.receipt_date, r.receipt_time, r.cashier_name, r.receipt_number, r.total_kwacha,
           r.extracted_json, r.matched_campaign_id, r.matched_units, r.status, r.review_reason,
           r.is_torn_or_damaged, r.is_receipt_number_incomplete, r.security_flag_reason, r.matched_similar_receipt_id,
           r.created_at
    FROM receipts r
    JOIN users u ON u.id = r.user_id
    WHERE r.status = 'under_review' OR r.security_flag_reason IS NOT NULL
    ORDER BY CASE WHEN r.status = 'under_review' THEN 0 ELSE 1 END, r.id DESC
    LIMIT 60
  `).all();

  const cashoutQueue = db.prepare(`
    SELECT c.*, u.display_name as shopper_name, u.main_gbuzz_balance
    FROM cashout_requests c
    JOIN users u ON u.id = c.user_id
    ORDER BY CASE WHEN c.status = 'pending' THEN 0 ELSE 1 END, c.id DESC
    LIMIT 50
  `).all();

  const settings = db.prepare('SELECT * FROM settings ORDER BY key ASC').all();
  const auditLogs = db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 50').all();
  const fraudFlags = db.prepare(`
    SELECT f.*, u.display_name, u.phone FROM fraud_flags f JOIN users u ON u.id = f.user_id ORDER BY f.id DESC LIMIT 30
  `).all();

  const pendingShoutouts = db.prepare(`
    SELECT rs.*, u.display_name FROM radio_shoutouts rs JOIN users u ON u.id = rs.user_id ORDER BY rs.id DESC LIMIT 30
  `).all();
  const pendingPlaylists = db.prepare(`
    SELECT p.*, u.display_name FROM playlists p JOIN users u ON u.id = p.user_id ORDER BY p.id DESC LIMIT 30
  `).all();
  const recentComments = db.prepare(`
    SELECT rc.*, u.display_name FROM radio_comments rc JOIN users u ON u.id = rc.user_id ORDER BY rc.id DESC LIMIT 30
  `).all();
  const marketplaceItems = db.prepare('SELECT * FROM marketplace_items ORDER BY id DESC').all();
  const adverts = db.prepare(`
    SELECT a.*, c.title as campaign_title,
      (SELECT COUNT(*) FROM radio_advert_claims rc WHERE rc.advert_id = a.id) as claims_count
    FROM radio_adverts a
    LEFT JOIN campaigns c ON c.id = a.campaign_id
    ORDER BY a.id DESC
  `).all();

  const tracks = db.prepare(`
    SELECT t.*, a.name as artist_name, a.city as artist_city, a.accent_color
    FROM tracks t JOIN artists a ON a.id = t.artist_id
    ORDER BY t.id DESC
  `).all();

  const rawTopics = db
    .prepare(
      `SELECT id, channel_id, title, topic_brief, script_guidance, hour_slot, interaction_mode, cover_image_url, sort_order, is_active
       FROM radio_channel_topics
       ORDER BY sort_order ASC, id ASC`
    )
    .all() as Array<Record<string, unknown>>;

  const channels = (
    db
      .prepare(`
        SELECT c.*,
          (SELECT COUNT(*) FROM radio_channel_episodes e WHERE e.channel_id = c.id) as episodes_count
        FROM radio_channels c
        ORDER BY c.sort_order ASC, c.id ASC
      `)
      .all() as Array<Record<string, unknown>>
  ).map((ch) => ({
    ...ch,
    topics: rawTopics
      .filter((t) => Number(t.channel_id) === Number(ch.id))
      .map((t) => ({
        id: Number(t.id),
        channelId: Number(t.channel_id),
        title: String(t.title),
        topicBrief: String(t.topic_brief),
        scriptGuidance: t.script_guidance ? String(t.script_guidance) : null,
        hourSlot: t.hour_slot ? String(t.hour_slot) : null,
        interactionMode: t.interaction_mode
          ? (String(t.interaction_mode) as 'ai_dual' | 'ai_live_interview')
          : null,
        coverImageUrl: t.cover_image_url ? String(t.cover_image_url) : null,
        sortOrder: Number(t.sort_order || 0),
        isActive: Number(t.is_active) === 1,
      })),
  }));

  const guestBookings = db
    .prepare(
      `SELECT g.*, c.name as channel_name, c.slug as channel_slug
       FROM live_guest_bookings g
       JOIN radio_channels c ON c.id = g.channel_id
       ORDER BY CASE WHEN g.status = 'on_air' THEN 0 WHEN g.status = 'waiting_room' THEN 1 WHEN g.status = 'scheduled' THEN 2 ELSE 3 END, g.id DESC`
    )
    .all();

  const adBookings = db
    .prepare(
      `SELECT b.*, c.name as channel_name
       FROM ad_bookings b
       LEFT JOIN radio_channels c ON c.id = b.channel_id
       ORDER BY b.id DESC LIMIT 40`
    )
    .all();

  const studioEpisodes = db
    .prepare(
      `SELECT e.id, e.channel_id, c.name as channel_name, c.slug as channel_slug,
              c.host_one_name, c.host_one_voice, c.host_two_name, c.host_two_voice,
              c.dual_host, c.language_focus,
              e.topic_id, e.hour_slot, e.title, e.summary,
              e.script_text, e.part2_script_text, e.commercial_script_text,
              e.interaction_mode, e.duration_sec, e.created_at,
              CASE WHEN e.audio_base64 IS NOT NULL AND length(e.audio_base64) > 0 THEN 1 ELSE 0 END as has_audio,
              CASE WHEN e.part2_audio_base64 IS NOT NULL AND length(e.part2_audio_base64) > 0 THEN 1 ELSE 0 END as has_part2,
              CASE WHEN e.commercial_audio_base64 IS NOT NULL AND length(e.commercial_audio_base64) > 0 THEN 1 ELSE 0 END as has_commercial
       FROM radio_channel_episodes e
       JOIN radio_channels c ON c.id = e.channel_id
       ORDER BY e.id DESC LIMIT 30`
    )
    .all();

  res.json({
    liability: getBackedLiabilitySummary(db),
    catClock: getCatClockSnapshot(),
    rateCard: {
      standardRates: STANDARD_SPOT_RATES,
      packages: COMMERCIAL_PACKAGES,
      languages: ZAMBIAN_LANGUAGES,
      phonetics: ZAMBIAN_PHONETIC_DICTIONARY,
    },
    campaigns,
    receiptQueue,
    cashoutQueue,
    settings,
    auditLogs,
    fraudFlags,
    marketplaceItems,
    adverts,
    tracks,
    unlinkedAudioCount: findUnlinkedUploadedMusicFiles().length,
    channels,
    guestBookings,
    adBookings,
    studioEpisodes,
    radioPresenters: RADIO_PRESENTERS.map(({ name, voice, tagline }) => ({ name, voice, tagline })),
    radioModeration: {
      shoutouts: pendingShoutouts,
      playlists: pendingPlaylists,
      comments: recentComments,
    },
  });
});

app.post('/api/admin/campaigns/:id/approve', requireRole('admin'), (req: AuthRequest, res) => {
  try {
    approveCampaign(db, req.user!.id, Number(req.params.id));
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to approve' });
  }
});

app.post('/api/admin/campaigns/:id/settle', requireRole('admin'), (req: AuthRequest, res) => {
  try {
    const out = settleCampaign(db, Number(req.params.id), req.user!.id);
    res.json({ ok: true, ...out });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to settle' });
  }
});

app.post('/api/admin/inventory', requireRole('admin'), (req: AuthRequest, res) => {
  try {
    const body = req.body as {
      campaignId: number;
      title: string;
      description: string;
      category: string;
      imageMotif: string;
      quantity: number;
      reserveGbuzz: number;
      costGbuzzFromPool: number;
      collectionInstructions: string;
      roundHours?: number;
    };
    const itemId = buyInventoryAgainstPool(db, {
      adminId: req.user!.id,
      campaignId: Number(body.campaignId),
      title: body.title,
      description: body.description,
      category: body.category || 'Goods',
      imageMotif: body.imageMotif || 'powerbank',
      quantity: Number(body.quantity),
      reserveGbuzz: Number(body.reserveGbuzz),
      costGbuzzFromPool: Number(body.costGbuzzFromPool),
      collectionInstructions: body.collectionInstructions || 'Collect at zoin Lusaka Partner Desk',
      roundHours: body.roundHours ? Number(body.roundHours) : undefined,
    });
    res.json({ ok: true, itemId });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Inventory purchase blocked' });
  }
});

app.post('/api/admin/marketplace/:id/close-round', requireRole('admin'), (req: AuthRequest, res) => {
  try {
    const out = closeMarketplaceRound(db, {
      itemId: Number(req.params.id),
      actorUserId: req.user!.id,
      actorRole: 'admin',
    });
    res.json({ ok: true, ...out });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to settle round' });
  }
});

app.post('/api/admin/receipts/:id/review', requireRole('admin'), (req: AuthRequest, res) => {
  try {
    const receiptId = Number(req.params.id);
    const { decision, campaignId, units, reason } = req.body as {
      decision?: 'approved' | 'rejected';
      campaignId?: number;
      units?: number;
      reason?: string;
    };

    const rec = db.prepare('SELECT * FROM receipts WHERE id = ?').get(receiptId) as
      | {
          id: number;
          user_id: number;
          status: string;
          matched_campaign_id: number | null;
          matched_units: number;
          is_receipt_number_incomplete: number;
          matched_similar_receipt_id: number | null;
          security_flag_reason: string | null;
        }
      | undefined;
    if (!rec) {
      res.status(404).json({ error: 'Receipt not found' });
      return;
    }

    if (decision === 'approved') {
      if (rec.matched_similar_receipt_id !== null || rec.is_receipt_number_incomplete === 1) {
        res.status(409).json({
          error:
            rec.security_flag_reason ||
            'Security guarantee: receipts with incomplete receipt numbers or database similarity matches cannot be accepted.',
        });
        return;
      }
      const targetCampId = Number(campaignId || rec.matched_campaign_id);
      const unitCount = Number(units || rec.matched_units || 1);
      const juzzupPerUnit = getSettingNumber(db, 'juzzup_per_unit', 1);
      const juzzupAwarded = unitCount * juzzupPerUnit;

      awardJuzzup(db, {
        userId: rec.user_id,
        campaignId: targetCampId,
        juzzupAmount: juzzupAwarded,
        entryType: 'RECEIPT_ADMIN_APPROVED',
        refType: 'receipt',
        refId: String(receiptId),
        note: `Admin verified receipt #${receiptId} (${unitCount} units)`,
      });

      db.prepare(`
        UPDATE receipts
        SET status = 'approved', matched_campaign_id = ?, matched_units = ?, juzzup_awarded = ?,
            review_reason = ?, reviewed_by = ?, reviewed_at = datetime('now')
        WHERE id = ?
      `).run(targetCampId, unitCount, juzzupAwarded, reason || 'Approved by admin', req.user!.id, receiptId);
    } else {
      db.prepare(`
        UPDATE receipts
        SET status = 'rejected', review_reason = ?, reviewed_by = ?, reviewed_at = datetime('now')
        WHERE id = ?
      `).run(reason || 'Rejected by admin review', req.user!.id, receiptId);
    }

    writeAuditLog(db, req.user!.id, 'admin', `RECEIPT_${String(decision).toUpperCase()}`, 'receipt', receiptId, {
      campaignId,
      units,
      reason,
    });

    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Receipt review failed' });
  }
});

app.post('/api/admin/cashouts/:id/process', requireRole('admin'), (req: AuthRequest, res) => {
  try {
    const { action, note, payoutRef } = req.body as {
      action: 'approve' | 'reject' | 'mark_paid';
      note?: string;
      payoutRef?: string;
    };
    processCashoutAdmin(db, {
      cashoutId: Number(req.params.id),
      adminId: req.user!.id,
      action,
      note,
      payoutRef,
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Cash-out processing failed' });
  }
});

app.post('/api/admin/radio/generate-show', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const { mood, includeAudio, dualHost, preferredVoice, sponsorName, showTitle } = req.body as {
      mood?: string;
      includeAudio?: boolean;
      dualHost?: boolean;
      preferredVoice?: string;
      sponsorName?: string;
      showTitle?: string;
    };
    const hourSlot = new Date().toISOString().slice(0, 13) + ':00';
    const chosenMood = mood?.trim() || getSettingString(db, 'radio_preset_mood', 'Lusaka Evening Groove');
    const trimmedSponsor = sponsorName !== undefined ? sponsorName.trim() : undefined;
    const trimmedShowTitle = showTitle?.trim() || undefined;

    if (trimmedSponsor !== undefined) {
      db.prepare(`UPDATE radio_channels SET sponsor_name = ? WHERE slug = 'zoin-music'`).run(trimmedSponsor || null);
    }
    if (dualHost !== undefined) {
      db.prepare(`UPDATE radio_channels SET dual_host = ? WHERE slug = 'zoin-music'`).run(dualHost ? 1 : 0);
    }
    db.prepare(
      `INSERT INTO settings (key, value, description) VALUES ('radio_preset_mood', ?, 'Active live radio show mood & daypart') ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    ).run(chosenMood);

    const musicChannel = db.prepare(`SELECT sponsor_name FROM radio_channels WHERE slug = 'zoin-music'`).get() as
      | { sponsor_name: string | null }
      | undefined;
    const effectiveSponsor = trimmedSponsor !== undefined ? trimmedSponsor || null : musicChannel?.sponsor_name || null;

    const campaigns = db.prepare(`
      SELECT id, brand_name, sponsor_slide_title, sponsor_slide_body, sponsor_audio_copy
      FROM campaigns WHERE status = 'active'
    `).all() as Array<{ id: number; brand_name: string; sponsor_slide_title: string | null; sponsor_slide_body: string | null; sponsor_audio_copy: string | null }>;

    const shoutouts = db.prepare(`SELECT message FROM radio_shoutouts WHERE status = 'approved' ORDER BY id DESC LIMIT 4`).all() as Array<{ message: string }>;
    const news = db.prepare(`SELECT headline, body FROM news_bulletins ORDER BY id DESC LIMIT 2`).all() as Array<{ headline: string; body: string }>;

    // Pull tracks randomly from community approved/submitted playlists + full catalog
    const activePlaylists = db
      .prepare(`SELECT track_ids_json FROM playlists WHERE radio_status IN ('approved', 'submitted') ORDER BY RANDOM()`)
      .all() as Array<{ track_ids_json: string }>;
    const pickedIdSet = new Set<number>();
    for (const pl of activePlaylists) {
      try {
        for (const tid of JSON.parse(pl.track_ids_json || '[]') as number[]) {
          pickedIdSet.add(Number(tid));
        }
      } catch {
        // ignore
      }
    }
    const allTracks = db
      .prepare(`SELECT t.id, t.title, a.name as artist_name FROM tracks t JOIN artists a ON a.id = t.artist_id ORDER BY RANDOM()`)
      .all() as Array<{ id: number; title: string; artist_name: string }>;
    for (const tr of allTracks) pickedIdSet.add(tr.id);

    const trackById = new Map(allTracks.map((t) => [t.id, t]));
    const pickedTracks = Array.from(pickedIdSet)
      .slice(0, 8)
      .map((id) => trackById.get(id))
      .filter((t): t is { id: number; title: string; artist_name: string } => Boolean(t));

    // Rotate away from current show's presenter voice if preferredVoice not explicitly provided
    const currentRow = db.prepare('SELECT presenter_voice FROM radio_shows WHERE hour_slot = ?').get(hourSlot) as
      | { presenter_voice: string | null }
      | undefined;
    let voiceOverride = preferredVoice;
    if (!voiceOverride && currentRow?.presenter_voice) {
      const others = RADIO_PRESENTERS.filter((p) => p.voice !== currentRow.presenter_voice);
      voiceOverride = others[Math.floor(Math.random() * others.length)]?.voice;
    }

    const sponsorCopies = campaigns
      .filter((c) => c.sponsor_audio_copy)
      .map((c) => ({ brandName: c.brand_name, copy: c.sponsor_audio_copy! }));
    if (effectiveSponsor && !sponsorCopies.some((s) => s.brandName.toLowerCase() === effectiveSponsor.toLowerCase())) {
      sponsorCopies.unshift({
        brandName: effectiveSponsor,
        copy: `This hour of Zoin Live Music Mix is proudly brought to you by ${effectiveSponsor}.`,
      });
    }

    const generated = await generateRadioShowWithGemini({
      hourSlot,
      mood: chosenMood,
      showTitle: trimmedShowTitle,
      sponsorName: effectiveSponsor,
      sponsorCopies,
      newsBulletins: news,
      shoutouts: shoutouts.map((s) => s.message),
      featuredTracks: pickedTracks.map((t) => ({ title: t.title, artist: t.artist_name })),
      includeAudio: includeAudio !== false,
      dualHost: Boolean(dualHost),
      preferredVoice: voiceOverride,
    });

    const slides = campaigns
      .filter((c) => c.sponsor_slide_title)
      .map((c, idx) => ({
        campaignId: c.id,
        brandName: c.brand_name,
        title: c.sponsor_slide_title,
        body: c.sponsor_slide_body || '',
        accent: idx % 2 === 0 ? '#FB923C' : '#10B981',
      }));

    const resolvedTitle = trimmedShowTitle || generated.title;

    db.prepare(`
      INSERT INTO radio_shows (hour_slot, title, presenter_name, presenter_voice, preset_mood, script_text, news_summary, shoutouts_json, slides_json, track_ids_json, audio_base64, duration_sec)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 3600)
      ON CONFLICT(hour_slot) DO UPDATE SET
        title = excluded.title,
        presenter_name = excluded.presenter_name,
        presenter_voice = excluded.presenter_voice,
        preset_mood = excluded.preset_mood,
        script_text = excluded.script_text,
        news_summary = excluded.news_summary,
        shoutouts_json = excluded.shoutouts_json,
        slides_json = excluded.slides_json,
        track_ids_json = excluded.track_ids_json,
        audio_base64 = COALESCE(excluded.audio_base64, radio_shows.audio_base64)
    `).run(
      hourSlot,
      resolvedTitle,
      generated.presenterName,
      generated.presenterVoice,
      chosenMood,
      generated.scriptText,
      generated.newsSummary,
      JSON.stringify(shoutouts.map((s) => s.message)),
      JSON.stringify(slides),
      JSON.stringify(pickedTracks.map((t) => t.id)),
      generated.audioBase64
    );

    db.prepare(`UPDATE radio_shoutouts SET status = 'aired' WHERE status = 'approved'`).run();
    checkpointDb(db);
    writeAuditLog(db, req.user!.id, 'admin', 'GENERATE_RADIO_SHOW', 'radio_show', hourSlot, {
      mood: chosenMood,
      showTitle: resolvedTitle,
      sponsorName: effectiveSponsor,
      presenterName: generated.presenterName,
      presenterVoice: generated.presenterVoice,
      includeAudio: Boolean(includeAudio),
    });

    res.json({
      ok: true,
      title: resolvedTitle,
      sponsorName: effectiveSponsor,
      presenterName: generated.presenterName,
      presenterVoice: generated.presenterVoice,
      hasAudio: Boolean(generated.audioBase64),
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Radio show generation failed' });
  }
});

app.post('/api/admin/radio/start-music-show', requireRole('admin'), (req: AuthRequest, res) => {
  try {
    const { showTitle, stationName, mood, sponsorName, dualHost, accentColor, topicPrompt } = req.body as {
      showTitle?: string;
      stationName?: string;
      mood?: string;
      sponsorName?: string;
      dualHost?: boolean;
      accentColor?: string;
      topicPrompt?: string;
    };

    const hourSlot = new Date().toISOString().slice(0, 13) + ':00';
    const trimmedSponsor = sponsorName?.trim() || null;
    const resolvedTitle = showTitle?.trim() || (trimmedSponsor ? `${trimmedSponsor} Live Music Show` : 'Zoin Live Music Mix');
    const resolvedMood = mood?.trim() || (trimmedSponsor ? `${resolvedTitle} — Powered by ${trimmedSponsor}` : 'Lusaka Evening Groove');
    const resolvedStation = stationName?.trim() || undefined;
    const isDual = dualHost !== undefined ? Boolean(dualHost) : true;

    const existingCh = db
      .prepare(`SELECT id, name, host_one_name, host_one_voice, host_two_name, accent_color, topic_prompt FROM radio_channels WHERE slug = 'zoin-music'`)
      .get() as
      | {
          id: number;
          name: string;
          host_one_name: string;
          host_one_voice: string;
          host_two_name: string | null;
          accent_color: string;
          topic_prompt: string;
        }
      | undefined;

    if (existingCh) {
      db.prepare(`
        UPDATE radio_channels
        SET name = ?,
            sponsor_name = ?,
            dual_host = ?,
            accent_color = ?,
            topic_prompt = ?,
            is_active = 1
        WHERE id = ?
      `).run(
        resolvedStation || existingCh.name,
        trimmedSponsor,
        isDual ? 1 : 0,
        accentColor?.trim() || existingCh.accent_color,
        topicPrompt?.trim() || existingCh.topic_prompt,
        existingCh.id
      );
    }

    db.prepare(
      `INSERT INTO settings (key, value, description) VALUES ('radio_preset_mood', ?, 'Active live radio show mood & daypart') ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    ).run(resolvedMood);

    const news = db.prepare(`SELECT headline, body FROM news_bulletins ORDER BY id DESC LIMIT 2`).all() as Array<{ headline: string; body: string }>;
    const shoutouts = db.prepare(`SELECT message FROM radio_shoutouts WHERE status IN ('approved', 'aired') ORDER BY id DESC LIMIT 4`).all() as Array<{ message: string }>;
    const tracks = db.prepare(`SELECT id FROM tracks ORDER BY plays_count DESC, id DESC LIMIT 8`).all() as Array<{ id: number }>;
    const campaigns = db
      .prepare(`SELECT id, brand_name, sponsor_slide_title, sponsor_slide_body FROM campaigns WHERE status = 'active'`)
      .all() as Array<{ id: number; brand_name: string; sponsor_slide_title: string | null; sponsor_slide_body: string | null }>;

    const slides = campaigns
      .filter((c) => c.sponsor_slide_title)
      .map((c, idx) => ({
        campaignId: c.id,
        brandName: c.brand_name,
        title: c.sponsor_slide_title,
        body: c.sponsor_slide_body || '',
        accent: idx % 2 === 0 ? '#FACC15' : '#10B981',
      }));

    if (trimmedSponsor) {
      slides.unshift({
        campaignId: 0,
        brandName: trimmedSponsor,
        title: resolvedTitle,
        body: `Live Music Show proudly powered by ${trimmedSponsor}.`,
        accent: accentColor?.trim() || '#FACC15',
      });
    }

    const presenterName = isDual
      ? `${existingCh?.host_one_name || 'DJ Mwape'} & ${existingCh?.host_two_name || 'Chipo Bwalya'}`
      : existingCh?.host_one_name || 'DJ Mwape';
    const presenterVoice = existingCh?.host_one_voice || 'Puck';
    const scriptText = isDual
      ? `Mwape: Muli shani Zambia! You are locked into ${resolvedTitle}${trimmedSponsor ? `, proudly powered by ${trimmedSponsor}` : ''}!\nChipo: Keep your shout-outs rolling in from Lusaka, Ndola, Kitwe, and Livingstone — non-stop Zambian hits all hour long!`
      : `Muli shani Zambia! ${presenterName} right here on ${resolvedTitle}${trimmedSponsor ? `, proudly brought to you by ${trimmedSponsor}` : ''}. Stay locked in for pure Zed grooves and live shout-outs!`;
    const newsSummary = news.map((n) => `${n.headline}: ${n.body}`).join(' · ') || 'Stay tuned for verified Zoin community updates across Zambia.';

    db.prepare(`
      INSERT INTO radio_shows (hour_slot, title, presenter_name, presenter_voice, preset_mood, script_text, news_summary, shoutouts_json, slides_json, track_ids_json, audio_base64, duration_sec)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 3600)
      ON CONFLICT(hour_slot) DO UPDATE SET
        title = excluded.title,
        presenter_name = excluded.presenter_name,
        presenter_voice = excluded.presenter_voice,
        preset_mood = excluded.preset_mood,
        script_text = excluded.script_text,
        news_summary = excluded.news_summary,
        shoutouts_json = excluded.shoutouts_json,
        slides_json = excluded.slides_json,
        track_ids_json = excluded.track_ids_json
    `).run(
      hourSlot,
      resolvedTitle,
      presenterName,
      presenterVoice,
      resolvedMood,
      scriptText,
      newsSummary,
      JSON.stringify(shoutouts.map((s) => s.message)),
      JSON.stringify(slides),
      JSON.stringify(tracks.map((t) => t.id))
    );

    checkpointDb(db);
    writeAuditLog(db, req.user!.id, 'admin', 'START_MUSIC_SHOW', 'radio_show', hourSlot, {
      showTitle: resolvedTitle,
      stationName: resolvedStation || existingCh?.name,
      sponsorName: trimmedSponsor,
      mood: resolvedMood,
      dualHost: isDual,
    });

    res.json({
      ok: true,
      hourSlot,
      title: resolvedTitle,
      sponsorName: trimmedSponsor,
      presenterName,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to start music show' });
  }
});

app.post('/api/admin/tracks/enrich-filenames', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const body = req.body as {
      files?: Array<{ fileName?: string; name?: string; title?: string; artistName?: string } | string>;
      filenames?: string[];
      fileNames?: string[];
    };
    const rawList = body.files || body.filenames || body.fileNames || [];
    if (!Array.isArray(rawList) || rawList.length === 0) {
      res.status(400).json({ error: 'Provide at least one file to enrich' });
      return;
    }

    const normalized = rawList
      .map((item) => {
        if (typeof item === 'string') {
          return { fileName: item, title: undefined, artistName: undefined };
        }
        return {
          fileName: item.fileName || item.name || '',
          title: item.title,
          artistName: item.artistName,
        };
      })
      .filter((f) => f.fileName && f.fileName.trim().length > 0);

    if (normalized.length === 0) {
      res.status(400).json({ error: 'No valid file names provided' });
      return;
    }

    const results = await Promise.all(
      normalized.slice(0, 50).map(async (f) => {
        return searchOnlineTrackMetadata(f.fileName, f.title, f.artistName);
      })
    );

    res.json({ ok: true, results });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Metadata enrichment failed' });
  }
});

app.post('/api/admin/tracks/bulk', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const { tracks: inputTracks } = req.body as {
      tracks?: Array<{
        title: string;
        artistName: string;
        artistCity?: string;
        genre?: string;
        albumName?: string;
        durationSec?: number;
        bpm?: number;
        audioDataUrl?: string;
        audioUrl?: string;
        lowDataAudioUrl?: string;
        audioSizeBytes?: number;
        lowDataSizeBytes?: number;
        coverDataUrl?: string;
        coverImageUrl?: string;
      }>;
    };

    if (!Array.isArray(inputTracks) || inputTracks.length === 0) {
      res.status(400).json({ error: 'Provide at least one track to upload' });
      return;
    }

    const createdTracks: Array<{
      id: number;
      title: string;
      artistName: string;
      coverImageUrl: string | null;
      audioUrl: string | null;
      lowDataAudioUrl: string | null;
    }> = [];

    for (const item of inputTracks.slice(0, 50)) {
      if (!item.title && !item.audioDataUrl && !item.audioUrl) continue;

      let savedAudio = resolveMediaUrl(item.audioDataUrl || item.audioUrl, 'music');
      let savedLowData = resolveMediaUrl(item.lowDataAudioUrl, 'music');
      let resolvedDuration = item.durationSec ? Number(item.durationSec) : null;
      let resolvedAudioBytes = item.audioSizeBytes ? Number(item.audioSizeBytes) : null;
      let resolvedLowBytes = item.lowDataSizeBytes ? Number(item.lowDataSizeBytes) : null;

      if (savedAudio && savedAudio.startsWith('/uploads/') && !savedLowData) {
        const opt = await optimizeAudioForStreaming(savedAudio, uploadsDir);
        savedAudio = opt.audioUrl;
        savedLowData = opt.lowDataAudioUrl;
        if (opt.durationSec) resolvedDuration = opt.durationSec;
        if (opt.optimizedBytes) resolvedAudioBytes = opt.optimizedBytes;
        if (opt.lowDataBytes) resolvedLowBytes = opt.lowDataBytes;
      }

      let cleanTitle = (item.title || '').trim();
      let cleanArtist = (item.artistName || '').trim();
      let resolvedGenre = (item.genre || '').trim();
      let savedCover = resolveMediaUrl(item.coverDataUrl || item.coverImageUrl, 'covers');
      let resolvedAlbum = item.albumName?.trim() || null;

      // Automatically search online for file/track metadata if genre or title needs enrichment
      if (!cleanTitle || cleanTitle === 'Untitled Track' || !cleanArtist || cleanArtist === 'Zambian Artist' || !resolvedGenre || resolvedGenre === 'Zed Afro-Pop') {
        try {
          const enriched = await searchOnlineTrackMetadata(cleanTitle || 'audio_track', cleanTitle, cleanArtist);
          if (!cleanTitle || cleanTitle === 'Untitled Track') cleanTitle = enriched.title;
          if (!cleanArtist || cleanArtist === 'Zambian Artist') cleanArtist = enriched.artistName;
          if (!resolvedGenre || resolvedGenre === 'Zed Afro-Pop') resolvedGenre = enriched.genre;
          if (!resolvedAlbum && enriched.albumName) resolvedAlbum = enriched.albumName;
          if (!savedCover && enriched.coverImageUrl) savedCover = enriched.coverImageUrl;
        } catch {
          if (!resolvedGenre) resolvedGenre = designateZambianGenre(cleanArtist || 'Zambian Artist', cleanTitle || 'Track');
        }
      }

      const finalTitle = cleanTitle || 'Untitled Track';
      const finalArtist = cleanArtist || 'Zambian Artist';
      const finalGenre = resolvedGenre || 'Zed Beats';

      const artistId = getOrCreateArtistId(finalArtist, item.artistCity, finalGenre);
      const ins = db
        .prepare(
          `INSERT INTO tracks (
             artist_id, title, duration_sec, bpm, motif, plays_count,
             cover_image_url, audio_url, low_data_audio_url, audio_size_bytes, low_data_size_bytes,
             album_name, genre, uploaded_by
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          artistId,
          finalTitle,
          Math.max(30, Math.min(900, Number(resolvedDuration || 210))),
          Math.max(60, Math.min(180, Number(item.bpm || 108))),
          'copperbelt',
          0,
          savedCover,
          savedAudio,
          savedLowData,
          resolvedAudioBytes,
          resolvedLowBytes,
          resolvedAlbum,
          finalGenre,
          req.user!.id
        );
      createdTracks.push({
        id: Number(ins.lastInsertRowid),
        title: finalTitle,
        artistName: finalArtist,
        coverImageUrl: savedCover,
        audioUrl: savedAudio,
        lowDataAudioUrl: savedLowData,
      });
    }

    if (createdTracks.length === 0) {
      res.status(400).json({ error: 'No valid tracks with title and artist name were provided' });
      return;
    }

    writeAuditLog(db, req.user!.id, 'admin', 'BULK_UPLOAD_TRACKS', 'tracks', String(createdTracks.length), {
      titles: createdTracks.map((t) => t.title),
    });
    checkpointDb(db);

    res.json({ ok: true, count: createdTracks.length, createdTracks });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Bulk track upload failed' });
  }
});

interface UnlinkedAudioGroup {
  audioUrl: string;
  lowDataAudioUrl: string | null;
  audioBytes: number;
  lowDataBytes: number | null;
  mtimeMs: number;
}

function findUnlinkedUploadedMusicFiles(): UnlinkedAudioGroup[] {
  const musicDir = path.join(uploadsDir, 'music');
  if (!fs.existsSync(musicDir)) return [];

  const linkedRows = db
    .prepare('SELECT audio_url, low_data_audio_url FROM tracks')
    .all() as Array<{ audio_url: string | null; low_data_audio_url: string | null }>;
  const linkedSet = new Set<string>();
  for (const r of linkedRows) {
    if (r.audio_url) linkedSet.add(r.audio_url);
    if (r.low_data_audio_url) linkedSet.add(r.low_data_audio_url);
  }

  const files = fs.readdirSync(musicDir);
  const fileSet = new Set(files);
  const results: UnlinkedAudioGroup[] = [];

  for (const name of files) {
    if (!/\.(m4a|mp3|wav|ogg|opus|aac|flac|webm)$/i.test(name)) continue;
    const fullPath = path.join(musicDir, name);
    let stat: fs.Stats;
    try {
      stat = fs.statSync(fullPath);
      if (!stat.isFile() || stat.size < 1024) continue;
    } catch {
      continue;
    }

    if (name.startsWith('low_')) {
      const uuidPart = name.slice(4);
      if (fileSet.has(`std_${uuidPart}`)) continue;
    }

    const url = `/uploads/music/${name}`;
    if (linkedSet.has(url)) continue;

    let lowDataUrl: string | null = null;
    let lowBytes: number | null = null;
    if (name.startsWith('std_')) {
      const lowCandidate = `low_${name.slice(4)}`;
      if (fileSet.has(lowCandidate)) {
        const lowUrl = `/uploads/music/${lowCandidate}`;
        if (!linkedSet.has(lowUrl)) {
          try {
            const lowStat = fs.statSync(path.join(musicDir, lowCandidate));
            if (lowStat.isFile() && lowStat.size > 0) {
              lowDataUrl = lowUrl;
              lowBytes = lowStat.size;
            }
          } catch {
            // ignore
          }
        }
      }
    }

    results.push({
      audioUrl: url,
      lowDataAudioUrl: lowDataUrl,
      audioBytes: stat.size,
      lowDataBytes: lowBytes,
      mtimeMs: stat.mtimeMs,
    });
  }

  return results.sort((a, b) => a.mtimeMs - b.mtimeMs);
}

app.post('/api/admin/tracks/recover-unlinked', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const groups = findUnlinkedUploadedMusicFiles();
    if (groups.length === 0) {
      res.json({ ok: true, recoveredCount: 0, tracks: [] });
      return;
    }

    const artistId = getOrCreateArtistId('Zambian Artist', 'Lusaka', 'Zed Afro-Pop');
    const ins = db.prepare(
      `INSERT INTO tracks (
         artist_id, title, duration_sec, bpm, motif, plays_count,
         cover_image_url, audio_url, low_data_audio_url, audio_size_bytes, low_data_size_bytes,
         album_name, genre, uploaded_by
       ) VALUES (?, ?, ?, ?, ?, 0, NULL, ?, ?, ?, ?, NULL, ?, ?)`
    );

    const recovered: Array<{ id: number; title: string; audioUrl: string }> = [];
    for (let i = 0; i < groups.length; i += 1) {
      const g = groups[i];
      const filePath = path.join(uploadsDir, g.audioUrl.replace(/^\/uploads\//, ''));
      const dur = (await probeAudioDurationSec(filePath)) || 210;
      const title = `Uploaded Track #${i + 1}`;
      const r = ins.run(
        artistId,
        title,
        Math.max(30, Math.min(900, dur)),
        108,
        'copperbelt',
        g.audioUrl,
        g.lowDataAudioUrl,
        g.audioBytes,
        g.lowDataBytes,
        'Zed Afro-Pop',
        req.user!.id
      );
      recovered.push({ id: Number(r.lastInsertRowid), title, audioUrl: g.audioUrl });
    }

    writeAuditLog(db, req.user!.id, 'admin', 'RECOVER_UNLINKED_TRACKS', 'tracks', String(recovered.length), {
      count: recovered.length,
    });
    checkpointDb(db);

    res.json({ ok: true, recoveredCount: recovered.length, tracks: recovered });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Could not recover unlinked audio files' });
  }
});

const ALLOWED_TRACK_MOTIFS = new Set([
  'copperbelt',
  'lusaka',
  'victoria',
  'sunset',
  'emerald',
  'sunrise',
  'copper',
  'river',
  'neon',
  'groove',
]);

function safeDeleteUnreferencedUpload(fileUrl: string | null | undefined): void {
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
    .prepare('SELECT id FROM radio_adverts WHERE image_url = ? OR audio_url = ? LIMIT 1')
    .get(fileUrl, fileUrl) as { id: number } | undefined;
  if (refAdvert) return;

  try {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      fs.unlinkSync(candidate);
    }
  } catch {
    // Non-fatal filesystem cleanup
  }
}

function deleteTracksInDb(trackIds: number[]): Array<{ id: number; title: string }> {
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

    const delStmt = db.prepare('DELETE FROM tracks WHERE id = ?');
    for (const t of targets) {
      delStmt.run(t.id);
    }
  });

  for (const t of targets) {
    safeDeleteUnreferencedUpload(t.audio_url);
    safeDeleteUnreferencedUpload(t.low_data_audio_url);
    safeDeleteUnreferencedUpload(t.cover_image_url);
  }

  return targets.map((t) => ({ id: t.id, title: t.title }));
}

app.post('/api/admin/tracks/optimize-low-data', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const out = await optimizeUnoptimizedTracks(db, uploadsDir);
    writeAuditLog(db, req.user!.id, 'admin', 'OPTIMIZE_TRACKS_LOW_DATA', 'tracks', String(out.processedCount), {
      savedBytes: out.savedBytes,
    });
    res.json({ ok: true, ...out });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Low-data audio optimization failed' });
  }
});

app.post('/api/admin/tracks/:id/optimize-low-data', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const trackId = Number(req.params.id);
    const existing = db
      .prepare('SELECT id, title, audio_url, low_data_audio_url FROM tracks WHERE id = ?')
      .get(trackId) as
      | { id: number; title: string; audio_url: string | null; low_data_audio_url: string | null }
      | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Track not found' });
      return;
    }
    if (!existing.audio_url || !existing.audio_url.startsWith('/uploads/')) {
      res.status(400).json({ error: 'Only locally uploaded audio files can be transcoded for low-data streaming' });
      return;
    }

    const oldLow = existing.low_data_audio_url;
    const oldAudio = existing.audio_url;
    const opt = await optimizeAudioForStreaming(existing.audio_url, uploadsDir);
    db.prepare(
      `UPDATE tracks
       SET audio_url = ?, low_data_audio_url = ?, audio_size_bytes = ?, low_data_size_bytes = ?,
           duration_sec = COALESCE(?, duration_sec)
       WHERE id = ?`
    ).run(
      opt.audioUrl,
      opt.lowDataAudioUrl,
      opt.optimizedBytes,
      opt.lowDataBytes,
      opt.durationSec,
      trackId
    );

    if (oldAudio && oldAudio !== opt.audioUrl) safeDeleteUnreferencedUpload(oldAudio);
    if (oldLow && oldLow !== opt.lowDataAudioUrl) safeDeleteUnreferencedUpload(oldLow);

    writeAuditLog(db, req.user!.id, 'admin', 'OPTIMIZE_SINGLE_TRACK_LOW_DATA', 'track', trackId, {
      title: existing.title,
      optimizedBytes: opt.optimizedBytes,
      lowDataBytes: opt.lowDataBytes,
    });

    res.json({ ok: true, trackId, ...opt });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Track optimization failed' });
  }
});

app.patch('/api/admin/tracks/:id', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const trackId = Number(req.params.id);
    if (!Number.isInteger(trackId) || trackId <= 0) {
      res.status(400).json({ error: 'Invalid track ID' });
      return;
    }
    const existing = db
      .prepare(
        `SELECT t.*, a.name as artist_name, a.city as artist_city, a.genre as artist_genre
         FROM tracks t JOIN artists a ON a.id = t.artist_id
         WHERE t.id = ?`
      )
      .get(trackId) as
      | {
          id: number;
          artist_id: number;
          title: string;
          duration_sec: number;
          bpm: number;
          motif: string;
          plays_count: number;
          cover_image_url: string | null;
          audio_url: string | null;
          low_data_audio_url: string | null;
          audio_size_bytes: number | null;
          low_data_size_bytes: number | null;
          album_name: string | null;
          genre: string | null;
          artist_name: string;
          artist_city: string;
          artist_genre: string;
        }
      | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Track not found' });
      return;
    }

    const body = (req.body || {}) as {
      title?: string;
      artistName?: string;
      artistCity?: string;
      albumName?: string | null;
      genre?: string | null;
      durationSec?: number;
      bpm?: number;
      motif?: string;
      coverDataUrl?: string;
      coverImageUrl?: string | null;
      clearCover?: boolean;
      audioDataUrl?: string;
      audioUrl?: string | null;
      lowDataAudioUrl?: string | null;
      audioSizeBytes?: number | null;
      lowDataSizeBytes?: number | null;
      clearAudio?: boolean;
      resetPlays?: boolean;
    };

    const nextTitle = body.title !== undefined ? body.title.trim() : existing.title;
    if (!nextTitle) {
      res.status(400).json({ error: 'Track title cannot be empty' });
      return;
    }

    const nextArtistName = body.artistName !== undefined ? body.artistName.trim() : existing.artist_name;
    if (!nextArtistName) {
      res.status(400).json({ error: 'Artist name cannot be empty' });
      return;
    }

    const nextGenre =
      body.genre !== undefined ? (body.genre?.trim() || 'Zed Afro-Pop') : existing.genre || existing.artist_genre;
    const nextCity = body.artistCity !== undefined ? (body.artistCity.trim() || 'Lusaka') : existing.artist_city;

    let nextArtistId = existing.artist_id;
    if (nextArtistName.toLowerCase() !== existing.artist_name.toLowerCase()) {
      nextArtistId = getOrCreateArtistId(nextArtistName, nextCity, nextGenre);
    } else {
      db.prepare('UPDATE artists SET name = ?, city = ?, genre = ? WHERE id = ?').run(
        nextArtistName,
        nextCity,
        nextGenre,
        existing.artist_id
      );
    }

    const nextAlbumName =
      body.albumName !== undefined ? (body.albumName ? body.albumName.trim() : null) : existing.album_name;
    const nextDuration =
      body.durationSec !== undefined
        ? Math.max(30, Math.min(900, Math.round(Number(body.durationSec) || existing.duration_sec)))
        : existing.duration_sec;
    const nextBpm =
      body.bpm !== undefined
        ? Math.max(60, Math.min(180, Math.round(Number(body.bpm) || existing.bpm)))
        : existing.bpm;
    const nextMotif =
      body.motif && ALLOWED_TRACK_MOTIFS.has(body.motif.trim().toLowerCase())
        ? body.motif.trim().toLowerCase()
        : existing.motif;

    let nextCover = existing.cover_image_url;
    if (body.clearCover) {
      nextCover = null;
    } else if (body.coverDataUrl || body.coverImageUrl) {
      nextCover = resolveMediaUrl(body.coverDataUrl || body.coverImageUrl, 'covers');
    }

    let nextAudio = existing.audio_url;
    let nextLowData = existing.low_data_audio_url;
    let nextAudioBytes = existing.audio_size_bytes;
    let nextLowDataBytes = existing.low_data_size_bytes;
    let resolvedDuration = nextDuration;

    if (body.clearAudio) {
      nextAudio = null;
      nextLowData = null;
      nextAudioBytes = null;
      nextLowDataBytes = null;
    } else if (body.audioDataUrl || body.audioUrl) {
      const candidateAudio = resolveMediaUrl(body.audioDataUrl || body.audioUrl, 'music');
      nextAudio = candidateAudio;
      nextLowData = body.lowDataAudioUrl ? resolveMediaUrl(body.lowDataAudioUrl, 'music') : null;
      nextAudioBytes = body.audioSizeBytes !== undefined && body.audioSizeBytes !== null ? Number(body.audioSizeBytes) : null;
      nextLowDataBytes =
        body.lowDataSizeBytes !== undefined && body.lowDataSizeBytes !== null ? Number(body.lowDataSizeBytes) : null;

      if (nextAudio && nextAudio.startsWith('/uploads/') && !nextLowData) {
        const opt = await optimizeAudioForStreaming(nextAudio, uploadsDir);
        nextAudio = opt.audioUrl;
        nextLowData = opt.lowDataAudioUrl;
        if (opt.durationSec && body.durationSec === undefined) resolvedDuration = opt.durationSec;
        if (opt.optimizedBytes) nextAudioBytes = opt.optimizedBytes;
        if (opt.lowDataBytes) nextLowDataBytes = opt.lowDataBytes;
      }
    }

    const nextPlaysCount = body.resetPlays ? 0 : existing.plays_count;

    db.prepare(
      `UPDATE tracks
       SET artist_id = ?, title = ?, duration_sec = ?, bpm = ?, motif = ?, plays_count = ?,
           cover_image_url = ?, audio_url = ?, low_data_audio_url = ?,
           audio_size_bytes = ?, low_data_size_bytes = ?, album_name = ?, genre = ?
       WHERE id = ?`
    ).run(
      nextArtistId,
      nextTitle,
      resolvedDuration,
      nextBpm,
      nextMotif,
      nextPlaysCount,
      nextCover,
      nextAudio,
      nextLowData,
      nextAudioBytes,
      nextLowDataBytes,
      nextAlbumName,
      nextGenre,
      trackId
    );

    if (existing.cover_image_url && existing.cover_image_url !== nextCover) {
      safeDeleteUnreferencedUpload(existing.cover_image_url);
    }
    if (existing.audio_url && existing.audio_url !== nextAudio) {
      safeDeleteUnreferencedUpload(existing.audio_url);
    }
    if (existing.low_data_audio_url && existing.low_data_audio_url !== nextLowData) {
      safeDeleteUnreferencedUpload(existing.low_data_audio_url);
    }

    const updatedTrack = db
      .prepare(
        `SELECT t.*, a.name as artist_name, a.city as artist_city, a.accent_color
         FROM tracks t JOIN artists a ON a.id = t.artist_id
         WHERE t.id = ?`
      )
      .get(trackId);

    writeAuditLog(db, req.user!.id, 'admin', 'UPDATE_TRACK', 'track', trackId, {
      title: nextTitle,
      artistName: nextArtistName,
      genre: nextGenre,
      replacedAudio: existing.audio_url !== nextAudio,
      replacedCover: existing.cover_image_url !== nextCover,
    });
    checkpointDb(db);

    res.json({ ok: true, track: updatedTrack });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update track' });
  }
});

app.post('/api/admin/tracks/bulk-action', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const { action, trackIds, genre } = (req.body || {}) as {
      action?: 'delete' | 'optimize_low_data' | 'update_genre';
      trackIds?: number[];
      genre?: string;
    };
    const ids = Array.isArray(trackIds)
      ? Array.from(new Set(trackIds.map(Number).filter((n) => Number.isInteger(n) && n > 0)))
      : [];

    if (!action || ids.length === 0) {
      res.status(400).json({ error: 'Select at least one track and a valid bulk action' });
      return;
    }

    if (action === 'delete') {
      const deleted = deleteTracksInDb(ids);
      writeAuditLog(db, req.user!.id, 'admin', 'BULK_DELETE_TRACKS', 'tracks', String(deleted.length), {
        deletedIds: deleted.map((d) => d.id),
      });
      checkpointDb(db);
      res.json({ ok: true, action, count: deleted.length, deleted });
      return;
    }

    if (action === 'update_genre') {
      const cleanGenre = (genre || '').trim();
      if (!cleanGenre) {
        res.status(400).json({ error: 'Genre is required for bulk genre update' });
        return;
      }
      const stmt = db.prepare('UPDATE tracks SET genre = ? WHERE id = ?');
      for (const id of ids) stmt.run(cleanGenre, id);
      writeAuditLog(db, req.user!.id, 'admin', 'BULK_UPDATE_TRACK_GENRE', 'tracks', String(ids.length), {
        genre: cleanGenre,
        trackIds: ids,
      });
      checkpointDb(db);
      res.json({ ok: true, action, count: ids.length });
      return;
    }

    if (action === 'optimize_low_data') {
      const placeholders = ids.map(() => '?').join(',');
      const rows = db
        .prepare(`SELECT id, audio_url, low_data_audio_url FROM tracks WHERE id IN (${placeholders})`)
        .all(...ids) as Array<{ id: number; audio_url: string | null; low_data_audio_url: string | null }>;
      let optimizedCount = 0;
      for (const row of rows) {
        if (!row.audio_url || !row.audio_url.startsWith('/uploads/')) continue;
        const oldLow = row.low_data_audio_url;
        const oldAudio = row.audio_url;
        const opt = await optimizeAudioForStreaming(row.audio_url, uploadsDir);
        db.prepare(
          `UPDATE tracks
           SET audio_url = ?, low_data_audio_url = ?, audio_size_bytes = ?, low_data_size_bytes = ?,
               duration_sec = COALESCE(?, duration_sec)
           WHERE id = ?`
        ).run(opt.audioUrl, opt.lowDataAudioUrl, opt.optimizedBytes, opt.lowDataBytes, opt.durationSec, row.id);
        if (oldAudio && oldAudio !== opt.audioUrl) safeDeleteUnreferencedUpload(oldAudio);
        if (oldLow && oldLow !== opt.lowDataAudioUrl) safeDeleteUnreferencedUpload(oldLow);
        optimizedCount += 1;
      }
      writeAuditLog(db, req.user!.id, 'admin', 'BULK_OPTIMIZE_TRACKS', 'tracks', String(optimizedCount), {
        trackIds: ids,
      });
      checkpointDb(db);
      res.json({ ok: true, action, count: optimizedCount });
      return;
    }

    res.status(400).json({ error: 'Unsupported bulk track action' });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Bulk track action failed' });
  }
});

app.delete('/api/admin/tracks/:id', requireRole('admin'), (req: AuthRequest, res) => {
  try {
    const trackId = Number(req.params.id);
    if (!Number.isInteger(trackId) || trackId <= 0) {
      res.status(400).json({ error: 'Invalid track ID' });
      return;
    }
    const deleted = deleteTracksInDb([trackId]);
    if (deleted.length === 0) {
      res.status(404).json({ error: 'Track not found' });
      return;
    }
    writeAuditLog(db, req.user!.id, 'admin', 'DELETE_TRACK', 'track', trackId, {
      title: deleted[0].title,
    });
    checkpointDb(db);
    res.json({ ok: true, deletedTrackId: trackId, title: deleted[0].title });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to delete track' });
  }
});

app.patch('/api/admin/tracks/:id/cover', requireRole('admin'), (req: AuthRequest, res) => {
  try {
    const trackId = Number(req.params.id);
    const exists = db.prepare('SELECT id, title, cover_image_url FROM tracks WHERE id = ?').get(trackId) as
      | { id: number; title: string; cover_image_url: string | null }
      | undefined;
    if (!exists) {
      res.status(404).json({ error: 'Track not found' });
      return;
    }
    const { coverDataUrl, coverImageUrl } = req.body as { coverDataUrl?: string; coverImageUrl?: string };
    const savedCover = resolveMediaUrl(coverDataUrl || coverImageUrl, 'covers');
    if (!savedCover) {
      res.status(400).json({ error: 'Provide a cover image file or URL' });
      return;
    }
    db.prepare('UPDATE tracks SET cover_image_url = ? WHERE id = ?').run(savedCover, trackId);
    if (exists.cover_image_url && exists.cover_image_url !== savedCover) {
      safeDeleteUnreferencedUpload(exists.cover_image_url);
    }
    writeAuditLog(db, req.user!.id, 'admin', 'UPDATE_TRACK_COVER', 'track', trackId, { coverImageUrl: savedCover });
    checkpointDb(db);
    res.json({ ok: true, trackId, coverImageUrl: savedCover });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update album cover' });
  }
});

app.post('/api/admin/tracks/ai-fill-covers', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const { trackIds } = (req.body || {}) as { trackIds?: number[] };
    const cleanTrackIds = Array.isArray(trackIds)
      ? Array.from(new Set(trackIds.map(Number).filter((n) => Number.isInteger(n) && n > 0)))
      : [];
    const candidates =
      cleanTrackIds.length > 0
        ? (db
            .prepare(
              `SELECT t.id, t.title, t.genre, t.cover_image_url, a.name as artist_name, a.city as artist_city
               FROM tracks t JOIN artists a ON a.id = t.artist_id
               WHERE t.id IN (${cleanTrackIds.map(() => '?').join(',')})`
            )
            .all(...cleanTrackIds) as Array<{
            id: number;
            title: string;
            genre: string | null;
            cover_image_url: string | null;
            artist_name: string;
            artist_city: string;
          }>)
        : (db
            .prepare(
              `SELECT t.id, t.title, t.genre, t.cover_image_url, a.name as artist_name, a.city as artist_city
               FROM tracks t JOIN artists a ON a.id = t.artist_id
               WHERE t.cover_image_url IS NULL OR trim(t.cover_image_url) = ''
               ORDER BY t.id ASC LIMIT 8`
            )
            .all() as Array<{
            id: number;
            title: string;
            genre: string | null;
            cover_image_url: string | null;
            artist_name: string;
            artist_city: string;
          }>);

    if (candidates.length === 0) {
      res.json({ ok: true, updatedCount: 0, message: 'All tracks already have album covers.' });
      return;
    }

    const updated: Array<{
      trackId: number;
      title: string;
      coverImageUrl: string;
      sourceType: 'web_url' | 'ai_generated';
      sources: Array<{ title: string; uri: string }>;
    }> = [];
    let webUrlCount = 0;
    let aiGeneratedCount = 0;

    for (const tr of candidates) {
      const cover = await findOrGenerateAlbumCoverWithGemini({
        trackTitle: tr.title,
        artistName: tr.artist_name,
        genre: tr.genre,
        city: tr.artist_city,
      });
      db.prepare('UPDATE tracks SET cover_image_url = ? WHERE id = ?').run(cover.coverUrl, tr.id);
      if (cover.sourceType === 'web_url') webUrlCount += 1;
      else aiGeneratedCount += 1;
      updated.push({
        trackId: tr.id,
        title: tr.title,
        coverImageUrl: cover.coverUrl,
        sourceType: cover.sourceType,
        sources: cover.sources,
      });
    }

    writeAuditLog(db, req.user!.id, 'admin', 'AI_FILL_TRACK_COVERS', 'tracks', String(updated.length), {
      trackIds: updated.map((u) => u.trackId),
      webUrlCount,
      aiGeneratedCount,
    });
    checkpointDb(db);

    res.json({ ok: true, updatedCount: updated.length, webUrlCount, aiGeneratedCount, updated });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'AI cover lookup failed' });
  }
});

app.post('/api/admin/radio/moderate', requireRole('admin'), (req: AuthRequest, res) => {
  const { type, id, status } = req.body as { type: 'shoutout' | 'playlist' | 'comment'; id: number; status: string };
  if (type === 'shoutout') {
    db.prepare('UPDATE radio_shoutouts SET status = ? WHERE id = ?').run(status, id);
  } else if (type === 'playlist') {
    db.prepare('UPDATE playlists SET radio_status = ? WHERE id = ?').run(status, id);
  } else if (type === 'comment') {
    db.prepare('UPDATE radio_comments SET is_hidden = ? WHERE id = ?').run(status === 'hide' ? 1 : 0, id);
  }
  writeAuditLog(db, req.user!.id, 'admin', `MODERATE_${type.toUpperCase()}`, type, id, { status });
  res.json({ ok: true });
});

app.post('/api/admin/adverts/ai-draft', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const { topic, brandName, claimCode } = req.body as {
      topic?: string;
      brandName?: string;
      claimCode?: string;
    };
    if (!topic || !topic.trim()) {
      res.status(400).json({ error: 'Enter a product, brand, or campaign topic for the AI to research online' });
      return;
    }
    const draft = await generateRadioAdvertWithGemini({
      topic: topic.trim(),
      brandName: brandName?.trim() || undefined,
      claimCode: claimCode?.trim() || undefined,
    });
    res.json({ ok: true, draft });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'AI advert generation failed' });
  }
});

app.post('/api/admin/adverts', requireRole('admin'), (req: AuthRequest, res) => {
  try {
    const { campaignId, brandName, title, body, imageUrl, claimCode, juzzupReward, sourceUrls, aiPrompt } = req.body as {
      campaignId?: number | null;
      brandName?: string;
      title?: string;
      body?: string;
      imageUrl?: string;
      claimCode?: string;
      juzzupReward?: number;
      sourceUrls?: Array<{ title: string; uri: string }>;
      aiPrompt?: string;
    };

    if (!brandName?.trim() || !title?.trim() || !body?.trim() || !imageUrl?.trim()) {
      res.status(400).json({ error: 'Brand name, title, body, and advert image URL are required' });
      return;
    }

    const sanitizedUrl = imageUrl.trim();
    if (!sanitizedUrl.startsWith('/') && !sanitizedUrl.startsWith('https://') && !sanitizedUrl.startsWith('data:image/')) {
      res.status(400).json({ error: 'Advert image must be a generated local path, https URL, or image data URL' });
      return;
    }

    const codeClean = claimCode?.trim()
      ? claimCode.trim().replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 16)
      : null;

    const ins = db.prepare(`
      INSERT INTO radio_adverts (campaign_id, brand_name, title, body, image_url, claim_code, juzzup_reward, source_urls_json, ai_prompt, is_active, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `).run(
      campaignId ? Number(campaignId) : null,
      brandName.trim(),
      title.trim(),
      body.trim(),
      sanitizedUrl,
      codeClean,
      Math.max(1, Number(juzzupReward || 1)),
      JSON.stringify(sourceUrls || []),
      aiPrompt || null,
      req.user!.id
    );

    const advertId = Number(ins.lastInsertRowid);
    writeAuditLog(db, req.user!.id, 'admin', 'CREATE_RADIO_ADVERT', 'radio_advert', advertId, {
      brandName,
      title,
      claimCode: codeClean,
    });

    res.json({ ok: true, advertId });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to publish advert' });
  }
});

app.patch('/api/admin/adverts/:id', requireRole('admin'), (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const { isActive } = req.body as { isActive?: boolean };
  db.prepare('UPDATE radio_adverts SET is_active = ? WHERE id = ?').run(isActive ? 1 : 0, id);
  writeAuditLog(db, req.user!.id, 'admin', 'TOGGLE_RADIO_ADVERT', 'radio_advert', id, { isActive: Boolean(isActive) });
  res.json({ ok: true });
});

app.delete('/api/admin/adverts/:id', requireRole('admin'), (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const existing = db
    .prepare('SELECT id, title, image_url, audio_url FROM radio_adverts WHERE id = ?')
    .get(id) as { id: number; title: string; image_url: string; audio_url: string | null } | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Advert not found' });
    return;
  }
  db.prepare('DELETE FROM radio_adverts WHERE id = ?').run(id);
  safeDeleteUnreferencedUpload(existing.image_url);
  safeDeleteUnreferencedUpload(existing.audio_url);
  writeAuditLog(db, req.user!.id, 'admin', 'DELETE_RADIO_ADVERT', 'radio_advert', id, { title: existing.title });
  res.json({ ok: true });
});

app.post('/api/admin/radio/channels/ai-cover-preview', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const { channelName, category, description, topicTitle } = req.body as {
      channelName?: string;
      category?: string;
      description?: string;
      topicTitle?: string;
    };
    if (!channelName?.trim() || !category?.trim()) {
      res.status(400).json({ error: 'Channel name and category are required to generate themed cover art' });
      return;
    }
    const coverImageUrl = await generateChannelThemeCoverWithGemini({
      channelName: channelName.trim(),
      category: category.trim(),
      description: description?.trim() || `${category.trim()} podcast broadcast in Zambia`,
      topicTitle: topicTitle?.trim() || undefined,
    });
    res.json({ ok: true, coverImageUrl });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'AI cover generation failed' });
  }
});

app.post('/api/admin/radio/channels/:id/generate-cover', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const channelId = Number(req.params.id);
    const ch = db.prepare('SELECT id, name, category, description FROM radio_channels WHERE id = ?').get(channelId) as
      | { id: number; name: string; category: string; description: string }
      | undefined;
    if (!ch) {
      res.status(404).json({ error: 'Radio channel not found' });
      return;
    }
    const { topicTitle } = (req.body || {}) as { topicTitle?: string };
    const coverImageUrl = await generateChannelThemeCoverWithGemini({
      channelName: ch.name,
      category: ch.category,
      description: ch.description,
      topicTitle: topicTitle?.trim() || undefined,
    });
    db.prepare('UPDATE radio_channels SET cover_image_url = ? WHERE id = ?').run(coverImageUrl, channelId);
    writeAuditLog(db, req.user!.id, 'admin', 'GENERATE_CHANNEL_COVER', 'radio_channel', channelId, { coverImageUrl });
    res.json({ ok: true, coverImageUrl });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Channel cover generation failed' });
  }
});

app.post('/api/admin/radio/channels', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const {
      name,
      slug,
      category,
      description,
      interactionMode,
      dualHost,
      hostOneName,
      hostOneVoice,
      hostTwoName,
      hostTwoVoice,
      topicPrompt,
      accentColor,
      coverImageUrl,
      generateThemeCover,
      musicIntervalSec,
      sortOrder,
      sponsorName,
      languageFocus,
      activeListeners,
    } = req.body as {
      name?: string;
      slug?: string;
      category?: string;
      description?: string;
      format?: 'music_mix' | 'podcast_talk';
      interactionMode?: 'ai_dual' | 'ai_live_interview';
      dualHost?: boolean;
      hostOneName?: string;
      hostOneVoice?: string;
      hostTwoName?: string;
      hostTwoVoice?: string;
      topicPrompt?: string;
      accentColor?: string;
      coverImageUrl?: string;
      generateThemeCover?: boolean;
      musicIntervalSec?: number;
      sortOrder?: number;
      sponsorName?: string | null;
      languageFocus?: string;
      activeListeners?: number;
    };

    if (!name?.trim() || !category?.trim() || !description?.trim()) {
      res.status(400).json({ error: 'Channel name, category, and description are required' });
      return;
    }

    const baseSlug = (slug || name)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    const cleanSlug = baseSlug || `channel-${Date.now().toString(36)}`;
    // Zoin Live Music Mix is the only music-mix station; every other radio channel is podcast-only.
    const fmt = cleanSlug === 'zoin-music' ? 'music_mix' : 'podcast_talk';
    const cleanInteractionMode = interactionMode === 'ai_live_interview' ? 'ai_live_interview' : 'ai_dual';
    const isDual = cleanInteractionMode === 'ai_live_interview' ? false : dualHost !== undefined ? Boolean(dualHost) : true;

    let savedCover = coverImageUrl?.trim() ? resolveMediaUrl(coverImageUrl.trim(), 'covers') : null;
    if (!savedCover && generateThemeCover) {
      savedCover = await generateChannelThemeCoverWithGemini({
        channelName: name.trim(),
        category: category.trim(),
        description: description.trim(),
        topicTitle: topicPrompt?.trim(),
      });
    }
    if (!savedCover) {
      const cat = category.toLowerCase();
      if (cat.includes('agri') || cat.includes('farm')) savedCover = '/src/assets/images/channel_agribusiness_harvest_1796551097337.jpg';
      else if (cat.includes('tech') || cat.includes('startup') || cat.includes('ai')) savedCover = '/src/assets/images/channel_tech_startups_1796551098623.jpg';
      else if (cat.includes('fin') || cat.includes('market') || cat.includes('watch')) savedCover = '/src/assets/images/channel_finance_markets_1796551098895.jpg';
      else if (cat.includes('green') || cat.includes('solar') || cat.includes('energy')) savedCover = '/src/assets/images/channel_green_economy_1796551098156.jpg';
      else if (cat.includes('well') || cat.includes('health')) savedCover = '/src/assets/images/channel_wellness_hustle_1796551100047.jpg';
      else savedCover = '/src/assets/images/channel_grow_zambia_1796551099717.jpg';
    }

    const maxOrderRow = db.prepare('SELECT COALESCE(MAX(sort_order), 0) as m FROM radio_channels').get() as { m: number };
    const finalOrder = sortOrder !== undefined ? Number(sortOrder) : maxOrderRow.m + 1;

    const ins = db
      .prepare(`
        INSERT INTO radio_channels (
          slug, name, category, description, format, interaction_mode, dual_host,
          host_one_name, host_one_voice, host_two_name, host_two_voice,
          topic_prompt, accent_color, cover_image_url, sponsor_name, language_focus, active_listeners,
          music_interval_sec, is_active, sort_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
      `)
      .run(
        cleanSlug,
        name.trim(),
        category.trim(),
        description.trim(),
        fmt,
        cleanInteractionMode,
        isDual ? 1 : 0,
        hostOneName?.trim() || 'Musonda Tembo',
        hostOneVoice?.trim() || 'Fenrir',
        isDual ? hostTwoName?.trim() || 'Chipo Bwalya' : null,
        isDual ? hostTwoVoice?.trim() || 'Kore' : null,
        topicPrompt?.trim() || description.trim(),
        accentColor?.trim() || '#FB923C',
        savedCover,
        sponsorName?.trim() || null,
        languageFocus?.trim() || 'English',
        Math.max(1, Number(activeListeners || 24)),
        Math.max(45, Math.min(1800, Number(musicIntervalSec || 210))),
        finalOrder
      );

    const channelId = Number(ins.lastInsertRowid);
    // Seed initial hourly topic from topicPrompt so every newly created podcast channel immediately has a scheduled hour topic
    if (fmt === 'podcast_talk') {
      db.prepare(
        `INSERT INTO radio_channel_topics (channel_id, title, topic_brief, hour_slot, interaction_mode, cover_image_url, sort_order, is_active, created_by)
         VALUES (?, ?, ?, NULL, ?, ?, 1, 1, ?)`
      ).run(
        channelId,
        `${name.trim()} — Hour 1 Spotlight`,
        topicPrompt?.trim() || description.trim(),
        cleanInteractionMode,
        savedCover,
        req.user!.id
      );
    }

    writeAuditLog(db, req.user!.id, 'admin', 'CREATE_RADIO_CHANNEL', 'radio_channel', channelId, {
      name: name.trim(),
      slug: cleanSlug,
      format: fmt,
      interactionMode: cleanInteractionMode,
      dualHost: isDual,
    });
    res.json({ ok: true, channelId, coverImageUrl: savedCover });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create radio channel' });
  }
});

app.patch('/api/admin/radio/channels/:id', requireRole('admin'), (req: AuthRequest, res) => {
  try {
    const channelId = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM radio_channels WHERE id = ?').get(channelId) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Radio channel not found' });
      return;
    }

    const body = req.body as {
      name?: string;
      category?: string;
      description?: string;
      format?: 'music_mix' | 'podcast_talk';
      interactionMode?: 'ai_dual' | 'ai_live_interview';
      dualHost?: boolean;
      hostOneName?: string;
      hostOneVoice?: string;
      hostTwoName?: string | null;
      hostTwoVoice?: string | null;
      topicPrompt?: string;
      accentColor?: string;
      coverImageUrl?: string | null;
      musicIntervalSec?: number;
      isActive?: boolean;
      sortOrder?: number;
      sponsorName?: string | null;
      languageFocus?: string;
      activeListeners?: number;
    };

    const nextFormat = String(existing.slug) === 'zoin-music' ? 'music_mix' : 'podcast_talk';
    const nextInteractionMode =
      body.interactionMode === 'ai_live_interview' || body.interactionMode === 'ai_dual'
        ? body.interactionMode
        : String(existing.interaction_mode || 'ai_dual');
    const nextDual =
      nextInteractionMode === 'ai_live_interview'
        ? 0
        : body.dualHost !== undefined
        ? body.dualHost
          ? 1
          : 0
        : Number(existing.dual_host);
    const nextCover =
      body.coverImageUrl !== undefined
        ? body.coverImageUrl
          ? resolveMediaUrl(body.coverImageUrl, 'covers')
          : null
        : (existing.cover_image_url as string | null);

    db.prepare(`
      UPDATE radio_channels
      SET name = ?, category = ?, description = ?, format = ?, interaction_mode = ?, dual_host = ?,
          host_one_name = ?, host_one_voice = ?, host_two_name = ?, host_two_voice = ?,
          topic_prompt = ?, accent_color = ?, cover_image_url = ?, sponsor_name = ?, language_focus = ?, active_listeners = ?,
          music_interval_sec = ?, is_active = ?, sort_order = ?
      WHERE id = ?
    `).run(
      body.name !== undefined ? body.name.trim() : String(existing.name),
      body.category !== undefined ? body.category.trim() : String(existing.category),
      body.description !== undefined ? body.description.trim() : String(existing.description),
      nextFormat,
      nextInteractionMode,
      nextDual,
      body.hostOneName !== undefined ? body.hostOneName.trim() : String(existing.host_one_name),
      body.hostOneVoice !== undefined ? body.hostOneVoice.trim() : String(existing.host_one_voice),
      body.hostTwoName !== undefined ? (body.hostTwoName ? body.hostTwoName.trim() : null) : (existing.host_two_name as string | null),
      body.hostTwoVoice !== undefined ? (body.hostTwoVoice ? body.hostTwoVoice.trim() : null) : (existing.host_two_voice as string | null),
      body.topicPrompt !== undefined ? body.topicPrompt.trim() : String(existing.topic_prompt),
      body.accentColor !== undefined ? body.accentColor.trim() : String(existing.accent_color),
      nextCover,
      body.sponsorName !== undefined ? (body.sponsorName ? body.sponsorName.trim() : null) : (existing.sponsor_name as string | null),
      body.languageFocus !== undefined ? body.languageFocus.trim() : String(existing.language_focus || 'English'),
      body.activeListeners !== undefined ? Math.max(1, Number(body.activeListeners)) : Number(existing.active_listeners || 18),
      body.musicIntervalSec !== undefined
        ? Math.max(45, Math.min(1800, Number(body.musicIntervalSec)))
        : Number(existing.music_interval_sec),
      body.isActive !== undefined ? (body.isActive ? 1 : 0) : Number(existing.is_active),
      body.sortOrder !== undefined ? Number(body.sortOrder) : Number(existing.sort_order),
      channelId
    );

    if (
      body.topicPrompt !== undefined ||
      body.interactionMode !== undefined ||
      body.hostOneName !== undefined ||
      body.hostOneVoice !== undefined ||
      body.hostTwoName !== undefined ||
      body.hostTwoVoice !== undefined ||
      body.dualHost !== undefined ||
      body.languageFocus !== undefined
    ) {
      const hourSlot = new Date().toISOString().slice(0, 13) + ':00';
      db.prepare('DELETE FROM radio_channel_episodes WHERE channel_id = ? AND (hour_slot = ? OR hour_slot LIKE ?)').run(
        channelId,
        hourSlot,
        `${hourSlot}#%`
      );
    }

    writeAuditLog(db, req.user!.id, 'admin', 'UPDATE_RADIO_CHANNEL', 'radio_channel', channelId, body);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update channel' });
  }
});

app.delete('/api/admin/radio/channels/:id', requireRole('admin'), (req: AuthRequest, res) => {
  try {
    const channelId = Number(req.params.id);
    const totalActive = (db.prepare('SELECT COUNT(*) as c FROM radio_channels WHERE is_active = 1').get() as { c: number }).c;
    const target = db.prepare('SELECT is_active, name FROM radio_channels WHERE id = ?').get(channelId) as
      | { is_active: number; name: string }
      | undefined;
    if (!target) {
      res.status(404).json({ error: 'Channel not found' });
      return;
    }
    if (target.is_active === 1 && totalActive <= 1) {
      res.status(400).json({ error: 'Keep at least one active radio channel live' });
      return;
    }
    db.prepare('DELETE FROM radio_channels WHERE id = ?').run(channelId);
    writeAuditLog(db, req.user!.id, 'admin', 'DELETE_RADIO_CHANNEL', 'radio_channel', channelId, { name: target.name });
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to delete channel' });
  }
});

app.post('/api/admin/radio/channels/:id/topics', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const channelId = Number(req.params.id);
    const ch = db.prepare('SELECT id, name, category, description, cover_image_url FROM radio_channels WHERE id = ?').get(channelId) as
      | { id: number; name: string; category: string; description: string; cover_image_url: string | null }
      | undefined;
    if (!ch) {
      res.status(404).json({ error: 'Channel not found' });
      return;
    }

    const { title, topicBrief, scriptGuidance, hourSlot, interactionMode, coverImageUrl, generateThemeCover, sortOrder } = req.body as {
      title?: string;
      topicBrief?: string;
      scriptGuidance?: string | null;
      hourSlot?: string | null;
      interactionMode?: 'ai_dual' | 'ai_live_interview' | null;
      coverImageUrl?: string | null;
      generateThemeCover?: boolean;
      sortOrder?: number;
    };

    if (!title?.trim() || !topicBrief?.trim()) {
      res.status(400).json({ error: 'Topic title and discussion brief are required' });
      return;
    }

    let savedCover = coverImageUrl?.trim() ? resolveMediaUrl(coverImageUrl.trim(), 'covers') : null;
    if (!savedCover && generateThemeCover) {
      savedCover = await generateChannelThemeCoverWithGemini({
        channelName: ch.name,
        category: ch.category,
        description: ch.description,
        topicTitle: title.trim(),
      });
    }

    const maxOrder = (
      db.prepare('SELECT COALESCE(MAX(sort_order), 0) as m FROM radio_channel_topics WHERE channel_id = ?').get(channelId) as {
        m: number;
      }
    ).m;

    const cleanMode =
      interactionMode === 'ai_dual' || interactionMode === 'ai_live_interview' ? interactionMode : null;
    const cleanSlot = hourSlot?.trim() || null;
    const cleanScript = scriptGuidance?.trim() || null;

    const ins = db
      .prepare(
        `INSERT INTO radio_channel_topics (
           channel_id, title, topic_brief, script_guidance, hour_slot, interaction_mode, cover_image_url, sort_order, is_active, created_by
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
      )
      .run(
        channelId,
        title.trim(),
        topicBrief.trim(),
        cleanScript,
        cleanSlot,
        cleanMode,
        savedCover || ch.cover_image_url,
        sortOrder !== undefined ? Number(sortOrder) : maxOrder + 1,
        req.user!.id
      );

    const currentHourSlot = new Date().toISOString().slice(0, 13) + ':00';
    db.prepare('DELETE FROM radio_channel_episodes WHERE channel_id = ? AND (hour_slot = ? OR hour_slot LIKE ?)').run(
      channelId,
      currentHourSlot,
      `${currentHourSlot}#%`
    );

    const topicId = Number(ins.lastInsertRowid);
    writeAuditLog(db, req.user!.id, 'admin', 'CREATE_CHANNEL_TOPIC', 'radio_channel_topic', topicId, {
      channelId,
      title: title.trim(),
      hourSlot: cleanSlot,
      interactionMode: cleanMode,
      hasCustomScript: Boolean(cleanScript),
    });
    checkpointDb(db);
    res.json({ ok: true, topicId, coverImageUrl: savedCover || ch.cover_image_url });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create topic' });
  }
});

app.patch('/api/admin/radio/topics/:topicId', requireRole('admin'), (req: AuthRequest, res) => {
  try {
    const topicId = Number(req.params.topicId);
    const existing = db.prepare('SELECT * FROM radio_channel_topics WHERE id = ?').get(topicId) as
      | {
          id: number;
          channel_id: number;
          title: string;
          topic_brief: string;
          script_guidance: string | null;
          hour_slot: string | null;
          interaction_mode: string | null;
          cover_image_url: string | null;
          sort_order: number;
          is_active: number;
        }
      | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Topic not found' });
      return;
    }

    const body = req.body as {
      title?: string;
      topicBrief?: string;
      scriptGuidance?: string | null;
      hourSlot?: string | null;
      interactionMode?: 'ai_dual' | 'ai_live_interview' | null;
      coverImageUrl?: string | null;
      sortOrder?: number;
      isActive?: boolean;
    };

    const nextMode =
      body.interactionMode === undefined
        ? existing.interaction_mode
        : body.interactionMode === 'ai_dual' || body.interactionMode === 'ai_live_interview'
        ? body.interactionMode
        : null;

    const nextCover =
      body.coverImageUrl !== undefined
        ? body.coverImageUrl
          ? resolveMediaUrl(body.coverImageUrl, 'covers')
          : null
        : existing.cover_image_url;

    const nextScript =
      body.scriptGuidance !== undefined ? (body.scriptGuidance?.trim() || null) : existing.script_guidance;

    db.prepare(
      `UPDATE radio_channel_topics
       SET title = ?, topic_brief = ?, script_guidance = ?, hour_slot = ?, interaction_mode = ?, cover_image_url = ?, sort_order = ?, is_active = ?
       WHERE id = ?`
    ).run(
      body.title !== undefined ? body.title.trim() : existing.title,
      body.topicBrief !== undefined ? body.topicBrief.trim() : existing.topic_brief,
      nextScript,
      body.hourSlot !== undefined ? (body.hourSlot?.trim() || null) : existing.hour_slot,
      nextMode,
      nextCover,
      body.sortOrder !== undefined ? Number(body.sortOrder) : existing.sort_order,
      body.isActive !== undefined ? (body.isActive ? 1 : 0) : existing.is_active,
      topicId
    );

    const currentHourSlot = new Date().toISOString().slice(0, 13) + ':00';
    db.prepare('DELETE FROM radio_channel_episodes WHERE channel_id = ? AND (hour_slot = ? OR hour_slot LIKE ?)').run(
      existing.channel_id,
      currentHourSlot,
      `${currentHourSlot}#%`
    );

    writeAuditLog(db, req.user!.id, 'admin', 'UPDATE_CHANNEL_TOPIC', 'radio_channel_topic', topicId, body);
    checkpointDb(db);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update topic' });
  }
});

app.delete('/api/admin/radio/topics/:topicId', requireRole('admin'), (req: AuthRequest, res) => {
  try {
    const topicId = Number(req.params.topicId);
    const existing = db
      .prepare('SELECT id, channel_id, title FROM radio_channel_topics WHERE id = ?')
      .get(topicId) as { id: number; channel_id: number; title: string } | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Topic not found' });
      return;
    }
    db.prepare('DELETE FROM radio_channel_topics WHERE id = ?').run(topicId);
    const currentHourSlot = new Date().toISOString().slice(0, 13) + ':00';
    db.prepare('DELETE FROM radio_channel_episodes WHERE channel_id = ? AND (hour_slot = ? OR hour_slot LIKE ?)').run(
      existing.channel_id,
      currentHourSlot,
      `${currentHourSlot}#%`
    );
    writeAuditLog(db, req.user!.id, 'admin', 'DELETE_CHANNEL_TOPIC', 'radio_channel_topic', topicId, {
      channelId: existing.channel_id,
      title: existing.title,
    });
    checkpointDb(db);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to delete topic' });
  }
});

app.post('/api/admin/radio/channels/:id/generate-episode', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const channelId = Number(req.params.id);
    const topicId = req.body?.topicId ? Number(req.body.topicId) : undefined;
    const ep = await getOrGenerateChannelEpisode(channelId, true, topicId, 0);
    writeAuditLog(db, req.user!.id, 'admin', 'GENERATE_CHANNEL_PODCAST', 'radio_channel', channelId, {
      episodeId: ep.id,
      topicId: ep.topicId,
      title: ep.title,
      interactionMode: ep.interactionMode,
      dualHost: ep.dualHost,
    });
    res.json({
      ok: true,
      episode: {
        id: ep.id,
        topicId: ep.topicId,
        title: ep.title,
        summary: ep.summary,
        interactionMode: ep.interactionMode,
        durationSec: ep.durationSec,
      },
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Podcast episode generation failed' });
  }
});

// ==================== ADMIN BROADCAST CONTROL CENTER & STUDIO SUITE ====================

app.post('/api/admin/broadcast/inject-topic', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const { channelId, title, url, briefText, languageFocus, interactionMode, adminCustomScript } = req.body as {
      channelId?: number;
      title?: string;
      url?: string;
      briefText?: string;
      languageFocus?: string;
      interactionMode?: 'ai_dual' | 'ai_live_interview' | null;
      adminCustomScript?: string;
    };

    const chId = Number(channelId);
    const ch = db
      .prepare('SELECT id, name, category, description, cover_image_url, language_focus FROM radio_channels WHERE id = ?')
      .get(chId) as
      | { id: number; name: string; category: string; description: string; cover_image_url: string | null; language_focus: string | null }
      | undefined;

    if (!ch) {
      res.status(404).json({ error: 'Target channel not found' });
      return;
    }

    let extractedBrief = (briefText || '').trim();
    let derivedTitle = (title || '').trim();
    let sourceUrlUsed: string | null = null;
    const cleanCustomScript = (adminCustomScript || '').trim();

    if (url && url.trim()) {
      const fetched = await fetchSafeUrlBriefText(url.trim());
      sourceUrlUsed = fetched.sourceUrl;
      if (!derivedTitle) derivedTitle = fetched.extractedTitle.slice(0, 110);
      extractedBrief = [extractedBrief, `Source (${fetched.sourceUrl}): ${fetched.extractedText}`].filter(Boolean).join('\n\n');
    }

    if (!extractedBrief && !cleanCustomScript) {
      res.status(400).json({ error: 'Provide a topic brief, a public HTTPS article URL, or custom admin script guidance' });
      return;
    }

    if (!derivedTitle) {
      derivedTitle = `${ch.name} Special Brief`;
    }

    if (languageFocus && languageFocus.trim()) {
      db.prepare('UPDATE radio_channels SET language_focus = ? WHERE id = ?').run(languageFocus.trim(), chId);
    }

    const currentHourSlot = new Date().toISOString().slice(0, 13) + ':00';
    const cleanMode =
      interactionMode === 'ai_dual' || interactionMode === 'ai_live_interview' ? interactionMode : null;
    const minOrderRow = db
      .prepare('SELECT COALESCE(MIN(sort_order), 1) as m FROM radio_channel_topics WHERE channel_id = ?')
      .get(chId) as { m: number };

    const combinedBrief = [
      extractedBrief,
      cleanCustomScript ? `=== MANDATORY ADMIN SCRIPT & GUIDANCE ===\n${cleanCustomScript}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    const ins = db
      .prepare(
        `INSERT INTO radio_channel_topics (
           channel_id, title, topic_brief, hour_slot, interaction_mode, cover_image_url, sort_order, is_active, created_by
         ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`
      )
      .run(
        chId,
        derivedTitle,
        combinedBrief.slice(0, 4500),
        currentHourSlot,
        cleanMode,
        ch.cover_image_url,
        minOrderRow.m - 1,
        req.user!.id
      );

    const topicId = Number(ins.lastInsertRowid);
    db.prepare('DELETE FROM radio_channel_episodes WHERE channel_id = ? AND (hour_slot = ? OR hour_slot LIKE ?)').run(
      chId,
      currentHourSlot,
      `${currentHourSlot}#%`
    );

    const ep = await getOrGenerateChannelEpisode(chId, true, topicId, 0);
    writeAuditLog(db, req.user!.id, 'admin', 'BROADCAST_INJECT_TOPIC', 'radio_channel', chId, {
      topicId,
      title: derivedTitle,
      sourceUrl: sourceUrlUsed,
      languageFocus: languageFocus || ch.language_focus,
      hasAdminScript: Boolean(cleanCustomScript),
    });

    res.json({
      ok: true,
      topicId,
      sourceUrl: sourceUrlUsed,
      episode: {
        id: ep.id,
        title: ep.title,
        summary: ep.summary,
        durationSec: ep.durationSec,
      },
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Topic injection failed' });
  }
});

app.get('/api/admin/studio/episode/:episodeId', requireRole('admin'), (req, res) => {
  const episodeId = Number(req.params.episodeId);
  const ep = db
    .prepare(
      `SELECT e.*, c.name as channel_name, c.slug as channel_slug, c.category as channel_category,
              c.host_one_name, c.host_one_voice, c.host_two_name, c.host_two_voice,
              c.dual_host, c.language_focus, c.accent_color, c.cover_image_url
       FROM radio_channel_episodes e
       JOIN radio_channels c ON c.id = e.channel_id
       WHERE e.id = ?`
    )
    .get(episodeId) as Record<string, unknown> | undefined;

  if (!ep) {
    res.status(404).json({ error: 'Studio episode not found' });
    return;
  }

  res.json({
    ok: true,
    episode: {
      id: Number(ep.id),
      channelId: Number(ep.channel_id),
      channelName: String(ep.channel_name),
      channelSlug: String(ep.channel_slug),
      coverImageUrl: ep.cover_image_url ? String(ep.cover_image_url) : null,
      accentColor: String(ep.accent_color || '#F97316'),
      hostOneName: String(ep.host_one_name || 'AI Host 1'),
      hostOneVoice: String(ep.host_one_voice || 'Fenrir'),
      hostTwoName: ep.host_two_name ? String(ep.host_two_name) : null,
      hostTwoVoice: ep.host_two_voice ? String(ep.host_two_voice) : null,
      dualHost: Number(ep.dual_host) === 1,
      languageFocus: String(ep.language_focus || 'English'),
      title: String(ep.title),
      summary: String(ep.summary),
      durationSec: Number(ep.duration_sec || 180),
      scriptText: String(ep.script_text || ''),
      part2ScriptText: String(ep.part2_script_text || ''),
      commercialScriptText: String(ep.commercial_script_text || ''),
      audioBase64: ep.audio_base64 ? String(ep.audio_base64) : null,
      part2AudioBase64: ep.part2_audio_base64 ? String(ep.part2_audio_base64) : null,
      commercialAudioBase64: ep.commercial_audio_base64 ? String(ep.commercial_audio_base64) : null,
    },
  });
});

app.post('/api/admin/studio/resynthesize-segment', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const { episodeId, segment, scriptText, toneMood, applyPhoneticDictionary } = req.body as {
      episodeId?: number;
      segment?: 'part1' | 'commercial' | 'part2';
      scriptText?: string;
      toneMood?: string;
      applyPhoneticDictionary?: boolean;
    };

    const epId = Number(episodeId);
    const seg = segment === 'commercial' || segment === 'part2' ? segment : 'part1';
    const row = db
      .prepare(
        `SELECT e.id, e.dual_host, c.host_one_name, c.host_one_voice, c.host_two_name, c.host_two_voice
         FROM radio_channel_episodes e
         JOIN radio_channels c ON c.id = e.channel_id
         WHERE e.id = ?`
      )
      .get(epId) as
      | {
          id: number;
          dual_host: number;
          host_one_name: string;
          host_one_voice: string;
          host_two_name: string | null;
          host_two_voice: string | null;
        }
      | undefined;

    if (!row) {
      res.status(404).json({ error: 'Episode not found' });
      return;
    }
    if (!scriptText || !scriptText.trim()) {
      res.status(400).json({ error: 'Script text is required' });
      return;
    }

    const synth = await resynthesizeScriptSegmentWithGemini({
      scriptText: scriptText.trim(),
      dualHost: seg !== 'commercial' && row.dual_host === 1,
      hostOneName: row.host_one_name,
      hostOneVoice: row.host_one_voice,
      hostTwoName: row.host_two_name,
      hostTwoVoice: row.host_two_voice,
      toneMood,
      applyPhoneticDictionary: applyPhoneticDictionary !== false,
    });

    if (seg === 'part1') {
      db.prepare('UPDATE radio_channel_episodes SET script_text = ?, audio_base64 = ? WHERE id = ?').run(
        scriptText.trim(),
        synth.audioBase64,
        epId
      );
    } else if (seg === 'part2') {
      db.prepare('UPDATE radio_channel_episodes SET part2_script_text = ?, part2_audio_base64 = ? WHERE id = ?').run(
        scriptText.trim(),
        synth.audioBase64,
        epId
      );
    } else {
      db.prepare('UPDATE radio_channel_episodes SET commercial_script_text = ?, commercial_audio_base64 = ? WHERE id = ?').run(
        scriptText.trim(),
        synth.audioBase64,
        epId
      );
    }

    writeAuditLog(db, req.user!.id, 'admin', 'STUDIO_RESYNTH_SEGMENT', 'radio_channel_episode', epId, {
      segment: seg,
      length: scriptText.trim().length,
    });

    res.json({
      ok: true,
      segment: seg,
      scriptText: scriptText.trim(),
      audioBase64: synth.audioBase64,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Segment voice regeneration failed' });
  }
});

app.post('/api/admin/studio/trim-audio', requireRole('admin'), (req: AuthRequest, res) => {
  try {
    const { episodeId, segment, startSec, endSec, bedPreset, bedLevel, autoDuck, addSweeper } = req.body as {
      episodeId?: number;
      segment?: 'part1' | 'commercial' | 'part2';
      startSec?: number;
      endSec?: number;
      bedPreset?: 'none' | 'afropop' | 'corporate' | 'acoustic';
      bedLevel?: number;
      autoDuck?: boolean;
      addSweeper?: boolean;
    };

    const epId = Number(episodeId);
    const seg = segment === 'commercial' || segment === 'part2' ? segment : 'part1';
    const colAudio =
      seg === 'commercial' ? 'commercial_audio_base64' : seg === 'part2' ? 'part2_audio_base64' : 'audio_base64';
    const row = db
      .prepare(`SELECT ${colAudio} as audio_data FROM radio_channel_episodes WHERE id = ?`)
      .get(epId) as { audio_data: string | null } | undefined;

    if (!row || !row.audio_data) {
      res.status(404).json({ error: 'No WAV audio available for this segment yet' });
      return;
    }

    const trimmed = trimWavAudioBase64(row.audio_data, Number(startSec || 0), endSec !== undefined ? Number(endSec) : null);
    let finalBase64 = trimmed.audioBase64;
    let finalDuration = trimmed.durationSec;

    if ((bedPreset && bedPreset !== 'none') || addSweeper) {
      const mixed = mixVoiceWithMusicBedWav(finalBase64, {
        bedPreset: bedPreset || 'none',
        bedLevel: bedLevel !== undefined ? Number(bedLevel) : 0.16,
        autoDuck: autoDuck !== false,
        addSweeper: Boolean(addSweeper),
      });
      finalBase64 = mixed.audioBase64;
      finalDuration = mixed.durationSec;
    }

    db.prepare(`UPDATE radio_channel_episodes SET ${colAudio} = ? WHERE id = ?`).run(finalBase64, epId);
    writeAuditLog(db, req.user!.id, 'admin', 'STUDIO_TRIM_MIX_AUDIO', 'radio_channel_episode', epId, {
      segment: seg,
      startSec: Number(startSec || 0),
      endSec,
      bedPreset: bedPreset || 'none',
      addSweeper: Boolean(addSweeper),
      finalDuration,
    });

    res.json({
      ok: true,
      segment: seg,
      audioBase64: finalBase64,
      durationSec: finalDuration,
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'WAV trim/mix failed' });
  }
});

app.post('/api/admin/studio/create-ad-spot', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const {
      brandName,
      title,
      scriptPrompt,
      durationSec,
      voiceStyle,
      voiceName,
      bedPreset,
      autoDuck,
      addSweeper,
      claimCode,
      juzzupReward,
      ctaType,
      ctaValue,
      daypartTier,
      campaignId,
      imageUrl,
    } = req.body as {
      brandName?: string;
      title?: string;
      scriptPrompt?: string;
      durationSec?: 15 | 30 | 60;
      voiceStyle?: 'energetic' | 'corporate' | 'conversational';
      voiceName?: string;
      bedPreset?: 'none' | 'afropop' | 'corporate' | 'acoustic';
      autoDuck?: boolean;
      addSweeper?: boolean;
      claimCode?: string | null;
      juzzupReward?: number;
      ctaType?: 'USSD' | 'WHATSAPP' | 'MOMO_PAY' | 'CODE';
      ctaValue?: string;
      daypartTier?: string;
      campaignId?: number | null;
      imageUrl?: string;
    };

    if (!brandName?.trim() || !title?.trim()) {
      res.status(400).json({ error: 'Brand name and spot title are required' });
      return;
    }

    const dur = durationSec === 15 || durationSec === 60 ? durationSec : 30;
    const style = voiceStyle === 'corporate' || voiceStyle === 'conversational' ? voiceStyle : 'energetic';
    const bed = bedPreset === 'none' || bedPreset === 'corporate' || bedPreset === 'acoustic' ? bedPreset : 'afropop';
    const cleanCode = claimCode?.trim() ? claimCode.trim().replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 16) : null;

    const spot = await generateAiAdSpotWithGemini({
      brandName: brandName.trim(),
      title: title.trim(),
      scriptPrompt,
      durationSec: dur,
      voiceStyle: style,
      voiceName,
      bedPreset: bed,
      autoDuck: autoDuck !== false,
      addSweeper: Boolean(addSweeper),
      claimCode: cleanCode,
      ctaText: ctaValue?.trim() || null,
    });

    const sanitizedImg =
      imageUrl?.trim() && (imageUrl.startsWith('/') || imageUrl.startsWith('https://'))
        ? imageUrl.trim()
        : '/src/assets/images/channel_finance_markets_1796551098895.jpg';

    const ins = db
      .prepare(
        `INSERT INTO radio_adverts (
           campaign_id, brand_name, title, body, image_url, audio_url, duration_sec,
           voice_style, cta_type, cta_value, daypart_tier, claim_code, juzzup_reward,
           source_urls_json, ai_prompt, is_active, created_by
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, 1, ?)`
      )
      .run(
        campaignId ? Number(campaignId) : null,
        brandName.trim(),
        title.trim(),
        spot.adScript,
        sanitizedImg,
        spot.audioUrl,
        spot.durationSec,
        style,
        ctaType || 'USSD',
        ctaValue?.trim() || cleanCode || '*115#',
        daypartTier || 'morning_peak',
        cleanCode,
        Math.max(1, Number(juzzupReward || 2)),
        scriptPrompt?.trim() || title.trim(),
        req.user!.id
      );

    const advertId = Number(ins.lastInsertRowid);
    writeAuditLog(db, req.user!.id, 'admin', 'STUDIO_CREATE_AD_SPOT', 'radio_advert', advertId, {
      brandName: brandName.trim(),
      durationSec: spot.durationSec,
      audioUrl: spot.audioUrl,
      ctaType: ctaType || 'USSD',
    });

    res.json({
      ok: true,
      advertId,
      audioUrl: spot.audioUrl,
      adScript: spot.adScript,
      durationSec: spot.durationSec,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create AI ad spot' });
  }
});

app.post('/api/admin/guest-bookings', requireRole('admin'), (req: AuthRequest, res) => {
  try {
    const { channelId, guestName, guestRole, topicTitle, scheduledWindow, notes } = req.body as {
      channelId?: number;
      guestName?: string;
      guestRole?: string;
      topicTitle?: string;
      scheduledWindow?: string;
      notes?: string;
    };
    if (!channelId || !guestName?.trim() || !topicTitle?.trim()) {
      res.status(400).json({ error: 'Channel, guest name, and topic title are required' });
      return;
    }
    const ch = db.prepare('SELECT id, slug FROM radio_channels WHERE id = ?').get(Number(channelId)) as
      | { id: number; slug: string }
      | undefined;
    if (!ch) {
      res.status(404).json({ error: 'Channel not found' });
      return;
    }
    const prefix = ch.slug.split('-')[0].toUpperCase().slice(0, 4);
    const inviteCode = `ZOI-${prefix}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const ins = db
      .prepare(
        `INSERT INTO live_guest_bookings (channel_id, guest_name, guest_role, topic_title, scheduled_window, invite_code, status, notes)
         VALUES (?, ?, ?, ?, ?, ?, 'scheduled', ?)`
      )
      .run(
        ch.id,
        guestName.trim(),
        guestRole?.trim() || null,
        topicTitle.trim(),
        scheduledWindow?.trim() || '12:00–14:00 CAT',
        inviteCode,
        notes?.trim() || null
      );
    const bookingId = Number(ins.lastInsertRowid);
    writeAuditLog(db, req.user!.id, 'admin', 'CREATE_GUEST_BOOKING', 'live_guest_booking', bookingId, {
      channelId: ch.id,
      guestName: guestName.trim(),
      inviteCode,
    });
    res.json({ ok: true, bookingId, inviteCode });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to schedule live guest' });
  }
});

app.patch('/api/admin/guest-bookings/:id', requireRole('admin'), (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const { status, scheduledWindow, notes } = req.body as {
    status?: 'scheduled' | 'waiting_room' | 'on_air' | 'muted' | 'completed';
    scheduledWindow?: string;
    notes?: string;
  };
  const existing = db.prepare('SELECT * FROM live_guest_bookings WHERE id = ?').get(id) as
    | { id: number; channel_id: number; status: string; scheduled_window: string; notes: string | null }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Guest booking not found' });
    return;
  }
  const allowed = ['scheduled', 'waiting_room', 'on_air', 'muted', 'completed'];
  const nextStatus = status && allowed.includes(status) ? status : existing.status;

  // If moving guest on_air, auto-ensure channel switches to live interview mode
  if (nextStatus === 'on_air') {
    db.prepare(`UPDATE radio_channels SET interaction_mode = 'ai_live_interview', dual_host = 0 WHERE id = ?`).run(
      existing.channel_id
    );
  }

  db.prepare(`UPDATE live_guest_bookings SET status = ?, scheduled_window = ?, notes = ? WHERE id = ?`).run(
    nextStatus,
    scheduledWindow?.trim() || existing.scheduled_window,
    notes !== undefined ? notes : existing.notes,
    id
  );
  writeAuditLog(db, req.user!.id, 'admin', 'UPDATE_GUEST_BOOKING', 'live_guest_booking', id, { status: nextStatus });
  res.json({ ok: true, status: nextStatus });
});

app.delete('/api/admin/guest-bookings/:id', requireRole('admin'), (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM live_guest_bookings WHERE id = ?').run(id);
  writeAuditLog(db, req.user!.id, 'admin', 'DELETE_GUEST_BOOKING', 'live_guest_booking', id, {});
  res.json({ ok: true });
});

app.post('/api/admin/ad-bookings', requireRole('admin'), (req: AuthRequest, res) => {
  try {
    const body = req.body as {
      campaignId?: number | null;
      brandName?: string;
      packageCode?: string | null;
      channelId?: number | null;
      daypartTier?: 'off_peak' | 'standard' | 'lunch_peak' | 'morning_peak' | 'evening_peak';
      durationSec?: 15 | 30 | 60 | 90;
      spotCount?: number;
      isLiveRead?: boolean;
      ctaType?: 'USSD' | 'WHATSAPP' | 'MOMO_PAY' | 'CODE';
      ctaValue?: string;
      applyNamingRights?: boolean;
    };
    if (!body.brandName?.trim()) {
      res.status(400).json({ error: 'Brand name is required' });
      return;
    }
    const tier = body.daypartTier || 'morning_peak';
    const dur = (body.durationSec || 30) as 15 | 30 | 60 | 90;
    const pkg = body.packageCode ? COMMERCIAL_PACKAGES.find((p) => p.code === body.packageCode) : null;
    const finalSpots = pkg ? pkg.defaultSpots : Math.max(1, Number(body.spotCount || 10));
    const authoritativePriceZmw = computeBookingPriceZmw({
      packageCode: pkg?.code || null,
      daypartTier: tier,
      durationSec: dur,
      spotCount: finalSpots,
      isLiveRead: Boolean(body.isLiveRead),
    });
    const ref = `DAI-ADM-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const ins = db
      .prepare(
        `INSERT INTO ad_bookings (
           campaign_id, brand_name, package_code, channel_id, daypart_tier,
           duration_sec, spot_count, price_zmw, status, cta_type, cta_value, payment_ref
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`
      )
      .run(
        body.campaignId ? Number(body.campaignId) : null,
        body.brandName.trim(),
        pkg?.code || null,
        body.channelId ? Number(body.channelId) : null,
        tier,
        dur,
        finalSpots,
        authoritativePriceZmw,
        body.ctaType || 'USSD',
        body.ctaValue?.trim() || '*115#',
        ref
      );

    if ((pkg?.code === 'channel_naming_rights' || body.applyNamingRights) && body.channelId) {
      db.prepare('UPDATE radio_channels SET sponsor_name = ? WHERE id = ?').run(
        body.brandName.trim(),
        Number(body.channelId)
      );
    }

    const bookingId = Number(ins.lastInsertRowid);
    writeAuditLog(db, req.user!.id, 'admin', 'CREATE_AD_BOOKING', 'ad_booking', bookingId, {
      brandName: body.brandName.trim(),
      packageCode: pkg?.code || 'custom_spot',
      priceZmw: authoritativePriceZmw,
    });
    res.json({ ok: true, bookingId, priceZmw: authoritativePriceZmw, paymentRef: ref });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create ad booking' });
  }
});

app.patch('/api/admin/ad-bookings/:id', requireRole('admin'), (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const { status } = req.body as { status?: 'active' | 'paused' | 'completed' };
  const allowed = ['active', 'paused', 'completed'];
  if (!status || !allowed.includes(status)) {
    res.status(400).json({ error: 'Invalid status' });
    return;
  }
  db.prepare('UPDATE ad_bookings SET status = ? WHERE id = ?').run(status, id);
  writeAuditLog(db, req.user!.id, 'admin', 'UPDATE_AD_BOOKING', 'ad_booking', id, { status });
  res.json({ ok: true });
});

app.put('/api/admin/settings', requireRole('admin'), (req: AuthRequest, res) => {
  const { key, value } = req.body as { key?: string; value?: string };
  if (!key || value === undefined) {
    res.status(400).json({ error: 'Key and value required' });
    return;
  }
  const existing = db.prepare('SELECT key FROM settings WHERE key = ?').get(key);
  if (!existing) {
    res.status(404).json({ error: 'Setting not found' });
    return;
  }
  db.prepare(`UPDATE settings SET value = ?, updated_at = datetime('now') WHERE key = ?`).run(String(value), key);
  writeAuditLog(db, req.user!.id, 'admin', 'UPDATE_SETTING', 'setting', key, { value: String(value) });
  res.json({ ok: true });
});

app.post('/api/admin/assistant', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const { message } = req.body as { message?: string };
    if (!message || !message.trim()) {
      res.status(400).json({ error: 'Message required' });
      return;
    }
    const result = await runAdminAssistant(db, req.user!.id, message.trim());
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Assistant error' });
  }
});

// ==================== SERVER STARTUP (VITE / STATIC + LIVE WS) ====================

async function attachLiveInterviewWebSocket(wss: WebSocketServer, ws: WebSocket, rawUrl: string) {
  let liveSession: Awaited<ReturnType<ReturnType<typeof getLiveAiClient>['live']['connect']>> | null = null;
  let closed = false;

  try {
    const url = new URL(rawUrl, 'http://localhost');
    const channelId = Number(url.searchParams.get('channelId') || 0);
    const topicId = url.searchParams.get('topicId') ? Number(url.searchParams.get('topicId')) : undefined;
    const guestName = (url.searchParams.get('guestName') || 'Live Guest').trim().slice(0, 60);

    const ch = db
      .prepare('SELECT id, name, category, topic_prompt, host_one_name, host_one_voice FROM radio_channels WHERE id = ?')
      .get(channelId) as
      | { id: number; name: string; category: string; topic_prompt: string; host_one_name: string; host_one_voice: string }
      | undefined;

    if (!ch) {
      ws.send(JSON.stringify({ type: 'error', message: 'Radio channel not found for live interview' }));
      ws.close();
      return;
    }

    const baseHourSlot = new Date().toISOString().slice(0, 13) + ':00';
    const { activeTopic } = resolveActiveChannelTopic(channelId, baseHourSlot, topicId, 0);
    const topicTitle = activeTopic?.title || ch.name;
    const topicBrief = activeTopic?.topic_brief || ch.topic_prompt;
    const presenterVoice = ch.host_one_voice || 'Zephyr';

    const liveAi = getLiveAiClient();
    liveSession = await liveAi.live.connect({
      model: 'gemini-4-live',
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: presenterVoice,
            },
          },
        },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        systemInstruction: `You are ${ch.host_one_name}, the energetic, thoughtful AI Radio & Podcast Presenter hosting "${ch.name}" (${ch.category}) on Zoin Radio in Zambia.
You are conducting a LIVE interactive one-on-one broadcast interview with your tuned-in guest named "${guestName}".
Current Hour's Admin-Posted Topic: "${topicTitle}"
Briefing: ${topicBrief}
Rules:
1. You are ALWAYS the radio presenter/interviewer; "${guestName}" is your live interviewee.
2. Keep each spoken turn concise (25-55 words), natural, conversational, warm, and focused on asking sharp follow-up questions or reacting authentically to what "${guestName}" shares.
3. Never read stage directions or JSON aloud.`,
      },
      callbacks: {
        onopen: () => {
          if (!closed && ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: 'ready',
                presenterName: ch.host_one_name,
                presenterVoice,
                topicTitle,
              })
            );
          }
        },
        onmessage: (message: LiveServerMessage) => {
          if (closed || ws.readyState !== WebSocket.OPEN) return;

          if (message.serverContent?.interrupted) {
            ws.send(JSON.stringify({ type: 'interrupted' }));
          }
          if (message.serverContent?.inputTranscription?.text) {
            ws.send(
              JSON.stringify({
                type: 'inputTranscript',
                text: message.serverContent.inputTranscription.text,
              })
            );
          }
          if (message.serverContent?.outputTranscription?.text) {
            ws.send(
              JSON.stringify({
                type: 'outputTranscript',
                text: message.serverContent.outputTranscription.text,
              })
            );
          }
          const parts = message.serverContent?.modelTurn?.parts || [];
          for (const part of parts) {
            if (part.inlineData?.data) {
              ws.send(
                JSON.stringify({
                  type: 'audio',
                  data: part.inlineData.data,
                  mimeType: part.inlineData.mimeType || 'audio/pcm;rate=24000',
                })
              );
            }
          }
          if (message.serverContent?.turnComplete) {
            ws.send(JSON.stringify({ type: 'turnComplete' }));
          }
        },
        onerror: (e: unknown) => {
          if (!closed && ws.readyState === WebSocket.OPEN) {
            const msg = e instanceof Error ? e.message : 'Gemini Live interview connection error';
            ws.send(JSON.stringify({ type: 'error', message: msg }));
          }
        },
        onclose: () => {
          if (!closed && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'closed' }));
            ws.close();
          }
        },
      },
    });

    // Prompt the AI Presenter to open the interview immediately when guest goes live
    liveSession.sendClientContent({
      turns: [
        {
          role: 'user',
          parts: [
            {
              text: `Guest "${guestName}" just tuned in live on the studio mic for "${topicTitle}". Welcome them warmly to ${ch.name} and ask your opening interview question.`,
            },
          ],
        },
      ],
      turnComplete: true,
    });

    ws.on('message', (rawData) => {
      if (closed || !liveSession) return;
      try {
        const msg = JSON.parse(rawData.toString()) as { type?: string; data?: string; text?: string };
        if (msg.type === 'audio' && msg.data) {
          liveSession.sendRealtimeInput({
            audio: {
              data: msg.data,
              mimeType: 'audio/pcm;rate=16000',
            },
          });
        } else if (msg.type === 'text' && msg.text?.trim()) {
          liveSession.sendClientContent({
            turns: [{ role: 'user', parts: [{ text: msg.text.trim() }] }],
            turnComplete: true,
          });
        }
      } catch {
        // ignore malformed frames
      }
    });

    ws.on('close', () => {
      closed = true;
      try {
        liveSession?.close();
      } catch {
        // ignore
      }
    });
  } catch (err) {
    closed = true;
    try {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'error', message: err instanceof Error ? err.message : 'Unable to start Gemini Live studio' }));
      }
      ws.close();
    } catch {
      // ignore
    }
  }
}

async function startServer() {
  const PORT = 3000;
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('App not built');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`zoin server listening on http://0.0.0.0:${PORT}`);
    // Background pass to optimize any existing raw uploaded MP3/WAV tracks for 20k/64k streaming
    void optimizeUnoptimizedTracks(db, uploadsDir)
      .then((res) => {
        if (res.processedCount > 0) {
          console.log(
            `Optimized ${res.processedCount} existing track(s) for low-data streaming (saved ${(res.savedBytes / (1024 * 1024)).toFixed(1)} MB)`
          );
        }
      })
      .catch(() => {
        // Non-fatal background task
      });
  });

  const liveWss = new WebSocketServer({ noServer: true });
  httpServer.on('upgrade', (request, socket, head) => {
    const reqUrl = request.url || '';
    if (reqUrl.startsWith('/ws/radio-live-interview')) {
      liveWss.handleUpgrade(request, socket, head, (ws) => {
        void attachLiveInterviewWebSocket(liveWss, ws, reqUrl);
      });
    }
  });

  const gracefulShutdown = () => {
    try {
      db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
      db.close();
    } catch {
      // ignore
    }
    process.exit(0);
  };
  process.once('SIGINT', gracefulShutdown);
  process.once('SIGTERM', gracefulShutdown);
}

startServer();

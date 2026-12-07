import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import path from 'node:path';

export type UserRole = 'shopper' | 'brand' | 'admin';

export function createDatabase(dbPath?: string): DatabaseSync {
  const resolvedPath =
    dbPath ||
    process.env.ZOIN_DB_PATH ||
    path.resolve(process.cwd(), 'zoin.db');

  const db = new DatabaseSync(resolvedPath);
  db.exec('PRAGMA foreign_keys = ON;');
  if (resolvedPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA synchronous = NORMAL;');
  }
  db.exec('PRAGMA busy_timeout = 5000;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      description TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      display_name TEXT NOT NULL,
      email TEXT UNIQUE,
      phone TEXT UNIQUE,
      phone_verified INTEGER NOT NULL DEFAULT 0 CHECK (phone_verified IN (0, 1)),
      role TEXT NOT NULL DEFAULT 'shopper' CHECK (role IN ('shopper', 'brand', 'admin')),
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'bem', 'nya')),
      low_data_mode INTEGER NOT NULL DEFAULT 0 CHECK (low_data_mode IN (0, 1)),
      main_gbuzz_balance INTEGER NOT NULL DEFAULT 0 CHECK (main_gbuzz_balance >= 0),
      company_name TEXT,
      company_sector TEXT,
      is_flagged INTEGER NOT NULL DEFAULT 0 CHECK (is_flagged IN (0, 1)),
      flag_reason TEXT,
      qr_token TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS phone_verifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      phone TEXT NOT NULL,
      otp_hash TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      verified_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS merchants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      city TEXT NOT NULL DEFAULT 'Lusaka',
      category TEXT NOT NULL DEFAULT 'Supermarket',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS campaigns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      brand_user_id INTEGER NOT NULL REFERENCES users(id),
      brand_name TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'paid_pending_approval', 'active', 'paused', 'settled', 'rejected')),
      budget_kwacha REAL NOT NULL CHECK (budget_kwacha > 0),
      management_fee_pct REAL NOT NULL CHECK (management_fee_pct >= 0 AND management_fee_pct < 100),
      management_fee_kwacha REAL NOT NULL CHECK (management_fee_kwacha >= 0),
      reward_pool_kwacha REAL NOT NULL CHECK (reward_pool_kwacha >= 0),
      pool_gbuzz_total INTEGER NOT NULL CHECK (pool_gbuzz_total >= 0),
      pool_gbuzz_issued INTEGER NOT NULL DEFAULT 0 CHECK (pool_gbuzz_issued >= 0),
      pool_gbuzz_inventory_spent INTEGER NOT NULL DEFAULT 0 CHECK (pool_gbuzz_inventory_spent >= 0),
      juzzup_purchased INTEGER NOT NULL CHECK (juzzup_purchased > 0),
      juzzup_issued INTEGER NOT NULL DEFAULT 0 CHECK (juzzup_issued >= 0),
      starts_at TEXT NOT NULL,
      ends_at TEXT NOT NULL,
      sponsor_slide_title TEXT,
      sponsor_slide_body TEXT,
      sponsor_audio_copy TEXT,
      payment_ref TEXT,
      paid_at TEXT,
      approved_at TEXT,
      settled_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      CHECK (juzzup_issued <= juzzup_purchased),
      CHECK (pool_gbuzz_issued + pool_gbuzz_inventory_spent <= pool_gbuzz_total)
    );

    CREATE TABLE IF NOT EXISTS campaign_products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      campaign_id INTEGER NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
      product_name TEXT NOT NULL,
      aliases_json TEXT NOT NULL DEFAULT '[]',
      juzzup_per_unit INTEGER NOT NULL DEFAULT 1 CHECK (juzzup_per_unit > 0)
    );

    CREATE TABLE IF NOT EXISTS catalog_products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sku TEXT UNIQUE,
      name TEXT NOT NULL,
      brand_name TEXT NOT NULL,
      category TEXT NOT NULL,
      typical_price_kwacha REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS campaign_balances (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      campaign_id INTEGER NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
      juzzup_balance INTEGER NOT NULL DEFAULT 0 CHECK (juzzup_balance >= 0),
      gbuzz_balance INTEGER NOT NULL DEFAULT 0 CHECK (gbuzz_balance >= 0),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, campaign_id)
    );

    CREATE TABLE IF NOT EXISTS receipts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      merchant_name TEXT,
      receipt_date TEXT,
      receipt_time TEXT,
      cashier_name TEXT,
      receipt_number TEXT,
      total_kwacha REAL,
      image_hash TEXT NOT NULL,
      content_hash TEXT,
      image_data_url TEXT NOT NULL,
      extracted_json TEXT NOT NULL,
      matched_campaign_id INTEGER REFERENCES campaigns(id),
      matched_units INTEGER NOT NULL DEFAULT 0,
      juzzup_awarded INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'under_review' CHECK (status IN ('approved', 'under_review', 'rejected')),
      review_reason TEXT,
      is_torn_or_damaged INTEGER NOT NULL DEFAULT 0,
      is_receipt_number_incomplete INTEGER NOT NULL DEFAULT 0,
      security_flag_reason TEXT,
      matched_similar_receipt_id INTEGER REFERENCES receipts(id),
      reviewed_by INTEGER REFERENCES users(id),
      reviewed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_receipts_image_hash ON receipts(image_hash);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_receipts_content_hash ON receipts(content_hash) WHERE content_hash IS NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_receipts_merchant_date_num ON receipts(lower(merchant_name), receipt_date, lower(receipt_number))
      WHERE merchant_name IS NOT NULL AND receipt_date IS NOT NULL AND receipt_number IS NOT NULL AND status != 'rejected';

    CREATE TABLE IF NOT EXISTS receipt_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      campaign_id INTEGER NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
      juzzup_amount INTEGER NOT NULL DEFAULT 1 CHECK (juzzup_amount > 0),
      redeemed_by INTEGER REFERENCES users(id),
      redeemed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ledger_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id),
      campaign_id INTEGER REFERENCES campaigns(id),
      currency TEXT NOT NULL CHECK (currency IN ('JUZZUP', 'GBUZZ', 'ZMW')),
      delta REAL NOT NULL,
      balance_after REAL NOT NULL,
      entry_type TEXT NOT NULL,
      ref_type TEXT,
      ref_id TEXT,
      note TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS marketplace_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      campaign_id INTEGER NOT NULL REFERENCES campaigns(id),
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL,
      image_motif TEXT NOT NULL DEFAULT 'smartphone',
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      reserve_gbuzz INTEGER NOT NULL CHECK (reserve_gbuzz > 0),
      cost_gbuzz_from_pool INTEGER NOT NULL CHECK (cost_gbuzz_from_pool > 0),
      collection_instructions TEXT NOT NULL,
      round_number INTEGER NOT NULL DEFAULT 1,
      round_ends_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed', 'archived')),
      last_win_min_gbuzz INTEGER,
      last_win_max_gbuzz INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS bids (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_id INTEGER NOT NULL REFERENCES marketplace_items(id) ON DELETE CASCADE,
      round_number INTEGER NOT NULL,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      amount_gbuzz INTEGER NOT NULL CHECK (amount_gbuzz > 0),
      escrow_gbuzz INTEGER NOT NULL DEFAULT 0 CHECK (escrow_gbuzz >= 0),
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'won', 'lost_refunded')),
      collection_code TEXT,
      placed_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (item_id, round_number, user_id)
    );

    CREATE TABLE IF NOT EXISTS bid_escrow_sources (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bid_id INTEGER NOT NULL REFERENCES bids(id) ON DELETE CASCADE,
      source_type TEXT NOT NULL CHECK (source_type IN ('campaign', 'main')),
      campaign_id INTEGER REFERENCES campaigns(id),
      amount_gbuzz INTEGER NOT NULL CHECK (amount_gbuzz > 0)
    );

    CREATE TABLE IF NOT EXISTS cashout_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      provider TEXT NOT NULL CHECK (provider IN ('MTN', 'AIRTEL')),
      phone TEXT NOT NULL,
      gbuzz_amount INTEGER NOT NULL CHECK (gbuzz_amount > 0),
      kwacha_amount REAL NOT NULL CHECK (kwacha_amount > 0),
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'paid', 'rejected')),
      admin_note TEXT,
      payout_ref TEXT,
      reviewed_by INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS artists (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      city TEXT NOT NULL,
      genre TEXT NOT NULL,
      bio TEXT NOT NULL,
      accent_color TEXT NOT NULL DEFAULT '#FB923C',
      total_tips_gbuzz INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS tracks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      artist_id INTEGER NOT NULL REFERENCES artists(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      duration_sec INTEGER NOT NULL,
      bpm INTEGER NOT NULL DEFAULT 108,
      motif TEXT NOT NULL DEFAULT 'copperbelt',
      plays_count INTEGER NOT NULL DEFAULT 0,
      cover_image_url TEXT,
      audio_url TEXT,
      low_data_audio_url TEXT,
      audio_size_bytes INTEGER,
      low_data_size_bytes INTEGER,
      album_name TEXT,
      genre TEXT,
      uploaded_by INTEGER REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS playlists (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      track_ids_json TEXT NOT NULL DEFAULT '[]',
      radio_status TEXT NOT NULL DEFAULT 'draft' CHECK (radio_status IN ('draft', 'submitted', 'approved', 'rejected')),
      upvotes INTEGER NOT NULL DEFAULT 0,
      cover_image_url TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS radio_shows (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      hour_slot TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      presenter_name TEXT NOT NULL,
      presenter_voice TEXT NOT NULL DEFAULT 'Kore',
      preset_mood TEXT NOT NULL DEFAULT 'Lusaka Morning Drive',
      script_text TEXT NOT NULL,
      news_summary TEXT NOT NULL,
      shoutouts_json TEXT NOT NULL DEFAULT '[]',
      slides_json TEXT NOT NULL DEFAULT '[]',
      track_ids_json TEXT NOT NULL DEFAULT '[]',
      audio_base64 TEXT,
      duration_sec INTEGER NOT NULL DEFAULT 3600,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS radio_shoutouts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'aired')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS radio_comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      show_id INTEGER NOT NULL REFERENCES radio_shows(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body TEXT NOT NULL,
      is_hidden INTEGER NOT NULL DEFAULT 0 CHECK (is_hidden IN (0, 1)),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS radio_listening_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      show_id INTEGER NOT NULL REFERENCES radio_shows(id) ON DELETE CASCADE,
      campaign_id INTEGER NOT NULL REFERENCES campaigns(id),
      minutes_credited INTEGER NOT NULL DEFAULT 1,
      gbuzz_earned INTEGER NOT NULL,
      juzzup_spent INTEGER NOT NULL,
      day_key TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS radio_likes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      show_id INTEGER NOT NULL REFERENCES radio_shows(id) ON DELETE CASCADE,
      track_id INTEGER REFERENCES tracks(id) ON DELETE SET NULL,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      voter_key TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (show_id, voter_key)
    );

    CREATE TABLE IF NOT EXISTS radio_adverts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      campaign_id INTEGER REFERENCES campaigns(id) ON DELETE SET NULL,
      brand_name TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      image_url TEXT NOT NULL,
      audio_url TEXT,
      duration_sec INTEGER NOT NULL DEFAULT 30,
      voice_style TEXT DEFAULT 'energetic',
      cta_type TEXT DEFAULT 'CODE',
      cta_value TEXT,
      daypart_tier TEXT DEFAULT 'standard',
      claim_code TEXT,
      juzzup_reward INTEGER NOT NULL DEFAULT 1 CHECK (juzzup_reward > 0),
      impressions_count INTEGER NOT NULL DEFAULT 0,
      clicks_count INTEGER NOT NULL DEFAULT 0,
      source_urls_json TEXT NOT NULL DEFAULT '[]',
      ai_prompt TEXT,
      is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
      created_by INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS radio_advert_claims (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      advert_id INTEGER NOT NULL REFERENCES radio_adverts(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      juzzup_awarded INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (advert_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS news_bulletins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      headline TEXT NOT NULL,
      body TEXT NOT NULL,
      region TEXT NOT NULL DEFAULT 'Zambia',
      published_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS radio_channels (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      format TEXT NOT NULL DEFAULT 'music_mix' CHECK (format IN ('music_mix', 'podcast_talk')),
      interaction_mode TEXT NOT NULL DEFAULT 'ai_dual' CHECK (interaction_mode IN ('ai_dual', 'ai_live_interview')),
      dual_host INTEGER NOT NULL DEFAULT 0 CHECK (dual_host IN (0, 1)),
      host_one_name TEXT NOT NULL DEFAULT 'DJ Mwape',
      host_one_voice TEXT NOT NULL DEFAULT 'Puck',
      host_two_name TEXT,
      host_two_voice TEXT,
      topic_prompt TEXT NOT NULL,
      accent_color TEXT NOT NULL DEFAULT '#FB923C',
      cover_image_url TEXT,
      sponsor_name TEXT,
      language_focus TEXT NOT NULL DEFAULT 'English',
      active_listeners INTEGER NOT NULL DEFAULT 18,
      music_interval_sec INTEGER NOT NULL DEFAULT 180 CHECK (music_interval_sec >= 45 AND music_interval_sec <= 1800),
      is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS radio_channel_topics (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      channel_id INTEGER NOT NULL REFERENCES radio_channels(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      topic_brief TEXT NOT NULL,
      hour_slot TEXT,
      interaction_mode TEXT CHECK (interaction_mode IS NULL OR interaction_mode IN ('ai_dual', 'ai_live_interview')),
      cover_image_url TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
      created_by INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS radio_channel_episodes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      channel_id INTEGER NOT NULL REFERENCES radio_channels(id) ON DELETE CASCADE,
      topic_id INTEGER REFERENCES radio_channel_topics(id) ON DELETE SET NULL,
      hour_slot TEXT NOT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      script_text TEXT NOT NULL,
      part2_script_text TEXT,
      commercial_script_text TEXT,
      host_one_name TEXT NOT NULL,
      host_two_name TEXT,
      dual_host INTEGER NOT NULL DEFAULT 1 CHECK (dual_host IN (0, 1)),
      interaction_mode TEXT NOT NULL DEFAULT 'ai_dual',
      audio_base64 TEXT,
      part2_audio_base64 TEXT,
      commercial_audio_base64 TEXT,
      commercial_advert_id INTEGER REFERENCES radio_adverts(id) ON DELETE SET NULL,
      sources_json TEXT NOT NULL DEFAULT '[]',
      duration_sec INTEGER NOT NULL DEFAULT 180,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (channel_id, hour_slot)
    );

    CREATE TABLE IF NOT EXISTS live_guest_bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      channel_id INTEGER NOT NULL REFERENCES radio_channels(id) ON DELETE CASCADE,
      guest_name TEXT NOT NULL,
      guest_role TEXT NOT NULL DEFAULT 'Invited Guest',
      topic_title TEXT NOT NULL,
      scheduled_window TEXT NOT NULL DEFAULT '12:00–14:00 CAT',
      invite_code TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'waiting_room', 'on_air', 'muted', 'completed')),
      notes TEXT DEFAULT '',
      created_by INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ad_bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      campaign_id INTEGER REFERENCES campaigns(id) ON DELETE SET NULL,
      brand_name TEXT NOT NULL,
      advertiser_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      package_code TEXT,
      channel_id INTEGER REFERENCES radio_channels(id) ON DELETE SET NULL,
      daypart_tier TEXT NOT NULL DEFAULT 'standard',
      duration_sec INTEGER NOT NULL DEFAULT 30,
      spot_count INTEGER NOT NULL DEFAULT 4,
      price_zmw REAL NOT NULL CHECK (price_zmw >= 0),
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('pending_payment', 'scheduled', 'active', 'completed')),
      cta_type TEXT NOT NULL DEFAULT 'CODE',
      cta_value TEXT,
      payment_ref TEXT,
      created_by INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS creator_payouts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      artist_id INTEGER NOT NULL REFERENCES artists(id),
      amount_gbuzz INTEGER NOT NULL CHECK (amount_gbuzz > 0),
      status TEXT NOT NULL DEFAULT 'accrued',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_user_id INTEGER REFERENCES users(id),
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      details_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS fraud_flags (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reason TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'medium' CHECK (severity IN ('low', 'medium', 'high')),
      resolved INTEGER NOT NULL DEFAULT 0 CHECK (resolved IN (0, 1)),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Database-level trigger guards for exact monetary invariants
    CREATE TRIGGER IF NOT EXISTS trg_campaign_caps_update
    BEFORE UPDATE ON campaigns
    BEGIN
      SELECT CASE
        WHEN NEW.juzzup_issued > NEW.juzzup_purchased THEN
          RAISE(ABORT, 'JUZZUP_CAP_EXCEEDED: Cannot issue Juzzup beyond purchased quantity')
        WHEN (NEW.pool_gbuzz_issued + NEW.pool_gbuzz_inventory_spent) > NEW.pool_gbuzz_total THEN
          RAISE(ABORT, 'POOL_GBUZZ_EXCEEDED: Cannot issue GBuzz or inventory beyond reward pool')
      END;
    END;
  `);

  const trackCols = (db.prepare(`PRAGMA table_info(tracks)`).all() as Array<{ name: string }>).map((c) => c.name);
  if (!trackCols.includes('cover_image_url')) db.exec(`ALTER TABLE tracks ADD COLUMN cover_image_url TEXT;`);
  if (!trackCols.includes('audio_url')) db.exec(`ALTER TABLE tracks ADD COLUMN audio_url TEXT;`);
  if (!trackCols.includes('low_data_audio_url')) db.exec(`ALTER TABLE tracks ADD COLUMN low_data_audio_url TEXT;`);
  if (!trackCols.includes('audio_size_bytes')) db.exec(`ALTER TABLE tracks ADD COLUMN audio_size_bytes INTEGER;`);
  if (!trackCols.includes('low_data_size_bytes')) db.exec(`ALTER TABLE tracks ADD COLUMN low_data_size_bytes INTEGER;`);
  if (!trackCols.includes('album_name')) db.exec(`ALTER TABLE tracks ADD COLUMN album_name TEXT;`);
  if (!trackCols.includes('genre')) db.exec(`ALTER TABLE tracks ADD COLUMN genre TEXT;`);
  if (!trackCols.includes('uploaded_by')) db.exec(`ALTER TABLE tracks ADD COLUMN uploaded_by INTEGER;`);

  const plCols = (db.prepare(`PRAGMA table_info(playlists)`).all() as Array<{ name: string }>).map((c) => c.name);
  if (!plCols.includes('cover_image_url')) db.exec(`ALTER TABLE playlists ADD COLUMN cover_image_url TEXT;`);

  const showCols = (db.prepare(`PRAGMA table_info(radio_shows)`).all() as Array<{ name: string }>).map((c) => c.name);
  if (!showCols.includes('presenter_voice')) db.exec(`ALTER TABLE radio_shows ADD COLUMN presenter_voice TEXT NOT NULL DEFAULT 'Kore';`);

  const chCols = (db.prepare(`PRAGMA table_info(radio_channels)`).all() as Array<{ name: string }>).map((c) => c.name);
  if (!chCols.includes('interaction_mode')) db.exec(`ALTER TABLE radio_channels ADD COLUMN interaction_mode TEXT NOT NULL DEFAULT 'ai_dual';`);
  if (!chCols.includes('sponsor_name')) db.exec(`ALTER TABLE radio_channels ADD COLUMN sponsor_name TEXT;`);
  if (!chCols.includes('language_focus')) db.exec(`ALTER TABLE radio_channels ADD COLUMN language_focus TEXT NOT NULL DEFAULT 'English';`);
  if (!chCols.includes('active_listeners')) db.exec(`ALTER TABLE radio_channels ADD COLUMN active_listeners INTEGER NOT NULL DEFAULT 18;`);

  const adCols = (db.prepare(`PRAGMA table_info(radio_adverts)`).all() as Array<{ name: string }>).map((c) => c.name);
  if (!adCols.includes('audio_url')) db.exec(`ALTER TABLE radio_adverts ADD COLUMN audio_url TEXT;`);
  if (!adCols.includes('duration_sec')) db.exec(`ALTER TABLE radio_adverts ADD COLUMN duration_sec INTEGER NOT NULL DEFAULT 30;`);
  if (!adCols.includes('voice_style')) db.exec(`ALTER TABLE radio_adverts ADD COLUMN voice_style TEXT DEFAULT 'energetic';`);
  if (!adCols.includes('cta_type')) db.exec(`ALTER TABLE radio_adverts ADD COLUMN cta_type TEXT DEFAULT 'CODE';`);
  if (!adCols.includes('cta_value')) db.exec(`ALTER TABLE radio_adverts ADD COLUMN cta_value TEXT;`);
  if (!adCols.includes('daypart_tier')) db.exec(`ALTER TABLE radio_adverts ADD COLUMN daypart_tier TEXT DEFAULT 'standard';`);
  if (!adCols.includes('impressions_count')) db.exec(`ALTER TABLE radio_adverts ADD COLUMN impressions_count INTEGER NOT NULL DEFAULT 0;`);
  if (!adCols.includes('clicks_count')) db.exec(`ALTER TABLE radio_adverts ADD COLUMN clicks_count INTEGER NOT NULL DEFAULT 0;`);

  const epCols = (db.prepare(`PRAGMA table_info(radio_channel_episodes)`).all() as Array<{ name: string }>).map((c) => c.name);
  if (!epCols.includes('topic_id')) db.exec(`ALTER TABLE radio_channel_episodes ADD COLUMN topic_id INTEGER;`);
  if (!epCols.includes('interaction_mode')) db.exec(`ALTER TABLE radio_channel_episodes ADD COLUMN interaction_mode TEXT NOT NULL DEFAULT 'ai_dual';`);
  if (!epCols.includes('part2_script_text')) db.exec(`ALTER TABLE radio_channel_episodes ADD COLUMN part2_script_text TEXT;`);
  if (!epCols.includes('part2_audio_base64')) db.exec(`ALTER TABLE radio_channel_episodes ADD COLUMN part2_audio_base64 TEXT;`);
  if (!epCols.includes('commercial_script_text')) db.exec(`ALTER TABLE radio_channel_episodes ADD COLUMN commercial_script_text TEXT;`);
  if (!epCols.includes('commercial_audio_base64')) db.exec(`ALTER TABLE radio_channel_episodes ADD COLUMN commercial_audio_base64 TEXT;`);
  if (!epCols.includes('commercial_advert_id')) db.exec(`ALTER TABLE radio_channel_episodes ADD COLUMN commercial_advert_id INTEGER;`);

  const recCols = (db.prepare(`PRAGMA table_info(receipts)`).all() as Array<{ name: string }>).map((c) => c.name);
  if (!recCols.includes('receipt_time')) db.exec(`ALTER TABLE receipts ADD COLUMN receipt_time TEXT;`);
  if (!recCols.includes('cashier_name')) db.exec(`ALTER TABLE receipts ADD COLUMN cashier_name TEXT;`);
  if (!recCols.includes('is_torn_or_damaged')) db.exec(`ALTER TABLE receipts ADD COLUMN is_torn_or_damaged INTEGER NOT NULL DEFAULT 0;`);
  if (!recCols.includes('is_receipt_number_incomplete')) db.exec(`ALTER TABLE receipts ADD COLUMN is_receipt_number_incomplete INTEGER NOT NULL DEFAULT 0;`);
  if (!recCols.includes('security_flag_reason')) db.exec(`ALTER TABLE receipts ADD COLUMN security_flag_reason TEXT;`);
  if (!recCols.includes('matched_similar_receipt_id')) db.exec(`ALTER TABLE receipts ADD COLUMN matched_similar_receipt_id INTEGER;`);

  const topicCols = (db.prepare(`PRAGMA table_info(radio_channel_topics)`).all() as Array<{ name: string }>).map((c) => c.name);
  if (!topicCols.includes('script_guidance')) db.exec(`ALTER TABLE radio_channel_topics ADD COLUMN script_guidance TEXT;`);

  seedInitialData(db);
  ensureRadioVisualDefaults(db);
  ensureRadioChannelDefaults(db);
  ensureRadioChannelTopicDefaults(db);
  ensureNetworkBookingsDefaults(db);
  return db;
}

export function checkpointDb(db: DatabaseSync): void {
  try {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  } catch {
    try {
      db.exec('PRAGMA wal_checkpoint(PASSIVE);');
    } catch {
      // Non-fatal on :memory: or read-only handles
    }
  }
}

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

export function verifyPassword(password: string, hash: string, salt: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const stored = Buffer.from(hash, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

function seedInitialData(db: DatabaseSync) {
  const defaultSettings: Array<[string, string, string]> = [
    ['management_fee_pct', '20', 'Platform management fee percentage taken from brand campaign budgets'],
    ['gbuzz_per_kwacha', '10', 'Number of GBuzz backed by 1.00 ZMW (Kwacha)'],
    ['min_cashout_gbuzz', '50', 'Minimum Main GBuzz required for a mobile money cash-out'],
    ['radio_gbuzz_per_min', '2', 'GBuzz earned per qualifying minute of live AI radio listening'],
    ['radio_juzzup_cost_per_min', '1', 'Active Juzzup spent per qualifying minute of AI radio listening'],
    ['daily_scan_cap', '5', 'Maximum receipt scans per shopper per day'],
    ['daily_radio_minutes_cap', '60', 'Maximum rewarded radio listening minutes per shopper per day'],
    ['daily_gbuzz_cap', '150', 'Maximum GBuzz a shopper can earn per day before fraud flag'],
    ['default_round_hours', '24', 'Default sealed-bid marketplace round duration in hours'],
    ['juzzup_per_unit', '1', 'Base Juzzup awarded per participating unit purchased'],
    ['high_demand_bidder_threshold', '3', 'Minimum sealed bidders to show High Demand badge'],
    ['artist_tip_min_gbuzz', '5', 'Minimum GBuzz tip to a Zambian artist'],
    ['radio_preset_mood', 'Lusaka Evening Groove', 'Current AI radio show mood preset'],
  ];

  const insertSetting = db.prepare(
    'INSERT OR IGNORE INTO settings (key, value, description) VALUES (?, ?, ?)'
  );
  for (const [k, v, d] of defaultSettings) {
    insertSetting.run(k, v, d);
  }

  const userCount = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
  if (userCount > 0) return;

  // Seed merchants
  const insertMerchant = db.prepare('INSERT OR IGNORE INTO merchants (name, city, category) VALUES (?, ?, ?)');
  insertMerchant.run('Shoprite Manda Hill', 'Lusaka', 'Supermarket');
  insertMerchant.run('Pick n Pay EastPark', 'Lusaka', 'Supermarket');
  insertMerchant.run('Choppies Levy Junction', 'Lusaka', 'Supermarket');
  insertMerchant.run('Cheers Hypermarket', 'Ndola', 'Supermarket');

  // Seed demo shopper and demo brand (no hardcoded admin account so admin claim works cleanly, or env passcode works)
  const shopperPass = hashPassword('zoin-shopper-demo');
  const brandPass = hashPassword('zoin-brand-demo');
  const shopper2Pass = hashPassword('zoin-shopper-2');

  const insertUser = db.prepare(`
    INSERT INTO users (display_name, email, phone, phone_verified, role, password_hash, password_salt, language, main_gbuzz_balance, company_name, company_sector, qr_token)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const shopperRes = insertUser.run(
    'Chanda Mwamba',
    'chanda@zoin.zm',
    '+260971234567',
    1,
    'shopper',
    shopperPass.hash,
    shopperPass.salt,
    'en',
    85,
    null,
    null,
    'ZOIN-USR-CHANDA-001'
  );
  const shopperId = Number(shopperRes.lastInsertRowid);

  const shopper2Res = insertUser.run(
    'Mutale Banda',
    'mutale@zoin.zm',
    '+260962345678',
    1,
    'shopper',
    shopper2Pass.hash,
    shopper2Pass.salt,
    'bem',
    120,
    null,
    null,
    'ZOIN-USR-MUTALE-002'
  );
  const shopper2Id = Number(shopper2Res.lastInsertRowid);

  const brandRes = insertUser.run(
    'Trade Kings Zambia',
    'campaigns@tradekings.zm',
    '+260955112233',
    1,
    'brand',
    brandPass.hash,
    brandPass.salt,
    'en',
    0,
    'Trade Kings Group',
    'FMCG & Beverages',
    'ZOIN-BRD-TK-001'
  );
  const brandId = Number(brandRes.lastInsertRowid);

  // Seed active campaigns with exact 20% fee / 80% reward pool math
  // Campaign 1: Budget K2,500 -> Fee K500 (20%) -> Pool K2,000 -> 20,000 GBuzz total
  const now = new Date();
  const endsIn14Days = new Date(now.getTime() + 14 * 86400_000).toISOString();
  const endsIn21Days = new Date(now.getTime() + 21 * 86400_000).toISOString();
  const roundEnds1 = new Date(now.getTime() + 6 * 3600_000).toISOString();
  const roundEnds2 = new Date(now.getTime() + 18 * 3600_000).toISOString();
  const roundEnds3 = new Date(now.getTime() + 30 * 3600_000).toISOString();

  const insertCamp = db.prepare(`
    INSERT INTO campaigns (
      brand_user_id, brand_name, title, description, status,
      budget_kwacha, management_fee_pct, management_fee_kwacha, reward_pool_kwacha,
      pool_gbuzz_total, pool_gbuzz_issued, pool_gbuzz_inventory_spent,
      juzzup_purchased, juzzup_issued, starts_at, ends_at,
      sponsor_slide_title, sponsor_slide_body, sponsor_audio_copy,
      payment_ref, paid_at, approved_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
  `);

  const c1 = Number(insertCamp.run(
    brandId,
    'Trade Kings Zambia',
    'Boom & Maheu Refresh',
    'Buy Boom Detergent or Vuka Maheu at any participating store to unlock Juzzup and earn GBuzz on Zoin Radio.',
    'active',
    2500, 20, 500, 2000,
    20000, 320, 6200,
    500, 12,
    now.toISOString(), endsIn14Days,
    'Fresh Clean with Boom Force',
    'Save up to K15 on 2kg Boom packs this week at Shoprite and Pick n Pay.',
    'Big shoutout from Trade Kings! Grab a cold Vuka Maheu or Boom Force 2kg and scan your till slip to earn Juzzup today.',
    'LP-TK-2026-001'
  ).lastInsertRowid);

  const c2 = Number(insertCamp.run(
    brandId,
    'Zambeef Products',
    'Zambeef Family Table',
    'Verify Zambeef Macro Chicken or Zammilk purchases and turn everyday groceries into smartphones and mobile money.',
    'active',
    1800, 20, 360, 1440,
    14400, 140, 4500,
    400, 5,
    now.toISOString(), endsIn21Days,
    'Zambeef Farm-Fresh Everyday',
    '100% Zambian-raised chicken & fresh Zammilk daily across Lusaka and Copperbelt.',
    'This hour is brought to you by Zambeef! Pick up fresh Zammilk or Zambeef chicken and scan your receipt for instant Juzzup.',
    'LP-ZB-2026-002'
  ).lastInsertRowid);

  const insertProd = db.prepare('INSERT INTO campaign_products (campaign_id, product_name, aliases_json, juzzup_per_unit) VALUES (?, ?, ?, ?)');
  insertProd.run(c1, 'Boom Detergent 2kg', JSON.stringify(['BOOM 2KG', 'BOOM FORCE 2KG', 'BOOM WASHING POWDER']), 1);
  insertProd.run(c1, 'Vuka Maheu 500ml', JSON.stringify(['VUKA MAHEU', 'MAHEU 500ML', 'TRADE KINGS MAHEU']), 1);
  insertProd.run(c1, 'Amazon Cream Biscuits', JSON.stringify(['AMAZON BISCUITS', 'AMAZON 200G']), 1);
  insertProd.run(c2, 'Zammilk Fresh 1L', JSON.stringify(['ZAMMILK 1L', 'ZAMMILK FRESH', 'ZAMBEEF MILK']), 1);
  insertProd.run(c2, 'Zambeef Chicken 1.5kg', JSON.stringify(['ZAMBEEF CHICKEN', 'MACRO CHICKEN', 'ZAMCHICK']), 1);

  const insertCat = db.prepare('INSERT OR IGNORE INTO catalog_products (sku, name, brand_name, category, typical_price_kwacha) VALUES (?, ?, ?, ?, ?)');
  insertCat.run('TK-BOOM-2KG', 'Boom Detergent 2kg', 'Trade Kings Zambia', 'Household', 78);
  insertCat.run('TK-MAHEU-500', 'Vuka Maheu 500ml', 'Trade Kings Zambia', 'Beverages', 14);
  insertCat.run('ZB-MILK-1L', 'Zammilk Fresh 1L', 'Zambeef Products', 'Dairy', 26);

  // Give demo shopper Chanda active Juzzup & campaign GBuzz (strictly within c1/c2 issued totals)
  db.prepare('INSERT INTO campaign_balances (user_id, campaign_id, juzzup_balance, gbuzz_balance) VALUES (?, ?, ?, ?)').run(shopperId, c1, 6, 45);
  db.prepare('INSERT INTO campaign_balances (user_id, campaign_id, juzzup_balance, gbuzz_balance) VALUES (?, ?, ?, ?)').run(shopperId, c2, 3, 25);
  db.prepare('INSERT INTO campaign_balances (user_id, campaign_id, juzzup_balance, gbuzz_balance) VALUES (?, ?, ?, ?)').run(shopper2Id, c1, 4, 90);

  // Seed sample receipt codes shoppers can test immediately
  const insertCode = db.prepare('INSERT INTO receipt_codes (code, campaign_id, juzzup_amount) VALUES (?, ?, ?)');
  insertCode.run('BOOM-2026-ZM1', c1, 2);
  insertCode.run('MAHEU-LUS-77', c1, 1);
  insertCode.run('ZAMMILK-990', c2, 2);

  // Seed ledger entries matching seeded balances
  const insertLedger = db.prepare('INSERT INTO ledger_entries (user_id, campaign_id, currency, delta, balance_after, entry_type, ref_type, ref_id, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  insertLedger.run(shopperId, c1, 'JUZZUP', 6, 6, 'RECEIPT_VERIFIED', 'seed', '1', 'Verified Shoprite Manda Hill receipt (6 units)');
  insertLedger.run(shopperId, c1, 'GBUZZ', 45, 45, 'RADIO_LISTEN', 'seed', '1', 'Earned 45 GBuzz listening to Lusaka Evening Groove');
  insertLedger.run(shopperId, c2, 'JUZZUP', 3, 3, 'RECEIPT_VERIFIED', 'seed', '2', 'Verified Pick n Pay EastPark receipt (3 units)');
  insertLedger.run(shopperId, null, 'GBUZZ', 85, 85, 'CAMPAIGN_SETTLE_TRANSFER', 'seed', '0', 'Settled bonus GBuzz in Main wallet');

  // Seed marketplace items (cost_gbuzz_from_pool already accounted in c1: 6200, c2: 4500)
  const insertItem = db.prepare(`
    INSERT INTO marketplace_items (
      campaign_id, title, description, category, image_motif,
      quantity, reserve_gbuzz, cost_gbuzz_from_pool, collection_instructions,
      round_number, round_ends_at, status, last_win_min_gbuzz, last_win_max_gbuzz
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)
  `);

  const item1 = Number(insertItem.run(
    c1,
    '20,000mAh Solar Powerbank',
    'Dual USB fast-charging powerbank with built-in solar panel — ideal during load-shedding.',
    'Electronics',
    'powerbank',
    3,
    40,
    2400,
    'Collect at zoin Partner Desk, Manda Hill Mall (Ground Floor near Shoprite) with your SMS-verified phone and collection code.',
    2,
    roundEnds1,
    55,
    82
  ).lastInsertRowid);

  const item2 = Number(insertItem.run(
    c1,
    '25kg Breakfast Mealie Meal + 2L Oil',
    'Essential Zambian pantry hamper: 25kg roller meal plus 2L Golden Cooking Oil.',
    'Groceries',
    'hamper',
    5,
    25,
    3800,
    'Redeem voucher at Shoprite Manda Hill, Choppies Levy Junction, or Pick n Pay EastPark customer desk.',
    3,
    roundEnds2,
    34,
    52
  ).lastInsertRowid);

  const item3 = Number(insertItem.run(
    c2,
    'Wireless ANC Earbuds',
    'Crisp bass wireless earbuds with 24-hour charging case for Zoin Radio on the move.',
    'Audio',
    'earbuds',
    2,
    60,
    4500,
    'Collect at zoin Lusaka Hub (Cairo Road) or request Copperbelt courier dispatch.',
    1,
    roundEnds3,
    70,
    95
  ).lastInsertRowid);

  // Seed sealed bids from shopper2 so High Demand / bidder count is visible (never revealing bid amounts!)
  const bid1 = Number(db.prepare('INSERT INTO bids (item_id, round_number, user_id, amount_gbuzz, escrow_gbuzz, status) VALUES (?, 2, ?, 65, 65, ?)').run(item1, shopper2Id, 'active').lastInsertRowid);
  db.prepare('INSERT INTO bid_escrow_sources (bid_id, source_type, campaign_id, amount_gbuzz) VALUES (?, ?, ?, ?)').run(bid1, 'campaign', c1, 65);

  const bid2 = Number(db.prepare('INSERT INTO bids (item_id, round_number, user_id, amount_gbuzz, escrow_gbuzz, status) VALUES (?, 3, ?, 35, 35, ?)').run(item2, shopper2Id, 'active').lastInsertRowid);
  db.prepare('INSERT INTO bid_escrow_sources (bid_id, source_type, campaign_id, amount_gbuzz) VALUES (?, ?, ?, ?)').run(bid2, 'main', null, 35);

  // Seed Zambian artists & tracks
  const insertArtist = db.prepare('INSERT INTO artists (name, city, genre, bio, accent_color, total_tips_gbuzz) VALUES (?, ?, ?, ?, ?, ?)');
  const a1 = Number(insertArtist.run('Kabwe Waves', 'Kabwe', 'Zed Afro-Pop', 'Warm guitar grooves and Copperbelt basslines crafted for Lusaka evening commutes.', '#FB923C', 140).lastInsertRowid);
  const a2 = Number(insertArtist.run('Chikondi & The Groove', 'Lusaka', 'Kalindula Fusion', 'Modern electronic Kalindula blending traditional acoustic percussion with deep synth pads.', '#10B981', 215).lastInsertRowid);
  const a3 = Number(insertArtist.run('Ndola Skyline', 'Ndola', 'Zed Hip-Hop / R&B', 'Smooth Bemba and English hooks celebrating everyday hustle across the Copperbelt.', '#A855F7', 95).lastInsertRowid);

  const insertTrack = db.prepare('INSERT INTO tracks (artist_id, title, duration_sec, bpm, motif, plays_count) VALUES (?, ?, ?, ?, ?, ?)');
  const t1 = Number(insertTrack.run(a1, 'Cairo Road Sunset', 198, 106, 'sunset', 412).lastInsertRowid);
  const t2 = Number(insertTrack.run(a2, 'Zambezi River Echo', 214, 114, 'river', 538).lastInsertRowid);
  const t3 = Number(insertTrack.run(a3, 'Kitwe Midnight Lights', 186, 98, 'neon', 289).lastInsertRowid);
  const t4 = Number(insertTrack.run(a1, 'Muli Shani (Weekend Mix)', 205, 112, 'groove', 364).lastInsertRowid);

  // Seed community playlists
  const insertPlaylist = db.prepare('INSERT INTO playlists (user_id, title, description, track_ids_json, radio_status, upvotes) VALUES (?, ?, ?, ?, ?, ?)');
  insertPlaylist.run(shopperId, 'Lusaka Morning Hustle', 'Upbeat Zed Afro-Pop for the kombi ride into town.', JSON.stringify([t1, t4, t2]), 'approved', 24);
  insertPlaylist.run(shopper2Id, 'Copperbelt Chill', 'Late afternoon R&B and Kalindula fusion.', JSON.stringify([t3, t2]), 'approved', 18);

  // Seed news bulletins (Zambian and International)
  const insertNews = db.prepare('INSERT INTO news_bulletins (headline, body, region) VALUES (?, ?, ?)');
  insertNews.run(
    'Lusaka Retail Basket Sees Stronger Weekend Footfall',
    'Shoppers across Manda Hill and EastPark increasingly pair mobile money budgets with receipt rewards for household staples.',
    'Lusaka'
  );
  insertNews.run(
    'Copperbelt Music Collective Launches Youth Studio',
    'Independent producers in Ndola and Kitwe are opening collaborative recording sessions backed by fan tipping.',
    'Copperbelt'
  );
  insertNews.run(
    'ZNBC: National Arts Council Expands Creator Grants',
    'New funding initiatives aim to support independent Zed Afro-Pop and Kalindula artists streaming across digital radio networks.',
    'Zambia'
  );
  insertNews.run(
    'Lusaka Times: Clean Energy & Solar Hubs Open',
    'Commercial renewable adoption rises across Lusaka industrial zones as local enterprises embrace sustainable power solutions.',
    'Lusaka Times'
  );
  insertNews.run(
    'BBC Africa: Pan-African Music Streaming Surge',
    'Independent artists across Southern Africa gain wider global audiences through automated creator-first radio broadcasts.',
    'International'
  );
  insertNews.run(
    'Reuters: Renewable Tech Investment in Sub-Saharan Africa',
    'Green tech adoption accelerates across key regional hubs, boosting local digital creator economies.',
    'Global'
  );

  // Seed current hour's AI radio show
  const hourSlot = new Date().toISOString().slice(0, 13) + ':00';
  const defaultScript = `Muli shani Zambia! Welcome to Zoin Radio for the ${hourSlot.slice(11)} hour. I am DJ Mwape, keeping you locked in across Lusaka, Ndola, Kitwe, and Livingstone. If you picked up Boom Detergent or Vuka Maheu today, scan that till slip to unlock Juzzup and earn GBuzz every minute you listen! Coming up first, Kabwe Waves with Cairo Road Sunset, plus shout-outs from our listeners and a quick news brief.`;
  const slides = [
    {
      campaignId: c1,
      brandName: 'Trade Kings Zambia',
      title: 'Fresh Clean with Boom Force',
      body: 'Save up to K15 on 2kg Boom packs this week at Shoprite and Pick n Pay.',
      accent: '#FB923C',
    },
    {
      campaignId: c2,
      brandName: 'Zambeef Products',
      title: 'Zambeef Farm-Fresh Everyday',
      body: '100% Zambian-raised chicken & fresh Zammilk daily across Lusaka and Copperbelt.',
      accent: '#10B981',
    },
  ];

  const showRes = db.prepare(`
    INSERT INTO radio_shows (hour_slot, title, presenter_name, preset_mood, script_text, news_summary, shoutouts_json, slides_json, track_ids_json, duration_sec)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 3600)
  `).run(
    hourSlot,
    'Lusaka Evening Groove',
    'DJ Mwape (AI)',
    'Lusaka Evening Groove',
    defaultScript,
    'Retail footfall rises across Manda Hill & EastPark; Copperbelt youth studio opens for local producers.',
    JSON.stringify(['Big ups to Chanda in Woodlands!', 'Shout-out to Mutale tuning in from Ndola!']),
    JSON.stringify(slides),
    JSON.stringify([t1, t2, t3, t4])
  );
  const showId = Number(showRes.lastInsertRowid);

  db.prepare('INSERT INTO radio_shoutouts (user_id, message, status) VALUES (?, ?, ?)').run(shopperId, 'Big ups to everyone grinding in Lusaka CBD today!', 'aired');
  db.prepare('INSERT INTO radio_comments (show_id, user_id, body) VALUES (?, ?, ?)').run(showId, shopper2Id, 'That Zambezi River Echo track hits different on the evening drive!');
}

function ensureRadioVisualDefaults(db: DatabaseSync) {
  const coverByMotif: Record<string, string> = {
    sunset: '/src/assets/images/album_cairo_sunset_1796492241983.jpg',
    river: '/src/assets/images/album_zambezi_echo_1796492242480.jpg',
    neon: '/src/assets/images/album_kitwe_lights_1796492243101.jpg',
    groove: '/src/assets/images/album_muli_shani_1796492243991.jpg',
  };

  for (const [motif, url] of Object.entries(coverByMotif)) {
    db.prepare(`UPDATE tracks SET cover_image_url = ? WHERE motif = ? AND (cover_image_url IS NULL OR cover_image_url = '')`).run(url, motif);
  }
  db.prepare(`UPDATE tracks SET cover_image_url = ? WHERE cover_image_url IS NULL OR cover_image_url = ''`).run(
    '/src/assets/images/album_cairo_sunset_1796492241983.jpg'
  );

  const adCount = (db.prepare('SELECT COUNT(*) as c FROM radio_adverts').get() as { c: number }).c;
  if (adCount === 0) {
    const camps = db.prepare(`SELECT id, brand_name, sponsor_slide_title, sponsor_slide_body FROM campaigns WHERE status = 'active' ORDER BY id ASC LIMIT 2`).all() as Array<{
      id: number;
      brand_name: string;
      sponsor_slide_title: string | null;
      sponsor_slide_body: string | null;
    }>;

    const c1 = camps[0];
    const c2 = camps[1];

    db.prepare(`
      INSERT INTO radio_adverts (campaign_id, brand_name, title, body, image_url, claim_code, juzzup_reward, source_urls_json, is_active)
      VALUES (?, ?, ?, ?, ?, ?, ?, '[]', 1)
    `).run(
      c1?.id ?? null,
      c1?.brand_name || 'Trade Kings Zambia',
      c1?.sponsor_slide_title || 'Fresh Clean with Boom Force',
      c1?.sponsor_slide_body || 'Save up to K15 on 2kg Boom packs this week at Shoprite and Pick n Pay.',
      '/src/assets/images/advert_boom_detergent_1796492243783.jpg',
      'BOOMZOIN',
      1
    );

    db.prepare(`
      INSERT INTO radio_adverts (campaign_id, brand_name, title, body, image_url, claim_code, juzzup_reward, source_urls_json, is_active)
      VALUES (?, ?, ?, ?, ?, ?, ?, '[]', 1)
    `).run(
      c2?.id ?? null,
      c2?.brand_name || 'Zambeef Products',
      c2?.sponsor_slide_title || 'Zambeef Farm-Fresh Everyday',
      c2?.sponsor_slide_body || '100% Zambian-raised chicken & fresh Zammilk daily across Lusaka and Copperbelt.',
      '/src/assets/images/advert_zambeef_fresh_1796492244747.jpg',
      'ZAMFRESH',
      1
    );
  }
}

function ensureRadioChannelDefaults(db: DatabaseSync) {
  const themedCovers: Record<string, string> = {
    'zoin-music': '/src/assets/images/album_cairo_sunset_1796492241983.jpg',
    finance: '/src/assets/images/channel_finance_markets_1796551098895.jpg',
    agribusiness: '/src/assets/images/channel_agribusiness_harvest_1796551097337.jpg',
    'tech-startups': '/src/assets/images/channel_tech_startups_1796551098623.jpg',
    'campus-youth': '/src/assets/images/channel_grow_zambia_1796551099717.jpg',
    'copper-energy': '/src/assets/images/channel_green_economy_1796551098156.jpg',
    'sports-arena': '/src/assets/images/album_kitwe_lights_1796492243101.jpg',
    'gospel-inspiration': '/src/assets/images/album_zambezi_echo_1796492242480.jpg',
    'wellness-hustle': '/src/assets/images/channel_wellness_hustle_1796551100047.jpg',
    'town-hall': '/src/assets/images/album_muli_shani_1796492243991.jpg',
  };

  // Smoothly align legacy default slugs to the 10-channel Zoi Network lineup if present
  const existingSlugs = new Set(
    (db.prepare('SELECT slug FROM radio_channels').all() as Array<{ slug: string }>).map((r) => r.slug)
  );
  if (existingSlugs.has('grow-zambia') && !existingSlugs.has('campus-youth')) {
    db.prepare(`UPDATE radio_channels SET slug = 'campus-youth' WHERE slug = 'grow-zambia'`).run();
  }
  if (existingSlugs.has('green-economy') && !existingSlugs.has('copper-energy')) {
    db.prepare(`UPDATE radio_channels SET slug = 'copper-energy' WHERE slug = 'green-economy'`).run();
  }
  if (existingSlugs.has('arts-culture') && !existingSlugs.has('gospel-inspiration')) {
    db.prepare(`UPDATE radio_channels SET slug = 'gospel-inspiration' WHERE slug = 'arts-culture'`).run();
  }

  const upsert = db.prepare(`
    INSERT INTO radio_channels (
      slug, name, category, description, format, interaction_mode, dual_host,
      host_one_name, host_one_voice, host_two_name, host_two_voice,
      topic_prompt, accent_color, cover_image_url, sponsor_name, language_focus,
      active_listeners, music_interval_sec, is_active, sort_order
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    ON CONFLICT(slug) DO NOTHING
  `);

  const defaults: Array<[
    string,
    string,
    string,
    string,
    'music_mix' | 'podcast_talk',
    'ai_dual' | 'ai_live_interview',
    number,
    string,
    string,
    string | null,
    string | null,
    string,
    string,
    string,
    string | null,
    string,
    number,
    number,
    number,
  ]> = [
    [
      'zoin-music',
      'Zoi Zed Beats (Live Music Mix)',
      'Music & DJ',
      '24/7 Zambian music (Kalindula, Zed Hip-Hop, Afrobeats, Amapiano) with AI DJ trivia, charts & live artist call-ins.',
      'music_mix',
      'ai_dual',
      0,
      'DJ Mwape',
      'Puck',
      'Chipo Bwalya',
      'Kore',
      'Zambian Afro-Pop, Kalindula, Copperbelt beats, emerging local artists, and positive listener shout-outs.',
      '#FB923C',
      themedCovers['zoin-music'],
      'Trade Kings Vuka',
      'English / Bemba / Nyanja',
      142,
      180,
      1,
    ],
    [
      'finance',
      'Zoi Kwacha & Markets',
      'Finance',
      'LuSE updates, Bank of Zambia rates, FX trends, SME tax tips & personal finance co-host debates + banker call-ins.',
      'podcast_talk',
      'ai_dual',
      1,
      'Musonda Tembo',
      'Fenrir',
      'Chipo Bwalya',
      'Kore',
      'LuSE stock movements, Bank of Zambia monetary policy, Kwacha FX outlook, mobile money savings, T-Bills, and SME cashflow.',
      '#F59E0B',
      themedCovers.finance,
      'Zanaco Digital',
      'English',
      84,
      240,
      2,
    ],
    [
      'agribusiness',
      'Zoi Agri-Smart',
      'Agriculture',
      'Commodity prices (maize, soya, beef, dairy), weather alerts, input tips & live agronomist/farmer call-ins.',
      'podcast_talk',
      'ai_live_interview',
      1,
      'Musonda Tembo',
      'Fenrir',
      'Tasha Phiri',
      'Zephyr',
      'Zambian agribusiness, FRA maize & soya prices, solar drip irrigation, dairy/poultry cold chains, and livestock resilience.',
      '#84CC16',
      themedCovers.agribusiness,
      'Zambeef Farm Fresh',
      'English / Nyanja',
      76,
      240,
      3,
    ],
    [
      'tech-startups',
      'Zoi Tech & Hustle',
      'Tech & Startups',
      'AI tools, fintech, software startups, digital side-hustles & live Zambian founder spotlights.',
      'podcast_talk',
      'ai_live_interview',
      1,
      'Tasha Phiri',
      'Zephyr',
      'DJ Mwape',
      'Puck',
      'Zambian fintech apps, AI workflows for SMEs, software startups in Lusaka, and smartphone/low-data optimization hacks.',
      '#38BDF8',
      themedCovers['tech-startups'],
      null,
      'English',
      93,
      210,
      4,
    ],
    [
      'campus-youth',
      'Zoi Campus & Youth',
      'Campus & Youth',
      'UNZA, CBU & Mulungushi campus life, exam prep, scholarships, career advice, and student leader debates.',
      'podcast_talk',
      'ai_dual',
      1,
      'DJ Mwape',
      'Puck',
      'Tasha Phiri',
      'Zephyr',
      'UNZA, CBU, and Mulungushi campus news, HELSB bursaries, tech bootcamps, youth internships, and graduate careers.',
      '#10B981',
      themedCovers['campus-youth'],
      null,
      'English / Bemba',
      115,
      210,
      5,
    ],
    [
      'copper-energy',
      'Zoi Copper & Energy',
      'Mining & Energy',
      'Copperbelt & North-Western mining updates, solar/renewable energy solutions, and load-shedding uptime interviews.',
      'podcast_talk',
      'ai_dual',
      1,
      'Bungu Mutale',
      'Charon',
      'Chipo Bwalya',
      'Kore',
      'Copperbelt and Solwezi mining supply chains, commercial solar installations, ZESCO tariffs, and clean backup energy.',
      '#22C55E',
      themedCovers['copper-energy'],
      null,
      'English / Bemba',
      68,
      240,
      6,
    ],
    [
      'sports-arena',
      'Zoi Sports Arena',
      'Sports',
      'FAZ Super League, Chipolopolo, Premier League & Champions League analysis, boxing & live fan pundit call-ins.',
      'podcast_talk',
      'ai_live_interview',
      1,
      'DJ Mwape',
      'Puck',
      'Musonda Tembo',
      'Fenrir',
      'FAZ Super League fixtures, Chipolopolo AFCON/World Cup qualifiers, Zambian boxing nights, and European league tactics.',
      '#EF4444',
      themedCovers['sports-arena'],
      null,
      'English / Nyanja',
      128,
      180,
      7,
    ],
    [
      'gospel-inspiration',
      'Zoi Gospel & Inspiration',
      'Gospel & Inspiration',
      'Morning devotionals, uplifting motivational talks, community upliftment & live pastor or choir interviews.',
      'podcast_talk',
      'ai_dual',
      1,
      'Chipo Bwalya',
      'Kore',
      'Bungu Mutale',
      'Charon',
      'Morning devotionals, ethical leadership, family harmony, community upliftment, and Zambian choir stories.',
      '#A855F7',
      themedCovers['gospel-inspiration'],
      null,
      'English / Bemba',
      74,
      240,
      8,
    ],
    [
      'wellness-hustle',
      'Zoi Health & Wellness',
      'Health & Wellness',
      'Maternal health, fitness, nutrition, youth mental health & live clinic or pharmacist Q&As.',
      'podcast_talk',
      'ai_live_interview',
      1,
      'Chipo Bwalya',
      'Kore',
      'Tasha Phiri',
      'Zephyr',
      'Maternal health clinics, budget whole-food nutrition, youth mental wellbeing, community fitness, and pharmacy Q&As.',
      '#F43F5E',
      themedCovers['wellness-hustle'],
      null,
      'English / Nyanja',
      61,
      210,
      9,
    ],
    [
      'town-hall',
      'Zoi Town Hall (7 Languages)',
      'Civic & 7 Languages',
      'National headlines & civic discussions rotating across English, Bemba, Nyanja, Tonga, Lozi, Kaonde, Lunda & Luvale.',
      'podcast_talk',
      'ai_live_interview',
      1,
      'Musonda Tembo',
      'Fenrir',
      'Chipo Bwalya',
      'Kore',
      'National civic priorities, local council updates, consumer rights, and rural development in 7 Zambian languages + English.',
      '#EAB308',
      themedCovers['town-hall'],
      null,
      'Bemba / Nyanja / Tonga / Lozi',
      99,
      240,
      10,
    ],
  ];

  for (const row of defaults) {
    upsert.run(...row);
  }

  // Enforce strict rule: Zoin Live Music Mix is the ONLY music station; all others are podcast_talk
  db.prepare(`UPDATE radio_channels SET format = 'podcast_talk', dual_host = 1 WHERE slug != 'zoin-music' AND format != 'podcast_talk'`).run();

  // Keep default artwork domain-themed when using generic placeholders
  for (const [slug, cover] of Object.entries(themedCovers)) {
    if (slug === 'sports-arena' || slug === 'gospel-inspiration' || slug === 'town-hall' || slug === 'zoin-music') continue;
    db.prepare(
      `UPDATE radio_channels
       SET cover_image_url = ?
       WHERE slug = ? AND (cover_image_url IS NULL OR cover_image_url LIKE '/src/assets/images/album_%' OR cover_image_url LIKE '/src/assets/images/advert_%')`
    ).run(cover, slug);
  }
}

function ensureRadioChannelTopicDefaults(db: DatabaseSync) {
  const channels = db
    .prepare(`SELECT id, slug, format, interaction_mode, cover_image_url FROM radio_channels WHERE format = 'podcast_talk'`)
    .all() as Array<{
    id: number;
    slug: string;
    format: string;
    interaction_mode: string;
    cover_image_url: string | null;
  }>;

  const topicsBySlug: Record<string, Array<{ title: string; brief: string; mode?: 'ai_dual' | 'ai_live_interview' }>> = {
    finance: [
      {
        title: 'Kwacha Resilience, Mobile Money & T-Bills',
        brief: 'Unpacking Bank of Zambia policy rates, everyday Kwacha household budgeting, and how Zambians invest in Treasury Bills via mobile apps.',
        mode: 'ai_dual',
      },
      {
        title: 'Lusaka Stock Exchange & SME Growth Capital',
        brief: 'How retail investors evaluate LuSE consumer stocks and how Copperbelt SMEs structure cashflow for bank & microfinance growth.',
        mode: 'ai_dual',
      },
    ],
    agribusiness: [
      {
        title: 'Maize, Soya & Dairy Commodity Price Desk',
        brief: 'Live farm-gate price pulse across Chipata, Mkushi, and Mazabuka plus live agronomist call-in tips on fertilizer efficiency.',
        mode: 'ai_live_interview',
      },
      {
        title: 'Solar Drip Irrigation & Year-Round Harvests',
        brief: 'Practical numbers behind transitioning smallholder farms from seasonal rain-fed plots to irrigated horticulture & cold-chain delivery.',
        mode: 'ai_dual',
      },
    ],
    'tech-startups': [
      {
        title: 'Live Founder Interview: AI & Fintech in Lusaka',
        brief: 'Tasha Phiri hosts live tuned-in builders, developers, and listeners to discuss mobile payments, practical AI workflows, and tech talent.',
        mode: 'ai_live_interview',
      },
      {
        title: 'Building Offline-First Apps for Zambian Commerce',
        brief: 'Why low-data streaming, USSD bridges, and instant receipt scanning are unlocking digital inclusion across every province.',
        mode: 'ai_dual',
      },
    ],
    'campus-youth': [
      {
        title: 'UNZA & CBU Career Readiness + Scholarship Guide',
        brief: 'Practical steps for landing paid internships, coding fellowships, and HELSB/Commonwealth scholarships right out of Zambian universities.',
        mode: 'ai_dual',
      },
      {
        title: 'Live Campus Debate: Side-Hustles While Studying',
        brief: 'Student founders and campus leaders call in live to debate balancing lecture hall exams with campus delivery & digital businesses.',
        mode: 'ai_live_interview',
      },
    ],
    'copper-energy': [
      {
        title: 'Off-Grid Solar Mini-Grids & SME Uptime',
        brief: 'How commercial solar + lithium battery hubs keep barbershops, cold rooms, and Copperbelt machine shops online 24/7.',
        mode: 'ai_dual',
      },
      {
        title: 'Copperbelt & North-Western Mining Supply Chains',
        brief: 'Tracking local contractor opportunities around Kitwe, Chingola, and Solwezi with renewable engineering takeaways.',
        mode: 'ai_dual',
      },
    ],
    'sports-arena': [
      {
        title: 'FAZ Super League & Chipolopolo Tactical Call-In',
        brief: 'Pre-match breakdown of weekend Zambian Super League fixtures plus live fan & football analyst call-ins.',
        mode: 'ai_live_interview',
      },
      {
        title: 'Champions League, Premier League & Lusaka Boxing',
        brief: 'Two-host statistical debate covering European midweek matches alongside rising Zambian boxing contenders.',
        mode: 'ai_dual',
      },
    ],
    'gospel-inspiration': [
      {
        title: 'Morning Devotional & Purposeful Community Living',
        brief: 'Uplifting reflections on integrity, resilience, and neighborhood care before stepping into the workday.',
        mode: 'ai_dual',
      },
      {
        title: 'Choir Harmony & Youth Mentorship Spotlight',
        brief: 'Celebrating local Zambian gospel choirs, campus fellowships, and practical family encouragement.',
        mode: 'ai_live_interview',
      },
    ],
    'wellness-hustle': [
      {
        title: 'Maternal Health & Clinic Pharmacist Q&A',
        brief: 'Live health professional Q&A covering antenatal nutrition, malaria prevention, and everyday preventive wellness.',
        mode: 'ai_live_interview',
      },
      {
        title: 'High-Energy Nutrition & Mental Focus on a Budget',
        brief: 'Local whole-food meal prep, community running clubs in Lusaka, and sustainable work-life rest habits.',
        mode: 'ai_dual',
      },
    ],
    'town-hall': [
      {
        title: 'Multi-Language Civic Desk: Bemba, Nyanja & English',
        brief: 'Rotating provincial headlines covering roads, clean water councils, and consumer protections with live listener call-ins.',
        mode: 'ai_live_interview',
      },
      {
        title: 'Tonga, Lozi & North-Western Community Roundup',
        brief: 'Regional infrastructure, trade border updates in Livingstone & Kazungula, and civic feedback across all 10 provinces.',
        mode: 'ai_dual',
      },
    ],
  };

  const countForChannel = db.prepare(`SELECT COUNT(*) as c FROM radio_channel_topics WHERE channel_id = ?`);
  const insertTopic = db.prepare(`
    INSERT INTO radio_channel_topics (
      channel_id, title, topic_brief, hour_slot, interaction_mode, cover_image_url, sort_order, is_active
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 1)
  `);

  for (const ch of channels) {
    const existingForCh = (countForChannel.get(ch.id) as { c: number }).c;
    if (existingForCh > 0) continue;
    const list = topicsBySlug[ch.slug] || [
      {
        title: `${ch.slug.replace(/-/g, ' ')} Special Hour`,
        brief: 'In-depth Zambian and global insights tailored to listeners tuned in this hour.',
        mode: (ch.interaction_mode === 'ai_live_interview' ? 'ai_live_interview' : 'ai_dual') as 'ai_dual' | 'ai_live_interview',
      },
    ];
    list.forEach((item, idx) => {
      insertTopic.run(
        ch.id,
        item.title,
        item.brief,
        null,
        item.mode || null,
        ch.cover_image_url,
        idx + 1
      );
    });
  }
}

function ensureNetworkBookingsDefaults(db: DatabaseSync) {
  const guestCount = (db.prepare('SELECT COUNT(*) as c FROM live_guest_bookings').get() as { c: number }).c;
  if (guestCount === 0) {
    const techCh = db.prepare(`SELECT id FROM radio_channels WHERE slug = 'tech-startups' LIMIT 1`).get() as { id: number } | undefined;
    const agriCh = db.prepare(`SELECT id FROM radio_channels WHERE slug = 'agribusiness' LIMIT 1`).get() as { id: number } | undefined;
    const insGuest = db.prepare(`
      INSERT INTO live_guest_bookings (channel_id, guest_name, guest_role, topic_title, scheduled_window, invite_code, status, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    if (techCh) {
      insGuest.run(
        techCh.id,
        'Kabwe Mwansa',
        'Lusaka Fintech Founder',
        'AI & Mobile Money APIs for SMEs',
        '12:00–14:00 CAT',
        'ZOI-TECH-1200',
        'scheduled',
        'Midday Spotlight Founder Call-In'
      );
    }
    if (agriCh) {
      insGuest.run(
        agriCh.id,
        'Dr. Mulenga Zulu',
        'Lead Agronomist, Chongwe',
        'Solar Drip Irrigation ROI for 2026 Season',
        '17:00–20:00 CAT',
        'ZOI-AGRI-1700',
        'waiting_room',
        'Evening Drive Farmer Q&A'
      );
    }
  }

  const bookingCount = (db.prepare('SELECT COUNT(*) as c FROM ad_bookings').get() as { c: number }).c;
  if (bookingCount === 0) {
    const musicCh = db.prepare(`SELECT id FROM radio_channels WHERE slug = 'zoin-music' LIMIT 1`).get() as { id: number } | undefined;
    const finCh = db.prepare(`SELECT id FROM radio_channels WHERE slug = 'finance' LIMIT 1`).get() as { id: number } | undefined;
    const camps = db.prepare(`SELECT id, brand_name FROM campaigns WHERE status = 'active' ORDER BY id ASC LIMIT 2`).all() as Array<{ id: number; brand_name: string }>;
    const insAdBook = db.prepare(`
      INSERT INTO ad_bookings (campaign_id, brand_name, package_code, channel_id, daypart_tier, duration_sec, spot_count, price_zmw, status, cta_type, cta_value, payment_ref)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insAdBook.run(
      camps[0]?.id ?? null,
      camps[0]?.brand_name || 'Trade Kings Zambia',
      'sme_starter_boost',
      musicCh?.id ?? null,
      'morning_peak',
      30,
      60,
      6500,
      'active',
      'USSD',
      '*115*2026#',
      'DAI-ZMW-TK01'
    );
    insAdBook.run(
      camps[1]?.id ?? null,
      camps[1]?.brand_name || 'Zanaco Digital',
      'channel_naming_rights',
      finCh?.id ?? null,
      'evening_peak',
      30,
      180,
      45000,
      'active',
      'WHATSAPP',
      'https://wa.me/260971000222',
      'DAI-ZMW-ZN02'
    );
  }
}



import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function withTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // ignore rollback error if already aborted
    }
    throw err;
  }
}

export function getSettingNumber(db: DatabaseSync, key: string, fallback: number): number {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
  if (!row) return fallback;
  const parsed = Number(row.value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function getSettingString(db: DatabaseSync, key: string, fallback: string): string {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
  return row ? row.value : fallback;
}

export function writeAuditLog(
  db: DatabaseSync,
  actorUserId: number | null,
  actorRole: string,
  action: string,
  targetType: string,
  targetId: string | number,
  details: Record<string, unknown> = {}
) {
  db.prepare(`
    INSERT INTO audit_logs (actor_user_id, actor_role, action, target_type, target_id, details_json)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(actorUserId, actorRole, action, targetType, String(targetId), JSON.stringify(details));
}

export function createCampaignDraft(
  db: DatabaseSync,
  params: {
    brandUserId: number;
    brandName: string;
    title: string;
    description: string;
    budgetKwacha: number;
    juzzupPurchased: number;
    startsAt: string;
    endsAt: string;
    products: Array<{ productName: string; aliases: string[]; juzzupPerUnit?: number }>;
    sponsorSlideTitle?: string;
    sponsorSlideBody?: string;
    sponsorAudioCopy?: string;
  }
): number {
  return withTransaction(db, () => {
    if (params.budgetKwacha <= 0) throw new Error('Budget must be positive');
    if (params.juzzupPurchased <= 0) throw new Error('Juzzup quantity must be positive');
    if (!params.products.length) throw new Error('At least one product must be tracked');

    const feePct = getSettingNumber(db, 'management_fee_pct', 20);
    const gbuzzPerKwacha = getSettingNumber(db, 'gbuzz_per_kwacha', 10);

    const feeKwacha = round2((params.budgetKwacha * feePct) / 100);
    const poolKwacha = round2(params.budgetKwacha - feeKwacha);
    const poolGbuzzTotal = Math.floor(poolKwacha * gbuzzPerKwacha);

    const res = db.prepare(`
      INSERT INTO campaigns (
        brand_user_id, brand_name, title, description, status,
        budget_kwacha, management_fee_pct, management_fee_kwacha, reward_pool_kwacha,
        pool_gbuzz_total, juzzup_purchased, starts_at, ends_at,
        sponsor_slide_title, sponsor_slide_body, sponsor_audio_copy
      ) VALUES (?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      params.brandUserId,
      params.brandName,
      params.title,
      params.description,
      params.budgetKwacha,
      feePct,
      feeKwacha,
      poolKwacha,
      poolGbuzzTotal,
      params.juzzupPurchased,
      params.startsAt,
      params.endsAt,
      params.sponsorSlideTitle || null,
      params.sponsorSlideBody || null,
      params.sponsorAudioCopy || null
    );
    const campaignId = Number(res.lastInsertRowid);

    const insertProd = db.prepare('INSERT INTO campaign_products (campaign_id, product_name, aliases_json, juzzup_per_unit) VALUES (?, ?, ?, ?)');
    for (const p of params.products) {
      insertProd.run(campaignId, p.productName.trim(), JSON.stringify(p.aliases), p.juzzupPerUnit || 1);
    }

    return campaignId;
  });
}

export function payCampaignWithLovable(
  db: DatabaseSync,
  campaignId: number,
  brandUserId: number,
  paymentRef: string
) {
  return withTransaction(db, () => {
    const camp = db.prepare('SELECT * FROM campaigns WHERE id = ?').get(campaignId) as Record<string, unknown> | undefined;
    if (!camp) throw new Error('Campaign not found');
    if (Number(camp.brand_user_id) !== brandUserId) throw new Error('Forbidden');
    if (camp.status !== 'draft') throw new Error('Campaign is already paid or processed');

    db.prepare(`
      UPDATE campaigns
      SET status = 'paid_pending_approval', payment_ref = ?, paid_at = datetime('now')
      WHERE id = ?
    `).run(paymentRef, campaignId);

    db.prepare(`
      INSERT INTO ledger_entries (user_id, campaign_id, currency, delta, balance_after, entry_type, ref_type, ref_id, note)
      VALUES (?, ?, 'ZMW', ?, ?, 'CAMPAIGN_FUNDING_PAID', 'payment', ?, ?)
    `).run(
      brandUserId,
      campaignId,
      Number(camp.reward_pool_kwacha),
      Number(camp.reward_pool_kwacha),
      paymentRef,
      `Brand paid K${camp.budget_kwacha} (Fee K${camp.management_fee_kwacha}, Pool K${camp.reward_pool_kwacha})`
    );
  });
}

export function approveCampaign(db: DatabaseSync, adminId: number, campaignId: number) {
  return withTransaction(db, () => {
    const camp = db.prepare('SELECT * FROM campaigns WHERE id = ?').get(campaignId) as Record<string, unknown> | undefined;
    if (!camp) throw new Error('Campaign not found');
    if (camp.status !== 'paid_pending_approval') {
      throw new Error('Campaign must be paid before admin approval');
    }

    db.prepare(`
      UPDATE campaigns SET status = 'active', approved_at = datetime('now') WHERE id = ?
    `).run(campaignId);

    writeAuditLog(db, adminId, 'admin', 'APPROVE_CAMPAIGN', 'campaign', campaignId, {
      title: camp.title,
      budget_kwacha: camp.budget_kwacha,
      pool_gbuzz_total: camp.pool_gbuzz_total,
    });
  });
}

export function awardJuzzup(
  db: DatabaseSync,
  params: {
    userId: number;
    campaignId: number;
    juzzupAmount: number;
    entryType: string;
    refType: string;
    refId: string;
    note: string;
  }
): { newCampaignJuzzupBalance: number } {
  return withTransaction(db, () => {
    if (params.juzzupAmount <= 0) throw new Error('Juzzup amount must be positive');

    const camp = db.prepare('SELECT id, status, juzzup_purchased, juzzup_issued FROM campaigns WHERE id = ?').get(params.campaignId) as
      | { id: number; status: string; juzzup_purchased: number; juzzup_issued: number }
      | undefined;

    if (!camp) throw new Error('Campaign not found');
    if (camp.status !== 'active') throw new Error('Campaign is not active');
    if (camp.juzzup_issued + params.juzzupAmount > camp.juzzup_purchased) {
      throw new Error('Campaign Juzzup capacity reached');
    }

    db.prepare('UPDATE campaigns SET juzzup_issued = juzzup_issued + ? WHERE id = ?').run(params.juzzupAmount, params.campaignId);

    db.prepare(`
      INSERT INTO campaign_balances (user_id, campaign_id, juzzup_balance, gbuzz_balance)
      VALUES (?, ?, ?, 0)
      ON CONFLICT(user_id, campaign_id) DO UPDATE SET
        juzzup_balance = juzzup_balance + excluded.juzzup_balance,
        updated_at = datetime('now')
    `).run(params.userId, params.campaignId, params.juzzupAmount);

    const bal = db.prepare('SELECT juzzup_balance FROM campaign_balances WHERE user_id = ? AND campaign_id = ?').get(
      params.userId,
      params.campaignId
    ) as { juzzup_balance: number };

    db.prepare(`
      INSERT INTO ledger_entries (user_id, campaign_id, currency, delta, balance_after, entry_type, ref_type, ref_id, note)
      VALUES (?, ?, 'JUZZUP', ?, ?, ?, ?, ?, ?)
    `).run(
      params.userId,
      params.campaignId,
      params.juzzupAmount,
      bal.juzzup_balance,
      params.entryType,
      params.refType,
      params.refId,
      params.note
    );

    return { newCampaignJuzzupBalance: bal.juzzup_balance };
  });
}

export function getUserDailyGBuzzEarned(db: DatabaseSync, userId: number, dayKey: string): number {
  const row = db.prepare(`
    SELECT COALESCE(SUM(delta), 0) as total
    FROM ledger_entries
    WHERE user_id = ? AND currency = 'GBUZZ' AND delta > 0
      AND entry_type IN ('RADIO_LISTEN', 'SPONSOR_ENGAGE', 'BRAND_LIVE_WATCH')
      AND substr(created_at, 1, 10) = ?
  `).get(userId, dayKey) as { total: number };
  return row.total;
}

export function earnGBuzzSpendingJuzzup(
  db: DatabaseSync,
  params: {
    userId: number;
    campaignId: number;
    gbuzzAmount: number;
    juzzupSpent: number;
    entryType: string;
    refType: string;
    refId: string;
    note: string;
  }
): { juzzupBalance: number; campaignGbuzzBalance: number } {
  return withTransaction(db, () => {
    if (params.gbuzzAmount <= 0 || params.juzzupSpent <= 0) {
      throw new Error('Amounts must be positive');
    }

    const user = db.prepare('SELECT id, phone_verified FROM users WHERE id = ?').get(params.userId) as
      | { id: number; phone_verified: number }
      | undefined;
    if (!user) throw new Error('User not found');
    if (user.phone_verified !== 1) throw new Error('SMS phone verification required to earn GBuzz');

    const dailyCap = getSettingNumber(db, 'daily_gbuzz_cap', 150);
    const dayKey = new Date().toISOString().slice(0, 10);
    const earnedToday = getUserDailyGBuzzEarned(db, params.userId, dayKey);
    if (earnedToday + params.gbuzzAmount > dailyCap) {
      db.prepare('INSERT INTO fraud_flags (user_id, reason, severity) VALUES (?, ?, ?)').run(
        params.userId,
        `Daily GBuzz earning cap (${dailyCap}) exceeded attempt`,
        'medium'
      );
      throw new Error(`Daily GBuzz cap of ${dailyCap} reached`);
    }

    const camp = db.prepare(`
      SELECT id, status, pool_gbuzz_total, pool_gbuzz_issued, pool_gbuzz_inventory_spent
      FROM campaigns WHERE id = ?
    `).get(params.campaignId) as
      | { id: number; status: string; pool_gbuzz_total: number; pool_gbuzz_issued: number; pool_gbuzz_inventory_spent: number }
      | undefined;

    if (!camp) throw new Error('Campaign not found');
    if (camp.status !== 'active') throw new Error('Campaign is not active');
    if (camp.pool_gbuzz_issued + camp.pool_gbuzz_inventory_spent + params.gbuzzAmount > camp.pool_gbuzz_total) {
      throw new Error('Campaign reward pool exhausted');
    }

    const bal = db.prepare('SELECT juzzup_balance, gbuzz_balance FROM campaign_balances WHERE user_id = ? AND campaign_id = ?').get(
      params.userId,
      params.campaignId
    ) as { juzzup_balance: number; gbuzz_balance: number } | undefined;

    if (!bal || bal.juzzup_balance < params.juzzupSpent) {
      throw new Error('Insufficient active Juzzup for this campaign');
    }

    db.prepare(`
      UPDATE campaign_balances
      SET juzzup_balance = juzzup_balance - ?,
          gbuzz_balance = gbuzz_balance + ?,
          updated_at = datetime('now')
      WHERE user_id = ? AND campaign_id = ?
    `).run(params.juzzupSpent, params.gbuzzAmount, params.userId, params.campaignId);

    db.prepare('UPDATE campaigns SET pool_gbuzz_issued = pool_gbuzz_issued + ? WHERE id = ?').run(
      params.gbuzzAmount,
      params.campaignId
    );

    const updated = db.prepare('SELECT juzzup_balance, gbuzz_balance FROM campaign_balances WHERE user_id = ? AND campaign_id = ?').get(
      params.userId,
      params.campaignId
    ) as { juzzup_balance: number; gbuzz_balance: number };

    db.prepare(`
      INSERT INTO ledger_entries (user_id, campaign_id, currency, delta, balance_after, entry_type, ref_type, ref_id, note)
      VALUES (?, ?, 'JUZZUP', ?, ?, 'JUZZUP_SPENT_FOR_GBUZZ', ?, ?, ?)
    `).run(params.userId, params.campaignId, -params.juzzupSpent, updated.juzzup_balance, params.refType, params.refId, params.note);

    db.prepare(`
      INSERT INTO ledger_entries (user_id, campaign_id, currency, delta, balance_after, entry_type, ref_type, ref_id, note)
      VALUES (?, ?, 'GBUZZ', ?, ?, ?, ?, ?, ?)
    `).run(params.userId, params.campaignId, params.gbuzzAmount, updated.gbuzz_balance, params.entryType, params.refType, params.refId, params.note);

    return {
      juzzupBalance: updated.juzzup_balance,
      campaignGbuzzBalance: updated.gbuzz_balance,
    };
  });
}

export interface EscrowSource {
  sourceType: 'campaign' | 'main';
  campaignId: number | null;
  amountGbuzz: number;
}

/**
 * Deducts GBuzz spending Campaign balances first (preferred campaign or earliest-ending), then Main wallet.
 * Must be called inside an open transaction!
 */
export function deductGBuzzCampaignFirstInTx(
  db: DatabaseSync,
  params: {
    userId: number;
    amountGbuzz: number;
    preferredCampaignId?: number;
    entryType: string;
    refType: string;
    refId: string;
    note: string;
  }
): EscrowSource[] {
  if (params.amountGbuzz <= 0) throw new Error('Deduction amount must be positive');

  const campaignRows = db.prepare(`
    SELECT cb.campaign_id, cb.gbuzz_balance, c.ends_at
    FROM campaign_balances cb
    JOIN campaigns c ON c.id = cb.campaign_id
    WHERE cb.user_id = ? AND cb.gbuzz_balance > 0 AND c.status != 'settled'
    ORDER BY CASE WHEN cb.campaign_id = ? THEN 0 ELSE 1 END, c.ends_at ASC, cb.campaign_id ASC
  `).all(params.userId, params.preferredCampaignId || -1) as Array<{
    campaign_id: number;
    gbuzz_balance: number;
    ends_at: string;
  }>;

  const userRow = db.prepare('SELECT main_gbuzz_balance FROM users WHERE id = ?').get(params.userId) as
    | { main_gbuzz_balance: number }
    | undefined;
  if (!userRow) throw new Error('User not found');

  const totalCampaign = campaignRows.reduce((s, r) => s + r.gbuzz_balance, 0);
  if (totalCampaign + userRow.main_gbuzz_balance < params.amountGbuzz) {
    throw new Error('Insufficient GBuzz balance');
  }

  let remaining = params.amountGbuzz;
  const sources: EscrowSource[] = [];

  for (const row of campaignRows) {
    if (remaining <= 0) break;
    const take = Math.min(remaining, row.gbuzz_balance);
    if (take > 0) {
      db.prepare(`
        UPDATE campaign_balances
        SET gbuzz_balance = gbuzz_balance - ?, updated_at = datetime('now')
        WHERE user_id = ? AND campaign_id = ?
      `).run(take, params.userId, row.campaign_id);

      const after = row.gbuzz_balance - take;
      db.prepare(`
        INSERT INTO ledger_entries (user_id, campaign_id, currency, delta, balance_after, entry_type, ref_type, ref_id, note)
        VALUES (?, ?, 'GBUZZ', ?, ?, ?, ?, ?, ?)
      `).run(params.userId, row.campaign_id, -take, after, params.entryType, params.refType, params.refId, params.note);

      sources.push({ sourceType: 'campaign', campaignId: row.campaign_id, amountGbuzz: take });
      remaining -= take;
    }
  }

  if (remaining > 0) {
    db.prepare('UPDATE users SET main_gbuzz_balance = main_gbuzz_balance - ? WHERE id = ?').run(remaining, params.userId);
    const afterMain = userRow.main_gbuzz_balance - remaining;
    db.prepare(`
      INSERT INTO ledger_entries (user_id, campaign_id, currency, delta, balance_after, entry_type, ref_type, ref_id, note)
      VALUES (?, NULL, 'GBUZZ', ?, ?, ?, ?, ?, ?)
    `).run(params.userId, -remaining, afterMain, params.entryType, params.refType, params.refId, params.note);
    sources.push({ sourceType: 'main', campaignId: null, amountGbuzz: remaining });
  }

  return sources;
}

export function refundGBuzzSourcesInTx(
  db: DatabaseSync,
  params: {
    userId: number;
    sources: EscrowSource[];
    entryType: string;
    refType: string;
    refId: string;
    note: string;
  }
) {
  for (const s of params.sources) {
    if (s.sourceType === 'campaign' && s.campaignId !== null) {
      const camp = db.prepare('SELECT status FROM campaigns WHERE id = ?').get(s.campaignId) as { status: string } | undefined;
      if (camp && camp.status !== 'settled') {
        db.prepare(`
          INSERT INTO campaign_balances (user_id, campaign_id, juzzup_balance, gbuzz_balance)
          VALUES (?, ?, 0, ?)
          ON CONFLICT(user_id, campaign_id) DO UPDATE SET
            gbuzz_balance = gbuzz_balance + excluded.gbuzz_balance,
            updated_at = datetime('now')
        `).run(params.userId, s.campaignId, s.amountGbuzz);

        const after = (
          db.prepare('SELECT gbuzz_balance FROM campaign_balances WHERE user_id = ? AND campaign_id = ?').get(
            params.userId,
            s.campaignId
          ) as { gbuzz_balance: number }
        ).gbuzz_balance;

        db.prepare(`
          INSERT INTO ledger_entries (user_id, campaign_id, currency, delta, balance_after, entry_type, ref_type, ref_id, note)
          VALUES (?, ?, 'GBUZZ', ?, ?, ?, ?, ?, ?)
        `).run(params.userId, s.campaignId, s.amountGbuzz, after, params.entryType, params.refType, params.refId, params.note);
        continue;
      }
    }

    // Fallback to Main wallet if originally Main or if the campaign has already settled
    db.prepare('UPDATE users SET main_gbuzz_balance = main_gbuzz_balance + ? WHERE id = ?').run(s.amountGbuzz, params.userId);
    const afterMain = (db.prepare('SELECT main_gbuzz_balance FROM users WHERE id = ?').get(params.userId) as { main_gbuzz_balance: number }).main_gbuzz_balance;

    db.prepare(`
      INSERT INTO ledger_entries (user_id, campaign_id, currency, delta, balance_after, entry_type, ref_type, ref_id, note)
      VALUES (?, NULL, 'GBUZZ', ?, ?, ?, ?, ?, ?)
    `).run(params.userId, s.amountGbuzz, afterMain, params.entryType, params.refType, params.refId, params.note);
  }
}

export function placeOrRaiseBid(
  db: DatabaseSync,
  params: { userId: number; itemId: number; amountGbuzz: number }
): { bidId: number; amountGbuzz: number; escrowDelta: number; sources: EscrowSource[] } {
  return withTransaction(db, () => {
    const user = db.prepare('SELECT id, phone_verified FROM users WHERE id = ?').get(params.userId) as
      | { id: number; phone_verified: number }
      | undefined;
    if (!user) throw new Error('User not found');
    if (user.phone_verified !== 1) throw new Error('SMS phone verification is required to bid');

    const item = db.prepare('SELECT * FROM marketplace_items WHERE id = ?').get(params.itemId) as
      | {
          id: number;
          campaign_id: number;
          title: string;
          quantity: number;
          reserve_gbuzz: number;
          round_number: number;
          round_ends_at: string;
          status: string;
        }
      | undefined;

    if (!item) throw new Error('Marketplace item not found');
    if (item.status !== 'open') throw new Error('Bidding round is closed');
    if (new Date(item.round_ends_at).getTime() <= Date.now()) {
      throw new Error('This round has already ended');
    }
    if (!Number.isInteger(params.amountGbuzz) || params.amountGbuzz < item.reserve_gbuzz) {
      throw new Error(`Bid must be at least ${item.reserve_gbuzz} GBuzz`);
    }

    const existing = db.prepare(`
      SELECT id, amount_gbuzz, escrow_gbuzz, status
      FROM bids
      WHERE item_id = ? AND round_number = ? AND user_id = ?
    `).get(item.id, item.round_number, params.userId) as
      | { id: number; amount_gbuzz: number; escrow_gbuzz: number; status: string }
      | undefined;

    if (existing) {
      if (params.amountGbuzz <= existing.amount_gbuzz) {
        throw new Error(`New bid must be strictly higher than your current bid (${existing.amount_gbuzz} GBuzz)`);
      }
      const delta = params.amountGbuzz - existing.amount_gbuzz;
      const sources = deductGBuzzCampaignFirstInTx(db, {
        userId: params.userId,
        amountGbuzz: delta,
        preferredCampaignId: item.campaign_id,
        entryType: 'BID_ESCROW_RAISE',
        refType: 'marketplace_item',
        refId: String(item.id),
        note: `Raised sealed bid on ${item.title} (Round ${item.round_number}) to ${params.amountGbuzz} GBuzz`,
      });

      db.prepare(`
        UPDATE bids
        SET amount_gbuzz = ?, escrow_gbuzz = escrow_gbuzz + ?, placed_at = datetime('now'), updated_at = datetime('now')
        WHERE id = ?
      `).run(params.amountGbuzz, delta, existing.id);

      const insertSource = db.prepare('INSERT INTO bid_escrow_sources (bid_id, source_type, campaign_id, amount_gbuzz) VALUES (?, ?, ?, ?)');
      for (const s of sources) {
        insertSource.run(existing.id, s.sourceType, s.campaignId, s.amountGbuzz);
      }

      return { bidId: existing.id, amountGbuzz: params.amountGbuzz, escrowDelta: delta, sources };
    } else {
      const sources = deductGBuzzCampaignFirstInTx(db, {
        userId: params.userId,
        amountGbuzz: params.amountGbuzz,
        preferredCampaignId: item.campaign_id,
        entryType: 'BID_ESCROW',
        refType: 'marketplace_item',
        refId: String(item.id),
        note: `Placed sealed bid on ${item.title} (Round ${item.round_number}) for ${params.amountGbuzz} GBuzz`,
      });

      const res = db.prepare(`
        INSERT INTO bids (item_id, round_number, user_id, amount_gbuzz, escrow_gbuzz, status)
        VALUES (?, ?, ?, ?, ?, 'active')
      `).run(item.id, item.round_number, params.userId, params.amountGbuzz, params.amountGbuzz);
      const bidId = Number(res.lastInsertRowid);

      const insertSource = db.prepare('INSERT INTO bid_escrow_sources (bid_id, source_type, campaign_id, amount_gbuzz) VALUES (?, ?, ?, ?)');
      for (const s of sources) {
        insertSource.run(bidId, s.sourceType, s.campaignId, s.amountGbuzz);
      }

      return { bidId, amountGbuzz: params.amountGbuzz, escrowDelta: params.amountGbuzz, sources };
    }
  });
}

export function closeMarketplaceRound(
  db: DatabaseSync,
  params: { itemId: number; actorUserId: number | null; actorRole: string }
): {
  winnersCount: number;
  refundedCount: number;
  rolledOverQuantity: number;
  newRoundNumber: number | null;
} {
  return withTransaction(db, () => {
    const item = db.prepare('SELECT * FROM marketplace_items WHERE id = ?').get(params.itemId) as
      | {
          id: number;
          title: string;
          quantity: number;
          round_number: number;
          status: string;
          last_win_min_gbuzz: number | null;
          last_win_max_gbuzz: number | null;
        }
      | undefined;

    if (!item) throw new Error('Marketplace item not found');
    if (item.status !== 'open') {
      return { winnersCount: 0, refundedCount: 0, rolledOverQuantity: 0, newRoundNumber: null };
    }

    const bids = db.prepare(`
      SELECT id, user_id, amount_gbuzz, escrow_gbuzz, placed_at
      FROM bids
      WHERE item_id = ? AND round_number = ? AND status = 'active'
      ORDER BY amount_gbuzz DESC, placed_at ASC, id ASC
    `).all(item.id, item.round_number) as Array<{
      id: number;
      user_id: number;
      amount_gbuzz: number;
      escrow_gbuzz: number;
      placed_at: string;
    }>;

    const winners = bids.slice(0, item.quantity);
    const losers = bids.slice(item.quantity);

    for (const w of winners) {
      const code = `ZOIN-${item.id}R${item.round_number}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      db.prepare(`
        UPDATE bids
        SET status = 'won', escrow_gbuzz = 0, collection_code = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(code, w.id);
    }

    for (const l of losers) {
      const srcRows = db.prepare('SELECT source_type, campaign_id, amount_gbuzz FROM bid_escrow_sources WHERE bid_id = ?').all(l.id) as Array<{
        source_type: 'campaign' | 'main';
        campaign_id: number | null;
        amount_gbuzz: number;
      }>;
      const sources: EscrowSource[] = srcRows.map((r) => ({
        sourceType: r.source_type,
        campaignId: r.campaign_id,
        amountGbuzz: r.amount_gbuzz,
      }));
      refundGBuzzSourcesInTx(db, {
        userId: l.user_id,
        sources,
        entryType: 'BID_LOST_REFUND',
        refType: 'bid',
        refId: String(l.id),
        note: `Automatic refund for ${item.title} (Round ${item.round_number})`,
      });
      db.prepare(`UPDATE bids SET status = 'lost_refunded', escrow_gbuzz = 0, updated_at = datetime('now') WHERE id = ?`).run(l.id);
    }

    const winMin = winners.length ? Math.min(...winners.map((w) => w.amount_gbuzz)) : item.last_win_min_gbuzz;
    const winMax = winners.length ? Math.max(...winners.map((w) => w.amount_gbuzz)) : item.last_win_max_gbuzz;
    const remainingQty = item.quantity - winners.length;

    let newRoundNumber: number | null = null;
    if (remainingQty > 0) {
      const roundHours = getSettingNumber(db, 'default_round_hours', 24);
      const nextEnds = new Date(Date.now() + roundHours * 3600_000).toISOString();
      newRoundNumber = item.round_number + 1;
      db.prepare(`
        UPDATE marketplace_items
        SET quantity = ?, round_number = ?, round_ends_at = ?, status = 'open',
            last_win_min_gbuzz = ?, last_win_max_gbuzz = ?
        WHERE id = ?
      `).run(remainingQty, newRoundNumber, nextEnds, winMin, winMax, item.id);
    } else {
      db.prepare(`
        UPDATE marketplace_items
        SET status = 'closed', last_win_min_gbuzz = ?, last_win_max_gbuzz = ?
        WHERE id = ?
      `).run(winMin, winMax, item.id);
    }

    writeAuditLog(db, params.actorUserId, params.actorRole, 'SETTLE_MARKETPLACE_ROUND', 'marketplace_item', item.id, {
      closedRound: item.round_number,
      winnersCount: winners.length,
      refundedCount: losers.length,
      rolledOverQuantity: remainingQty,
      newRoundNumber,
    });

    return {
      winnersCount: winners.length,
      refundedCount: losers.length,
      rolledOverQuantity: remainingQty,
      newRoundNumber,
    };
  });
}

export function settleCampaign(db: DatabaseSync, campaignId: number, adminId: number): { transferredGbuzz: number; usersUpdated: number } {
  return withTransaction(db, () => {
    const camp = db.prepare('SELECT id, title, status FROM campaigns WHERE id = ?').get(campaignId) as
      | { id: number; title: string; status: string }
      | undefined;
    if (!camp) throw new Error('Campaign not found');
    if (camp.status === 'settled') throw new Error('Campaign is already settled');

    const balances = db.prepare(`
      SELECT user_id, gbuzz_balance, juzzup_balance
      FROM campaign_balances
      WHERE campaign_id = ? AND (gbuzz_balance > 0 OR juzzup_balance > 0)
    `).all(campaignId) as Array<{ user_id: number; gbuzz_balance: number; juzzup_balance: number }>;

    let transferredGbuzz = 0;
    let usersUpdated = 0;

    for (const b of balances) {
      if (b.gbuzz_balance > 0) {
        db.prepare('UPDATE users SET main_gbuzz_balance = main_gbuzz_balance + ? WHERE id = ?').run(b.gbuzz_balance, b.user_id);
        const mainAfter = (db.prepare('SELECT main_gbuzz_balance FROM users WHERE id = ?').get(b.user_id) as { main_gbuzz_balance: number }).main_gbuzz_balance;

        db.prepare(`
          INSERT INTO ledger_entries (user_id, campaign_id, currency, delta, balance_after, entry_type, ref_type, ref_id, note)
          VALUES (?, ?, 'GBUZZ', ?, ?, 'CAMPAIGN_SETTLE_OUT', 'campaign', ?, ?)
        `).run(b.user_id, campaignId, -b.gbuzz_balance, 0, String(campaignId), `Campaign "${camp.title}" settled -> moved to Main wallet`);

        db.prepare(`
          INSERT INTO ledger_entries (user_id, campaign_id, currency, delta, balance_after, entry_type, ref_type, ref_id, note)
          VALUES (?, NULL, 'GBUZZ', ?, ?, 'CAMPAIGN_SETTLE_TRANSFER', 'campaign', ?, ?)
        `).run(b.user_id, b.gbuzz_balance, mainAfter, String(campaignId), `Transferred from settled campaign "${camp.title}"`);

        transferredGbuzz += b.gbuzz_balance;
        usersUpdated += 1;
      }

      if (b.juzzup_balance > 0) {
        db.prepare(`
          INSERT INTO ledger_entries (user_id, campaign_id, currency, delta, balance_after, entry_type, ref_type, ref_id, note)
          VALUES (?, ?, 'JUZZUP', ?, 0, 'CAMPAIGN_SETTLE_JUZZUP_EXPIRE', 'campaign', ?, ?)
        `).run(b.user_id, campaignId, -b.juzzup_balance, String(campaignId), `Campaign "${camp.title}" settled`);
      }

      db.prepare(`
        UPDATE campaign_balances
        SET gbuzz_balance = 0, juzzup_balance = 0, updated_at = datetime('now')
        WHERE user_id = ? AND campaign_id = ?
      `).run(b.user_id, campaignId);
    }

    db.prepare(`UPDATE campaigns SET status = 'settled', settled_at = datetime('now') WHERE id = ?`).run(campaignId);
    writeAuditLog(db, adminId, 'admin', 'SETTLE_CAMPAIGN', 'campaign', campaignId, {
      title: camp.title,
      transferredGbuzz,
      usersUpdated,
    });

    return { transferredGbuzz, usersUpdated };
  });
}

export function getBackedLiabilitySummary(db: DatabaseSync) {
  const poolRow = db.prepare(`
    SELECT COALESCE(SUM(reward_pool_kwacha), 0) as total_pool_kwacha
    FROM campaigns
    WHERE status IN ('active', 'paused', 'settled')
  `).get() as { total_pool_kwacha: number };

  const paidRow = db.prepare(`
    SELECT COALESCE(SUM(kwacha_amount), 0) as paid_kwacha
    FROM cashout_requests
    WHERE status IN ('approved', 'paid')
  `).get() as { paid_kwacha: number };

  const pendingRow = db.prepare(`
    SELECT COALESCE(SUM(kwacha_amount), 0) as pending_kwacha
    FROM cashout_requests
    WHERE status = 'pending'
  `).get() as { pending_kwacha: number };

  const available = Math.max(0, round2(poolRow.total_pool_kwacha - paidRow.paid_kwacha - pendingRow.pending_kwacha));
  return {
    totalBackedPoolKwacha: round2(poolRow.total_pool_kwacha),
    paidCashoutsKwacha: round2(paidRow.paid_kwacha),
    pendingCashoutsKwacha: round2(pendingRow.pending_kwacha),
    availableLiabilityKwacha: available,
  };
}

export function requestCashout(
  db: DatabaseSync,
  params: { userId: number; provider: 'MTN' | 'AIRTEL'; phone: string; gbuzzAmount: number }
): { cashoutId: number; kwachaAmount: number } {
  return withTransaction(db, () => {
    const user = db.prepare('SELECT id, phone_verified, main_gbuzz_balance FROM users WHERE id = ?').get(params.userId) as
      | { id: number; phone_verified: number; main_gbuzz_balance: number }
      | undefined;

    if (!user) throw new Error('User not found');
    if (user.phone_verified !== 1) throw new Error('SMS phone verification required before cashing out');
    if (!/^\+260(9[567]|7[567])\d{7}$/.test(params.phone)) {
      throw new Error('Phone must be a valid Zambian MTN, Airtel, or Zamtel +260 number (e.g. +260971234567)');
    }

    const minCashout = getSettingNumber(db, 'min_cashout_gbuzz', 50);
    const gbuzzPerKwacha = getSettingNumber(db, 'gbuzz_per_kwacha', 10);

    if (!Number.isInteger(params.gbuzzAmount) || params.gbuzzAmount < minCashout) {
      throw new Error(`Minimum cash-out is ${minCashout} Main GBuzz`);
    }
    if (user.main_gbuzz_balance < params.gbuzzAmount) {
      throw new Error('Insufficient Main GBuzz balance');
    }

    const kwachaAmount = round2(params.gbuzzAmount / gbuzzPerKwacha);
    const liability = getBackedLiabilitySummary(db);
    if (kwachaAmount > liability.availableLiabilityKwacha) {
      throw new Error(`Requested cash-out (K${kwachaAmount}) exceeds available backed liability (K${liability.availableLiabilityKwacha})`);
    }

    db.prepare('UPDATE users SET main_gbuzz_balance = main_gbuzz_balance - ? WHERE id = ?').run(params.gbuzzAmount, params.userId);
    const afterMain = user.main_gbuzz_balance - params.gbuzzAmount;

    const res = db.prepare(`
      INSERT INTO cashout_requests (user_id, provider, phone, gbuzz_amount, kwacha_amount, status)
      VALUES (?, ?, ?, ?, ?, 'pending')
    `).run(params.userId, params.provider, params.phone, params.gbuzzAmount, kwachaAmount);
    const cashoutId = Number(res.lastInsertRowid);

    db.prepare(`
      INSERT INTO ledger_entries (user_id, campaign_id, currency, delta, balance_after, entry_type, ref_type, ref_id, note)
      VALUES (?, NULL, 'GBUZZ', ?, ?, 'CASHOUT_HOLD', 'cashout', ?, ?)
    `).run(params.userId, -params.gbuzzAmount, afterMain, String(cashoutId), `${params.provider} cash-out request K${kwachaAmount.toFixed(2)}`);

    return { cashoutId, kwachaAmount };
  });
}

export function processCashoutAdmin(
  db: DatabaseSync,
  params: { cashoutId: number; adminId: number; action: 'approve' | 'reject' | 'mark_paid'; note?: string; payoutRef?: string }
) {
  return withTransaction(db, () => {
    const req = db.prepare('SELECT * FROM cashout_requests WHERE id = ?').get(params.cashoutId) as
      | { id: number; user_id: number; gbuzz_amount: number; kwacha_amount: number; status: string; provider: string; phone: string }
      | undefined;
    if (!req) throw new Error('Cash-out request not found');

    if (params.action === 'approve') {
      if (req.status !== 'pending') throw new Error('Only pending requests can be approved');
      const liability = getBackedLiabilitySummary(db);
      // Note: req.kwacha_amount is already counted in pendingCashoutsKwacha, so total available + req >= req
      if (req.kwacha_amount > liability.availableLiabilityKwacha + req.kwacha_amount) {
        throw new Error('Backed liability check failed');
      }
      db.prepare(`
        UPDATE cashout_requests
        SET status = 'approved', admin_note = ?, reviewed_by = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(params.note || 'Approved for mobile money payout', params.adminId, req.id);
    } else if (params.action === 'mark_paid') {
      if (req.status !== 'approved' && req.status !== 'pending') {
        throw new Error('Request must be pending or approved to mark paid');
      }
      const pRef = params.payoutRef || `MOMO-${req.provider}-${Date.now()}`;
      db.prepare(`
        UPDATE cashout_requests
        SET status = 'paid', payout_ref = ?, admin_note = COALESCE(?, admin_note), reviewed_by = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(pRef, params.note || null, params.adminId, req.id);
    } else if (params.action === 'reject') {
      if (req.status !== 'pending' && req.status !== 'approved') {
        throw new Error('Already finalized cash-out cannot be rejected');
      }
      db.prepare('UPDATE users SET main_gbuzz_balance = main_gbuzz_balance + ? WHERE id = ?').run(req.gbuzz_amount, req.user_id);
      const after = (db.prepare('SELECT main_gbuzz_balance FROM users WHERE id = ?').get(req.user_id) as { main_gbuzz_balance: number }).main_gbuzz_balance;

      db.prepare(`
        UPDATE cashout_requests
        SET status = 'rejected', admin_note = ?, reviewed_by = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(params.note || 'Rejected and refunded to Main wallet', params.adminId, req.id);

      db.prepare(`
        INSERT INTO ledger_entries (user_id, campaign_id, currency, delta, balance_after, entry_type, ref_type, ref_id, note)
        VALUES (?, NULL, 'GBUZZ', ?, ?, 'CASHOUT_REJECT_REFUND', 'cashout', ?, ?)
      `).run(req.user_id, req.gbuzz_amount, after, String(req.id), `Refunded rejected cash-out (${params.note || 'Admin rejected'})`);
    }

    writeAuditLog(db, params.adminId, 'admin', `CASHOUT_${params.action.toUpperCase()}`, 'cashout_request', req.id, {
      kwacha: req.kwacha_amount,
      gbuzz: req.gbuzz_amount,
      note: params.note || null,
    });
  });
}

export function buyInventoryAgainstPool(
  db: DatabaseSync,
  params: {
    adminId: number;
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
  }
): number {
  return withTransaction(db, () => {
    const camp = db.prepare(`
      SELECT id, status, pool_gbuzz_total, pool_gbuzz_issued, pool_gbuzz_inventory_spent
      FROM campaigns WHERE id = ?
    `).get(params.campaignId) as
      | { id: number; status: string; pool_gbuzz_total: number; pool_gbuzz_issued: number; pool_gbuzz_inventory_spent: number }
      | undefined;

    if (!camp) throw new Error('Campaign not found');
    if (camp.status !== 'active') throw new Error('Campaign must be active to purchase inventory');
    if (camp.pool_gbuzz_issued + camp.pool_gbuzz_inventory_spent + params.costGbuzzFromPool > camp.pool_gbuzz_total) {
      throw new Error('Blocked: inventory purchase exceeds campaign reward pool');
    }

    db.prepare('UPDATE campaigns SET pool_gbuzz_inventory_spent = pool_gbuzz_inventory_spent + ? WHERE id = ?').run(
      params.costGbuzzFromPool,
      params.campaignId
    );

    const hours = params.roundHours || getSettingNumber(db, 'default_round_hours', 24);
    const endsAt = new Date(Date.now() + hours * 3600_000).toISOString();

    const res = db.prepare(`
      INSERT INTO marketplace_items (
        campaign_id, title, description, category, image_motif,
        quantity, reserve_gbuzz, cost_gbuzz_from_pool, collection_instructions,
        round_number, round_ends_at, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 'open')
    `).run(
      params.campaignId,
      params.title,
      params.description,
      params.category,
      params.imageMotif,
      params.quantity,
      params.reserveGbuzz,
      params.costGbuzzFromPool,
      params.collectionInstructions,
      endsAt
    );
    const itemId = Number(res.lastInsertRowid);

    db.prepare(`
      INSERT INTO ledger_entries (user_id, campaign_id, currency, delta, balance_after, entry_type, ref_type, ref_id, note)
      VALUES (?, ?, 'GBUZZ', ?, ?, 'INVENTORY_PURCHASE', 'marketplace_item', ?, ?)
    `).run(
      params.adminId,
      params.campaignId,
      -params.costGbuzzFromPool,
      camp.pool_gbuzz_total - (camp.pool_gbuzz_issued + camp.pool_gbuzz_inventory_spent + params.costGbuzzFromPool),
      String(itemId),
      `Purchased ${params.quantity}x ${params.title} against campaign pool`
    );

    writeAuditLog(db, params.adminId, 'admin', 'BUY_INVENTORY', 'marketplace_item', itemId, {
      campaignId: params.campaignId,
      costGbuzzFromPool: params.costGbuzzFromPool,
      quantity: params.quantity,
    });

    return itemId;
  });
}

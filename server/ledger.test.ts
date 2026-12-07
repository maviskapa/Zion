import test from 'node:test';
import assert from 'node:assert/strict';
import { createDatabase, hashPassword } from './db.ts';
import {
  createCampaignDraft,
  payCampaignWithLovable,
  approveCampaign,
  awardJuzzup,
  earnGBuzzSpendingJuzzup,
  placeOrRaiseBid,
  closeMarketplaceRound,
  settleCampaign,
  requestCashout,
  processCashoutAdmin,
  buyInventoryAgainstPool,
  getBackedLiabilitySummary,
} from './ledger.ts';

function setupTestEnv() {
  const db = createDatabase(':memory:');
  const pass = hashPassword('test1234');

  const adminId = Number(
    db.prepare(`INSERT INTO users (display_name, email, phone, phone_verified, role, password_hash, password_salt, qr_token)
                VALUES ('Admin', 'admin@test.zm', '+260970000001', 1, 'admin', ?, ?, 'QR-ADM')`)
      .run(pass.hash, pass.salt).lastInsertRowid
  );
  const brandId = Number(
    db.prepare(`INSERT INTO users (display_name, email, phone, phone_verified, role, password_hash, password_salt, company_name, qr_token)
                VALUES ('Brand', 'brand@test.zm', '+260970000002', 1, 'brand', ?, ?, 'TestCo', 'QR-BRD')`)
      .run(pass.hash, pass.salt).lastInsertRowid
  );
  const u1 = Number(
    db.prepare(`INSERT INTO users (display_name, email, phone, phone_verified, role, password_hash, password_salt, main_gbuzz_balance, qr_token)
                VALUES ('Shopper 1', 's1@test.zm', '+260971111111', 1, 'shopper', ?, ?, 20, 'QR-S1')`)
      .run(pass.hash, pass.salt).lastInsertRowid
  );
  const u2 = Number(
    db.prepare(`INSERT INTO users (display_name, email, phone, phone_verified, role, password_hash, password_salt, main_gbuzz_balance, qr_token)
                VALUES ('Shopper 2', 's2@test.zm', '+260972222222', 1, 'shopper', ?, ?, 100, 'QR-S2')`)
      .run(pass.hash, pass.salt).lastInsertRowid
  );
  const u3 = Number(
    db.prepare(`INSERT INTO users (display_name, email, phone, phone_verified, role, password_hash, password_salt, main_gbuzz_balance, qr_token)
                VALUES ('Shopper 3', 's3@test.zm', '+260973333333', 1, 'shopper', ?, ?, 100, 'QR-S3')`)
      .run(pass.hash, pass.salt).lastInsertRowid
  );

  return { db, adminId, brandId, u1, u2, u3 };
}

test('Campaign 20/80 split, Juzzup cap, and Reward Pool GBuzz cap are strictly enforced in DB', () => {
  const { db, adminId, brandId, u1 } = setupTestEnv();
  const cId = createCampaignDraft(db, {
    brandUserId: brandId,
    brandName: 'TestCo',
    title: 'Small Budget Test',
    description: 'Testing strict DB caps',
    budgetKwacha: 100, // 20% fee = K20, 80% pool = K80 -> 800 GBuzz total
    juzzupPurchased: 3,
    startsAt: new Date().toISOString(),
    endsAt: new Date(Date.now() + 86400_000).toISOString(),
    products: [{ productName: 'Test Soap', aliases: ['SOAP'] }],
  });

  payCampaignWithLovable(db, cId, brandId, 'PAY-1');
  approveCampaign(db, adminId, cId);

  const camp = db.prepare('SELECT * FROM campaigns WHERE id = ?').get(cId) as Record<string, number>;
  assert.equal(camp.management_fee_kwacha, 20);
  assert.equal(camp.reward_pool_kwacha, 80);
  assert.equal(camp.pool_gbuzz_total, 800);

  // Award 3 Juzzup (allowed)
  awardJuzzup(db, {
    userId: u1,
    campaignId: cId,
    juzzupAmount: 3,
    entryType: 'RECEIPT_VERIFIED',
    refType: 'receipt',
    refId: '1',
    note: '3 units',
  });

  // Attempting to award 1 more Juzzup must fail
  assert.throws(() => {
    awardJuzzup(db, {
      userId: u1,
      campaignId: cId,
      juzzupAmount: 1,
      entryType: 'RECEIPT_VERIFIED',
      refType: 'receipt',
      refId: '2',
      note: 'Over cap',
    });
  }, /capacity/i);

  // DB trigger directly blocks raw SQL over-issuance too
  assert.throws(() => {
    db.prepare('UPDATE campaigns SET juzzup_issued = 4 WHERE id = ?').run(cId);
  }, /JUZZUP_CAP_EXCEEDED/);

  // Buying inventory exceeding pool_gbuzz_total (800) must be blocked
  assert.throws(() => {
    buyInventoryAgainstPool(db, {
      adminId,
      campaignId: cId,
      title: 'Too Expensive Item',
      description: 'Should fail',
      category: 'Test',
      imageMotif: 'powerbank',
      quantity: 1,
      reserveGbuzz: 50,
      costGbuzzFromPool: 801,
      collectionInstructions: 'Hub',
    });
  }, /exceeds campaign reward pool/i);

  // Spend 1 Juzzup to earn 100 GBuzz
  const earned = earnGBuzzSpendingJuzzup(db, {
    userId: u1,
    campaignId: cId,
    gbuzzAmount: 100,
    juzzupSpent: 1,
    entryType: 'RADIO_LISTEN',
    refType: 'radio',
    refId: '1',
    note: 'Listening reward',
  });
  assert.equal(earned.juzzupBalance, 2);
  assert.equal(earned.campaignGbuzzBalance, 100);
});

test('Sealed-bid escrow spends campaign GBuzz first, ties break by earliest bid, losers refund, unsold roll over', () => {
  const { db, adminId, brandId, u1, u2, u3 } = setupTestEnv();
  const cId = createCampaignDraft(db, {
    brandUserId: brandId,
    brandName: 'TestCo',
    title: 'Escrow Campaign',
    description: 'Testing marketplace escrow',
    budgetKwacha: 500, // pool = K400 = 4000 GBuzz
    juzzupPurchased: 50,
    startsAt: new Date().toISOString(),
    endsAt: new Date(Date.now() + 86400_000).toISOString(),
    products: [{ productName: 'Item A', aliases: [] }],
  });
  payCampaignWithLovable(db, cId, brandId, 'PAY-ESC');
  approveCampaign(db, adminId, cId);

  awardJuzzup(db, { userId: u1, campaignId: cId, juzzupAmount: 10, entryType: 'CODE', refType: 'code', refId: '1', note: 'test' });
  earnGBuzzSpendingJuzzup(db, { userId: u1, campaignId: cId, gbuzzAmount: 50, juzzupSpent: 5, entryType: 'RADIO_LISTEN', refType: 'r', refId: '1', note: 'listen' });
  // u1 now has 50 campaign GBuzz + 20 Main GBuzz = 70 total

  const itemId = buyInventoryAgainstPool(db, {
    adminId,
    campaignId: cId,
    title: 'Solar Torch',
    description: 'Bright LED',
    category: 'Home',
    imageMotif: 'powerbank',
    quantity: 2, // 2 units
    reserveGbuzz: 30,
    costGbuzzFromPool: 1000,
    collectionInstructions: 'Manda Hill Desk',
  });

  // u1 bids 60 -> must take 50 from campaign_balances and 10 from main_gbuzz_balance
  placeOrRaiseBid(db, { userId: u1, itemId, amountGbuzz: 60 });
  const u1CampAfter = db.prepare('SELECT gbuzz_balance FROM campaign_balances WHERE user_id = ? AND campaign_id = ?').get(u1, cId) as { gbuzz_balance: number };
  const u1MainAfter = db.prepare('SELECT main_gbuzz_balance FROM users WHERE id = ?').get(u1) as { main_gbuzz_balance: number };
  assert.equal(u1CampAfter.gbuzz_balance, 0);
  assert.equal(u1MainAfter.main_gbuzz_balance, 10);

  // u2 bids 60 (same amount, placed AFTER u1 — force placed_at slightly later)
  placeOrRaiseBid(db, { userId: u2, itemId, amountGbuzz: 60 });
  db.prepare(`UPDATE bids SET placed_at = datetime('now', '+5 seconds') WHERE user_id = ? AND item_id = ?`).run(u2, itemId);

  // u3 bids 75 (highest)
  placeOrRaiseBid(db, { userId: u3, itemId, amountGbuzz: 75 });
  db.prepare(`UPDATE bids SET placed_at = datetime('now', '+10 seconds') WHERE user_id = ? AND item_id = ?`).run(u3, itemId);

  // Close round: u3 (75) and u1 (60, earlier) must WIN; u2 (60, later) must LOSE & be refunded 100
  const result = closeMarketplaceRound(db, { itemId, actorUserId: adminId, actorRole: 'admin' });
  assert.equal(result.winnersCount, 2);
  assert.equal(result.refundedCount, 1);
  assert.equal(result.rolledOverQuantity, 0);

  const u1Bid = db.prepare('SELECT status, collection_code FROM bids WHERE user_id = ? AND item_id = ?').get(u1, itemId) as { status: string; collection_code: string };
  const u2Bid = db.prepare('SELECT status FROM bids WHERE user_id = ? AND item_id = ?').get(u2, itemId) as { status: string };
  const u3Bid = db.prepare('SELECT status FROM bids WHERE user_id = ? AND item_id = ?').get(u3, itemId) as { status: string };
  assert.equal(u1Bid.status, 'won');
  assert.ok(u1Bid.collection_code.startsWith('ZOIN-'));
  assert.equal(u3Bid.status, 'won');
  assert.equal(u2Bid.status, 'lost_refunded');

  const u2Main = db.prepare('SELECT main_gbuzz_balance FROM users WHERE id = ?').get(u2) as { main_gbuzz_balance: number };
  assert.equal(u2Main.main_gbuzz_balance, 100);

  // Test rollover when fewer bids than quantity
  const item2Id = buyInventoryAgainstPool(db, {
    adminId,
    campaignId: cId,
    title: 'Earbuds',
    description: 'Audio',
    category: 'Audio',
    imageMotif: 'earbuds',
    quantity: 3,
    reserveGbuzz: 20,
    costGbuzzFromPool: 900,
    collectionInstructions: 'Hub',
  });
  placeOrRaiseBid(db, { userId: u2, itemId: item2Id, amountGbuzz: 25 });
  const r2 = closeMarketplaceRound(db, { itemId: item2Id, actorUserId: adminId, actorRole: 'admin' });
  assert.equal(r2.winnersCount, 1);
  assert.equal(r2.rolledOverQuantity, 2);
  assert.equal(r2.newRoundNumber, 2);

  const rolledItem = db.prepare('SELECT quantity, round_number, status FROM marketplace_items WHERE id = ?').get(item2Id) as {
    quantity: number;
    round_number: number;
    status: string;
  };
  assert.equal(rolledItem.quantity, 2);
  assert.equal(rolledItem.round_number, 2);
  assert.equal(rolledItem.status, 'open');
});

test('Campaign settlement transfers remaining campaign GBuzz to Main wallet and cashout respects backed liability', () => {
  const { db, adminId, brandId, u1 } = setupTestEnv();
  const cId = createCampaignDraft(db, {
    brandUserId: brandId,
    brandName: 'TestCo',
    title: 'Settle Test',
    description: 'Settlement & cashout',
    budgetKwacha: 100, // pool = K80 = 800 GBuzz
    juzzupPurchased: 20,
    startsAt: new Date().toISOString(),
    endsAt: new Date(Date.now() + 86400_000).toISOString(),
    products: [{ productName: 'Soap', aliases: [] }],
  });
  payCampaignWithLovable(db, cId, brandId, 'PAY-SET');
  approveCampaign(db, adminId, cId);

  awardJuzzup(db, { userId: u1, campaignId: cId, juzzupAmount: 5, entryType: 'CODE', refType: 'code', refId: '1', note: 'x' });
  earnGBuzzSpendingJuzzup(db, { userId: u1, campaignId: cId, gbuzzAmount: 80, juzzupSpent: 2, entryType: 'RADIO_LISTEN', refType: 'r', refId: '1', note: 'x' });

  const settled = settleCampaign(db, cId, adminId);
  assert.equal(settled.transferredGbuzz, 80);

  const u1Main = db.prepare('SELECT main_gbuzz_balance FROM users WHERE id = ?').get(u1) as { main_gbuzz_balance: number };
  assert.equal(u1Main.main_gbuzz_balance, 100); // 20 initial + 80 transferred

  // Request cashout for 60 GBuzz (K6.00)
  const co = requestCashout(db, { userId: u1, provider: 'MTN', phone: '+260971111111', gbuzzAmount: 60 });
  assert.equal(co.kwachaAmount, 6);

  const liability = getBackedLiabilitySummary(db);
  assert.ok(liability.availableLiabilityKwacha >= 0);

  // Reject cashout -> refunds 60 GBuzz back to Main wallet
  processCashoutAdmin(db, { cashoutId: co.cashoutId, adminId, action: 'reject', note: 'Test refund' });
  const u1MainAfterReject = db.prepare('SELECT main_gbuzz_balance FROM users WHERE id = ?').get(u1) as { main_gbuzz_balance: number };
  assert.equal(u1MainAfterReject.main_gbuzz_balance, 100);
});

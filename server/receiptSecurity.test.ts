import test from 'node:test';
import assert from 'node:assert/strict';
import { createDatabase } from './db.ts';
import type { ParsedReceiptResult } from './ai.ts';
import {
  evaluateReceiptSecurity,
  inspectReceiptNumberCompleteness,
  receiptNumberSimilarity,
  type ExistingReceiptRow,
} from './receiptSecurity.ts';

function makeStoredReceipt(overrides: Partial<ExistingReceiptRow> = {}): ExistingReceiptRow {
  const lineItems = [
    { rawText: 'Trade Kings Boom Detergent 500g', quantity: 2, unitPriceKwacha: 28, matchedProductName: 'Boom Detergent', matchedCampaignId: 1 },
    { rawText: 'White Spoon Sugar 2kg', quantity: 1, unitPriceKwacha: 54, matchedProductName: null, matchedCampaignId: null },
  ];
  return {
    id: 42,
    user_id: 2,
    merchant_name: 'Shoprite Manda Hill',
    receipt_date: '2026-12-01',
    receipt_time: '14:23',
    cashier_name: 'Grace Mwamba',
    receipt_number: 'INV-004829',
    total_kwacha: 110,
    extracted_json: JSON.stringify({
      receiptTime: '14:23',
      cashierName: 'Grace Mwamba',
      lineItems,
    }),
    status: 'approved',
    ...overrides,
  };
}

function makeCandidate(overrides: Partial<ParsedReceiptResult> = {}): ParsedReceiptResult {
  return {
    merchantName: 'Shoprite Manda Hill',
    receiptDate: '2026-12-01',
    receiptTime: '14:23',
    cashierName: 'Grace Mwamba',
    receiptNumber: 'INV-004829',
    totalKwacha: 110,
    isClear: true,
    unclearReason: null,
    isTornOrDamaged: false,
    isReceiptNumberIncomplete: false,
    tamperWarnings: [],
    lineItems: [
      { rawText: 'Trade Kings Boom Detergent 500g', quantity: 2, unitPriceKwacha: 28, matchedProductName: 'Boom Detergent', matchedCampaignId: 1 },
      { rawText: 'White Spoon Sugar 2kg', quantity: 1, unitPriceKwacha: 54, matchedProductName: null, matchedCampaignId: null },
    ],
    ...overrides,
  };
}

test('Torn receipt missing digits from receipt number with matching issuer, time, cashier, and items is blocked & flagged', () => {
  const dbRows = [makeStoredReceipt()];
  const tornCandidate = makeCandidate({
    receiptNumber: 'INV-0048?',
    receiptTime: '14:24',
    cashierName: 'Grace M',
    isClear: false,
    isTornOrDamaged: true,
    isReceiptNumberIncomplete: true,
    tamperWarnings: ['Paper torn across final two digits of receipt number'],
  });

  const evalResult = evaluateReceiptSecurity(tornCandidate, dbRows);
  assert.equal(evalResult.action, 'block_reject');
  assert.equal(evalResult.severity, 'high');
  assert.equal(evalResult.matchedReceiptId, 42);
  assert.equal(evalResult.isIncompleteReceiptNumber, true);
  assert.equal(evalResult.isTornOrDamaged, true);
  assert.ok(evalResult.matchDetails?.merchantMatched);
  assert.ok(evalResult.matchDetails?.printTimeMatched);
  assert.ok(evalResult.matchDetails?.cashierMatched);
  assert.ok(evalResult.matchDetails?.itemsMatched);
});

test('Altered receipt number (1 digit changed) with matching store, cashier, print time, and items is blocked & flagged', () => {
  const dbRows = [makeStoredReceipt()];
  const alteredCandidate = makeCandidate({
    receiptNumber: 'INV-004828', // last digit altered from 9 to 8
    isClear: true,
    isTornOrDamaged: false,
    isReceiptNumberIncomplete: false,
  });

  const evalResult = evaluateReceiptSecurity(alteredCandidate, dbRows);
  assert.equal(evalResult.action, 'block_reject');
  assert.equal(evalResult.severity, 'high');
  assert.equal(evalResult.matchedReceiptId, 42);
});

test('Severely torn receipt leaving only partial digits ("48") with matching store, cashier, print time, and items is blocked & flagged', () => {
  const dbRows = [makeStoredReceipt()];
  const severelyTorn = makeCandidate({
    receiptNumber: '48',
    isClear: false,
    isTornOrDamaged: true,
    isReceiptNumberIncomplete: true,
    tamperWarnings: ['Bottom corner torn off, only two digits visible'],
  });

  const evalResult = evaluateReceiptSecurity(severelyTorn, dbRows);
  assert.equal(evalResult.action, 'block_reject');
  assert.equal(evalResult.severity, 'high');
  assert.equal(evalResult.matchedReceiptId, 42);
});

test('Incomplete receipt number with NO database match is never auto-approved and is flagged for review', () => {
  const dbRows = [makeStoredReceipt()];
  const incompleteFresh = makeCandidate({
    merchantName: 'Pick n Pay EastPark',
    receiptDate: '2026-12-05',
    receiptTime: '09:15',
    cashierName: 'Mutale K',
    receiptNumber: '99?',
    totalKwacha: 65,
    isClear: false,
    isTornOrDamaged: true,
    isReceiptNumberIncomplete: true,
    lineItems: [
      { rawText: 'Yoyo Biscuits Pack', quantity: 3, unitPriceKwacha: 12, matchedProductName: 'Yoyo Biscuits', matchedCampaignId: 2 },
    ],
  });

  const evalResult = evaluateReceiptSecurity(incompleteFresh, dbRows);
  assert.equal(evalResult.action, 'flag_review');
  assert.equal(evalResult.severity, 'medium');
  assert.equal(evalResult.isIncompleteReceiptNumber, true);
});

test('Distinct genuine receipt from same store with different receipt number, time, cashier, and items is allowed', () => {
  const dbRows = [makeStoredReceipt()];
  const genuineFresh = makeCandidate({
    merchantName: 'Shoprite Manda Hill',
    receiptDate: '2026-12-05',
    receiptTime: '17:42',
    cashierName: 'Chanda Bwalya',
    receiptNumber: 'INV-009731',
    totalKwacha: 84,
    lineItems: [
      { rawText: 'Mosi Lager 6-Pack', quantity: 1, unitPriceKwacha: 84, matchedProductName: null, matchedCampaignId: null },
    ],
  });

  const evalResult = evaluateReceiptSecurity(genuineFresh, dbRows);
  assert.equal(evalResult.action, 'allow');
  assert.equal(evalResult.matchedReceiptId, null);
});

test('Helper functions detect masked/short receipt numbers and partial digit similarity accurately', () => {
  assert.equal(inspectReceiptNumberCompleteness('INV-004?2', false, false).isIncomplete, true);
  assert.equal(inspectReceiptNumberCompleteness('12', false, false).isIncomplete, true);
  assert.equal(inspectReceiptNumberCompleteness('INV-004829', false, false).isIncomplete, false);

  const simMask = receiptNumberSimilarity('INV-004?29', 'INV-004829');
  assert.ok(simMask.score >= 0.9);

  const simPrefix = receiptNumberSimilarity('0048', 'INV-004829');
  assert.ok(simPrefix.score >= 0.85);
});

test('Database schema includes anti-tamper receipt metadata columns', () => {
  const db = createDatabase(':memory:');
  const cols = (db.prepare(`PRAGMA table_info(receipts)`).all() as Array<{ name: string }>).map((c) => c.name);
  assert.ok(cols.includes('receipt_time'));
  assert.ok(cols.includes('cashier_name'));
  assert.ok(cols.includes('is_torn_or_damaged'));
  assert.ok(cols.includes('is_receipt_number_incomplete'));
  assert.ok(cols.includes('security_flag_reason'));
  assert.ok(cols.includes('matched_similar_receipt_id'));
});

import type { ParsedReceiptResult } from './ai.ts';

export interface ExistingReceiptRow {
  id: number;
  user_id: number;
  merchant_name: string | null;
  receipt_date: string | null;
  receipt_time: string | null;
  cashier_name: string | null;
  receipt_number: string | null;
  total_kwacha: number | null;
  extracted_json: string;
  status: string;
}

export interface ReceiptSecurityMatchDetails {
  matchedReceiptId: number;
  matchedStatus: string;
  receiptNumberScore: number;
  receiptNumberReason: string | null;
  merchantMatched: boolean;
  printTimeMatched: boolean;
  cashierMatched: boolean;
  itemsMatched: boolean;
  itemsOverlapRatio: number;
  sameDate: boolean;
  sameTotal: boolean;
  matchedFields: string[];
}

export interface ReceiptSecurityEvaluation {
  action: 'allow' | 'flag_review' | 'block_reject';
  severity: 'low' | 'medium' | 'high';
  isIncompleteReceiptNumber: boolean;
  isTornOrDamaged: boolean;
  flags: string[];
  matchedReceiptId: number | null;
  similarityScore: number;
  summaryReason: string | null;
  matchDetails: ReceiptSecurityMatchDetails | null;
}

function normalizeAlnum(value: string | null | undefined): string {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function normalizeTokens(value: string | null | undefined): string[] {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
}

export function inspectReceiptNumberCompleteness(
  receiptNumber: string | null | undefined,
  aiIncompleteFlag: boolean,
  isTornOrDamaged: boolean
): { isIncomplete: boolean; reasons: string[] } {
  const reasons: string[] = [];
  const raw = String(receiptNumber || '').trim();

  if (aiIncompleteFlag) {
    reasons.push('Receipt number appears partially torn, cut off, or missing digits');
  }
  if (isTornOrDamaged) {
    reasons.push('Physical tear, cut edge, or tampering detected on receipt image');
  }

  if (!raw) {
    reasons.push('Receipt number is missing or unreadable');
    return { isIncomplete: true, reasons };
  }

  if (/[?*_…]|\.{2,}|\bx{2,}\b/i.test(raw)) {
    reasons.push(`Receipt number "${raw}" contains masked or unreadable characters`);
  }

  if (/^[-/#]|[-/#]$/.test(raw)) {
    reasons.push(`Receipt number "${raw}" appears truncated at an edge`);
  }

  if (/\d\s+\d/.test(raw)) {
    reasons.push(`Receipt number "${raw}" contains suspicious internal spacing or missing digits`);
  }

  const alnum = normalizeAlnum(raw);
  const digits = raw.replace(/\D/g, '');
  if (alnum.length < 4 || digits.length < 3) {
    reasons.push(`Receipt number "${raw}" is unusually short or incomplete`);
  }

  return { isIncomplete: reasons.length > 0, reasons };
}

function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i += 1) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j += 1) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n];
}

function isOrderedSubsequence(shorter: string, longer: string): boolean {
  if (!shorter || shorter.length > longer.length) return false;
  let si = 0;
  for (let li = 0; li < longer.length && si < shorter.length; li += 1) {
    if (shorter[si] === longer[li]) si += 1;
  }
  return si === shorter.length;
}

export function receiptNumberSimilarity(
  candidateNumber: string | null | undefined,
  storedNumber: string | null | undefined
): { score: number; reason: string | null } {
  const rawA = String(candidateNumber || '').trim();
  const rawB = String(storedNumber || '').trim();
  if (!rawA || !rawB) return { score: 0, reason: null };

  const normA = normalizeAlnum(rawA);
  const normB = normalizeAlnum(rawB);
  const digitsA = rawA.replace(/\D/g, '');
  const digitsB = rawB.replace(/\D/g, '');

  if (normA && normB && normA === normB) {
    return { score: 1.0, reason: 'exact receipt number match' };
  }

  // Wildcard mask matching (e.g. "INV-00?829" or "48?9" against "INV-004829")
  if (/[?*_x]/i.test(rawA)) {
    const cleanedPattern = rawA
      .toLowerCase()
      .replace(/[^a-z0-9?*_]/g, '')
      .replace(/[?*_]/g, '.');
    if (cleanedPattern.replace(/\./g, '').length >= 3) {
      try {
        const regex = new RegExp(cleanedPattern);
        if (regex.test(normB)) {
          return { score: 0.96, reason: 'masked digits match stored receipt number' };
        }
      } catch {
        // ignore invalid pattern
      }
    }
  }

  // Direct substring/prefix/suffix containment on alphanumeric or digit fragments (>= 3 chars)
  if (normA.length >= 3 && normB.length >= 3) {
    const [shorter, longer] = normA.length <= normB.length ? [normA, normB] : [normB, normA];
    if (longer.includes(shorter)) {
      return { score: 0.92, reason: 'partial receipt number fragment matches stored receipt' };
    }
  }

  if (digitsA.length >= 3 && digitsB.length >= 3) {
    const [shorterD, longerD] = digitsA.length <= digitsB.length ? [digitsA, digitsB] : [digitsB, digitsA];
    if (shorterD === longerD) {
      return { score: 0.95, reason: 'receipt digit sequence matches stored receipt' };
    }
    if (longerD.includes(shorterD)) {
      return { score: 0.9, reason: 'partial receipt digits match stored receipt' };
    }
    // Ordered subsequence (missing middle digits due to tear/smudge) when >= 4 digits survive
    if (shorterD.length >= 4 && longerD.length - shorterD.length <= 4 && isOrderedSubsequence(shorterD, longerD)) {
      return { score: 0.85, reason: 'surviving digits align with stored receipt number' };
    }
  }

  // Edit distance similarity for near-matches (1-2 altered or misread digits)
  if (digitsA.length >= 4 && digitsB.length >= 4) {
    const maxLen = Math.max(digitsA.length, digitsB.length);
    const dist = levenshteinDistance(digitsA, digitsB);
    const allowedDist = maxLen >= 8 ? 3 : 2;
    if (dist <= allowedDist && maxLen - dist >= 3) {
      const score = Number((1 - dist / maxLen).toFixed(2));
      if (score >= 0.72) {
        return { score: Math.max(score, 0.78), reason: `near-identical receipt digits (${dist} digit difference)` };
      }
    }
  }

  if (normA.length >= 5 && normB.length >= 5) {
    const maxLen = Math.max(normA.length, normB.length);
    const dist = levenshteinDistance(normA, normB);
    if (dist <= 2) {
      return { score: 0.8, reason: `near-identical receipt identifier (${dist} character difference)` };
    }
  }

  // Fallback for severely torn slip leaving 2 digits that appear inside stored digits
  if (digitsA.length === 2 && digitsB.length >= 3 && digitsB.includes(digitsA)) {
    return { score: 0.55, reason: '2 surviving receipt digits appear inside stored receipt number' };
  }

  return { score: 0, reason: null };
}

export function merchantMatches(a: string | null | undefined, b: string | null | undefined): boolean {
  const normA = normalizeAlnum(a);
  const normB = normalizeAlnum(b);
  if (!normA || !normB) return false;
  if (normA === normB || normA.includes(normB) || normB.includes(normA)) return true;

  const stopWords = new Set(['ltd', 'limited', 'zambia', 'zm', 'store', 'branch', 'supermarket', 'shop', 'market', 'the', 'and']);
  const tokensA = normalizeTokens(a).filter((t) => !stopWords.has(t));
  const tokensB = normalizeTokens(b).filter((t) => !stopWords.has(t));
  if (tokensA.length === 0 || tokensB.length === 0) return false;
  const setB = new Set(tokensB);
  const shared = tokensA.filter((t) => setB.has(t));
  return shared.length >= 1 && (shared[0].length >= 4 || shared.length >= Math.min(tokensA.length, tokensB.length));
}

function parseTimeMinutes(timeStr: string | null | undefined): number | null {
  const raw = String(timeStr || '').trim();
  if (!raw) return null;
  const match = raw.match(/(\d{1,2})[:.](\d{2})(?::\d{2})?\s*(am|pm)?/i);
  if (!match) return null;
  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const meridiem = (match[3] || '').toLowerCase();
  if (Number.isNaN(hours) || Number.isNaN(minutes) || minutes > 59 || hours > 23) return null;
  if (meridiem === 'pm' && hours < 12) hours += 12;
  if (meridiem === 'am' && hours === 12) hours = 0;
  return hours * 60 + minutes;
}

export function printTimeMatches(
  dateA: string | null | undefined,
  timeA: string | null | undefined,
  dateB: string | null | undefined,
  timeB: string | null | undefined
): boolean {
  if (dateA && dateB && dateA !== dateB) return false;
  const minsA = parseTimeMinutes(timeA);
  const minsB = parseTimeMinutes(timeB);
  if (minsA === null || minsB === null) return false;
  return Math.abs(minsA - minsB) <= 5;
}

export function cashierMatches(a: string | null | undefined, b: string | null | undefined): boolean {
  const clean = (v: string | null | undefined) =>
    normalizeTokens(v).filter(
      (t) => !['cashier', 'teller', 'clerk', 'operator', 'op', 'server', 'staff', 'till', 'user'].includes(t)
    );
  const tokensA = clean(a);
  const tokensB = clean(b);
  if (tokensA.length === 0 || tokensB.length === 0) return false;

  const joinedA = tokensA.join('');
  const joinedB = tokensB.join('');
  if (joinedA === joinedB) return true;
  if ((joinedA.length >= 4 && joinedB.startsWith(joinedA)) || (joinedB.length >= 4 && joinedA.startsWith(joinedB))) {
    return true;
  }
  const setB = new Set(tokensB);
  const exactOverlap = tokensA.filter((t) => setB.has(t));
  if (exactOverlap.length >= 1 && exactOverlap.some((t) => t.length >= 3)) return true;

  if (joinedA.length >= 4 && joinedB.length >= 4 && levenshteinDistance(joinedA, joinedB) <= 1) {
    return true;
  }
  return false;
}

export function lineItemsOverlap(
  itemsA: Array<{ rawText: string; quantity?: number }>,
  itemsB: Array<{ rawText: string; quantity?: number }>
): { ratio: number; matchedCount: number; totalCompared: number } {
  if (!itemsA.length || !itemsB.length) {
    return { ratio: 0, matchedCount: 0, totalCompared: 0 };
  }

  const itemTokens = (text: string) =>
    normalizeTokens(text).filter((t) => !/^\d+$/.test(t) && !['zmw', 'qty', 'each'].includes(t));

  const normA = itemsA.map((it) => ({ tokens: itemTokens(it.rawText), qty: Number(it.quantity || 1) })).filter((i) => i.tokens.length > 0);
  const normB = itemsB.map((it) => ({ tokens: itemTokens(it.rawText), qty: Number(it.quantity || 1) })).filter((i) => i.tokens.length > 0);

  if (!normA.length || !normB.length) {
    return { ratio: 0, matchedCount: 0, totalCompared: 0 };
  }

  const [smaller, larger] = normA.length <= normB.length ? [normA, normB] : [normB, normA];
  let matchedCount = 0;

  for (const item of smaller) {
    const hit = larger.some((other) => {
      const otherSet = new Set(other.tokens);
      const shared = item.tokens.filter((t) => otherSet.has(t)).length;
      const needed = Math.max(1, Math.ceil(Math.min(item.tokens.length, other.tokens.length) * 0.5));
      return shared >= needed;
    });
    if (hit) matchedCount += 1;
  }

  const totalCompared = smaller.length;
  return {
    ratio: Number((matchedCount / Math.max(1, totalCompared)).toFixed(2)),
    matchedCount,
    totalCompared,
  };
}

export function evaluateReceiptSecurity(
  candidate: ParsedReceiptResult,
  existingReceipts: ExistingReceiptRow[]
): ReceiptSecurityEvaluation {
  const completeness = inspectReceiptNumberCompleteness(
    candidate.receiptNumber,
    Boolean(candidate.isReceiptNumberIncomplete),
    Boolean(candidate.isTornOrDamaged)
  );

  const tamperWarnings = Array.isArray(candidate.tamperWarnings) ? candidate.tamperWarnings : [];
  const flags: string[] = [...completeness.reasons, ...tamperWarnings];

  let bestMatch: ReceiptSecurityMatchDetails | null = null;
  let bestScore = -1;

  for (const row of existingReceipts) {
    let parsedStored: Partial<ParsedReceiptResult> = {};
    try {
      parsedStored = JSON.parse(row.extracted_json || '{}') as Partial<ParsedReceiptResult>;
    } catch {
      parsedStored = {};
    }

    const storedTime = row.receipt_time || parsedStored.receiptTime || null;
    const storedCashier = row.cashier_name || parsedStored.cashierName || null;
    const storedItems = Array.isArray(parsedStored.lineItems) ? parsedStored.lineItems : [];

    const numSim = receiptNumberSimilarity(candidate.receiptNumber, row.receipt_number);
    const merchantMatched = merchantMatches(candidate.merchantName, row.merchant_name);
    const printTimeMatched = printTimeMatches(candidate.receiptDate, candidate.receiptTime, row.receipt_date, storedTime);
    const cashierMatched = cashierMatches(candidate.cashierName, storedCashier);
    const itemsStat = lineItemsOverlap(candidate.lineItems || [], storedItems);
    const itemsMatched = itemsStat.matchedCount >= 1 && itemsStat.ratio >= 0.5;
    const sameDate = Boolean(candidate.receiptDate && row.receipt_date && candidate.receiptDate === row.receipt_date);
    const sameTotal =
      typeof candidate.totalKwacha === 'number' &&
      typeof row.total_kwacha === 'number' &&
      Math.abs(candidate.totalKwacha - row.total_kwacha) <= Math.max(0.5, row.total_kwacha * 0.01);

    const matchedFields: string[] = [];
    if (numSim.score >= 0.55) matchedFields.push(`receipt # (${numSim.reason || 'similar digits'})`);
    if (merchantMatched) matchedFields.push('issuer/merchant');
    if (printTimeMatched) matchedFields.push('print time');
    if (cashierMatched) matchedFields.push('cashier name');
    if (itemsMatched) matchedFields.push(`purchased items (${Math.round(itemsStat.ratio * 100)}%)`);
    if (sameDate) matchedFields.push('receipt date');
    if (sameTotal) matchedFields.push('total amount');

    const composite =
      numSim.score * 40 +
      (merchantMatched ? 20 : 0) +
      (printTimeMatched ? 15 : 0) +
      (cashierMatched ? 15 : 0) +
      (itemsMatched ? 15 : 0) +
      (sameDate ? 5 : 0) +
      (sameTotal ? 5 : 0) +
      (row.status !== 'rejected' ? 1 : 0);

    if (matchedFields.length >= 2 && composite > bestScore) {
      bestScore = composite;
      bestMatch = {
        matchedReceiptId: row.id,
        matchedStatus: row.status,
        receiptNumberScore: numSim.score,
        receiptNumberReason: numSim.reason,
        merchantMatched,
        printTimeMatched,
        cashierMatched,
        itemsMatched,
        itemsOverlapRatio: itemsStat.ratio,
        sameDate,
        sameTotal,
        matchedFields,
      };
    }
  }

  // Strict security guarantees:
  // 1) Incomplete / torn / similar receipt number + corroborating metadata (issuer, print time, cashier, items, date/total) -> BLOCK & FLAG
  if (bestMatch) {
    const corroboratingDetailsCount = [
      bestMatch.printTimeMatched,
      bestMatch.cashierMatched,
      bestMatch.itemsMatched,
      bestMatch.sameDate && bestMatch.sameTotal,
    ].filter(Boolean).length;

    const strongNumberWithMetadata =
      bestMatch.receiptNumberScore >= 0.72 &&
      bestMatch.merchantMatched &&
      (corroboratingDetailsCount >= 1 || bestMatch.sameDate || bestMatch.sameTotal);

    const strongNumberCrossSignals =
      bestMatch.receiptNumberScore >= 0.78 &&
      bestMatch.itemsMatched &&
      (bestMatch.printTimeMatched || bestMatch.cashierMatched);

    const tornOrIncompleteWithStrongMetadata =
      (completeness.isIncomplete || candidate.isTornOrDamaged) &&
      bestMatch.merchantMatched &&
      (corroboratingDetailsCount >= 2 ||
        (bestMatch.receiptNumberScore >= 0.55 && (bestMatch.printTimeMatched || bestMatch.cashierMatched || bestMatch.itemsMatched)));

    if (strongNumberWithMetadata || strongNumberCrossSignals || tornOrIncompleteWithStrongMetadata) {
      const reasonText =
        `Security alert: Receipt rejected & flagged — matches stored receipt #${bestMatch.matchedReceiptId} on ` +
        `${bestMatch.matchedFields.join(', ')}.` +
        (completeness.isIncomplete ? ' Receipt number appears incomplete or torn.' : '');
      const uniqueFlags = Array.from(new Set([...flags, reasonText]));
      return {
        action: 'block_reject',
        severity: 'high',
        isIncompleteReceiptNumber: completeness.isIncomplete,
        isTornOrDamaged: Boolean(candidate.isTornOrDamaged),
        flags: uniqueFlags,
        matchedReceiptId: bestMatch.matchedReceiptId,
        similarityScore: Math.min(100, Math.round(bestScore)),
        summaryReason: reasonText,
        matchDetails: bestMatch,
      };
    }
  }

  // 2) Incomplete receipt number, physical tear/tampering, or partial number similarity without full metadata -> FLAG FOR REVIEW (never auto-approve)
  if (completeness.isIncomplete || candidate.isTornOrDamaged || tamperWarnings.length > 0) {
    const summary =
      flags[0] ||
      'Receipt flagged for manual admin review: receipt number is incomplete or physical damage was detected.';
    return {
      action: 'flag_review',
      severity: 'medium',
      isIncompleteReceiptNumber: completeness.isIncomplete,
      isTornOrDamaged: Boolean(candidate.isTornOrDamaged),
      flags: Array.from(new Set(flags)),
      matchedReceiptId: bestMatch?.matchedReceiptId || null,
      similarityScore: bestMatch ? Math.min(100, Math.round(bestScore)) : 0,
      summaryReason: summary,
      matchDetails: bestMatch,
    };
  }

  if (bestMatch && bestMatch.receiptNumberScore >= 0.75 && (bestMatch.merchantMatched || bestMatch.itemsMatched)) {
    const summary = `Possible duplicate or altered receipt: similar to stored receipt #${bestMatch.matchedReceiptId} (${bestMatch.matchedFields.join(', ')}).`;
    return {
      action: 'flag_review',
      severity: 'medium',
      isIncompleteReceiptNumber: false,
      isTornOrDamaged: false,
      flags: [summary],
      matchedReceiptId: bestMatch.matchedReceiptId,
      similarityScore: Math.min(100, Math.round(bestScore)),
      summaryReason: summary,
      matchDetails: bestMatch,
    };
  }

  return {
    action: 'allow',
    severity: 'low',
    isIncompleteReceiptNumber: false,
    isTornOrDamaged: false,
    flags: [],
    matchedReceiptId: null,
    similarityScore: 0,
    summaryReason: null,
    matchDetails: null,
  };
}

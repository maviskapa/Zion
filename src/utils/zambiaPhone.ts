export type ZambianCarrier = 'MTN' | 'AIRTEL' | 'ZAMTEL' | null;

export interface CarrierDetectionResult {
  carrier: ZambianCarrier;
  label: string;
  localDigits: string | null;
  momoSupported: boolean;
}

/**
 * Normalizes a Zambian phone input (+2609..., 2609..., 09..., 07...) and detects carrier:
 * - MTN Zambia: 096 / 076
 * - Airtel Zambia: 097 / 077
 * - Zamtel: 095 / 075
 */
export function detectZambianCarrier(raw: string): CarrierDetectionResult {
  const digits = raw.replace(/\D/g, '');
  let local9: string | null = null;

  if (digits.startsWith('260') && digits.length >= 5) {
    local9 = digits.slice(3);
  } else if (digits.startsWith('0') && digits.length >= 3) {
    local9 = digits.slice(1);
  } else if (digits.length >= 2 && (digits.startsWith('9') || digits.startsWith('7'))) {
    local9 = digits;
  }

  if (!local9 || local9.length < 2) {
    return { carrier: null, label: 'Enter +260 9x/7x', localDigits: local9, momoSupported: false };
  }

  const prefix = local9.slice(0, 2);
  if (prefix === '96' || prefix === '76') {
    return { carrier: 'MTN', label: 'MTN Zambia (MoMo ready)', localDigits: local9, momoSupported: true };
  }
  if (prefix === '97' || prefix === '77') {
    return { carrier: 'AIRTEL', label: 'Airtel Zambia (Airtel Money)', localDigits: local9, momoSupported: true };
  }
  if (prefix === '95' || prefix === '75') {
    return { carrier: 'ZAMTEL', label: 'Zamtel (SMS verified · MoMo cash-out requires MTN/Airtel)', localDigits: local9, momoSupported: false };
  }

  return { carrier: null, label: 'Zambian +260 mobile', localDigits: local9, momoSupported: false };
}

export function isSlowConnection(): boolean {
  try {
    const nav = navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    };
    const conn = nav.connection;
    if (!conn) return false;
    return Boolean(conn.saveData) || conn.effectiveType === '2g' || conn.effectiveType === 'slow-2g';
  } catch {
    return false;
  }
}

export function buildWhatsAppShareHref(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

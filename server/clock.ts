export interface CatScheduleBlock {
  id: string;
  startHour: number;
  endHour: number;
  windowLabel: string;
  daypart: string;
  programmingFormat: string;
  productionMode: string;
  rateMultiplier: number;
  tierKey: 'off_peak' | 'standard' | 'lunch_peak' | 'morning_peak' | 'evening_peak';
  isPrimeTime: boolean;
}

export const CAT_SCHEDULE_BLOCKS: CatScheduleBlock[] = [
  {
    id: 'early_rise',
    startHour: 5,
    endHour: 6,
    windowLabel: '05:00 – 06:00 CAT',
    daypart: 'Early Rise & Rural Start',
    programmingFormat: 'Morning headlines, weather, commodity prices, devotional/motivation',
    productionMode: 'Autonomous AI Host (Low-bitrate optimized)',
    rateMultiplier: 1.0,
    tierKey: 'standard',
    isPrimeTime: false,
  },
  {
    id: 'morning_commute',
    startHour: 6,
    endHour: 9,
    windowLabel: '06:00 – 09:00 CAT',
    daypart: 'Morning Commute (Peak 1)',
    programmingFormat: 'The Breakfast Briefing: Fast news, overnight trends, market & music openers',
    productionMode: 'AI Dual-Host Banter + Admin Breaking Prompts',
    rateMultiplier: 1.8,
    tierKey: 'morning_peak',
    isPrimeTime: true,
  },
  {
    id: 'mid_morning',
    startHour: 9,
    endHour: 12,
    windowLabel: '09:00 – 12:00 CAT',
    daypart: 'Mid-Morning Work & Campus',
    programmingFormat: 'Deep Dive & Sector Focus: LuSE open, farming tips, tech tutorials',
    productionMode: 'AI-to-AI Debate (Web-scraped + Admin data)',
    rateMultiplier: 1.0,
    tierKey: 'standard',
    isPrimeTime: false,
  },
  {
    id: 'lunchtime_rush',
    startHour: 12,
    endHour: 14,
    windowLabel: '12:00 – 14:00 CAT',
    daypart: 'Lunchtime Rush (Peak 2)',
    programmingFormat: 'The Midday Spotlight: Live 15-min guest interviews with founders, artists & experts',
    productionMode: 'Live Guest Call-In + AI Interviewer',
    rateMultiplier: 1.5,
    tierKey: 'lunch_peak',
    isPrimeTime: true,
  },
  {
    id: 'afternoon_grind',
    startHour: 14,
    endHour: 17,
    windowLabel: '14:00 – 17:00 CAT',
    daypart: 'Afternoon Grind',
    programmingFormat: 'Replay & Remix: Interview highlights, listener Q&A, paid SME spotlights',
    productionMode: 'Automated AI Curation + Paid Spotlights',
    rateMultiplier: 1.0,
    tierKey: 'standard',
    isPrimeTime: false,
  },
  {
    id: 'evening_drive',
    startHour: 17,
    endHour: 20,
    windowLabel: '17:00 – 20:00 CAT',
    daypart: 'Evening Drive & Home (Peak 3)',
    programmingFormat: 'The Prime Debate & Live Call-In: Top stories, sports previews & live panels',
    productionMode: 'Live Guest Call-In + AI Moderator',
    rateMultiplier: 2.0,
    tierKey: 'evening_peak',
    isPrimeTime: true,
  },
  {
    id: 'night_chill',
    startHour: 20,
    endHour: 23,
    windowLabel: '20:00 – 23:00 CAT',
    daypart: 'Night Chill & Youth Stream',
    programmingFormat: 'Late-Night Vibes & Podcasts: Long-form AI podcasts, Zed countdowns & youth talks',
    productionMode: 'AI Podcast Duo + Music Automation',
    rateMultiplier: 1.0,
    tierKey: 'standard',
    isPrimeTime: false,
  },
  {
    id: 'overnight_diaspora',
    startHour: 23,
    endHour: 5,
    windowLabel: '23:00 – 05:00 CAT',
    daypart: 'Overnight & Diaspora Window',
    programmingFormat: 'Global & Diaspora Loop: Replays of Prime Time shows for UK/US/SA listeners',
    productionMode: '100% Autonomous AI Replay Loop',
    rateMultiplier: 0.5,
    tierKey: 'off_peak',
    isPrimeTime: false,
  },
];

export interface CatClockSnapshot {
  catTimeStr: string;
  catHour: number;
  currentBlock: CatScheduleBlock;
  scheduleBlocks: CatScheduleBlock[];
}

export function getCatClockSnapshot(now = new Date(), catHourOverride?: number | null): CatClockSnapshot {
  // Lusaka CAT is strictly UTC+2 year-round
  const catMs = now.getTime() + 2 * 3600_000;
  const catDate = new Date(catMs);
  const actualHour = catDate.getUTCHours();
  const catHour =
    typeof catHourOverride === 'number' && Number.isInteger(catHourOverride) && catHourOverride >= 0 && catHourOverride <= 23
      ? catHourOverride
      : actualHour;
  const catMin = catDate.getUTCMinutes();
  const catTimeStr = `${String(catHour).padStart(2, '0')}:${String(catMin).padStart(2, '0')} CAT`;

  const currentBlock =
    CAT_SCHEDULE_BLOCKS.find((b) =>
      b.startHour < b.endHour
        ? catHour >= b.startHour && catHour < b.endHour
        : catHour >= b.startHour || catHour < b.endHour
    ) || CAT_SCHEDULE_BLOCKS[1];

  return {
    catTimeStr,
    catHour,
    currentBlock,
    scheduleBlocks: CAT_SCHEDULE_BLOCKS,
  };
}

export interface StandardSpotRateTier {
  tierKey: 'off_peak' | 'standard' | 'lunch_peak' | 'morning_peak' | 'evening_peak';
  label: string;
  window: string;
  multiplier: number;
  spot15Zmw: number;
  spot30Zmw: number;
  spot60Zmw: number;
  liveReadZmw: number;
}

export const STANDARD_SPOT_RATES: StandardSpotRateTier[] = [
  {
    tierKey: 'off_peak',
    label: 'Off-Peak / Overnight',
    window: '23:00–05:00 CAT',
    multiplier: 0.5,
    spot15Zmw: 35,
    spot30Zmw: 60,
    spot60Zmw: 100,
    liveReadZmw: 150,
  },
  {
    tierKey: 'standard',
    label: 'Standard Daytime / Evening',
    window: '05:00–06:00, 09:00–12:00, 14:00–17:00, 20:00–23:00 CAT',
    multiplier: 1.0,
    spot15Zmw: 75,
    spot30Zmw: 120,
    spot60Zmw: 200,
    liveReadZmw: 300,
  },
  {
    tierKey: 'lunch_peak',
    label: 'Lunchtime Rush (Peak 2)',
    window: '12:00–14:00 CAT',
    multiplier: 1.5,
    spot15Zmw: 110,
    spot30Zmw: 180,
    spot60Zmw: 300,
    liveReadZmw: 450,
  },
  {
    tierKey: 'morning_peak',
    label: 'Morning Commute (Peak 1)',
    window: '06:00–09:00 CAT',
    multiplier: 1.8,
    spot15Zmw: 130,
    spot30Zmw: 215,
    spot60Zmw: 360,
    liveReadZmw: 540,
  },
  {
    tierKey: 'evening_peak',
    label: 'Evening Drive (Peak 3)',
    window: '17:00–20:00 CAT',
    multiplier: 2.0,
    spot15Zmw: 145,
    spot30Zmw: 240,
    spot60Zmw: 400,
    liveReadZmw: 600,
  },
];

export interface CampaignBundlePackage {
  code: string;
  name: string;
  targetAdvertiser: string;
  deliverables: string;
  rateZmw: number;
  billingCycle: string;
  defaultSpots: number;
}

export const COMMERCIAL_PACKAGES: CampaignBundlePackage[] = [
  {
    code: 'sme_starter_boost',
    name: 'SME Starter Boost',
    targetAdvertiser: 'Local shops, clinics, startups, artists',
    deliverables: '60 x 30-sec spots on 1 chosen channel + AI-generated audio ad + clickable WhatsApp/USSD banner',
    rateZmw: 6500,
    billingCycle: 'month',
    defaultSpots: 60,
  },
  {
    code: 'live_guest_spotlight',
    name: 'Paid Live Guest Spotlight',
    targetAdvertiser: 'Founders, NGOs, real estate, musicians',
    deliverables: '15-min live on-air interview (12:00–14:00 or 17:00–20:00 CAT) + 2 overnight replays + 2 x 9:16 social video clips',
    rateZmw: 2500,
    billingCycle: 'session',
    defaultSpots: 1,
  },
  {
    code: 'cross_network_blitz',
    name: 'Cross-Network Blitz (All 10 Channels)',
    targetAdvertiser: 'Telcos, banks, betting, FMCG launches',
    deliverables: '100 x 30-sec spots/day across all 10 channels for 7 days (700 total spots) + network-wide takeover banner',
    rateZmw: 68000,
    billingCycle: 'week',
    defaultSpots: 700,
  },
  {
    code: 'flagship_show_sponsor',
    name: 'Flagship Show Sponsorship',
    targetAdvertiser: 'Mid-to-large corporates',
    deliverables: 'Exclusive "Brought to you by..." opening & closing billboards on Prime Time (Mon–Fri) + 2 daily live mentions',
    rateZmw: 18000,
    billingCycle: 'month',
    defaultSpots: 40,
  },
  {
    code: 'channel_naming_rights',
    name: 'Exclusive Channel Naming Rights',
    targetAdvertiser: 'Category leaders (Banks, Seed Cos, Telcos)',
    deliverables: 'Full "Zoi [Channel] powered by [Brand]" title, permanent player badge, 6 daily Prime Time spots + 2 monthly guest interviews',
    rateZmw: 45000,
    billingCycle: 'month',
    defaultSpots: 180,
  },
];

export const ZAMBIAN_LANGUAGES = [
  'English',
  'Bemba',
  'Nyanja',
  'Tonga',
  'Lozi',
  'Kaonde',
  'Lunda',
  'Luvale',
] as const;

export const ZAMBIAN_PHONETIC_DICTIONARY: Array<{ term: string; phonetic: string; category: string }> = [
  { term: 'Lusaka', phonetic: 'Loo-sah-kah', category: 'Town' },
  { term: 'Ndola', phonetic: 'N-doh-lah', category: 'Town' },
  { term: 'Kitwe', phonetic: 'Keet-weh', category: 'Town' },
  { term: 'Chipata', phonetic: 'Chee-pah-tah', category: 'Town' },
  { term: 'Solwezi', phonetic: 'Sohl-weh-zee', category: 'Town' },
  { term: 'Livingstone', phonetic: 'Lih-ving-ston', category: 'Town' },
  { term: 'Zanaco', phonetic: 'Zah-nah-koh', category: 'Institution' },
  { term: 'ZESCO', phonetic: 'Zehs-koh', category: 'Institution' },
  { term: 'UNZA', phonetic: 'Oon-zah', category: 'Institution' },
  { term: 'CBU', phonetic: 'See-Bee-Yoo', category: 'Institution' },
  { term: 'LuSE', phonetic: 'Loo-say', category: 'Institution' },
  { term: 'FRA', phonetic: 'Eff-Arr-Ay', category: 'Institution' },
  { term: 'Kalindula', phonetic: 'Kah-leen-doo-lah', category: 'Culture' },
  { term: 'Chipolopolo', phonetic: 'Chee-poh-loh-poh-loh', category: 'Culture' },
  { term: 'Muli shani', phonetic: 'Moo-lee shah-nee', category: 'Greeting' },
  { term: 'Natotela', phonetic: 'Nah-toh-teh-lah', category: 'Greeting' },
  { term: 'Zikomo', phonetic: 'Zee-koh-moh', category: 'Greeting' },
];

export function computeBookingPriceZmw(params: {
  packageCode?: string | null;
  daypartTier: 'off_peak' | 'standard' | 'lunch_peak' | 'morning_peak' | 'evening_peak';
  durationSec: 15 | 30 | 60 | 90;
  spotCount: number;
  isLiveRead?: boolean;
}): number {
  if (params.packageCode) {
    const pkg = COMMERCIAL_PACKAGES.find((p) => p.code === params.packageCode);
    if (pkg) return pkg.rateZmw;
  }
  const tier = STANDARD_SPOT_RATES.find((r) => r.tierKey === params.daypartTier) || STANDARD_SPOT_RATES[1];
  const unitPrice = params.isLiveRead
    ? tier.liveReadZmw
    : params.durationSec <= 15
    ? tier.spot15Zmw
    : params.durationSec <= 30
    ? tier.spot30Zmw
    : tier.spot60Zmw;
  return Math.round(unitPrice * Math.max(1, params.spotCount) * 100) / 100;
}

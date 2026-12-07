export type UserRole = 'shopper' | 'brand' | 'admin';
export type Language = 'en' | 'bem' | 'nya';
export type ShopperTab = 'discover' | 'radio' | 'shop' | 'scan' | 'wallet' | 'more';
export type AppWorkspace = 'shopper' | 'brand' | 'admin';

export interface UserProfile {
  id: number;
  display_name: string;
  email: string | null;
  phone: string | null;
  phone_verified: number;
  role: UserRole;
  language: Language;
  low_data_mode: number;
  main_gbuzz_balance: number;
  company_name: string | null;
  company_sector: string | null;
  is_flagged: number;
  qr_token: string;
}

export interface CampaignProduct {
  productName: string;
  aliases: string[];
  juzzupPerUnit: number;
}

export interface ActiveCampaign {
  id: number;
  brand_name: string;
  title: string;
  description: string;
  status: string;
  budget_kwacha: number;
  reward_pool_kwacha: number;
  pool_gbuzz_total: number;
  pool_gbuzz_issued: number;
  pool_gbuzz_inventory_spent: number;
  pool_gbuzz_remaining: number;
  juzzup_purchased: number;
  juzzup_issued: number;
  juzzup_remaining: number;
  starts_at: string;
  ends_at: string;
  sponsor_slide_title: string | null;
  sponsor_slide_body: string | null;
  sponsor_audio_copy: string | null;
  verified_receipts_count: number;
  products: CampaignProduct[];
}

export interface MarketplaceItem {
  id: number;
  campaignId: number;
  brandName: string;
  campaignTitle: string;
  title: string;
  description: string;
  category: string;
  imageMotif: string;
  quantity: number;
  reserveGbuzz: number;
  roundNumber: number;
  roundEndsAt: string;
  lastWinMinGbuzz: number | null;
  lastWinMaxGbuzz: number | null;
  bidderCount: number;
  isHighDemand: boolean;
  myBid: {
    id: number;
    amount_gbuzz: number;
    status: string;
    placed_at: string;
  } | null;
}

export interface RadioSlide {
  campaignId: number;
  brandName: string;
  title: string;
  body: string;
  accent: string;
}

export interface RadioPresenterOption {
  name: string;
  voice: string;
  tagline: string;
}

export interface RadioChannelTopic {
  id: number;
  channelId: number;
  title: string;
  topicBrief: string;
  scriptGuidance?: string | null;
  hourSlot: string | null;
  interactionMode: 'ai_dual' | 'ai_live_interview' | null;
  coverImageUrl: string | null;
  sortOrder: number;
  isActive: boolean;
}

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

export interface CatClockSnapshot {
  catTimeStr: string;
  catHour: number;
  currentBlock: CatScheduleBlock;
  scheduleBlocks: CatScheduleBlock[];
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

export interface CampaignBundlePackage {
  code: string;
  name: string;
  targetAdvertiser: string;
  deliverables: string;
  rateZmw: number;
  billingCycle: string;
  defaultSpots: number;
}

export interface RadioRateCard {
  standardRates: StandardSpotRateTier[];
  packages: CampaignBundlePackage[];
  languages: string[];
  phonetics: Array<{ term: string; phonetic: string; category: string }>;
}

export interface LiveGuestBooking {
  id: number;
  channel_id: number;
  channel_name?: string;
  channel_slug?: string;
  guest_name: string;
  guest_role: string | null;
  topic_title: string;
  scheduled_window: string;
  invite_code: string;
  status: 'scheduled' | 'waiting_room' | 'on_air' | 'muted' | 'completed';
  notes: string | null;
  created_at?: string;
}

export interface AdBookingRecord {
  id: number;
  campaign_id: number | null;
  brand_name: string;
  package_code: string | null;
  channel_id: number | null;
  channel_name?: string | null;
  daypart_tier: string;
  duration_sec: number;
  spot_count: number;
  price_zmw: number;
  status: 'active' | 'paused' | 'completed';
  cta_type: 'USSD' | 'WHATSAPP' | 'MOMO_PAY' | 'CODE';
  cta_value: string | null;
  payment_ref: string | null;
  created_at: string;
}

export interface StudioEpisodeItem {
  id: number;
  channel_id: number;
  channel_name: string;
  channel_slug: string;
  host_one_name: string;
  host_one_voice: string;
  host_two_name: string | null;
  host_two_voice: string | null;
  dual_host: number;
  language_focus: string;
  topic_id: number | null;
  hour_slot: string;
  title: string;
  summary: string;
  script_text: string;
  part2_script_text: string | null;
  commercial_script_text: string | null;
  interaction_mode: 'ai_dual' | 'ai_live_interview';
  duration_sec: number;
  created_at: string;
  has_audio: number;
  has_part2: number;
  has_commercial: number;
}

export interface RadioChannel {
  id: number;
  slug: string;
  name: string;
  category: string;
  description: string;
  format: 'music_mix' | 'podcast_talk';
  interactionMode: 'ai_dual' | 'ai_live_interview';
  dualHost: boolean;
  hostOneName: string;
  hostOneVoice: string;
  hostTwoName: string | null;
  hostTwoVoice: string | null;
  topicPrompt: string;
  accentColor: string;
  coverImageUrl: string | null;
  sponsorName?: string | null;
  languageFocus?: string;
  activeListeners?: number;
  musicIntervalSec: number;
  isActive: boolean;
  sortOrder: number;
  topics?: RadioChannelTopic[];
  activeTopic?: RadioChannelTopic | null;
  currentEpisode: {
    id: number;
    topicId?: number | null;
    title: string;
    summary: string;
    interactionMode?: 'ai_dual' | 'ai_live_interview';
    durationSec: number;
    hasAudio: boolean;
    hasPart2Audio?: boolean;
    hasCommercialAudio?: boolean;
    commercialAdvertId?: number | null;
  } | null;
}

export interface RadioShow {
  id: number;
  hourSlot: string;
  title: string;
  presenterName: string;
  presenterVoice?: string;
  presetMood: string;
  scriptText: string;
  newsSummary: string;
  shoutouts: string[];
  slides: RadioSlide[];
  trackIds: number[];
  hasAudio: boolean;
  likesCount?: number;
  likedByMe?: boolean;
}

export interface RadioNewsBulletin {
  id: number;
  headline: string;
  body: string;
  region: string;
  published_at: string;
}

export interface Artist {
  id: number;
  name: string;
  city: string;
  genre: string;
  bio: string;
  accent_color: string;
  total_tips_gbuzz: number;
}

export interface Track {
  id: number;
  artist_id: number;
  title: string;
  duration_sec: number;
  bpm: number;
  motif: string;
  plays_count: number;
  cover_image_url?: string | null;
  audio_url?: string | null;
  low_data_audio_url?: string | null;
  audio_size_bytes?: number | null;
  low_data_size_bytes?: number | null;
  album_name?: string | null;
  genre?: string | null;
  uploaded_by?: number | null;
  artist_name: string;
  artist_city: string;
  accent_color: string;
}

export interface RadioAdvert {
  id: number;
  campaignId: number | null;
  campaignTitle: string | null;
  brandName: string;
  title: string;
  body: string;
  imageUrl: string;
  audioUrl?: string | null;
  durationSec?: number;
  voiceStyle?: string;
  ctaType?: 'USSD' | 'WHATSAPP' | 'MOMO_PAY' | 'CODE' | string;
  ctaValue?: string | null;
  daypartTier?: string;
  impressionsCount?: number;
  clicksCount?: number;
  claimCode: string | null;
  juzzupReward: number;
  sourceUrls: Array<{ title: string; uri: string }>;
  claimedByMe: boolean;
}

export interface Playlist {
  id: number;
  user_id: number;
  title: string;
  description: string;
  track_ids_json: string;
  radio_status: 'draft' | 'submitted' | 'approved' | 'rejected';
  upvotes: number;
  cover_image_url?: string | null;
  curator_name: string;
}

export interface CampaignBalance {
  campaign_id: number;
  juzzup_balance: number;
  gbuzz_balance: number;
  campaign_title: string;
  brand_name: string;
  campaign_status: string;
  ends_at: string;
}

export interface LedgerEntry {
  id: number;
  campaign_id: number | null;
  campaign_title: string | null;
  currency: 'JUZZUP' | 'GBUZZ' | 'ZMW';
  delta: number;
  balance_after: number;
  entry_type: string;
  note: string;
  created_at: string;
}

export interface MyBidRecord {
  id: number;
  item_id: number;
  round_number: number;
  amount_gbuzz: number;
  status: 'active' | 'won' | 'lost_refunded';
  collection_code: string | null;
  item_title: string;
  image_motif: string;
  collection_instructions: string;
  round_ends_at: string;
  placed_at: string;
}

export interface CashoutRecord {
  id: number;
  provider: 'MTN' | 'AIRTEL';
  phone: string;
  gbuzz_amount: number;
  kwacha_amount: number;
  status: 'pending' | 'approved' | 'paid' | 'rejected';
  admin_note: string | null;
  payout_ref: string | null;
  created_at: string;
}

export interface ReceiptRecord {
  id: number;
  merchant_name: string | null;
  receipt_date: string | null;
  receipt_time?: string | null;
  cashier_name?: string | null;
  receipt_number: string | null;
  total_kwacha: number | null;
  matched_campaign_id: number | null;
  matched_units: number;
  juzzup_awarded: number;
  status: 'approved' | 'under_review' | 'rejected';
  review_reason: string | null;
  is_torn_or_damaged?: number;
  is_receipt_number_incomplete?: number;
  security_flag_reason?: string | null;
  created_at: string;
}

export interface BootstrapResponse {
  serverTimeIso: string;
  secondsIntoHour: number;
  catClock?: CatClockSnapshot;
  rateCard?: RadioRateCard;
  settings: Record<string, string>;
  campaigns: ActiveCampaign[];
  marketplaceItems: MarketplaceItem[];
  radio: {
    currentShow: RadioShow | null;
    archiveShows: Array<{
      id: number;
      hour_slot: string;
      title: string;
      presenter_name: string;
      presenter_voice?: string;
      preset_mood: string;
      news_summary: string;
      duration_sec: number;
    }>;
    comments: Array<{
      id: number;
      body: string;
      created_at: string;
      display_name: string;
    }>;
    newsBulletins?: RadioNewsBulletin[];
    adverts?: RadioAdvert[];
    channels?: RadioChannel[];
    liveGuestSlots?: Array<{
      id: number;
      channel_id: number;
      channel_name: string;
      channel_slug: string;
      guest_name: string;
      guest_role: string | null;
      topic_title: string;
      scheduled_window: string;
      status: string;
    }>;
    radioPresenters?: RadioPresenterOption[];
    playlistQueue?: number[];
  };
  artists: Artist[];
  tracks: Track[];
  playlists: Playlist[];
  userData: {
    user: UserProfile;
    campaignBalances: CampaignBalance[];
    ledger: LedgerEntry[];
    myBids: MyBidRecord[];
    myCashouts: CashoutRecord[];
    myReceipts: ReceiptRecord[];
    dailyUsage: {
      scansToday: number;
      radioMinsToday: number;
      gbuzzToday: number;
    };
  } | null;
}

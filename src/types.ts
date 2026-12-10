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

export interface VerifiedFactBullet {
  id: string;
  category: string;
  headline: string;
  body: string;
  region: string;
}

export interface SixtyMinClockSegment {
  id: string;
  window: string;
  label: string;
  kind: 'editorial' | 'ad_pod';
  durationSec: number;
  notes: string;
}

export interface BroadcastHourSummary {
  hourIndex: number;
  timeWindowLabel: string;
  channelSlug: string;
  fallbackChannelName: string;
  showTitle: string;
  hostsLabel: string;
  hostOneName: string;
  hostTwoName: string | null;
  isVoiceTrack: boolean;
  interactionMode: 'ai_dual' | 'ai_live_interview';
  languageFocus: string;
  podA: string;
  podB: string;
  podC: string;
  verifiedFactRefs: string[];
  useVerbatim: boolean;
  isActive: boolean;
}

export interface HourlyBroadcastScriptBlock extends BroadcastHourSummary {
  segment1Script: string;
  segment2Script: string;
  segment3Script: string;
  segment4Script: string;
}

export interface Broadcast24hBootstrapPayload {
  packDate: string;
  currentCatHour: number;
  shortHourStr: string;
  catHourOverride: number | null;
  verbatimMode: boolean;
  currentHourBlock: HourlyBroadcastScriptBlock;
  sixtyMinClock: SixtyMinClockSegment[];
  verifiedFacts: VerifiedFactBullet[];
  hours: BroadcastHourSummary[];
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

export type LiveMusicQueueMode = 'scheduled' | 'manual' | 'all_shuffled';

export interface MusicDaypartRecord {
  id: number;
  name: string;
  startHour: number;
  endHour: number;
  genres: string[];
  trackIds: number[];
  shuffleMode: boolean;
  isActive: boolean;
  sortOrder: number;
}

export interface LiveMusicScheduleState {
  mode: LiveMusicQueueMode;
  catHour: number;
  catTimeLabel: string;
  activeDaypart: MusicDaypartRecord | null;
  daypartOverrideId?: number | null;
  manualQueueIds?: number[];
  orderedTrackIds?: number[];
  anchorEpochSec: number;
  currentTrackId: number | null;
  currentTrackIndex: number;
  trackElapsedSec: number;
  nextTrackId: number | null;
  dayparts?: MusicDaypartRecord[];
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
  audio_sha256?: string | null;
  release_year?: number | null;
  is_explicit?: number | null;
  rights_owner?: string | null;
  status?: 'approved' | 'pending_review' | 'archived';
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
  galleryImageUrls?: string[];
  matchedGenres?: string[];
  musicCorrelationNote?: string | null;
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

export interface BrandLiveStream {
  id: number;
  brand_user_id: number;
  brand_name: string;
  campaign_id: number | null;
  campaign_title?: string | null;
  title: string;
  description: string;
  category: string;
  source_type: 'youtube_live' | 'direct_video' | 'studio_camera';
  youtube_url: string | null;
  youtube_video_id: string | null;
  youtube_channel_id: string | null;
  stream_url: string | null;
  rtmp_ingest_url: string | null;
  stream_key_masked: string | null;
  thumbnail_url: string | null;
  status: 'draft' | 'scheduled' | 'live' | 'paused' | 'ended';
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

export interface LiveStreamComment {
  id: number;
  stream_id: number;
  user_id: number;
  display_name: string;
  body: string;
  is_pinned: number;
  created_at: string;
}

export interface LiveStreamSettings {
  gbuzzPerMin: number;
  joinBonusGbuzz: number;
  dailyMinutesCap: number;
  requirePhoneVerified: boolean;
  youtubeDefaultChannelUrl: string;
  rtmpIngestBase: string;
}

export interface BrandAccountSummary {
  id: number;
  display_name: string;
  email: string | null;
  company_name: string | null;
  company_sector: string | null;
  role: string;
}

export interface BootstrapResponse {
  serverTimeIso: string;
  secondsIntoHour: number;
  catClock?: CatClockSnapshot;
  broadcast24h?: Broadcast24hBootstrapPayload;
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
    musicSchedule?: LiveMusicScheduleState;
  };
  artists: Artist[];
  tracks: Track[];
  playlists: Playlist[];
  liveStreams?: BrandLiveStream[];
  userData: {
    user: UserProfile;
    campaignBalances: CampaignBalance[];
    ledger: LedgerEntry[];
    myBids: MyBidRecord[];
    myCashouts: CashoutRecord[];
    myReceipts: ReceiptRecord[];
    myTracks?: Track[];
    dailyUsage: {
      scansToday: number;
      radioMinsToday: number;
      gbuzzToday: number;
    };
  } | null;
}

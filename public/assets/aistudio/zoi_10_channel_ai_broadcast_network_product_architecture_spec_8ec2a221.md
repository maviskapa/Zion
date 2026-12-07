# Zoi (Zambia Online Interactions) — 10-Channel 24/7 AI Broadcast Network Specification

## 1. Product Vision & Core Context

* **Platform:** Zoi (Zambia Online Interactions) — A digital-first, multi-channel live audio/podcast and interactive media network tailored for Zambia.
* **Target Audience:** Zambia's youth-majority digital population (7.1M+ internet users, median age <18), alongside professionals, farmers, students, and the Zambian diaspora.
* **Core Innovation:** A 24/7, 10-channel broadcasting network powered by autonomous AI DJs, AI-to-AI podcast co-hosts fueled by real-time web data and admin-curated prompts, and scheduled live human guest call-in interviews—monetized through targeted local Zambian advertising and sponsorships.

## 2. Core Functional Modules to Build

### A. Multi-Channel Live Player & Streaming Engine

* **10 Concurrent Live Channels:** Users can switch seamlessly between 10 verticalized 24/7 channels (see Section 3).
* **Data-Saver Adaptive Bitrate:** Mandatory low-bitrate audio-only streaming mode (`32–48 kbps` Opus/AAC) alongside standard quality to accommodate price-sensitive Zambian mobile data bundles.
* **Interactive Companion Feed:** Synced real-time display showing current AI host(s), live topic summary, clickable sponsor banners, USSD/Mobile Money promo codes, and a live listener reaction/chat drawer.

### B. Three AI & Hybrid Broadcast Modes

1. **Autonomous AI DJ & Data Digest Mode:**
   * Plays licensed/uploaded Zambian music tracks or reads automated news/market updates (LuSE stocks, FX rates, maize/soya prices, weather) with energetic AI host commentary between segments.
2. **AI-to-AI Podcast Debate Mode:**
   * Two distinct AI presenter personas hold natural, unscripted-feeling discussions generated from:
     * **Automated Data Pipelines:** Scraped local news, financial feeds, agricultural reports, and sports scores.
     * **Admin Topic Injection Queue:** An admin dashboard tool where an operator pastes a URL, uploads a PDF/text brief, or types a prompt, and the system generates and queues a 10–15 minute AI co-host discussion within 3 minutes.
3. **Hybrid Live Guest Call-In Mode (AI Interviewer + Human Guest):**
   * Scheduled live slots (primarily `12:00–14:00` and `17:00–20:00 CAT`) where an AI host conducts a real-time voice interview with a dialed-in human guest (founder, artist, farmer, doctor, analyst) via WebRTC/browser audio bridge.
   * **Post-Show Clip Generator:** Automatically slices the live interview into shareable 60-second audio/video audiograms for guests to repost on TikTok, Facebook, and WhatsApp.

### C. Broadcast & Content Editing Suite (Studio & Post-Production)

To ensure broadcast quality, compliance, and easy repurposing across social channels, the platform must include an integrated browser-based editing suite for admins and producers:

1. **AI Script & Voice Regeneration Editor:**
   * **Pre-Broadcast Script Review:** Preview and edit AI-generated podcast scripts or news digests before they go on air.
   * **Inline Pronunciation & Tone Tagging:** Highlight specific Zambian names, towns, or Bemba/Nyanja phrases to adjust phonetic spelling, pacing, or emotional tone, then re-render only the modified sentence via TTS without regenerating the entire show.
2. **Multitrack Audio Timeline & Segment Trimmer:**
   * **Waveform Cut & Splice:** Trim dead air, remove awkward pauses, or cut sensitive segments from recorded live guest call-ins before they enter the overnight replay loop.
   * **Background Music & SFX Ducking:** Adjust background music bed volume, insert Zoi station jingles/sweepers, and auto-duck music levels whenever AI voices speak.
3. **AI Ad Spot Creator & Editor:**
   * **Text-to-Ad Generator:** Advertisers or admins type a 30-second promo script, choose an AI voice style (energetic, corporate, conversational), layer royalty-free background beats, and export a broadcast-ready spot in seconds.
4. **Social Audiogram & Video Clip Editor:**
   * **Highlight Clipper:** Select any 30-to-90-second timestamp from a live show or podcast.
   * **Auto-Captions & Branded Templates:** Automatically generate synced captions with Zoi Variant 3 branding, animated audio waveforms, and guest/channel titles formatted in `9:16` (TikTok/Reels/WhatsApp Status) and `1:1` (Facebook/Instagram) ratios.

### D. Local Zambian AI Voice & Cultural Localization Engine

* **Phonetic & Cultural Guardrails:** Prompt rules and pronunciation dictionaries for Zambian names, towns (Lusaka, Ndola, Kitwe, Livingstone, Chipata, Solwezi), local institutions (Zanaco, ZESCO, UNZA, CBU, LuSE, FRA), and natural code-switching with Bemba and Nyanja phrases.
* **Multi-Language Support:** Dedicated multilingual programming across English, Bemba, Nyanja, Tonga, Lozi, Kaonde, Lunda, and Luvale.

### E. Dynamic Ad Insertion (DAI) & Sponsorship Engine

* **Automated Ad Break Scheduler:** Injects 4 x 30-second ad spots per hour (2 minutes total ad load/hour) across all 10 channels (960 total daily ad slots).
* **Daypart Pricing Tiers:** Supports dynamic ad scheduling across Off-Peak (`0.5x`), Standard (`1.0x`), and Prime Time (`1.5x–2.0x`) windows.
* **Sponsorship & Lead Capture:** Supports "Powered By" channel naming badges, AI host live-read ad scripts, and clickable in-player call-to-actions (USSD dialers, WhatsApp business links, Mobile Money checkout triggers).

## 3. Complete 10-Channel Lineup & Advertiser Mapping

| \# | Channel Name | Core Focus & Content Style | AI & Live Format Mix | Target Advertiser Verticals |
| :--- | :--- | :--- | :--- | :--- |
| **1** | **Zoi Zed Beats** | 24/7 Zambian music (Kalindula, Zed Hip-Hop, Afrobeats, Amapiano) with AI DJs dropping artist trivia & charts. | 90% AI DJ + 10% Live Artist Call-Ins | Telcos (MTN, Airtel, Zamtel), breweries, betting brands, event promoters. |
| **2** | **Zoi Kwacha & Markets** | LuSE updates, Bank of Zambia rates, FX trends, SME tax tips, and personal finance. | 60% AI Co-Hosts + 40% Live Banker/Analyst Interviews | Commercial banks, mobile money, microfinance, insurance firms. |
| **3** | **Zoi Agri-Smart** | Commodity prices (maize, soya, beef, dairy), weather alerts, input tips, and agribusiness chains. | 70% AI Data Digest + 30% Live Agronomist/Farmer Call-Ins | Seed companies, fertilizer suppliers, irrigation & agri-tech brands. |
| **4** | **Zoi Tech & Hustle** | AI tools, fintech, software startups, digital side-hustles, and smartphone/data hacks. | 65% AI Debate + 35% Live Founder Spotlights | Fintech apps, ISPs, gadget retailers, bootcamps, universities. |
| **5** | **Zoi Campus & Youth** | UNZA/CBU/Mulungushi campus life, exam prep, scholarships, career advice, and youth culture. | 75% AI Hosts + 25% Live Student Leader Debates | Universities, student loan providers, fashion/lifestyle, fast food. |
| **6** | **Zoi Copper & Energy** | Mining updates (Copperbelt & North-Western), solar/renewable energy solutions, and load-shedding solutions. | 70% AI Industry Briefs + 30% Live Engineer/Supplier Interviews | Solar companies, mining suppliers, hardware stores, engineering firms. |
| **7** | **Zoi Sports Arena** | FAZ Super League, Chipolopolo, Premier League/Champions League analysis, and boxing. | 60% AI Debate + 40% Live Fan & Pundit Call-Ins | Sports betting platforms, energy drinks, sports apparel, streaming. |
| **8** | **Zoi Gospel & Inspiration** | Zambian gospel music, morning devotionals, motivational talks, and community upliftment. | 85% AI Host + 15% Live Pastor/Choir Interviews | Faith-based orgs, bookshops, family FMCG brands, private schools. |
| **9** | **Zoi Health & Wellness** | Maternal health, fitness, nutrition, youth mental health, and clinic/pharmacy Q&As. | 65% AI Explainers + 35% Live Doctor/Pharmacist Call-Ins | Private clinics, pharmacies, gyms, health insurers, wellness brands. |
| **10** | **Zoi Town Hall (7 Languages)** | National headlines and civic discussions rotating across English, Bemba, Nyanja, Tonga, Lozi, Kaonde, Lunda, and Luvale. | 50% AI News Synthesis + 50% Live Civic/Community Guests | NGOs, public health campaigns, government agencies, national telcos. |

## 4. 24-Hour Master Programming Clock (CAT / Lusaka Time)

Applied across all 10 channels (240 total broadcast hours/day):

| Time Block (CAT) | Daypart | Programming Format | Production Mode | Ad Rate Multiplier |
| :--- | :--- | :--- | :--- | :--- |
| **05:00 – 06:00** | Early Rise & Rural Start | Morning headlines, weather, commodity prices, devotional/motivation. | Autonomous AI Host (Low-bitrate optimized) | `1.0x` (Standard) |
| **06:00 – 09:00** | **Morning Commute (Peak 1)** | *The Breakfast Briefing:* Fast news, overnight trends, traffic/weather, market & music openers. | AI Dual-Host Banter + Admin Breaking Prompts | **`1.8x` (Prime Time)** |
| **09:00 – 12:00** | Mid-Morning Work & Campus | *Deep Dive & Sector Focus:* Curated topic discussions (LuSE open, farming tips, tech tutorials). | AI-to-AI Debate (Web-scraped + Admin data) | `1.0x` (Standard) |
| **12:00 – 14:00** | **Lunchtime Rush (Peak 2)** | *The Midday Spotlight:* High-energy mixes or live 15-min guest interviews with founders/artists/experts. | **Live Guest Call-In** + AI Interviewer | **`1.5x` (Prime Time)** |
| **14:00 – 17:00** | Afternoon Grind | *Replay & Remix:* Morning interview highlights, curated playlists, listener Q&A, paid SME spotlights. | Automated AI Curation + Paid Spotlights | `1.0x` (Standard) |
| **17:00 – 20:00** | **Evening Drive & Home (Peak 3)** | *The Prime Debate & Live Call-In:* Flagship evening show covering top stories, sports previews, live panels. | **Live Guest Call-In** + AI Moderator | **`2.0x` (Prime Time)** |
| **20:00 – 23:00** | Night Chill & Youth Stream | *Late-Night Vibes & Podcasts:* Long-form AI podcasts, Zed music countdowns, youth career/life talks. | AI Podcast Duo + Music Automation | `1.0x` (Evening) |
| **23:00 – 05:00** | Overnight & Diaspora Window | *Global & Diaspora Loop:* Replays of Prime Time shows for Zambians abroad (UK/US/SA) + chill music. | 100% Autonomous AI Replay Loop | `0.5x` (Off-Peak) |

## 5. Official Commercial Rate Card (ZMW)

All packages include clickable in-player companion banners, USSD/WhatsApp CTA integration, and post-campaign impression/click reporting.

### A. Standard Spot Advertising Rates (Per Single Channel)

| Time Window / Daypart | Multiplier | 15-Sec Spot (ZMW) | 30-Sec Spot (ZMW) | 60-Sec Spot (ZMW) | AI Host Live-Read Mention (ZMW) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Off-Peak / Overnight** (`23:00–05:00`) | `0.5x` | ZMW 35 | **ZMW 60** | ZMW 100 | ZMW 150 |
| **Standard Daytime / Evening** (`05:00–06:00`, `09:00–12:00`, `14:00–17:00`, `20:00–23:00`) | `1.0x` | ZMW 75 | **ZMW 120** | ZMW 200 | ZMW 300 |
| **Lunchtime Rush (Peak 2)** (`12:00–14:00`) | `1.5x` | ZMW 110 | **ZMW 180** | ZMW 300 | ZMW 450 |
| **Morning Commute (Peak 1)** (`06:00–09:00`) | `1.8x` | ZMW 130 | **ZMW 215** | ZMW 360 | ZMW 540 |
| **Evening Drive (Peak 3)** (`17:00–20:00`) | `2.0x` | ZMW 145 | **ZMW 240** | ZMW 400 | ZMW 600 |

### B. Bundled SME & Corporate Campaign Packages

| Package Name | Target Advertiser | Included Deliverables | Monthly / Campaign Rate (ZMW) |
| :--- | :--- | :--- | :--- |
| **SME Starter Boost** | Local shops, clinics, startups, artists | 60 x 30-sec spots on 1 chosen channel (mix of Standard & Peak) + AI-generated audio ad + clickable WhatsApp/USSD banner. | **ZMW 6,500 / month** |
| **Paid Live Guest Spotlight** | Founders, NGOs, real estate, musicians | 15-minute live on-air interview with AI Host during `12:00–14:00` or `17:00–20:00` + 2 overnight replays + 2 edited `9:16` social video clips. | **ZMW 2,500 / session** |
| **Cross-Network Blitz (All 10 Channels)** | Telcos, banks, betting, FMCG launches | 100 x 30-sec spots/day across all 10 channels (10 spots/channel/day) for 7 days (700 total spots) + network-wide takeover banner. | **ZMW 68,000 / week** |
| **Flagship Show Sponsorship** | Mid-to-large corporates | Exclusive *"Brought to you by..."* opening & closing billboards on a daily Prime Time show (Mon–Fri) + 2 daily live host mentions. | **ZMW 18,000 / month** |
| **Exclusive Channel Naming Rights** | Category leaders (Banks, Seed Cos, Telcos) | Full channel title branding (*"Zoi [Channel] powered by [Brand]"*), permanent player logo, 6 daily Prime Time spots, and 2 monthly guest interviews. | **ZMW 35,000 – 60,000 / month** |

### C. Network Revenue Projections (10-Channel Capacity)

* **Daily Inventory:** 10 channels × 24 hours × 4 ad spots/hour = **960 ad slots/day** (`28,800 slots/month`).
* **Blended Average Spot Rate:** **ZMW 120** per 30-second spot.
* **Projected Spot Ad Revenue:**
  * **Phase 1 (15% Fill Rate / 144 spots/day):** `ZMW 17,280/day` → **`ZMW 518,400/month`** (`ZMW 6.22M/year`)
  * **Phase 2 (35% Fill Rate / 336 spots/day):** `ZMW 40,320/day` → **`ZMW 1,209,600/month`** (`ZMW 14.51M/year`)
  * **Phase 3 (60% Fill Rate / 576 spots/day):** `ZMW 69,120/day` → **`ZMW 2,073,600/month`** (`ZMW 24.88M/year`)
* **Plus Ancillary Sponsorships:** Selling naming rights across 5–10 channels adds **`ZMW 175,000 – ZMW 600,000/month`** in recurring high-margin revenue.

## 6. Key Technical Workflows Required in the App

1. **Admin Broadcast Control Center:**
   * Channel status monitor (live audio waveform, active AI persona, listener count, current bitrate).
   * **Topic Injector:** Form to submit URLs, text briefs, or breaking news alerts to specific channels for immediate AI script generation and TTS synthesis.
   * **Guest Booking & Moderation Queue:** Calendar to schedule live call-ins, generate WebRTC guest invite links, and approve/mute live callers.
   * **Ad Campaign Manager & Billing:** Self-serve or admin booking portal tied to the ZMW Rate Card (Section 5), supporting Mobile Money/card invoicing, daypart scheduling, clickable USSD/WhatsApp CTAs, and impression/click analytics.
2. **Integrated Studio & Post-Production Editor:**
   * Browser-based script editor with inline TTS re-synthesis, multitrack waveform trimmer for replays, text-to-ad audio builder, and automated `9:16` / `1:1` social audiogram exporter.
3. **Real-Time AI Audio Pipeline:**
   * `Data Ingestion (RSS/APIs/Admin Input)` → `LLM Script & Dialogue Generator (Persona-styled)` → `Low-Latency Text-to-Speech (TTS)` → `Audio Mixer (Voice + Music Bed + Ad Stitching)` → `HLS/Icecast Multi-Bitrate Stream`.
4. **Live Call-In Bridge:**
   * Low-latency WebRTC room connecting the human guest's browser audio directly to the real-time conversational AI host (Speech-to-Text → LLM Response → Streaming TTS) with a 3-second broadcast buffer for live moderation.
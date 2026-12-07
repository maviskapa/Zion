# Zoi (Zambia Online Interactions) — 10-Channel 24/7 AI Broadcast & ZoinPodcast Network Specification

## 1. Product Vision & Core Context

* **Platform:** Zoi (Zambia Online Interactions) — A digital-first, multi-channel live audio/video podcast and interactive media network tailored for Zambia.
* **Flagship Video Pillar (`ZoinPodcast`):** An AI-generated live video podcast network featuring hyper-realistic Zambian AI co-hosts in virtual studios, dynamic chart/B-roll overlays, and live WebRTC split-screen guest video interviews.
* **Target Audience:** Zambia's youth-majority digital population (6.73M+ internet users, 4.70M+ social media users, median age <18), alongside professionals, farmers, students, and the Zambian diaspora.
* **Core Innovation:** A 24/7, 10-channel broadcasting network combining autonomous AI DJs/newsreaders, pre-rendered AI-to-AI video podcast debates, and scheduled live human guest video/audio call-ins—monetized through targeted Zambian audio/video advertising, virtual studio product placements, and turnkey SME sponsorships.

---

## 2. Core Functional Modules to Build

### A. Multi-Channel Live Player & Data-Saver Adaptive Streaming Engine

* **10 Concurrent Live Channels + ZoinPodcast Video Feeds:** Users can switch seamlessly between 10 verticalized 24/7 channels, toggling between full visual **ZoinPodcast** video mode and background audio mode.
* **Three-Tier Data-Saver Adaptive Streaming (Built for Zambian Mobile Bundles):**
  1. **Data-Saver Video Mode (`360p` @ 15fps + `32 kbps` audio — `~85 MB/hour`):** Uses static virtual studio backgrounds and low-motion lip-sync compression so users can watch a full 1-hour video podcast using under 90 MB.
  2. **Standard Mobile HD Video (`480p/720p` @ 24fps — `~280 MB/hour`):** Crisp vertical (`9:16`) or widescreen (`16:9`) video optimized for 4G LTE smartphones.
  3. **Instant Audio-Only Mode (`32–48 kbps` Opus/AAC — `~14–21 MB/hour`):** One-tap switch or automatic fallback when locking the phone screen or entering low-signal areas.
* **Interactive Companion Feed:** Synced real-time display showing current AI host(s), live topic summary, clickable sponsor banners, USSD/Mobile Money promo codes, and a live listener reaction/chat drawer.

### B. ZoinPodcast Live AI Video & Hybrid Broadcast Architecture

To deliver TV-grade visual podcasts while keeping AI rendering compute costs sustainable, the system uses a **three-mode cost-optimized video/audio pipeline**:

1. **Pre-Rendered AI-to-AI Video Podcast Mode (Cost-Optimized `~$0.01–$0.03/min`):**
   * Used for scheduled AI co-host debates and news digests. Segments are generated 15 minutes ahead of airtime using low-cost speech-to-video lip-sync over a fixed Lusaka-inspired virtual studio backdrop.
   * **Dynamic B-Roll & Chart Cutaways:** Whenever AI hosts cite LuSE stock numbers, Kwacha FX rates, maize prices, or FAZ Super League tables, the video compositor automatically cuts to full-screen animated charts/B-roll—simultaneously boosting visual retention and cutting avatar rendering minutes by ~40%.
2. **Real-Time Conversational AI Video Mode (Live Guest Split-Screen `~$0.15–$0.35/min`):**
   * Reserved strictly for live human call-in windows (`12:00–14:00` and `17:00–20:00 CAT`).
   * Connects a human guest's browser/phone camera via **WebRTC** into a split-screen studio layout opposite a real-time conversational AI avatar (`Speech-to-Text → LLM Response → Streaming TTS + Real-Time Lip-Sync`).
3. **Autonomous AI DJ & Music Visualizer Mode:**
   * Plays licensed/uploaded Zambian music tracks accompanied by dynamic audio-reactive visualizers, artist trivia cards, and periodic AI host video/audio drop-ins.

### C. Broadcast & Video/Audio Content Editing Suite (Studio & Post-Production)

An integrated browser-based editing suite for admins, producers, and self-serve advertisers:

1. **AI Script, Persona & Avatar Regeneration Editor:**
   * **Pre-Broadcast Script Review:** Preview and edit AI-generated podcast scripts or news digests before they render.
   * **Inline Pronunciation & Tone Tagging:** Highlight specific Zambian names, towns, or Bemba/Nyanja phrases to adjust phonetic spelling, pacing, or emotional tone, then re-render only the modified sentence and avatar lip-sync clip without regenerating the entire episode.
   * **Virtual Studio Branding Manager:** Upload sponsor logos onto the virtual podcast desk, studio wall screen, or lower-third ticker before rendering.
2. **Multitrack Audio/Video Timeline & Segment Trimmer:**
   * **Waveform & Video Cut/Splice:** Trim dead air, remove awkward pauses, or cut sensitive segments from recorded live guest video call-ins before they enter the overnight diaspora replay loop.
   * **Background Music & SFX Ducking:** Adjust background music bed volume, insert Zoi/ZoinPodcast video bumpers and audio jingles, and auto-duck music levels whenever hosts speak.
3. **AI Audio & Video Ad Spot Creator:**
   * **Text-to-Ad Generator:** Advertisers or admins type a 30-second promo script, choose an AI presenter avatar/voice style, layer royalty-free beats and product images/B-roll, and export a broadcast-ready audio or video commercial in seconds.
4. **Automated Social Viral Clipper (`ZoinPodcast` Reels Engine):**
   * **Highlight Clipper:** Select any 30-to-90-second timestamp from a live video show or podcast (or auto-detect peak engagement moments).
   * **Auto-Captions & Branded Templates:** Automatically export vertical `9:16` (TikTok, Facebook Reels, YouTube Shorts, WhatsApp Status) and `1:1` (Facebook/Instagram Feed) video clips with dynamic animated captions, speaker split-screens, and Zoi Variant 3 branding.

### D. Local Zambian AI Voice & Cultural Localization Engine

* **Phonetic & Cultural Guardrails:** Prompt rules and pronunciation dictionaries for Zambian names, towns (Lusaka, Ndola, Kitwe, Livingstone, Chipata, Solwezi), local institutions (Zanaco, ZESCO, UNZA, CBU, LuSE, FRA), and natural code-switching with Bemba and Nyanja phrases.
* **Multi-Language Support:** Dedicated multilingual programming across English, Bemba, Nyanja, Tonga, Lozi, Kaonde, Lunda, and Luvale.

### E. Dynamic Ad Insertion (DAI) & Sponsorship Engine

* **Automated Audio & Video Ad Break Scheduler:** Injects 4 x 30-second ad spots per hour (2 minutes total ad load/hour) across all 10 channels (`960 total daily ad slots`), dynamically serving video pre-roll/mid-roll ads to video viewers and audio ads to audio-only listeners.
* **Virtual Studio Product Placement:** Supports persistent visual placements (desk props, studio backdrop screens, lower-third tickers) inside ZoinPodcast video streams.
* **Lead Capture & Conversion Tracking:** Clickable in-player companion banners, USSD dialers, WhatsApp Business deep links, and Mobile Money checkout triggers.

---

## 3. Complete 10-Channel Lineup & ZoinPodcast Mapping

| # | Channel Name | Core Focus & Content Style | AI Video & Live Format Mix | Target Advertiser Verticals |
| :--- | :--- | :--- | :--- | :--- |
| **1** | **Zoi Zed Beats** | 24/7 Zambian music (Kalindula, Zed Hip-Hop, Afrobeats, Amapiano) + AI VJ artist interviews & chart shows. | 80% AI VJ/Visualizer + 20% Live Artist Video Call-Ins | Telcos (MTN, Airtel, Zamtel), breweries, betting brands, event promoters. |
| **2** | **Zoi Kwacha & Markets** | LuSE updates, Bank of Zambia rates, FX charts, SME tax tips, and personal finance. | 60% ZoinPodcast AI Co-Hosts + 40% Live Banker Video Interviews | Commercial banks, mobile money, microfinance, insurance firms. |
| **3** | **Zoi Agri-Smart** | Commodity prices (maize, soya, beef, dairy), weather maps, input tips, and agribusiness chains. | 70% AI Data Digest + 30% Live Agronomist/Farmer Call-Ins | Seed companies, fertilizer suppliers, irrigation & agri-tech brands. |
| **4** | **Zoi Tech & Hustle** | AI tools, fintech, software startups, digital side-hustles, and smartphone/data hacks. | 65% ZoinPodcast Video Debate + 35% Live Founder Spotlights | Fintech apps, ISPs, gadget retailers, bootcamps, universities. |
| **5** | **Zoi Campus & Youth** | UNZA/CBU/Mulungushi campus life, exam prep, scholarships, career advice, and youth culture. | 75% ZoinPodcast AI Hosts + 25% Live Student Leader Debates | Universities, student loan providers, fashion/lifestyle, fast food. |
| **6** | **Zoi Copper & Energy** | Mining updates (Copperbelt & North-Western), solar/renewable energy solutions, and power updates. | 70% AI Industry Briefs + 30% Live Engineer/Supplier Interviews | Solar companies, mining suppliers, hardware stores, engineering firms. |
| **7** | **Zoi Sports Arena** | FAZ Super League, Chipolopolo, Premier League/Champions League tactical analysis, and boxing. | 60% ZoinPodcast Fan Debate + 40% Live Pundit Video Call-Ins | Sports betting platforms, energy drinks, sports apparel, streaming. |
| **8** | **Zoi Gospel & Inspiration** | Zambian gospel music, morning devotionals, motivational talks, and community upliftment. | 85% AI Host + 15% Live Pastor/Choir Video Interviews | Faith-based orgs, bookshops, family FMCG brands, private schools. |
| **9** | **Zoi Health & Wellness** | Maternal health, fitness, nutrition, youth mental health, and clinic/pharmacy Q&As. | 65% AI Visual Explainers + 35% Live Doctor/Pharmacist Call-Ins | Private clinics, pharmacies, gyms, health insurers, wellness brands. |
| **10** | **Zoi Town Hall (7 Languages)** | National headlines and civic discussions rotating across English, Bemba, Nyanja, Tonga, Lozi, Kaonde, Lunda, and Luvale. | 50% AI News Synthesis + 50% Live Civic/Community Video Guests | NGOs, public health campaigns, government agencies, national telcos. |

---

## 4. 24-Hour Master Programming Clock (CAT / Lusaka Time)

Applied across all 10 channels (`240 total broadcast hours/day`):

| Time Block (CAT) | Daypart | Programming Format | Video / Audio Production Mode | Ad Rate Multiplier |
| :--- | :--- | :--- | :--- | :--- |
| **05:00 – 06:00** | Early Rise & Rural Start | Morning headlines, weather maps, commodity prices, devotional/motivation. | Autonomous AI Host (Data-Saver Audio/360p) | `1.0x` (Standard) |
| **06:00 – 09:00** | **Morning Commute (Peak 1)** | *The Breakfast Briefing:* Fast news, overnight trends, traffic/weather, market & music openers. | Pre-Rendered ZoinPodcast Dual-Host + Charts | **`1.8x` (Prime Time)** |
| **09:00 – 12:00** | Mid-Morning Work & Campus | *Deep Dive & Sector Focus:* Curated topic discussions (LuSE open, farming tips, tech tutorials). | Pre-Rendered AI-to-AI Video Debate + B-Roll | `1.0x` (Standard) |
| **12:00 – 14:00** | **Lunchtime Rush (Peak 2)** | *The Midday ZoinPodcast Spotlight:* High-energy mixes or live 15-min video interviews with founders/artists. | **Real-Time Live Guest Video Call-In** + AI Host | **`1.5x` (Prime Time)** |
| **14:00 – 17:00** | Afternoon Grind | *Replay & Remix:* Morning interview highlights, curated playlists, listener Q&A, paid SME spotlights. | Automated AI Curation + Paid Spotlights | `1.0x` (Standard) |
| **17:00 – 20:00** | **Evening Drive & Home (Peak 3)** | *The Prime ZoinPodcast Debate:* Flagship evening video show covering top stories, sports, live panels. | **Real-Time Live Guest Video Call-In** + AI Panel | **`2.0x` (Prime Time)** |
| **20:00 – 23:00** | Night Chill & Youth Stream | *Late-Night Vibes & Long-Form ZoinPodcast:* Full video podcasts, Zed music countdowns, youth talks. | Pre-Rendered ZoinPodcast Duo + Visualizers | `1.0x` (Evening) |
| **23:00 – 05:00** | Overnight & Diaspora Window | *Global & Diaspora Loop:* Replays of Prime Time ZoinPodcast video shows for Zambians abroad (UK/US/SA). | 100% Automated Replay Loop (Zero AI Compute) | `0.5x` (Off-Peak) |

---

## 5. Official Commercial Rate Card — Audio & ZoinPodcast Video (ZMW)

All packages include clickable in-player companion banners, USSD/WhatsApp CTA integration, and post-campaign impression/view/click reporting.

### A. Audio-Only Spot Advertising Rates (Per Single Channel)

| Time Window / Daypart | Multiplier | 15-Sec Audio (ZMW) | 30-Sec Audio (ZMW) | 60-Sec Audio (ZMW) | AI Host Audio Mention (ZMW) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Off-Peak / Overnight** (`23:00–05:00`) | `0.5x` | ZMW 35 | **ZMW 60** | ZMW 100 | ZMW 150 |
| **Standard Daytime / Evening** (`05:00–06:00`, `09:00–12:00`, `14:00–17:00`, `20:00–23:00`) | `1.0x` | ZMW 75 | **ZMW 120** | ZMW 200 | ZMW 300 |
| **Lunchtime Rush (Peak 2)** (`12:00–14:00`) | `1.5x` | ZMW 110 | **ZMW 180** | ZMW 300 | ZMW 450 |
| **Morning Commute (Peak 1)** (`06:00–09:00`) | `1.8x` | ZMW 130 | **ZMW 215** | ZMW 360 | ZMW 540 |
| **Evening Drive (Peak 3)** (`17:00–20:00`) | `2.0x` | ZMW 145 | **ZMW 240** | ZMW 400 | ZMW 600 |

### B. ZoinPodcast Video Advertising Rates (Pre-Roll / Mid-Roll Video + Audio Simulcast)

| Time Window / Daypart | Multiplier | 15-Sec Video (ZMW) | 30-Sec Video (ZMW) | 60-Sec Video (ZMW) | On-Screen AI Host + Lower-Third Mention (ZMW) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Off-Peak / Overnight** (`23:00–05:00`) | `0.5x` | ZMW 60 | **ZMW 100** | ZMW 170 | ZMW 250 |
| **Standard Daytime / Evening** | `1.0x` | ZMW 130 | **ZMW 210** | ZMW 350 | ZMW 500 |
| **Lunchtime Rush (Peak 2)** (`12:00–14:00`) | `1.5x` | ZMW 195 | **ZMW 315** | ZMW 525 | ZMW 750 |
| **Morning Commute (Peak 1)** (`06:00–09:00`) | `1.8x` | ZMW 230 | **ZMW 380** | ZMW 630 | ZMW 900 |
| **Evening Drive (Peak 3)** (`17:00–20:00`) | `2.0x` | ZMW 260 | **ZMW 420** | ZMW 700 | ZMW 1,000 |

### C. Bundled SME, Guest & Corporate Sponsorship Packages

| Package Name | Target Advertiser | Included Deliverables | Monthly / Campaign Rate (ZMW) |
| :--- | :--- | :--- | :--- |
| **SME Starter Boost (Audio + Video)** | Local shops, clinics, startups, artists | 40 x 30-sec audio spots + 20 x 30-sec ZoinPodcast video spots on 1 channel + AI-generated video/audio ad + clickable WhatsApp/USSD banner. | **ZMW 9,500 / month** |
| **Paid ZoinPodcast Live Video Guest** | Founders, NGOs, real estate, musicians | 15-min live split-screen video interview with AI Host (`12:00–14:00` or `17:00–20:00`) + 2 overnight video replays + 3 auto-edited `9:16` viral social video reels. | **ZMW 3,800 / session** |
| **Virtual Studio Product Placement** | Banks, beverage brands, telcos, gadgets | Permanent brand logo on the ZoinPodcast virtual studio desk/backdrop screen + rotating lower-third ticker across 1 channel for 30 days. | **ZMW 28,000 / month** |
| **Cross-Network Video & Audio Blitz** | Telcos, banks, betting, FMCG launches | 100 x 30-sec spots/day across all 10 channels (50% video / 50% audio) for 7 days (700 spots) + network-wide player takeover banner. | **ZMW 95,000 / week** |
| **Exclusive Channel & Studio Naming Rights** | Category leaders (Banks, Seed Cos, Telcos) | Full channel & studio title (*"Zoi \[Channel\] & ZoinPodcast powered by \[Brand\]"*), virtual studio branding, 6 daily Prime Time video/audio spots, and 2 monthly guest interviews. | **ZMW 45,000 – 80,000 / month** |

---

## 6. Key Technical Workflows Required in the App

1. **Admin Broadcast & ZoinPodcast Control Center:**
   * Multi-channel live monitor (video preview thumbnails, audio waveforms, active AI avatar personas, listener/viewer counts, bitrate distribution).
   * **Topic & Script Injector:** Form to submit URLs, PDFs, or breaking news prompts to generate either an audio segment or a pre-rendered ZoinPodcast two-host video segment with automatic chart/B-roll overlays.
   * **Live Video Guest Booking & WebRTC Greenroom:** Calendar to schedule live guests, generate browser camera invite links, test guest audio/video quality, and manage a 10-second live broadcast safety buffer.
   * **Ad Campaign & Virtual Studio Manager:** Self-serve and admin booking portal tied to the ZMW Rate Card (Section 5), supporting MTN MoMo/Airtel Money/card billing, virtual studio logo overlays, daypart targeting, and audio/video impression analytics.
2. **Integrated Video & Audio Post-Production Editor:**
   * Browser-based script & avatar lip-sync regeneration editor, multitrack video/audio trimmer for replays, text-to-video/audio ad builder, and automated `9:16` / `1:1` social reel exporter with burned-in captions.
3. **Hybrid AI Video & Audio Streaming Pipeline:**
   * `Data Ingestion (RSS/APIs/Admin Input)` → `LLM Dialogue & B-Roll Cue Generator` → `Parallel TTS + Speech-to-Video Lip-Sync Renderer` → `Cloud Video Compositor (Avatars + Virtual Studio + Charts + Sponsored Desk Logos + Ad Stitching)` → `HLS Adaptive Multi-Bitrate Stream (720p / 360p Data-Saver Video / 32kbps Audio-Only)`.
4. **Real-Time Live Guest Video Bridge:**
   * Low-latency WebRTC room connecting the human guest's camera/mic directly to the real-time conversational AI avatar (`Streaming STT → LLM → Streaming TTS + Real-Time Avatar Face Renderer`) composited side-by-side in the virtual studio.
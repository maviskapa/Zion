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

export interface HourlyBroadcastScriptBlock {
  hourIndex: number; // 0..23 CAT
  timeWindowLabel: string; // e.g. '00:00 – 01:00 CAT'
  channelSlug: string;
  fallbackChannelName: string;
  showTitle: string;
  hostsLabel: string;
  hostOneName: string;
  hostTwoName: string | null;
  isVoiceTrack: boolean;
  interactionMode: 'ai_dual' | 'ai_live_interview';
  languageFocus: string;
  segment1Script: string; // :00–:14 Cold Open & Verified Factual Feature
  segment2Script: string; // :15–:29 Deep-Dive Dialogue / Local Analysis
  segment3Script: string; // :30–:44 Interactive Listener Segment / Trivia / Voice Notes
  segment4Script: string; // :45–:59 Wrap-Up, Actionable Takeaway & Next-Hour Handover
  podA: string; // :14–:15 Ad Pod A
  podB: string; // :29–:30 Ad Pod B
  podC: string; // :44–:45 Ad Pod C
  verifiedFactRefs: string[];
  useVerbatim: boolean;
  isActive: boolean;
}

export const BROADCAST_PACK_DATE_DEFAULT = 'Thursday, December 10, 2026';

export const VERIFIED_DEC_2026_FACTS: VerifiedFactBullet[] = [
  {
    id: 'macro_boz_zamstats',
    category: 'Macroeconomics (Bank of Zambia & ZamStats)',
    headline: 'BoZ Mid-Rate K21.1420 & Inflation Holds at 6.4%',
    body: 'Bank of Zambia USD/ZMW mid-rate stands at 21.14 Kwacha (K21.1420), November 2026 annual inflation is 6.4% (non-food 8.2%, food 5.3%), Monetary Policy Rate is 10.75%, and VAT was reinstated on petrol and diesel effective December 1, 2026.',
    region: 'Zambia Macro',
  },
  {
    id: 'tech_starlink_beb',
    category: 'Tech & Connectivity',
    headline: '44 Starlink Kits Delivered for Child-Care Digital Inclusion',
    body: "Zambia's Ministry of Community Development and Social Services received 44 Starlink kits from Both Ends Believing (BEB) on December 9, 2026, for child-care facilities across Lusaka, Copperbelt, and Southern provinces to support the Children First Software.",
    region: 'Tech & Social',
  },
  {
    id: 'energy_mercuria_drc',
    category: 'Energy & Copperbelt Power',
    headline: '$250M Zambia–DRC High-Voltage Interconnectors Break Ground',
    body: 'Construction groundbreaking has started on two new high-voltage international power interconnectors between Zambia and the Democratic Republic of Congo backed by a $250 million investment from Mercuria.',
    region: 'Copperbelt Energy',
  },
  {
    id: 'sports_mtn_super_league',
    category: 'Sports (2026 MTN Super League)',
    headline: 'Nkana FC & Green Eagles Lead 2026 MTN Super League Groups',
    body: 'Nkana FC leads Group A with 25 points from 11 matches ahead of Konkola Blades and Power Dynamos on 20 points each; Green Eagles FC leads Group B with 22 points ahead of ZESCO United on 20 points.',
    region: 'Zambian Sports',
  },
];

export const STANDARD_60MIN_CLOCK_DEFAULT: SixtyMinClockSegment[] = [
  {
    id: 'seg1',
    window: ':00–:14',
    label: 'Segment 1: Cold Open & Verified Factual Feature',
    kind: 'editorial',
    durationSec: 840,
    notes: 'Exact Lusaka CAT time check, show framing, and verified December 2026 Zambian facts.',
  },
  {
    id: 'podA',
    window: ':14–:15',
    label: 'Ad Pod A (60s)',
    kind: 'ad_pod',
    durationSec: 60,
    notes: '30s Primary Spot + 15s Secondary Spot + 15s Zoin Radio ID',
  },
  {
    id: 'seg2',
    window: ':15–:29',
    label: 'Segment 2: Deep-Dive Dialogue / Local Analysis',
    kind: 'editorial',
    durationSec: 840,
    notes: 'Two-host analysis or local expert breakdown grounded in Zambian market realities.',
  },
  {
    id: 'podB',
    window: ':29–:30',
    label: 'Ad Pod B (60s)',
    kind: 'ad_pod',
    durationSec: 60,
    notes: '45s Mid-Hour Spot + 15s Half-Hour Stinger',
  },
  {
    id: 'seg3',
    window: ':30–:44',
    label: 'Segment 3: Interactive Listener Segment / Trivia / Voice Notes',
    kind: 'editorial',
    durationSec: 840,
    notes: 'Live listener call-ins, WhatsApp voice notes, Zambia trivia, and community shout-outs.',
  },
  {
    id: 'podC',
    window: ':44–:45',
    label: 'Ad Pod C (60s)',
    kind: 'ad_pod',
    durationSec: 60,
    notes: '30s Secondary Spot + 15s Primary Spot + 15s Zoin Radio ID',
  },
  {
    id: 'seg4',
    window: ':45–:59',
    label: 'Segment 4: Wrap-Up, Actionable Takeaway & Next-Hour Handover',
    kind: 'editorial',
    durationSec: 840,
    notes: 'Practical listener takeaway and warm handover into the upcoming CAT hour show.',
  },
];

export const DEFAULT_24H_BROADCAST_PACK: HourlyBroadcastScriptBlock[] = [
  {
    hourIndex: 0,
    timeWindowLabel: '00:00 – 01:00 CAT',
    channelSlug: 'gospel-inspiration',
    fallbackChannelName: 'Arts, Kalindula & Heritage',
    showTitle: 'Midnight Roots & Kalindula: After-Midnight Session',
    hostsLabel: 'Bungu Mutale & Chipo Bwalya',
    hostOneName: 'Bungu Mutale',
    hostTwoName: 'Chipo Bwalya',
    isVoiceTrack: false,
    interactionMode: 'ai_dual',
    languageFocus: 'English / Bemba',
    segment1Script:
      'Bungu: Good after-midnight Zambia, and welcome to Arts, Kalindula and Heritage on Zoin Radio. It is zero hours Central African Time on Thursday, December tenth. Tonight we celebrate the pioneers who put Zambian electric music on the world map—nineteen-seventies Zamrock legends WITCH led by Emmanuel Chanda, Rikki Ililonga, and Amanaz.\nChipo: And right alongside Zamrock, Bungu, we honor the storytelling genius of Kalindula—from PK Chishala\'s social commentary to Amayenge\'s guitar harmonies. Settle in for sixty minutes of classic Zambian grooves, spoken word, and acoustic heritage.',
    segment2Script:
      'Bungu: Think about how those Copperbelt recording sessions in Kitwe and Ndola fused fuzzy electric guitars with traditional rhythm patterns.\nChipo: |yeah| Young Lusaka and Copperbelt producers today are sampling those exact Kalindula basslines and acoustic melodies to build fresh Zambian soundscapes for global listeners.',
    segment3Script:
      'Chipo: Drop your midnight dedication in the Zoin Radio player right now—tell us which classic Zambian artist shaped your family Sundays.\nBungu: Whether you are awake in Kabwe, Mansa, or tuned in from the diaspora, we are reading your Kalindula memories right over the air.',
    segment4Script:
      'Bungu: That is our Midnight Roots heritage hour. Keep respecting the craft of Zambian storytelling.\nChipo: Coming up next at one hour Central African Time, Tasha Phiri and DJ Mwape open Grow Zambia Agenda for everyone on the night shift!',
    podA: 'Boom 30s + MTN 15s + Zoin Radio ID',
    podB: 'MTN 45s + Zoin Half-Hour Stinger',
    podC: 'MTN 30s + Boom Soft 15s + Zoin Radio ID',
    verifiedFactRefs: [],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 1,
    timeWindowLabel: '01:00 – 02:00 CAT',
    channelSlug: 'campus-youth',
    fallbackChannelName: 'Grow Zambia Agenda',
    showTitle: 'Night Shift Builders: Mining, Value Addition & Diaspora',
    hostsLabel: 'Tasha Phiri & DJ Mwape',
    hostOneName: 'Tasha Phiri',
    hostTwoName: 'DJ Mwape',
    isVoiceTrack: false,
    interactionMode: 'ai_dual',
    languageFocus: 'English / Bemba',
    segment1Script:
      'Tasha: One hour Central African Time—welcome to Grow Zambia Agenda on Zoin Radio. A special salute to everyone working the night shift right now at University Teaching Hospital in Lusaka, underground in Chingola, and along the Chirundu border corridor.\nMwape: Tonight we look at Zambia\'s industrial push toward value addition and copper production growth, alongside practical ways Zambians in the diaspora can co-invest safely in local agro-processing and packaging using verified milestone contracts.',
    segment2Script:
      'Tasha: Instead of exporting raw inputs alone, look at how Copperbelt fabrication workshops and Lusaka food packers add measurable Kwacha value right here at home.\nMwape: |mhm| And for families abroad sending support, separating lifestyle remittances from documented milestone-based business contracts protects trust on both sides.',
    segment3Script:
      'Mwape: Night-shift crew—send us your workstation shout-out! Where are you tuned in from at one in the morning?\nTasha: Ask any question about small-scale agro-processing or diaspora partnerships and we will bring it straight to the mic.',
    segment4Script:
      'Tasha: Big respect to every builder holding down the night shift across Zambia.\nMwape: Stay locked right here—in Hour Two of Grow Zambia Agenda we break down digital freelancing and SADC regional exports!',
    podA: 'MTN 30s + Boom Soft 15s + Zoin Radio ID',
    podB: 'Boom 45s + Zoin Half-Hour Stinger',
    podC: 'Boom 30s + MTN 15s + Zoin Radio ID',
    verifiedFactRefs: [],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 2,
    timeWindowLabel: '02:00 – 03:00 CAT',
    channelSlug: 'campus-youth',
    fallbackChannelName: 'Grow Zambia Agenda',
    showTitle: 'Night Shift Builders: Digital Freelancing & SADC Trade',
    hostsLabel: 'DJ Mwape & Tasha Phiri',
    hostOneName: 'DJ Mwape',
    hostTwoName: 'Tasha Phiri',
    isVoiceTrack: false,
    interactionMode: 'ai_dual',
    languageFocus: 'English / Bemba',
    segment1Script:
      'Mwape: Two hours Central African Time—Hour two of Grow Zambia Agenda. Whether you are coding late or preparing morning deliveries, let us talk regional exports.\nTasha: For young Zambian manufacturers in Lusaka and Ndola, meeting SADC and COMESA packaging and quality standards opens doors across eight neighboring countries. Build verifiable digital portfolios, keep clean invoicing records, and start small with consistent quality.',
    segment2Script:
      'Mwape: A clean barcode, batch date, and tamper-evident seal can turn a backyard spice or honey brand into a shelf-ready regional export.\nTasha: And for digital freelancers—developers, editors, and bookkeepers—consistent delivery and transparent milestone billing earn repeat regional clients.',
    segment3Script:
      'Tasha: Shout-out to UNZA and CBU night-owls building software and trade prototypes right now. Send your brand or side-hustle name into the Zoin player!\nMwape: Let us hear which town is working hardest at two hours CAT.',
    segment4Script:
      'Mwape: Document every invoice, protect your product quality, and think across all eight Zambian borders.\nTasha: Next at three hours Central African Time, Dawn Gospel and Inspiration opens gently on Zoi Zed Beats.',
    podA: 'MTN 30s + Boom Soft 15s + Zoin Radio ID',
    podB: 'MTN 45s + Zoin Half-Hour Stinger',
    podC: 'Boom 30s + MTN 15s + Zoin Radio ID',
    verifiedFactRefs: [],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 3,
    timeWindowLabel: '03:00 – 04:00 CAT',
    channelSlug: 'zoin-music',
    fallbackChannelName: '17:00 Drive Music Mix',
    showTitle: 'Dawn Gospel & Inspiration: Quiet Reflection',
    hostsLabel: 'DJ Mwape (Voice-Track) & Chipo Bwalya (Voice-Track)',
    hostOneName: 'DJ Mwape',
    hostTwoName: 'Chipo Bwalya',
    isVoiceTrack: true,
    interactionMode: 'ai_dual',
    languageFocus: 'English / Bemba / Nyanja',
    segment1Script:
      'Mwape: Three hours Central African Time on Zoin Radio. As a brand-new Thursday prepares to break over the Zambezi, take a quiet breath with sixty minutes of uplifting Zambian gospel, choral harmonies, and morning reflection.\nChipo: From traditional Bemba and Nyanja church choirs to contemporary gospel voices like Pompi, Mag44, and Ephraim Son of Africa, let peace guard your home before the morning rush begins.',
    segment2Script:
      'Mwape: <breath> Keeping the pace calm and gentle right now as early travelers prepare for the day.\nChipo: Whether you are praying quietly in Livingstone, Chipata, or Solwezi, let these harmonies ground your spirit for Thursday, December tenth.',
    segment3Script:
      'Chipo: Send your early morning prayer greeting or family encouragement into the Zoin player.\nMwape: We keep the music smooth and warm through the three o\'clock hour.',
    segment4Script:
      'Mwape: Stay blessed as dawn draws closer across Zambia.\nChipo: Coming up at four hours CAT, we lift the tempo gently with Early Riser Praise.',
    podA: 'Boom Soft 15s + MTN 30s + Zoin Radio ID',
    podB: 'MTN 45s + Zoin Half-Hour Stinger',
    podC: 'Boom Soft 15s + MTN 30s + Zoin Radio ID',
    verifiedFactRefs: [],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 4,
    timeWindowLabel: '04:00 – 05:00 CAT',
    channelSlug: 'zoin-music',
    fallbackChannelName: '17:00 Drive Music Mix',
    showTitle: 'Dawn Gospel & Inspiration: Early Riser Praise',
    hostsLabel: 'DJ Mwape (Voice-Track) & Chipo Bwalya (Voice-Track)',
    hostOneName: 'Chipo Bwalya',
    hostTwoName: 'DJ Mwape',
    isVoiceTrack: true,
    interactionMode: 'ai_dual',
    languageFocus: 'English / Bemba / Nyanja',
    segment1Script:
      'Chipo: Four hours Central African Time—good early morning to market traders setting up stalls at Soweto and Chisokone, bus crews warming up engines, and farmers checking early rains.\nMwape: We are turning up the praise energy gently for the next hour—taking you right up to five hours when Musonda Tembo and Tasha Phiri open Agri-Business and Harvest.',
    segment2Script:
      'Chipo: Big respect to every baker, minibus driver, and early market vendor opening Zambia before sunrise.\nMwape: |yeah| Enjoy joyful Zed gospel rhythms as the sky brightens from Chipata to Mongu.',
    segment3Script:
      'Mwape: Early risers—drop your morning greeting and city in the Zoin Radio wall!\nChipo: Keep scanning your participating till slips today to turn everyday groceries into Juzzup and GBuzz.',
    segment4Script:
      'Chipo: Thank you for starting your Thursday morning on Zoin Radio.\nMwape: Up next at five hours Central African Time, Musonda Tembo and Tasha Phiri take over with Agri-Business and Harvest!',
    podA: 'MTN 30s + Boom Soft 15s + Zoin Radio ID',
    podB: 'Boom 45s + Zoin Half-Hour Stinger',
    podC: 'MTN 30s + Boom Soft 15s + Zoin Radio ID',
    verifiedFactRefs: [],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 5,
    timeWindowLabel: '05:00 – 06:00 CAT',
    channelSlug: 'agribusiness',
    fallbackChannelName: 'Agri-Business & Harvest',
    showTitle: "Early Farmer's Almanac",
    hostsLabel: 'Musonda Tembo & Tasha Phiri',
    hostOneName: 'Musonda Tembo',
    hostTwoName: 'Tasha Phiri',
    isVoiceTrack: false,
    interactionMode: 'ai_live_interview',
    languageFocus: 'English / Nyanja',
    segment1Script:
      'Musonda: Mulibwanji Zambia, mwabuka bwanji! It is five hours Central African Time on Thursday, December tenth, and you are locked into Agri-Business and Harvest on Zoin Radio. Whether you are farming in Mkushi, Mpongwe, Chipata, or Choma, we are tracking rainy-season crop management.\nTasha: Good morning farmers! With December rains active across Central, Eastern, and Southern provinces, scout your young maize leaves early for fall armyworm, ensure proper field drainage in low-lying dambos, and verify live wholesale produce rates directly at Soweto and Chisokone markets before dispatching your truck.',
    segment2Script:
      'Musonda: Look at post-harvest and cold-chain numbers too—November 2026 ZamStats food inflation stood at 5.3 percent, showing how steady supply from local horticulture and dairy farms keeps baskets balanced.\nTasha: |mhm| Farmers who test soil moisture and apply top-dressing fertilizer right between heavy downpours avoid costly leaching.',
    segment3Script:
      'Tasha: Tap Call In Live or drop your farm check-in! What rainfall and market prices are you seeing this morning in Chongwe, Kabwe, or Mazabuka?\nMusonda: We love hearing straight from Zambian growers and extension officers at dawn.',
    segment4Script:
      'Musonda: Check your drainage channels early and confirm buyer rates before loading transport.\nTasha: Coming up at six hours Central African Time, DJ Mwape and Chipo Bwalya launch The Zed Morning Rush!',
    podA: 'Boom 30s + MTN 15s + Zoin Radio ID',
    podB: 'MTN 45s + Zoin Half-Hour Stinger',
    podC: 'Boom 30s + MTN 15s + Zoin Radio ID',
    verifiedFactRefs: ['macro_boz_zamstats'],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 6,
    timeWindowLabel: '06:00 – 07:00 CAT',
    channelSlug: 'zoin-music',
    fallbackChannelName: '17:00 Drive Music Mix',
    showTitle: 'The Zed Morning Rush: Early Commute',
    hostsLabel: 'DJ Mwape & Chipo Bwalya',
    hostOneName: 'DJ Mwape',
    hostTwoName: 'Chipo Bwalya',
    isVoiceTrack: false,
    interactionMode: 'ai_dual',
    languageFocus: 'English / Bemba / Nyanja',
    segment1Script:
      "Mwape: Y'ello Lusaka! Y'ello Copperbelt! Rise and shine—it is six hours Central African Time, and you are riding with DJ Mwape and Chipo Bwalya on Zoin Radio!\nChipo: Good morning Zambia! If you are hitting Great East Road past Arcades, coming inbound on Kafue Road past Makeni turn-off, or heading through Kitwe town center, keep us locked. Plus, today's Zambia geography trivia: Kalambo Falls on the Kalambo River is the second-highest uninterrupted single-drop waterfall in Africa!",
    segment2Script:
      'Mwape: Also on your morning drive—remember VAT was reinstated on petrol and diesel effective December first, 2026, so smooth driving and combined errands help stretch every Kwacha at the pump.\nChipo: |yeah| Clean Zed Afro-Pop and upbeat classics coming right at you while commuters roll into town.',
    segment3Script:
      'Chipo: Send your traffic eyes and morning shout-outs right inside the Zoin Radio player!\nMwape: Which junction is moving fastest right now—Great North Road or Independence Avenue?',
    segment4Script:
      'Mwape: Keep your focus sharp on the morning road, Zambia.\nChipo: We roll straight into Hour Two of The Zed Morning Rush at seven hours CAT—Peak Gridlock Mix!',
    podA: 'MTN 30s + Boom 15s + Zoin Radio ID',
    podB: 'Boom 45s + Zoin Half-Hour Stinger',
    podC: 'Boom 30s + MTN 15s + Zoin Radio ID',
    verifiedFactRefs: ['macro_boz_zamstats'],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 7,
    timeWindowLabel: '07:00 – 08:00 CAT',
    channelSlug: 'zoin-music',
    fallbackChannelName: '17:00 Drive Music Mix',
    showTitle: 'The Zed Morning Rush: Peak Gridlock Mix',
    hostsLabel: 'Chipo Bwalya & DJ Mwape',
    hostOneName: 'Chipo Bwalya',
    hostTwoName: 'DJ Mwape',
    isVoiceTrack: false,
    interactionMode: 'ai_dual',
    languageFocus: 'English / Bemba / Nyanja',
    segment1Script:
      'Chipo: Seven hours Central African Time—peak school and office rush across Lusaka, Ndola, and Livingstone! Send us your WhatsApp road alerts so fellow drivers can plan around bottlenecks.\nMwape: And while you navigate traffic, we are dropping back-to-back Zed Beats, Amapiano, and fresh Zambian releases to keep your energy right!',
    segment2Script:
      'Chipo: Quick headline while you wait at the lights: Zambia received 44 Starlink kits from Both Ends Believing yesterday for child-care centers across Lusaka, Copperbelt, and Southern provinces.\nMwape: |yeah| Real connectivity upgrades on the ground while we spin the hottest local rhythms in the studio.',
    segment3Script:
      'Mwape: Tap Ask or Shout-Out right now—tell us what song you need to survive morning gridlock!\nChipo: Big love to every parent doing the school run and every kombi crew keeping Zambia moving.',
    segment4Script:
      'Chipo: Almost at your desk or morning gate—keep smiling through traffic.\nMwape: Next at eight hours CAT, we close The Zed Morning Rush with Desk and Shop Arrival!',
    podA: 'MTN 30s + Boom 15s + Zoin Radio ID',
    podB: 'MTN 45s + Zoin Half-Hour Stinger',
    podC: 'Boom 30s + MTN 15s + Zoin Radio ID',
    verifiedFactRefs: ['tech_starlink_beb'],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 8,
    timeWindowLabel: '08:00 – 09:00 CAT',
    channelSlug: 'zoin-music',
    fallbackChannelName: '17:00 Drive Music Mix',
    showTitle: 'The Zed Morning Rush: Desk & Shop Arrival',
    hostsLabel: 'Chipo Bwalya & DJ Mwape',
    hostOneName: 'Chipo Bwalya',
    hostTwoName: 'DJ Mwape',
    isVoiceTrack: false,
    interactionMode: 'ai_dual',
    languageFocus: 'English / Bemba / Nyanja',
    segment1Script:
      'Chipo: Eight hours Central African Time—welcome to everyone opening shop doors in Kamwala, settling into offices in Longacres, or clocking in on the Copperbelt.\nMwape: We are spinning your top WhatsApp song requests for the next sixty minutes before handing over at nine hours to Musonda Tembo and Chipo Bwalya on Kwacha Finance and Markets.',
    segment2Script:
      'Chipo: For retailers and shopkeepers opening shutters today, don\'t forget Zoin shoppers can scan everyday Boom and Zambeef till slips for instant Juzzup rewards.\nMwape: Clean grooves, crisp morning energy, and zero dead air as Zambia gets down to business.',
    segment3Script:
      'Mwape: Last call for Morning Rush song requests—drop the artist and track in the Zoin player right now!\nChipo: Big ups to our Kamwala, Cairo Road, and Chisokone traders tuning in loud.',
    segment4Script:
      'Chipo: Have a productive morning session at the shop or office.\nMwape: At nine hours Central African Time, Musonda Tembo and Chipo Bwalya ring the Opening Bell on Kwacha Finance and Markets!',
    podA: 'Boom 30s + MTN 15s + Zoin Radio ID',
    podB: 'MTN 45s + Zoin Half-Hour Stinger',
    podC: 'MTN 30s + Boom 15s + Zoin Radio ID',
    verifiedFactRefs: [],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 9,
    timeWindowLabel: '09:00 – 10:00 CAT',
    channelSlug: 'finance',
    fallbackChannelName: 'Kwacha Finance & Markets',
    showTitle: 'Opening Bell Lusaka: Macro & FX Watch',
    hostsLabel: 'Musonda Tembo & Chipo Bwalya',
    hostOneName: 'Musonda Tembo',
    hostTwoName: 'Chipo Bwalya',
    isVoiceTrack: false,
    interactionMode: 'ai_dual',
    languageFocus: 'English',
    segment1Script:
      'Musonda: Good morning Zambia, and welcome to Kwacha Finance and Markets on Zoin Radio. It is nine hours Central African Time on Thursday, December tenth. Let us put verified December 2026 macro numbers on the table: Bank of Zambia USD to Kwacha mid-rate stands at 21.14 Kwacha—K21.1420—and November 2026 annual inflation is 6.4 percent.\nChipo: Breaking that down for households, Musonda, ZamStats recorded food inflation at 5.3 percent while non-food inflation sits at 8.2 percent, with the Monetary Policy Rate holding at 10.75 percent and VAT reinstated on petrol and diesel effective December first, 2026.',
    segment2Script:
      'Musonda: Why does non-food inflation at 8.2 percent matter right after December first? Because reinstated fuel VAT touches logistics, public transport budgeting, and shop restocking costs.\nChipo: |mhm| At the same time, holding single-digit headline inflation at 6.4 percent and an anchored BoZ mid-rate around K21.1420 gives importers and SMEs clearer year-end planning.',
    segment3Script:
      'Chipo: Listeners in Lusaka, Kitwe, and Livingstone—what non-food expense are you trimming this December, and are you parking spare cash in mobile money savings or Treasury Bills under the 10.75 percent policy rate?\nMusonda: Send your questions right in the Zoin Radio console.',
    segment4Script:
      'Musonda: Key takeaway this hour: track fuel-linked transport costs separately from core groceries, and lock supplier invoices early.\nChipo: Stay right here for Hour Two of Kwacha Finance and Markets at ten hours CAT—SME Treasury & LuSE Watch!',
    podA: 'Boom 30s + MTN 15s + Zoin Radio ID',
    podB: 'MTN 45s + Zoin Half-Hour Stinger',
    podC: 'MTN 30s + Boom 15s + Zoin Radio ID',
    verifiedFactRefs: ['macro_boz_zamstats'],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 10,
    timeWindowLabel: '10:00 – 11:00 CAT',
    channelSlug: 'finance',
    fallbackChannelName: 'Kwacha Finance & Markets',
    showTitle: 'Mid-Morning Money: SME Cashflow & LuSE Watch',
    hostsLabel: 'Musonda Tembo & Chipo Bwalya',
    hostOneName: 'Musonda Tembo',
    hostTwoName: 'Chipo Bwalya',
    isVoiceTrack: false,
    interactionMode: 'ai_dual',
    languageFocus: 'English',
    segment1Script:
      'Musonda: Ten hours Central African Time—Hour two of Kwacha Finance and Markets on Zoin Radio. With the Bank of Zambia Monetary Policy Rate at 10.75 percent and USD/ZMW mid-rate at K21.1420, smart Zambian SMEs are tightening working-capital cycles.\nChipo: Exactly, Musonda. Whether you import electronics or distribute local consumer staples, turning stock faster rather than holding idle inventory protects cashflow when borrowing costs stay disciplined.',
    segment2Script:
      'Musonda: Let us also talk Lusaka Securities Exchange retail participation—building consistent monthly investments in dividend-paying Zambian blue chips alongside government paper.\nChipo: |yeah| Even small mobile-verified retail contributions compound cleanly when families avoid impulse festive debt.',
    segment3Script:
      'Chipo: Quick listener money trivia: If annual inflation is 6.4 percent and your idle cash sits uninvested at zero return, how fast does purchasing power shrink? Drop your budgeting hack in the player!\nMusonda: Shout out your SME town and sector and let us unpack your margin strategy.',
    segment4Script:
      'Musonda: Keep separate business and household mobile wallets this December.\nChipo: Next at eleven hours CAT, Bungu Mutale and Chipo Bwalya take you to Copperbelt Power and Clean Interconnectors!',
    podA: 'MTN 30s + Boom Soft 15s + Zoin Radio ID',
    podB: 'Boom 45s + Zoin Half-Hour Stinger',
    podC: 'Boom 30s + MTN 15s + Zoin Radio ID',
    verifiedFactRefs: ['macro_boz_zamstats'],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 11,
    timeWindowLabel: '11:00 – 12:00 CAT',
    channelSlug: 'copper-energy',
    fallbackChannelName: 'Zoi Copper & Energy',
    showTitle: 'Copperbelt Power & Zambia–DRC Interconnectors',
    hostsLabel: 'Bungu Mutale & Chipo Bwalya',
    hostOneName: 'Bungu Mutale',
    hostTwoName: 'Chipo Bwalya',
    isVoiceTrack: false,
    interactionMode: 'ai_dual',
    languageFocus: 'English / Bemba',
    segment1Script:
      'Bungu: Eleven hours Central African Time—welcome to Zoi Copper and Energy on Zoin Radio. Big infrastructure news for Southern Africa\'s mining belt: construction groundbreaking is underway on two new high-voltage international power interconnectors between Zambia and the Democratic Republic of Congo.\nChipo: And those two interconnectors are backed by a 250 million dollar investment from Mercuria—strengthening cross-border grid reliability right where Copperbelt smelters and industrial corridors need dependable megawatts.',
    segment2Script:
      'Bungu: Why do high-voltage Zambia–DRC interconnectors matter to an everyday welder in Kitwe or cold-room operator in Ndola?\nChipo: |yeah| Stronger cross-border wheeling capacity stabilizes grid frequency across the Southern African Power Pool while local commercial solar and battery microgrids keep SMEs running seamlessly.',
    segment3Script:
      'Chipo: Engineers, solar installers, and Copperbelt contractors—weigh in via the Zoin Radio console! How has solar backup changed operating costs at your workshop?\nBungu: Muli shani ba Kitwe, Chingola, na Solwezi—your voices build this show.',
    segment4Script:
      'Bungu: Watch how the 250 million dollar Mercuria Zambia–DRC interconnector build creates engineering and local supply-chain demand.\nChipo: At twelve hours Central African Time, Tasha Phiri and DJ Mwape go live with Tech, AI & Lusaka Startups!',
    podA: 'Boom 30s + MTN 15s + Zoin Radio ID',
    podB: 'MTN 45s + Zoin Half-Hour Stinger',
    podC: 'MTN 30s + Boom Soft 15s + Zoin Radio ID',
    verifiedFactRefs: ['energy_mercuria_drc'],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 12,
    timeWindowLabel: '12:00 – 13:00 CAT',
    channelSlug: 'tech-startups',
    fallbackChannelName: 'Zoi Tech & Hustle',
    showTitle: 'Midday Tech Spotlight: 44 Starlink Kits & Local Software',
    hostsLabel: 'Tasha Phiri & DJ Mwape',
    hostOneName: 'Tasha Phiri',
    hostTwoName: 'DJ Mwape',
    isVoiceTrack: false,
    interactionMode: 'ai_live_interview',
    languageFocus: 'English',
    segment1Script:
      "Tasha: Twelve hours Central African Time—welcome to the Lunchtime Rush on Zoi Tech and Hustle! On December ninth, Zambia's Ministry of Community Development and Social Services received 44 Starlink kits from Both Ends Believing for child-care facilities across Lusaka, Copperbelt, and Southern provinces.\nMwape: Those 44 Starlink kits specifically power the Children First Software—giving child-care centers reliable satellite broadband to track records, welfare, and family placement cleanly even outside fiber zones!",
    segment2Script:
      'Tasha: Think about the blueprint that sets for Zambian civic tech: pair low-earth-orbit connectivity with purposeful software built for real social impact.\nMwape: Meanwhile for Lusaka app builders, optimizing low-data audio and fast receipt verification ensures every Zambian smartphone user stays connected without burning bundles.',
    segment3Script:
      'Tasha: Founders, developers, and community tech leads—tap Call In Live right now on your screen! Tell Zambia what software problem you are solving this month.\nMwape: Drop a question in the interactive studio chat and let us test your pitch live on air!',
    segment4Script:
      'Tasha: Shout-out to Both Ends Believing and community social workers adopting Children First Software across all three provinces.\nMwape: Next at thirteen hours CAT, Musonda Tembo and Tasha Phiri return for Midday Harvest Desk on Zoi Agri-Smart!',
    podA: 'MTN 30s + Boom 15s + Zoin Radio ID',
    podB: 'Boom 45s + Zoin Half-Hour Stinger',
    podC: 'Boom 30s + MTN 15s + Zoin Radio ID',
    verifiedFactRefs: ['tech_starlink_beb'],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 13,
    timeWindowLabel: '13:00 – 14:00 CAT',
    channelSlug: 'agribusiness',
    fallbackChannelName: 'Agri-Business & Harvest',
    showTitle: 'Midday Harvest Desk: Cold Chains, Feed & Off-Takers',
    hostsLabel: 'Musonda Tembo & Tasha Phiri',
    hostOneName: 'Musonda Tembo',
    hostTwoName: 'Tasha Phiri',
    isVoiceTrack: false,
    interactionMode: 'ai_live_interview',
    languageFocus: 'English / Nyanja',
    segment1Script:
      'Musonda: Thirteen hours Central African Time on Zoin Radio—Hour two of Agri-Business and Harvest for Thursday, December tenth. Let us connect farm production to retail shelves while November food inflation sits at 5.3 percent.\nTasha: Smart poultry, dairy, and horticulture cooperatives in Chisamba, Choma, and Chipata are cutting spoilage in half by sharing solar cold-room hubs and locking predictable weekly off-taker agreements.',
    segment2Script:
      'Musonda: Remember too that VAT reinstated on petrol and diesel since December first changes haulage economics for rural transporters.\nTasha: |mhm| Consolidating loads across neighboring smallholders in a cooperative saves fuel per crate of tomatoes or bags of soya.',
    segment3Script:
      'Tasha: Agronomists and agro-dealers tuned in right now—join our live interview line or post your province crop question!\nMusonda: Let us compare farm-gate transport strategies between Eastern and Southern corridors.',
    segment4Script:
      'Musonda: Aggregate your harvest loads, verify buyer settlement terms, and protect your cold chain.\nTasha: Up next at fourteen hours CAT, Chipo Bwalya and Tasha Phiri host Health, Youth and Hustle!',
    podA: 'Boom 30s + MTN 15s + Zoin Radio ID',
    podB: 'MTN 45s + Zoin Half-Hour Stinger',
    podC: 'MTN 30s + Boom 15s + Zoin Radio ID',
    verifiedFactRefs: ['macro_boz_zamstats'],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 14,
    timeWindowLabel: '14:00 – 15:00 CAT',
    channelSlug: 'wellness-hustle',
    fallbackChannelName: 'Zoi Health & Wellness',
    showTitle: 'Afternoon Grind: Maternal Clinics, Nutrition & Hustle Balance',
    hostsLabel: 'Chipo Bwalya & Tasha Phiri',
    hostOneName: 'Chipo Bwalya',
    hostTwoName: 'Tasha Phiri',
    isVoiceTrack: false,
    interactionMode: 'ai_live_interview',
    languageFocus: 'English / Nyanja',
    segment1Script:
      'Chipo: Fourteen hours Central African Time—welcome to Zoi Health and Wellness on Zoin Radio. This afternoon we pair preventive community care with sustainable work energy.\nTasha: And look at how social care infrastructure connects too: those 44 Starlink kits delivered to child-care facilities across Lusaka, Copperbelt, and Southern provinces help guardians and clinics sync child welfare records through Children First Software.',
    segment2Script:
      'Chipo: On everyday household nutrition with ZamStats food inflation at 5.3 percent—seasonal leafy greens like chibwabwa and bondwe, kapenta, beans, and groundnuts deliver unbeatable protein and iron on a lean budget.\nTasha: |yeah| Hydrate well through warm afternoon work shifts and protect seven hours of real sleep.',
    segment3Script:
      'Tasha: Community nurses, pharmacists, and young founders—call in live or drop your health question in the studio chat!\nChipo: What is your go-to affordable high-energy lunch across Lusaka or Ndola?',
    segment4Script:
      'Chipo: Strong businesses depend on healthy minds and rested families.\nTasha: Coming up at fifteen hours CAT, DJ Mwape and Tasha Phiri bring Grow Zambia Campus Hour to UNZA, CBU, and Mulungushi!',
    podA: 'MTN 30s + Boom Soft 15s + Zoin Radio ID',
    podB: 'Boom 45s + Zoin Half-Hour Stinger',
    podC: 'Boom Soft 15s + MTN 30s + Zoin Radio ID',
    verifiedFactRefs: ['tech_starlink_beb', 'macro_boz_zamstats'],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 15,
    timeWindowLabel: '15:00 – 16:00 CAT',
    channelSlug: 'campus-youth',
    fallbackChannelName: 'Zoi Campus & Youth',
    showTitle: 'Campus & Youth Career Desk: Engineering, FinTech & AI',
    hostsLabel: 'DJ Mwape & Tasha Phiri',
    hostOneName: 'DJ Mwape',
    hostTwoName: 'Tasha Phiri',
    isVoiceTrack: false,
    interactionMode: 'ai_dual',
    languageFocus: 'English / Bemba',
    segment1Script:
      'Mwape: Fifteen hours Central African Time—shout-out to every student at UNZA, CBU, Mulungushi, and Evelyn Hone locked into Zoi Campus and Youth!\nTasha: Look at two massive signals for your future career right now in Zambia: a 250 million dollar investment breaking ground on Zambia–DRC power interconnectors, and 44 Starlink kits deploying civic cloud tools like Children First Software.',
    segment2Script:
      'Mwape: That means Zambia needs electrical power engineers, grid analysts, data technicians, and practical product designers right here at home.\nTasha: |yeah| Don\'t wait for graduation day—publish real GitHub projects, volunteer on campus field audits, and keep your CV focused on measurable results.',
    segment3Script:
      'Tasha: Campus check-in! Which university or college are you repping this afternoon, and what internship skill are you sharpening over December?\nMwape: Drop your campus shout-out right in the Zoin player!',
    segment4Script:
      'Mwape: Build proof of skill every single week.\nTasha: Next at sixteen hours Central African Time, Musonda Tembo and Chipo Bwalya open Zoi Town Hall across seven Zambian languages!',
    podA: 'MTN 30s + Boom 15s + Zoin Radio ID',
    podB: 'MTN 45s + Zoin Half-Hour Stinger',
    podC: 'Boom 30s + MTN 15s + Zoin Radio ID',
    verifiedFactRefs: ['energy_mercuria_drc', 'tech_starlink_beb'],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 16,
    timeWindowLabel: '16:00 – 17:00 CAT',
    channelSlug: 'town-hall',
    fallbackChannelName: 'Zoi Town Hall (7 Languages)',
    showTitle: 'Zoi Town Hall: 7-Language National Briefing & Consumer Desk',
    hostsLabel: 'Musonda Tembo & Chipo Bwalya',
    hostOneName: 'Musonda Tembo',
    hostTwoName: 'Chipo Bwalya',
    isVoiceTrack: false,
    interactionMode: 'ai_live_interview',
    languageFocus: 'Bemba / Nyanja / Tonga / Lozi',
    segment1Script:
      'Musonda: Muli shani, muli bwanji, mwabonwa, muzuhile! Sixteen hours Central African Time on Zoi Town Hall across all ten provinces of Zambia.\nChipo: Today\'s verified civic snapshot: the Bank of Zambia USD/ZMW mid-rate is K21.1420, November inflation held at 6.4 percent with food at 5.3 percent and non-food at 8.2 percent, and 44 Starlink kits were handed over to support child-care centers across Lusaka, Copperbelt, and Southern provinces.',
    segment2Script:
      'Musonda: Across Kaonde, Lunda, Luvale, Tonga, Lozi, Bemba, and Nyanja listener lines—families are also watching fuel-linked transport fares following December first VAT reinstatement.\nChipo: |mhm| Always demand an itemized retail receipt at checkout—not only does it protect your consumer rights, it earns verified Zoin Juzzup rewards every single day.',
    segment3Script:
      'Chipo: Listeners from Mongu, Solwezi, Chipata, Choma, Kasama, and Mansa—call in live on the mic in your preferred language and share one community priority in your district!\nMusonda: Every province gets equal space at Zoi Town Hall.',
    segment4Script:
      'Musonda: Zikomo kwambiri, natotela saana—thank you for building an informed Zambia.\nChipo: At seventeen hours Central African Time, DJ Mwape and Chipo Bwalya fire up the 17:00 Drive Music Mix!',
    podA: 'Boom 30s + MTN 15s + Zoin Radio ID',
    podB: 'MTN 45s + Zoin Half-Hour Stinger',
    podC: 'MTN 30s + Boom Soft 15s + Zoin Radio ID',
    verifiedFactRefs: ['macro_boz_zamstats', 'tech_starlink_beb'],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 17,
    timeWindowLabel: '17:00 – 18:00 CAT',
    channelSlug: 'zoin-music',
    fallbackChannelName: '17:00 Drive Music Mix',
    showTitle: '17:00 Drive Music Mix: Evening Rush Hour',
    hostsLabel: 'DJ Mwape & Chipo Bwalya',
    hostOneName: 'DJ Mwape',
    hostTwoName: 'Chipo Bwalya',
    isVoiceTrack: false,
    interactionMode: 'ai_dual',
    languageFocus: 'English / Bemba / Nyanja',
    segment1Script:
      'Mwape: Seventeen hours Central African Time—clock out, turn the volume up, and ride home with the 17:00 Drive Music Mix on Zoin Radio!\nChipo: Big evening energy from Cairo Road and Addis Ababa Roundabout out to Woodlands, Kabwata, Ndola, and Kitwe! Keep those back-to-back Zed Afro-Pop, Kalindula Fusion, and Copperbelt hip-hop drops rolling.',
    segment2Script:
      'Mwape: Quick evening shout-out while the bass rides smoothly—check your Zoin wallet if you scanned groceries on your way home so every minute of your commute stacks GBuzz.\nChipo: |yeah| Plus don\'t miss tonight\'s sports showdown at nineteen hours CAT—Nkana FC and Green Eagles lead the 2026 MTN Super League tables!',
    segment3Script:
      'Chipo: Send your drive-home shout-out or request the next track in the player right now!\nMwape: Tell us who is riding shotgun with you across Zambia this Thursday evening.',
    segment4Script:
      'Mwape: Keep your hands steady on the wheel and your spirits lifted.\nChipo: Hour Two of the 17:00 Drive Music Mix—Golden Hour Groove—keeps rolling at eighteen hours CAT!',
    podA: 'MTN 30s + Boom 15s + Zoin Radio ID',
    podB: 'Boom 45s + Zoin Half-Hour Stinger',
    podC: 'Boom 30s + MTN 15s + Zoin Radio ID',
    verifiedFactRefs: ['sports_mtn_super_league'],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 18,
    timeWindowLabel: '18:00 – 19:00 CAT',
    channelSlug: 'zoin-music',
    fallbackChannelName: '17:00 Drive Music Mix',
    showTitle: '17:00 Drive Music Mix: Golden Hour Groove',
    hostsLabel: 'Chipo Bwalya & DJ Mwape',
    hostOneName: 'Chipo Bwalya',
    hostTwoName: 'DJ Mwape',
    isVoiceTrack: false,
    interactionMode: 'ai_dual',
    languageFocus: 'English / Bemba / Nyanja',
    segment1Script:
      'Chipo: Eighteen hours Central African Time on Zoin Radio—sunset gold across the Zambezi and Hour Two of our evening music drive.\nMwape: We are featuring independent Zambian studio uploads and fan-tipped artists alongside Lusaka sunset favorites before handing over at nineteen hours to Zoi Sports Arena!',
    segment2Script:
      'Chipo: Remember every artist tip on Zoin sends direct GBuzz appreciation to local creators from Kabwe, Ndola, and Lusaka.\nMwape: |mhm| Pure Copperbelt basslines and crisp Amapiano percussion easing you right into dinner time.',
    segment3Script:
      'Mwape: Tap Like on your favorite track cover and tell us which Zambian artist deserves tonight\'s spotlight!\nChipo: Shout out your neighborhood—Chelstone, Chilenje, Riverside, or Kansenshi!',
    segment4Script:
      'Chipo: Stay locked as dusk settles over Zambia.\nMwape: Next at nineteen hours Central African Time, Musonda Tembo joins me in Zoi Sports Arena for the 2026 MTN Super League table breakdown!',
    podA: 'Boom 30s + MTN 15s + Zoin Radio ID',
    podB: 'MTN 45s + Zoin Half-Hour Stinger',
    podC: 'MTN 30s + Boom 15s + Zoin Radio ID',
    verifiedFactRefs: [],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 19,
    timeWindowLabel: '19:00 – 20:00 CAT',
    channelSlug: 'sports-arena',
    fallbackChannelName: 'Zoi Sports Arena',
    showTitle: 'Prime Matchday Desk: 2026 MTN Super League',
    hostsLabel: 'DJ Mwape & Musonda Tembo',
    hostOneName: 'DJ Mwape',
    hostTwoName: 'Musonda Tembo',
    isVoiceTrack: false,
    interactionMode: 'ai_live_interview',
    languageFocus: 'English / Nyanja',
    segment1Script:
      'Mwape: Nineteen hours Central African Time—welcome to Zoi Sports Arena on Zoin Radio! Let us check the verified 2026 MTN Super League standings right now.\nMusonda: In Group A, Nkana FC sits firmly on top with 25 points from 11 matches, holding a five-point cushion over Konkola Blades and Power Dynamos tied on 20 points each. Over in Group B, Green Eagles FC leads on 22 points ahead of ZESCO United on 20 points!',
    segment2Script:
      'Mwape: Kalampa supporters in Wusakile are buzzing at 25 points from 11 games, while Power Dynamos and Konkola Blades know every point at 20 counts in the chase.\nMusonda: |yeah| And in Group B, Green Eagles holding 22 points over a heavyweight like ZESCO United at 20 sets up an electric weekend fixture slate.',
    segment3Script:
      'Mwape: Football fans from Kitwe, Chililabombwe, Choma, and Ndola—tap Call In Live right now! Can Nkana FC protect that five-point lead, or will Power Dynamos and ZESCO United surge back?\nMusonda: Give us your matchday score predictions on air!',
    segment4Script:
      'Mwape: Big respect to every supporter backing local Zambian football cleanly in the stands.\nMusonda: Coming up at twenty hours Central African Time, Tasha Phiri and Chipo Bwalya host Evening Hustle & Financial Peace!',
    podA: 'MTN 30s + Boom 15s + Zoin Radio ID',
    podB: 'Boom 45s + Zoin Half-Hour Stinger',
    podC: 'Boom 30s + MTN 15s + Zoin Radio ID',
    verifiedFactRefs: ['sports_mtn_super_league'],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 20,
    timeWindowLabel: '20:00 – 21:00 CAT',
    channelSlug: 'wellness-hustle',
    fallbackChannelName: 'Zoi Health & Wellness',
    showTitle: 'Night Chill: Mental Focus, Family Calm & Smart Budgeting',
    hostsLabel: 'Chipo Bwalya & Tasha Phiri',
    hostOneName: 'Chipo Bwalya',
    hostTwoName: 'Tasha Phiri',
    isVoiceTrack: false,
    interactionMode: 'ai_dual',
    languageFocus: 'English / Nyanja',
    segment1Script:
      'Chipo: Twenty hours Central African Time on Zoin Radio—wind down cleanly with Zoi Health and Wellness.\nTasha: Tonight we focus on financial peace as a wellness pillar: knowing November 2026 non-food inflation is 8.2 percent while food inflation is 5.3 percent helps families plan end-of-year budgets without midnight anxiety.',
    segment2Script:
      'Chipo: Write tomorrow\'s top three priorities before putting your phone down, keep screens dim after twenty-one hours, and give your household unhurried conversation.\nTasha: |mhm| Calm evening routines rebuild stamina for tomorrow\'s opportunities.',
    segment3Script:
      'Tasha: Share one evening wind-down habit that works in your home via the listener chat.\nChipo: Shout-outs rolling out to families in Lusaka, Kabwe, Livingstone, and Chipata.',
    segment4Script:
      'Chipo: Rest your mind tonight so you wake up sharp.\nTasha: Next at twenty-one hours CAT, Bungu Mutale and Chipo Bwalya dive deep into Copperbelt Energy & Solar Engineering!',
    podA: 'Boom Soft 15s + MTN 30s + Zoin Radio ID',
    podB: 'MTN 45s + Zoin Half-Hour Stinger',
    podC: 'Boom Soft 15s + MTN 30s + Zoin Radio ID',
    verifiedFactRefs: ['macro_boz_zamstats'],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 21,
    timeWindowLabel: '21:00 – 22:00 CAT',
    channelSlug: 'copper-energy',
    fallbackChannelName: 'Zoi Copper & Energy',
    showTitle: 'Night Grid & Solar Engineering Roundtable',
    hostsLabel: 'Bungu Mutale & Chipo Bwalya',
    hostOneName: 'Bungu Mutale',
    hostTwoName: 'Chipo Bwalya',
    isVoiceTrack: false,
    interactionMode: 'ai_dual',
    languageFocus: 'English / Bemba',
    segment1Script:
      'Bungu: Twenty-one hours Central African Time—good evening Zambia and welcome back to Zoi Copper and Energy.\nChipo: Tonight we take a deeper engineering look at the two new high-voltage international power interconnectors breaking ground between Zambia and the DRC under Mercuria\'s 250 million dollar investment.',
    segment2Script:
      'Bungu: Cross-border transmission corridors allow surplus clean hydro and solar generation across Southern Africa to balance Copperbelt industrial peaks efficiently.\nChipo: |yeah| Pairing macro grid transmission with commercial lithium-solar storage at district hospitals and SME hubs creates genuine energy resilience.',
    segment3Script:
      'Bungu: Energy technicians and students—what off-grid inverter sizing or solar setup questions do you have tonight? Drop them in the Zoin console!\nChipo: Let us share practical battery longevity habits for Zambian households.',
    segment4Script:
      'Bungu: Clean power unlocks manufacturing, clinics, and digital education alike.\nChipo: Coming up at twenty-two hours CAT, we switch into Arts, Kalindula & Evening Inspiration!',
    podA: 'MTN 30s + Boom Soft 15s + Zoin Radio ID',
    podB: 'Boom 45s + Zoin Half-Hour Stinger',
    podC: 'Boom 30s + MTN 15s + Zoin Radio ID',
    verifiedFactRefs: ['energy_mercuria_drc'],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 22,
    timeWindowLabel: '22:00 – 23:00 CAT',
    channelSlug: 'gospel-inspiration',
    fallbackChannelName: 'Zoi Gospel & Inspiration',
    showTitle: 'Night Chill Reflections: Zambian Choirs, Stories & Gratitude',
    hostsLabel: 'Chipo Bwalya & Bungu Mutale',
    hostOneName: 'Chipo Bwalya',
    hostTwoName: 'Bungu Mutale',
    isVoiceTrack: false,
    interactionMode: 'ai_dual',
    languageFocus: 'English / Bemba',
    segment1Script:
      'Chipo: Twenty-two hours Central African Time on Zoin Radio. Let us slow the pace down for an inspiring hour of gratitude, acoustic melodies, and community encouragement.\nBungu: From neighborhood choir fellowships in Lusaka and Kitwe to quiet family reflections across Southern and Eastern provinces, tonight celebrates resilience and kindness.',
    segment2Script:
      'Chipo: Today reminded us how communities thrive when technology serves people—just like 44 Starlink kits equipping child-care facilities with Children First Software.\nBungu: |mhm| Every act of patience and honest craftsmanship leaves Zambia stronger tomorrow.',
    segment3Script:
      'Bungu: Send a late-evening thank-you to someone who encouraged you this week—drop their name in the Zoin Radio player!\nChipo: We are reading your gratitude notes gently on air.',
    segment4Script:
      'Chipo: Sleep peacefully wherever you are listening across Zambia.\nBungu: At twenty-three hours Central African Time, Musonda Tembo and Chipo Bwalya close the Thursday cycle with Global Zambia Diaspora Town Hall!',
    podA: 'Boom Soft 15s + MTN 30s + Zoin Radio ID',
    podB: 'MTN 45s + Zoin Half-Hour Stinger',
    podC: 'MTN 30s + Boom Soft 15s + Zoin Radio ID',
    verifiedFactRefs: ['tech_starlink_beb'],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 23,
    timeWindowLabel: '23:00 – 24:00 CAT',
    channelSlug: 'town-hall',
    fallbackChannelName: 'Zoi Town Hall (7 Languages)',
    showTitle: 'Overnight & Diaspora Window: Thursday Dec 10 Zambia Recap',
    hostsLabel: 'Musonda Tembo & Chipo Bwalya',
    hostOneName: 'Musonda Tembo',
    hostTwoName: 'Chipo Bwalya',
    isVoiceTrack: false,
    interactionMode: 'ai_live_interview',
    languageFocus: 'Bemba / Nyanja / Tonga / Lozi',
    segment1Script:
      'Musonda: Twenty-three hours Central African Time—good night Zambia and hello to our diaspora family tuned in from Johannesburg, London, and Washington! Welcome to our Thursday, December tenth overnight recap on Zoi Town Hall.\nChipo: Today\'s verified headline recap: BoZ USD/ZMW mid-rate at K21.1420, November inflation at 6.4 percent with a 10.75 percent policy rate, 44 Starlink kits delivered by BEB for Children First Software, groundbreaking on two 250 million dollar Zambia–DRC power interconnectors, and in football Nkana FC leads Group A on 25 points while Green Eagles leads Group B on 22 points!',
    segment2Script:
      'Musonda: Look at the breadth of progress moving across Zambia—macroeconomic anchors, cross-border Copperbelt energy investment, and digital inclusion reaching child-care centers in three provinces.\nChipo: |yeah| And diaspora listeners co-investing back home can follow every market pulse cleanly right here on Zoin Radio.',
    segment3Script:
      'Chipo: Calling UK, South Africa, North America, and late-night Zambian listeners—drop your city in the live player chat or tap Call In Live for a quick hello!\nMusonda: Which Zambian province is home for you?',
    segment4Script:
      'Musonda: Thank you for spending Thursday, December tenth across all ten official Zoin Radio channels.\nChipo: Coming up at zero hours Central African Time, Bungu Mutale and I return with Midnight Roots and Kalindula to begin a fresh day!',
    podA: 'MTN 30s + Boom Soft 15s + Zoin Radio ID',
    podB: 'Boom 45s + Zoin Half-Hour Stinger',
    podC: 'Boom Soft 15s + MTN 30s + Zoin Radio ID',
    verifiedFactRefs: [
      'macro_boz_zamstats',
      'tech_starlink_beb',
      'energy_mercuria_drc',
      'sports_mtn_super_league',
    ],
    useVerbatim: true,
    isActive: true,
  },
];

export interface LusakaCatParts {
  catHour: number;
  catMinute: number;
  catSecond: number;
  catDateStr: string;
  shortHourStr: string;
  hourSlotKey: string;
  timeWindowLabel: string;
  secondsIntoHour: number;
}

export function getLusakaCatParts(now = new Date(), hourOverride?: number | null): LusakaCatParts {
  // Lusaka CAT is strictly UTC+2 year-round (no DST)
  const catDate = new Date(now.getTime() + 2 * 3600_000);
  const actualHour = catDate.getUTCHours();
  const catHour =
    typeof hourOverride === 'number' && Number.isInteger(hourOverride) && hourOverride >= 0 && hourOverride <= 23
      ? hourOverride
      : actualHour;
  const catMinute = catDate.getUTCMinutes();
  const catSecond = catDate.getUTCSeconds();
  const catDateStr = catDate.toISOString().slice(0, 10);
  const hh = String(catHour).padStart(2, '0');
  const nextHh = String((catHour + 1) % 24 || 24).padStart(2, '0');
  const shortHourStr = `${hh}:00`;
  return {
    catHour,
    catMinute,
    catSecond,
    catDateStr,
    shortHourStr,
    hourSlotKey: `${catDateStr}T${hh}:00CAT`,
    timeWindowLabel: `${hh}:00 – ${nextHh === '00' ? '24' : nextHh}:00 CAT`,
    secondsIntoHour: catMinute * 60 + catSecond,
  };
}

export function findActiveScheduleBlockForChannel(
  channelSlug: string,
  catHour: number,
  hours: HourlyBroadcastScriptBlock[]
): HourlyBroadcastScriptBlock | null {
  const exactCurrent = hours.find(
    (h) => h.isActive && h.hourIndex === catHour && h.channelSlug === channelSlug
  );
  if (exactCurrent) return exactCurrent;
  const forChannel = hours.filter((h) => h.isActive && h.channelSlug === channelSlug);
  if (forChannel.length === 0) return null;
  const pastOrNow = forChannel.filter((h) => h.hourIndex <= catHour);
  return pastOrNow.length > 0 ? pastOrNow[pastOrNow.length - 1] : forChannel[catHour % forChannel.length];
}

export function formatSpokenCatTime(catHour: number, catMinute: number): string {
  const hh = String(catHour).padStart(2, '0');
  const mm = String(catMinute).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function composeFullPodcastScriptsFromHourBlock(
  block: HourlyBroadcastScriptBlock,
  advert?: { brandName: string; title: string; body: string; claimCode: string | null } | null,
  liveSync?: { catHour: number; catMinute: number; catTimeStr: string } | null
): {
  title: string;
  summary: string;
  part1Script: string;
  commercialScript: string;
  part2Script: string;
  fullTranscript: string;
} {
  let rawSeg1 = block.segment1Script.trim();
  const isEncoreSlot = Boolean(liveSync && liveSync.catHour !== block.hourIndex);
  if (liveSync && isEncoreSlot) {
    const h1 = (block.hostOneName || 'Host').split(/\s+/)[0];
    const spokenNow = formatSpokenCatTime(liveSync.catHour, liveSync.catMinute);
    // Avoid jarring contradictory hour claims at top of an off-slot encore playback
    rawSeg1 = rawSeg1.replace(
      /\b(It is\s+)?(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|twenty-one|twenty-two|twenty-three)\s+hours?\s+Central\s+African\s+Time[^.!?\n]*[.!?—-]?/gi,
      ''
    ).replace(/([A-Za-z]+:\s*)[—\-\s]+/g, '$1').trim();
    rawSeg1 = `${h1}: Live Lusaka time check—it is ${spokenNow} Central African Time on Zoin Radio! Bringing you an encore session of ${block.showTitle}, scheduled at ${block.timeWindowLabel}.\n${rawSeg1}`;
  }

  const part1Script = [
    rawSeg1,
    block.segment2Script.trim(),
  ]
    .filter(Boolean)
    .join('\n');

  const adSummaryLine = advert
    ? `Quick word from ${advert.brandName}: ${advert.title}. ${advert.body}${
        advert.claimCode ? ` Tap Claim Code ${advert.claimCode} right on your Zoin Radio player for instant Juzzup!` : ''
      }`
    : `Zoin Radio Commercial Pod Rotation: Pod A (${block.podA}) · Pod B (${block.podB}) · Pod C (${block.podC}). Stay tuned across all ten official Zoin channels!`;

  const commercialScript = adSummaryLine.trim();

  const part2Script = [
    block.segment3Script.trim(),
    block.segment4Script.trim(),
  ]
    .filter(Boolean)
    .join('\n');

  const fullTranscript = [
    `[${block.timeWindowLabel}] ${block.showTitle} (${block.hostsLabel})`,
    `--- Segment 1 (:00–:14) ---\n${rawSeg1}`,
    `--- Ad Pod A (:14–:15) ---\n${block.podA}`,
    `--- Segment 2 (:15–:29) ---\n${block.segment2Script}`,
    `--- Ad Pod B (:29–:30) ---\n${block.podB}`,
    `--- Segment 3 (:30–:44) ---\n${block.segment3Script}`,
    `--- Ad Pod C (:44–:45) ---\n${block.podC}`,
    `--- Segment 4 (:45–:59) ---\n${block.segment4Script}`,
  ].join('\n\n');

  const firstSentence = rawSeg1
    .split('\n')[0]
    .replace(/^[^:]+:\s*/, '')
    .trim();

  return {
    title: block.showTitle,
    summary: firstSentence.slice(0, 220),
    part1Script,
    commercialScript,
    part2Script,
    fullTranscript,
  };
}

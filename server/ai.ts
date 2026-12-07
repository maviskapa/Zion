import { GoogleGenAI, Type, FunctionDeclaration } from '@google/genai';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import dns from 'node:dns/promises';
import net from 'node:net';
import {
  approveCampaign,
  closeMarketplaceRound,
  getBackedLiabilitySummary,
  settleCampaign,
  writeAuditLog,
} from './ledger.ts';
import { ZAMBIAN_LANGUAGES, ZAMBIAN_PHONETIC_DICTIONARY } from './clock.ts';
import { mixVoiceWithMusicBedWav } from './audio.ts';

function getAiClient(): GoogleGenAI {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is not configured in server secrets');
  }
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
}

let cachedLiveAi: GoogleGenAI | null = null;

export function getLiveAiClient(): GoogleGenAI {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is not configured in server secrets');
  }
  if (!cachedLiveAi) {
    cachedLiveAi = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });
  }
  return cachedLiveAi;
}

function getTtsClient(): GoogleGenAI {
  return getLiveAiClient();
}

export interface ParsedReceiptResult {
  merchantName: string | null;
  receiptDate: string | null;
  receiptTime: string | null;
  cashierName: string | null;
  receiptNumber: string | null;
  totalKwacha: number | null;
  isClear: boolean;
  unclearReason: string | null;
  isTornOrDamaged: boolean;
  isReceiptNumberIncomplete: boolean;
  tamperWarnings: string[];
  lineItems: Array<{
    rawText: string;
    quantity: number;
    unitPriceKwacha: number;
    matchedProductName: string | null;
    matchedCampaignId: number | null;
  }>;
}

export async function parseReceiptWithGemini(
  base64Image: string,
  mimeType: string,
  trackedProducts: Array<{ campaignId: number; campaignTitle: string; productName: string; aliases: string[] }>
): Promise<ParsedReceiptResult> {
  const ai = getAiClient();
  const productCatalogPrompt = trackedProducts
    .map(
      (p) =>
        `- Campaign #${p.campaignId} ("${p.campaignTitle}"): Product "${p.productName}" (aliases: ${p.aliases.join(', ') || 'none'})`
    )
    .join('\n');

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: mimeType || 'image/jpeg',
            data: base64Image,
          },
        },
        {
          text: `You are verifying a retail shopping receipt from Zambia (currency ZMW / K / Kwacha) and inspecting it carefully for fraud, physical tearing, or tampering.
Extract:
- merchantName: issuer / supermarket / store name printed on the receipt
- receiptDate: printed date (YYYY-MM-DD)
- receiptTime: printed checkout time in 24-hour format (HH:MM or HH:MM:SS), or null if absent
- cashierName: cashier / operator / server / till clerk name or ID printed on the slip (strip labels like "Cashier:"), or null if absent
- receiptNumber: receipt / invoice / till / transaction number. Preserve visible characters and use "?" for any unreadable, torn, or missing characters (do NOT invent or guess missing digits).
- totalKwacha: grand total in Kwacha
- lineItems: every purchased line item (rawText, quantity, unitPriceKwacha)

Fraud & Damage Inspection (STRICT):
- Set isTornOrDamaged=true if the paper appears torn, ripped, cut off across text or numbers, folded over key fields, smudged, erased, scribbled over, or digitally altered/masked.
- Set isReceiptNumberIncomplete=true if the receipt/invoice/transaction number has missing digits, is cut off by a tear/crop edge, contains obscured/masked characters (? * X), looks unusually truncated/short, or is missing on a receipt that has items.
- Populate tamperWarnings with short, specific reasons describing any tear, cut edge, obscured digits, erasure, or digital edit signs.
- Set isClear=false and explain in unclearReason if blurry, cut off, torn, damaged, illegible, or not a retail receipt.

Match each line item against these active participating campaign products (including aliases and abbreviations commonly printed on Zambian till slips):
${productCatalogPrompt}
If a line matches a participating product, set matchedProductName and matchedCampaignId; otherwise set them null.`,
        },
      ],
    },
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          merchantName: { type: Type.STRING, nullable: true },
          receiptDate: { type: Type.STRING, nullable: true },
          receiptTime: { type: Type.STRING, nullable: true },
          cashierName: { type: Type.STRING, nullable: true },
          receiptNumber: { type: Type.STRING, nullable: true },
          totalKwacha: { type: Type.NUMBER, nullable: true },
          isClear: { type: Type.BOOLEAN },
          unclearReason: { type: Type.STRING, nullable: true },
          isTornOrDamaged: { type: Type.BOOLEAN },
          isReceiptNumberIncomplete: { type: Type.BOOLEAN },
          tamperWarnings: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          lineItems: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                rawText: { type: Type.STRING },
                quantity: { type: Type.INTEGER },
                unitPriceKwacha: { type: Type.NUMBER },
                matchedProductName: { type: Type.STRING, nullable: true },
                matchedCampaignId: { type: Type.INTEGER, nullable: true },
              },
              required: ['rawText', 'quantity', 'unitPriceKwacha'],
            },
          },
        },
        required: ['isClear', 'isTornOrDamaged', 'isReceiptNumberIncomplete', 'tamperWarnings', 'lineItems'],
      },
    },
  });

  const rawText = (response.text || '{}').trim();
  const parsed = JSON.parse(rawText) as ParsedReceiptResult;
  return {
    merchantName: parsed.merchantName || null,
    receiptDate: parsed.receiptDate || null,
    receiptTime: parsed.receiptTime || null,
    cashierName: parsed.cashierName || null,
    receiptNumber: parsed.receiptNumber || null,
    totalKwacha: typeof parsed.totalKwacha === 'number' ? parsed.totalKwacha : null,
    isClear: Boolean(parsed.isClear),
    unclearReason: parsed.unclearReason || null,
    isTornOrDamaged: Boolean(parsed.isTornOrDamaged),
    isReceiptNumberIncomplete: Boolean(parsed.isReceiptNumberIncomplete),
    tamperWarnings: Array.isArray(parsed.tamperWarnings)
      ? parsed.tamperWarnings.map((w) => String(w || '').trim()).filter(Boolean)
      : [],
    lineItems: Array.isArray(parsed.lineItems) ? parsed.lineItems : [],
  };
}

export interface PresenterPersona {
  name: string;
  voice: 'Puck' | 'Kore' | 'Charon' | 'Zephyr' | 'Fenrir';
  style: string;
  tagline: string;
}

export const RADIO_PRESENTERS: PresenterPersona[] = [
  {
    name: 'DJ Mwape',
    voice: 'Puck',
    style: 'Warm, charismatic male Zambian FM radio presenter with relaxed Copperbelt charm, natural conversational rhythm, soft breaths, and an authentic smile',
    tagline: 'Lusaka Drive Host',
  },
  {
    name: 'Chipo Bwalya',
    voice: 'Kore',
    style: 'Velvety, uplifting female Zambian radio host speaking effortlessly over music with warm empathy, organic pauses, and storyteller cadence',
    tagline: 'Evening Soul & Afro-Pop',
  },
  {
    name: 'Bungu Mutale',
    voice: 'Charon',
    style: 'Deep, calm, resonant nocturnal radio voice speaking gently over low-volume beats with smooth unhurried pacing',
    tagline: 'Late-Night Kalindula & Chill',
  },
  {
    name: 'Tasha Phiri',
    voice: 'Zephyr',
    style: 'Bright, witty, friendly daytime radio personality celebrating rising local artists with lively natural inflection',
    tagline: 'Copperbelt Fresh Selector',
  },
  {
    name: 'Musonda Tembo',
    voice: 'Fenrir',
    style: 'Seasoned, grounded Zambian FM broadcaster sharing captivating music trivia and news effortlessly like an old friend',
    tagline: 'Classic Gold & Culture',
  },
];

export function pickPresenterPersona(preferredVoice?: string | null, seedStr?: string): PresenterPersona {
  if (preferredVoice) {
    const found = RADIO_PRESENTERS.find(
      (p) => p.voice.toLowerCase() === preferredVoice.toLowerCase() || p.name.toLowerCase() === preferredVoice.toLowerCase()
    );
    if (found) return found;
  }
  const source = seedStr || new Date().toISOString().slice(0, 13);
  let hash = 0;
  for (let i = 0; i < source.length; i += 1) {
    hash = (hash * 31 + source.charCodeAt(i)) >>> 0;
  }
  return RADIO_PRESENTERS[hash % RADIO_PRESENTERS.length];
}

export async function synthesizeNaturalPresenterVoice(
  scriptText: string,
  options?: {
    dualHost?: boolean;
    mood?: string;
    voiceName?: string;
    hostOneName?: string;
    hostOneVoice?: string;
    hostTwoName?: string;
    hostTwoVoice?: string;
  }
): Promise<string | null> {
  const ttsAi = getTtsClient();

  if (options?.dualHost) {
    const p1 = pickPresenterPersona(options.hostOneVoice || options.hostOneName || 'Puck');
    const p2 = pickPresenterPersona(
      options.hostTwoVoice || options.hostTwoName || 'Kore',
      'cohost'
    );
    const speakerOne = (options.hostOneName || p1.name).split(/\s+/)[0].replace(/[^a-zA-Z0-9_-]/g, '') || 'Host1';
    const rawSpeakerTwo = (options.hostTwoName || p2.name).split(/\s+/)[0].replace(/[^a-zA-Z0-9_-]/g, '') || 'Host2';
    const speakerTwo = rawSpeakerTwo.toLowerCase() === speakerOne.toLowerCase() ? `${rawSpeakerTwo}2` : rawSpeakerTwo;

    const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const reOne = new RegExp(`^(?:${escapeRegex(speakerOne)}|${escapeRegex(options.hostOneName || speakerOne)}|mwape|host\\s*1)\\s*:\\s*`, 'i');
    const reTwo = new RegExp(`^(?:${escapeRegex(speakerTwo)}|${escapeRegex(options.hostTwoName || speakerTwo)}|chipo|host\\s*2)\\s*:\\s*`, 'i');

    const lines = scriptText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    const parts: Array<{ text: string; speechMetadata: { speaker: string; style: string } }> = [];
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      let isTwo = false;
      let cleanLine = line;
      if (reTwo.test(line)) {
        isTwo = true;
        cleanLine = line.replace(reTwo, '').trim();
      } else if (reOne.test(line)) {
        isTwo = false;
        cleanLine = line.replace(reOne, '').trim();
      } else {
        isTwo = i % 2 === 1;
      }
      if (!cleanLine) continue;
      const speaker = isTwo ? speakerTwo : speakerOne;
      const style = isTwo ? p2.style : p1.style;
      parts.push({
        text: `${speaker}: ${cleanLine}`,
        speechMetadata: {
          speaker,
          style: `${style} (${options.mood || 'podcast conversation'})`,
        },
      });
    }

    if (parts.length < 2) {
      const mid = Math.max(1, Math.ceil(scriptText.length / 2));
      const firstHalf = scriptText.slice(0, mid).trim() || 'Welcome to Zoin Radio.';
      const secondHalf = scriptText.slice(mid).trim() || 'Glad to be here with all of Zambia!';
      parts.length = 0;
      parts.push(
        {
          text: `${speakerOne}: ${firstHalf}`,
          speechMetadata: { speaker: speakerOne, style: p1.style },
        },
        {
          text: `${speakerTwo}: ${secondHalf}`,
          speechMetadata: { speaker: speakerTwo, style: p2.style },
        }
      );
    }

    const ttsResp = await ttsAi.models.generateContent({
      model: 'gemini-3.8-flash-tts',
      contents: [
        {
          role: 'user',
          parts,
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          multiSpeakerVoiceConfig: {
            speakerVoiceConfigs: [
              { speaker: speakerOne, voiceConfig: { prebuiltVoiceConfig: { voiceName: p1.voice } } },
              { speaker: speakerTwo, voiceConfig: { prebuiltVoiceConfig: { voiceName: p2.voice } } },
            ],
          },
        },
      },
    });
    return ttsResp.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data || null;
  }

  const persona = pickPresenterPersona(options?.voiceName);

  const ttsResp = await ttsAi.models.generateContent({
    model: 'gemini-3.8-flash-tts',
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: scriptText,
            speechMetadata: {
              style: `${persona.style} (${options?.mood || 'live mix'}) — never robotic`,
            },
          },
        ],
      },
    ],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: persona.voice },
        },
      },
    },
  });
  return ttsResp.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data || null;
}

export async function generateRadioShowWithGemini(params: {
  hourSlot: string;
  mood: string;
  showTitle?: string | null;
  sponsorName?: string | null;
  sponsorCopies: Array<{ brandName: string; copy: string }>;
  newsBulletins: Array<{ headline: string; body: string }>;
  shoutouts: string[];
  featuredTracks?: Array<{ title: string; artist: string }>;
  includeAudio: boolean;
  dualHost?: boolean;
  preferredVoice?: string;
}): Promise<{
  title: string;
  scriptText: string;
  newsSummary: string;
  presenterName: string;
  presenterVoice: string;
  audioBase64: string | null;
}> {
  const ai = getAiClient();
  const persona = pickPresenterPersona(params.preferredVoice, `${params.hourSlot}:${Date.now()}`);

  const hostDirection = params.dualHost
    ? `Write a natural, lively 2-host dialogue between "Mwape:" and "Chipo:" (alternating 2-3 short natural turns each, including natural spoken cues like <breath> or |yeah|).`
    : `Write a warm, natural spoken broadcast script for solo host "${persona.name}" (${persona.tagline}). Include natural <breath> pauses and talk as if smoothly easing out of music on low volume in the background, sharing a quick vibe before handing right back to the music.`;

  const trackMentions = (params.featuredTracks || [])
    .slice(0, 3)
    .map((t) => `"${t.title}" by ${t.artist}`)
    .join(', ');

  const sponsorDirective = params.sponsorName
    ? `Official Show Sponsor: ${params.sponsorName} — open and close with a warm Zambian FM sponsor credit ("${params.showTitle || params.mood}, proudly powered by ${params.sponsorName}").`
    : '';

  const prompt = `${hostDirection}
Hour slot: ${params.hourSlot}
${params.showTitle ? `Show title: ${params.showTitle}\n` : ''}Show mood/theme: ${params.mood}
${sponsorDirective}
Keep it around 120 words, sounding like professional, captivating Zambian FM radio — warm, engaging, and never rushed. 
Style guidelines:
- Act like a pro DJ smoothly lowering the music background volume (ducking) to talk.
- Share captivating, interesting facts about the upcoming or currently playing tracks (${trackMentions || 'Zed hits'}).
- Announce smooth song transitions, fading out the previous track and introducing the next rhythm.
- Greet listeners with "Muli shani Zambia!" and weave in:
Sponsor mentions:
${params.sponsorCopies.map((s) => `- ${s.brandName}: ${s.copy}`).join('\n') || '- Zoin Verified Rewards'}
Listener shout-outs:
${params.shoutouts.map((s) => `- "${s}"`).join('\n') || '- Big ups to all Lusaka & Copperbelt listeners!'}
News & community wrap:
${params.newsBulletins.map((n) => `- ${n.headline}: ${n.body}`).join('\n')}
Return JSON with: title (catchy show title), scriptText (the spoken script), newsSummary (1-2 concise sentences).`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          scriptText: { type: Type.STRING },
          newsSummary: { type: Type.STRING },
        },
        required: ['title', 'scriptText', 'newsSummary'],
      },
    },
  });

  const parsed = JSON.parse((response.text || '{}').trim()) as {
    title: string;
    scriptText: string;
    newsSummary: string;
  };

  let audioBase64: string | null = null;
  if (params.includeAudio && parsed.scriptText) {
    audioBase64 = await synthesizeNaturalPresenterVoice(parsed.scriptText, {
      dualHost: params.dualHost,
      mood: params.mood,
      voiceName: persona.voice,
    });
  }

  return {
    title: params.showTitle?.trim() || parsed.title || params.mood,
    scriptText: parsed.scriptText,
    newsSummary: parsed.newsSummary,
    presenterName: params.dualHost ? 'DJ Mwape & Chipo (AI)' : `${persona.name} (AI)`,
    presenterVoice: params.dualHost ? 'Puck' : persona.voice,
    audioBase64,
  };
}

export async function generateChannelPodcastEpisodeWithGemini(params: {
  channelName: string;
  channelCategory: string;
  languageFocus?: string;
  topicTitle?: string;
  topicPrompt: string;
  scriptGuidance?: string | null;
  interactionMode?: 'ai_dual' | 'ai_live_interview';
  dualHost: boolean;
  hostOneName: string;
  hostOneVoice: string;
  hostTwoName?: string | null;
  hostTwoVoice?: string | null;
  newsBulletins: Array<{ headline: string; body: string; region: string }>;
  commercialAdvert?: {
    id: number;
    brandName: string;
    title: string;
    body: string;
    claimCode: string | null;
  } | null;
}): Promise<{
  title: string;
  summary: string;
  scriptText: string;
  part2ScriptText: string;
  commercialScriptText: string;
  audioBase64: string;
  part2AudioBase64: string | null;
  commercialAudioBase64: string | null;
  durationSec: number;
  sources: Array<{ title: string; uri: string }>;
}> {
  const ai = getAiClient();
  const h1Short = params.hostOneName.split(/\s+/)[0] || 'Host1';
  const rawH2Short = (params.hostTwoName || 'Chipo').split(/\s+/)[0] || 'Host2';
  const h2Short = rawH2Short.toLowerCase() === h1Short.toLowerCase() ? `${rawH2Short}2` : rawH2Short;
  const isLiveInterviewMode = params.interactionMode === 'ai_live_interview';

  // Step 1: Pull fresh real-world context via Google Search grounding tailored to the hourly topic
  const focusTopic = params.topicTitle ? `${params.topicTitle} — ${params.topicPrompt}` : params.topicPrompt;
  const searchQuery = `Latest developments, practical insights, and current trends in Zambia and globally regarding ${params.channelName} (${params.channelCategory}): ${focusTopic}. Focus on constructive economic, community, and practical takeaways.`;
  let groundedFacts = '';
  const sources: Array<{ title: string; uri: string }> = [];
  const seen = new Set<string>();

  try {
    const researchResp = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: searchQuery,
      config: { tools: [{ googleSearch: {} }] },
    });
    groundedFacts = (researchResp.text || '').trim();
    const chunks = researchResp.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    for (const c of chunks) {
      const uri = (c as { web?: { uri?: string; title?: string } })?.web?.uri;
      const title = (c as { web?: { uri?: string; title?: string } })?.web?.title;
      if (uri && !seen.has(uri)) {
        seen.add(uri);
        sources.push({ title: title || uri, uri });
      }
    }
  } catch {
    groundedFacts = focusTopic;
  }

  const bulletinCtx = params.newsBulletins
    .slice(0, 4)
    .map((b) => `- [${b.region}] ${b.headline}: ${b.body}`)
    .join('\n');

  const adCtx = params.commercialAdvert
    ? `Sponsor Commercial Slot: ${params.commercialAdvert.brandName} — "${params.commercialAdvert.title}": ${params.commercialAdvert.body}${
        params.commercialAdvert.claimCode ? ` (Promo code: ${params.commercialAdvert.claimCode} on Zoin)` : ''
      }`
    : `Sponsor Commercial Slot: Zoin Verified Rewards — Scan everyday retail till slips across Lusaka and Copperbelt to unlock Juzzup and GBuzz rewards.`;

  const langCtx = `Broadcast Language Focus: ${params.languageFocus || 'English'}. Supported network languages: ${ZAMBIAN_LANGUAGES.join(', ')}. Include warm natural greetings ("Muli shani" / "Muli bwanji") and accurate Zambian pronunciation cadence (${ZAMBIAN_PHONETIC_DICTIONARY.slice(0, 8)
    .map((d) => `${d.term}`)
    .join(', ')}).`;

  const adminScriptCtx = params.scriptGuidance?.trim()
    ? `\nADMIN EDITORIAL SCRIPT (FOLLOW EVERY BEAT, FACT & SEQUENCE CLOSELY):\n${params.scriptGuidance.trim()}\n`
    : '';

  const podcastPrompt = isLiveInterviewMode
    ? `You are writing a podcast-only radio broadcast package for "${params.channelName}" (Category: ${params.channelCategory}) hosted by AI Presenter ${params.hostOneName}.
Interaction Mode: AI Interviewing a Live Tuned-In Guest Presenter (the AI Presenter leads all questions and studio framing; do NOT insert full music songs).
${langCtx}
Hourly Scheduled Topic: ${focusTopic}${adminScriptCtx}
Live grounded research:
${groundedFacts.slice(0, 850)}
Headlines:
${bulletinCtx}
${adCtx}

Produce JSON with:
- title: sharp episode title matching the hourly topic
- summary: 1-2 clean listener-facing sentences summarizing today's interview focus
- part1Script: ~170 word spoken broadcast opening by ${params.hostOneName} introducing the hour's topic, sharing key context from Zambia, inviting our tuned-in guest presenter to join live on the mic to weigh in with their perspective, and then smoothly cueing a short commercial break ("We'll step aside for a brief commercial spot right now, and come straight back for Part Two!").
- commercialScript: 35-45 word natural commercial spot read clearly for the sponsor slot above (mention claim code clearly if provided).
- part2Script: ~170 word spoken Part Two continuation ("Welcome back from that brief commercial spot...") where ${params.hostOneName} unpacks follow-up audience takeaways & sharper interview prompts on the same hourly topic, closing cleanly with a brief transition note for next hour's topic.`
    : params.dualHost
    ? `You are writing a podcast-only TWO-HOST broadcast package for Zoin Radio's "${params.channelName}" (Category: ${params.channelCategory}).
NO full music songs play inside the conversation—only podcast talk with a short commercial break interval in the middle and brief station transition at the end.
${langCtx}
Host 1: ${params.hostOneName} (prefix lines strictly with "${h1Short}:")
Host 2: ${params.hostTwoName || 'Chipo Bwalya'} (prefix lines strictly with "${h2Short}:")

Hourly Scheduled Topic: ${focusTopic}${adminScriptCtx}
Live grounded research:
${groundedFacts.slice(0, 850)}
Headlines:
${bulletinCtx}
${adCtx}

Produce JSON with:
- title: punchy episode title matching the hourly topic
- summary: 1-2 clean sentences summarizing the discussion
- part1Script: 200-230 word TWO-HOST dialogue (6-8 alternating lines starting with "${h1Short}:" or "${h2Short}:") using natural cues like "|yeah|", "|mhm|", "<breath>". Dive deep into Part 1 of this hour's topic, ending naturally by throwing to a short commercial interval ("Let's pause for a quick commercial spot, then we are right back into Part Two!").
- commercialScript: 35-45 word crisp solo commercial spot read warmly for the sponsor above (include claim code if given).
- part2Script: 190-220 word TWO-HOST continuation dialogue ("${h1Short}:" / "${h2Short}:") picking right back up ("Welcome back to ${params.channelName} after that quick commercial...") with actionable advice for Zambian listeners, wrapping up smoothly with a brief end-of-hour transition before the next topic.`
    : `Write a podcast-only solo broadcast package for "${params.channelName}" hosted by ${params.hostOneName}.
Hourly Topic: ${focusTopic}${adminScriptCtx}
Research: ${groundedFacts.slice(0, 800)}
${adCtx}
Return JSON { title, summary, part1Script, commercialScript, part2Script }.`;

  const structuredResp = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: podcastPrompt,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          summary: { type: Type.STRING },
          part1Script: { type: Type.STRING },
          commercialScript: { type: Type.STRING },
          part2Script: { type: Type.STRING },
        },
        required: ['title', 'summary', 'part1Script', 'commercialScript', 'part2Script'],
      },
    },
  });

  const parsed = JSON.parse((structuredResp.text || '{}').trim()) as {
    title?: string;
    summary?: string;
    part1Script?: string;
    commercialScript?: string;
    part2Script?: string;
  };

  const useDual = !isLiveInterviewMode && params.dualHost;

  const part1Script =
    parsed.part1Script?.trim() ||
    (useDual
      ? `${h1Short}: Muli shani Zambia! Welcome to ${params.channelName}. Today's hour focuses on ${focusTopic}.\n${h2Short}: |yeah| Stay tuned through a short commercial break as we unpack practical insights for every listener.`
      : `Muli shani Zambia! I am ${params.hostOneName} on ${params.channelName}, unpacking ${focusTopic}. If you are tuned in live, tap Join Interview anytime — first, a quick commercial spot.`);

  const commercialScript =
    parsed.commercialScript?.trim() ||
    (params.commercialAdvert
      ? `Quick word from ${params.commercialAdvert.brandName}: ${params.commercialAdvert.title}. ${params.commercialAdvert.body}${
          params.commercialAdvert.claimCode ? ` Tap Claim Code ${params.commercialAdvert.claimCode} right on your player screen to earn Juzzup!` : ''
        }`
      : `Zoin Verified Rewards brings real value back to Zambian shoppers. Scan your retail till slips and claim bonus promo codes right on your radio player.`);

  const part2Script =
    parsed.part2Script?.trim() ||
    (useDual
      ? `${h1Short}: Welcome back from our short commercial break on ${params.channelName}. Let's jump straight into key takeaways on ${focusTopic}.\n${h2Short}: |mhm| That wraps up this hour's deep dive cleanly — up next, stay tuned for our next scheduled topic.`
      : `Welcome back to ${params.channelName} with ${params.hostOneName}. Let's push deeper into ${focusTopic} with practical steps you can apply right away before our next hourly topic begins.`);

  const ttsOpts = {
    dualHost: useDual,
    mood: `${params.channelName} podcast`,
    voiceName: params.hostOneVoice,
    hostOneName: params.hostOneName,
    hostOneVoice: params.hostOneVoice,
    hostTwoName: params.hostTwoName || undefined,
    hostTwoVoice: params.hostTwoVoice || undefined,
  };

  const [audioBase64, commercialAudioBase64, part2AudioBase64] = await Promise.all([
    synthesizeNaturalPresenterVoice(part1Script, ttsOpts),
    synthesizeNaturalPresenterVoice(commercialScript, {
      dualHost: false,
      mood: 'crisp upbeat commercial radio spot',
      voiceName: params.hostOneVoice,
    }).catch(() => null),
    synthesizeNaturalPresenterVoice(part2Script, ttsOpts).catch(() => null),
  ]);

  if (!audioBase64) {
    throw new Error(`Failed to synthesize podcast audio for ${params.channelName}`);
  }

  const totalWords =
    part1Script.split(/\s+/).filter(Boolean).length +
    part2Script.split(/\s+/).filter(Boolean).length +
    commercialScript.split(/\s+/).filter(Boolean).length;
  const estDurationSec = Math.max(60, Math.round((totalWords / 145) * 60));

  return {
    title: (parsed.title || params.topicTitle || `${params.channelName} Hour`).trim(),
    summary: (parsed.summary || focusTopic).trim(),
    scriptText: part1Script,
    part2ScriptText: part2Script,
    commercialScriptText: commercialScript,
    audioBase64,
    part2AudioBase64,
    commercialAudioBase64,
    durationSec: estDurationSec,
    sources: sources.slice(0, 4),
  };
}

export async function generateChannelThemeCoverWithGemini(params: {
  channelName: string;
  category: string;
  description: string;
  topicTitle?: string;
}): Promise<string> {
  const ai = getAiClient();
  const artDirResp = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Create a vivid vertical 3:4 podcast station cover art prompt themed specifically around "${params.channelName}" (Category: ${params.category}).
Context: ${params.description}${params.topicTitle ? `. Featured topic: ${params.topicTitle}` : ''}.
Visual must unmistakably depict the channel domain (e.g. modern agriculture/crops for Agri-Business, sleek glowing tech circuits/studio for Technology, financial skyline/gold lighting for Finance, solar/clean wind energy for Green Economy). Rich dark charcoal shadows with warm amber/emerald highlights. ZERO text, zero words, zero letters, zero logos.`,
  });

  const prompt = (
    artDirResp.text ||
    `Editorial 3:4 podcast cover art representing ${params.category} (${params.channelName}) in Zambia, dark charcoal mood with amber and emerald highlights, zero text`
  ).trim();

  const imgResp = await ai.models.generateContent({
    model: 'gemini-3.1-flash-lite-image',
    contents: { parts: [{ text: prompt }] },
    config: { imageConfig: { aspectRatio: '3:4' } },
  });

  for (const part of imgResp.candidates?.[0]?.content?.parts || []) {
    if (part.inlineData?.data) {
      const mime = part.inlineData.mimeType || 'image/png';
      const ext = mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : 'png';
      const dir = path.resolve(process.cwd(), 'public', 'uploads', 'covers');
      fs.mkdirSync(dir, { recursive: true });
      const filename = `ch_theme_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
      fs.writeFileSync(path.join(dir, filename), Buffer.from(part.inlineData.data, 'base64'));
      return `/uploads/covers/${filename}`;
    }
  }

  throw new Error('Gemini image model did not return themed channel cover artwork');
}

export async function generateLiveInterviewTurnWithGemini(params: {
  channelName: string;
  channelCategory: string;
  topicTitle: string;
  topicBrief: string;
  presenterName: string;
  presenterVoice: string;
  guestName: string;
  guestMessage?: string;
  history?: Array<{ speaker: 'ai' | 'guest'; text: string }>;
}): Promise<{ presenterReply: string; audioBase64: string }> {
  const ai = getAiClient();
  const convo = (params.history || [])
    .slice(-6)
    .map((h) => `${h.speaker === 'ai' ? params.presenterName : params.guestName}: ${h.text}`)
    .join('\n');

  const prompt = `You are ${params.presenterName}, the charismatic Zambian AI podcast presenter interviewing your tuned-in live guest "${params.guestName}" on "${params.channelName}" (${params.channelCategory}).
Current Hour's Topic: ${params.topicTitle} — ${params.topicBrief}
Recent exchange:
${convo || '(Interview starting now)'}
${params.guestMessage ? `Latest remark from tuned-in guest ${params.guestName}: "${params.guestMessage}"` : `Kick off the live on-air interview by welcoming ${params.guestName} warmly and asking the first sharp, conversational interview question on "${params.topicTitle}".`}

Speak naturally in 50-75 words (1 crisp acknowledgement + 1 engaging follow-up interview question). Include a natural <breath> pause. Do NOT simulate the guest's answer—you are strictly the interviewer.`;

  const resp = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
  });

  const presenterReply =
    (resp.text || '').trim() ||
    `Great having you on air, ${params.guestName}! <breath> Speaking about ${params.topicTitle}, what is the biggest real-world shift you are seeing right now in your community?`;

  const audioBase64 = await synthesizeNaturalPresenterVoice(presenterReply, {
    dualHost: false,
    voiceName: params.presenterVoice,
    mood: `${params.channelName} live interview`,
  });

  if (!audioBase64) {
    throw new Error('Could not synthesize presenter interview response');
  }

  return { presenterReply, audioBase64 };
}

export async function fetchSafeUrlBriefText(rawUrl: string): Promise<{ sourceUrl: string; extractedTitle: string; extractedText: string }> {
  const safeUrl = await isSafePublicHttpsUrl(rawUrl);
  if (!safeUrl) {
    throw new Error('Please provide a valid public HTTPS URL (localhost and private IPs are blocked).');
  }
  const res = await fetch(safeUrl.toString(), {
    method: 'GET',
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; ZoiBroadcastBot/1.0)',
      Accept: 'text/html,text/plain,application/xhtml+xml;q=0.9',
    },
    signal: AbortSignal.timeout(7000),
    redirect: 'follow',
  });
  if (!res.ok) {
    throw new Error(`Could not fetch source URL (HTTP ${res.status})`);
  }
  const finalSafe = await isSafePublicHttpsUrl(res.url || safeUrl.toString());
  if (!finalSafe) {
    throw new Error('Redirect target blocked by public URL safety checks.');
  }
  const rawBody = (await res.text()).slice(0, 120_000);
  const titleMatch = /<title[^>]*>([^<]+)<\/title>/i.exec(rawBody);
  const extractedTitle = (titleMatch?.[1] || finalSafe.hostname).replace(/\s+/g, ' ').trim();
  const stripped = rawBody
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 4500);

  return {
    sourceUrl: finalSafe.toString(),
    extractedTitle,
    extractedText: stripped,
  };
}

export async function resynthesizeScriptSegmentWithGemini(params: {
  scriptText: string;
  dualHost?: boolean;
  hostOneName: string;
  hostOneVoice: string;
  hostTwoName?: string | null;
  hostTwoVoice?: string | null;
  toneMood?: string;
  applyPhoneticDictionary?: boolean;
}): Promise<{ audioBase64: string; cleanScript: string }> {
  let spoken = params.scriptText.trim();
  if (!spoken) throw new Error('Script text cannot be empty');

  if (params.applyPhoneticDictionary) {
    for (const entry of ZAMBIAN_PHONETIC_DICTIONARY) {
      // Only add gentle pronunciation guidance if tagged explicitly with [[term]]
      spoken = spoken.replace(new RegExp(`\\[\\[${entry.term}\\]\\]`, 'gi'), entry.phonetic);
    }
  }

  const audioBase64 = await synthesizeNaturalPresenterVoice(spoken, {
    dualHost: Boolean(params.dualHost),
    mood: params.toneMood || 'natural Zambian studio broadcast',
    voiceName: params.hostOneVoice,
    hostOneName: params.hostOneName,
    hostOneVoice: params.hostOneVoice,
    hostTwoName: params.hostTwoName || undefined,
    hostTwoVoice: params.hostTwoVoice || undefined,
  });

  if (!audioBase64) {
    throw new Error('TTS voice regeneration did not return audio');
  }

  return { audioBase64, cleanScript: spoken };
}

export async function generateAiAdSpotWithGemini(params: {
  brandName: string;
  title: string;
  scriptPrompt?: string;
  durationSec: 15 | 30 | 60;
  voiceStyle: 'energetic' | 'corporate' | 'conversational';
  voiceName?: string;
  bedPreset: 'none' | 'afropop' | 'corporate' | 'acoustic';
  autoDuck?: boolean;
  addSweeper?: boolean;
  claimCode?: string | null;
  ctaText?: string | null;
}): Promise<{
  adScript: string;
  audioUrl: string;
  durationSec: number;
}> {
  const ai = getAiClient();
  const targetWords = params.durationSec <= 15 ? 35 : params.durationSec <= 30 ? 70 : 140;

  let adScript = (params.scriptPrompt || '').trim();
  if (!adScript || adScript.length < 25) {
    const prompt = `Write a crisp ${params.durationSec}-second (${targetWords} words) Zambian radio commercial voiceover script for brand "${params.brandName}" (${params.title}).
Style: ${params.voiceStyle}. Notes: ${adScript || params.title}.
${params.claimCode ? `Include claim code "${params.claimCode}" clearly.` : ''}
${params.ctaText ? `Include CTA: ${params.ctaText}.` : ''}
Use natural Zambian broadcast tone with light phonetic accuracy for cities like Lusaka or Ndola. Return ONLY the voiceover words to be spoken (no stage directions).`;
    const resp = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
    });
    adScript = (resp.text || '').trim();
  }

  if (!adScript) {
    adScript = `Muli shani Zambia! This is a quick message from ${params.brandName}: ${params.title}.${
      params.claimCode ? ` Enter code ${params.claimCode} on Zoin right now!` : ''
    }`;
  }

  const styleMood =
    params.voiceStyle === 'corporate'
      ? 'trustworthy, warm corporate Zambian announcer'
      : params.voiceStyle === 'conversational'
      ? 'friendly, relatable everyday Zambian voice'
      : 'upbeat, energetic FM radio commercial voice';

  const voiceWav = await synthesizeNaturalPresenterVoice(adScript, {
    dualHost: false,
    voiceName: params.voiceName || (params.voiceStyle === 'corporate' ? 'Fenrir' : 'Zephyr'),
    mood: styleMood,
  });

  if (!voiceWav) {
    throw new Error('Could not synthesize commercial voiceover audio');
  }

  const mixed = mixVoiceWithMusicBedWav(voiceWav, {
    bedPreset: params.bedPreset,
    bedLevel: 0.16,
    autoDuck: params.autoDuck !== false,
    addSweeper: Boolean(params.addSweeper),
  });

  const dir = path.resolve(process.cwd(), 'public', 'uploads', 'adverts');
  fs.mkdirSync(dir, { recursive: true });
  const filename = `adspot_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.wav`;
  fs.writeFileSync(path.join(dir, filename), Buffer.from(mixed.audioBase64, 'base64'));

  return {
    adScript,
    audioUrl: `/uploads/adverts/${filename}`,
    durationSec: mixed.durationSec,
  };
}

export async function generateLivePresenterBreakWithGemini(params: {
  trackTitle: string;
  artistName: string;
  artistCity: string;
  genre?: string | null;
  presenterVoice?: string | null;
  presenterName?: string | null;
  segmentType: 'song_intro_fact' | 'news_bridge' | 'shoutout_interaction';
  newsBulletins: Array<{ headline: string; body: string; region: string }>;
  shoutouts?: Array<{ displayName: string; message: string }>;
  comments?: Array<{ displayName: string; body: string }>;
  channelName?: string | null;
  channelTopic?: string | null;
  sponsorName?: string | null;
  showTitle?: string | null;
  dualHost?: boolean;
  hostTwoName?: string | null;
  hostTwoVoice?: string | null;
}): Promise<{
  spokenText: string;
  funFact: string;
  newsHeadline: string | null;
  presenterName: string;
  presenterVoice: string;
  audioBase64: string;
  sources: Array<{ title: string; uri: string }>;
}> {
  const ai = getAiClient();
  const persona = pickPresenterPersona(params.presenterVoice || params.presenterName);
  const coHost = params.dualHost ? pickPresenterPersona(params.hostTwoVoice || params.hostTwoName || 'Kore', 'cohost') : null;

  // Pull real facts / fresh news online quietly via Google Search grounding
  const researchQuery =
    params.segmentType === 'news_bridge'
      ? `Latest positive Zambian and international headlines today (ZNBC, Lusaka Times, BBC Africa, Reuters) related to ${params.channelTopic || 'retail, technology, finance, green energy, and culture in Zambia'}.`
      : params.segmentType === 'shoutout_interaction'
      ? `Fun Zambian weekend radio vibes, Lusaka and Copperbelt cultural shout-out greetings, or upbeat music trivia for "${params.trackTitle}" by ${params.artistName}.`
      : `Interesting music fun facts, cultural trivia, or genre context related to "${params.trackTitle}" by ${params.artistName} (${
          params.genre || 'Zambian music'
        }, ${params.artistCity}) and ${params.channelName || 'modern African pop/Kalindula vibes'}.`;

  const researchResp = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: researchQuery,
    config: { tools: [{ googleSearch: {} }] },
  });

  const onlineFacts = (researchResp.text || '').trim();
  const chunks = researchResp.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  const sources: Array<{ title: string; uri: string }> = [];
  const seen = new Set<string>();
  for (const c of chunks) {
    const uri = (c as { web?: { uri?: string; title?: string } })?.web?.uri;
    const title = (c as { web?: { uri?: string; title?: string } })?.web?.title;
    if (uri && !seen.has(uri)) {
      seen.add(uri);
      sources.push({ title: title || uri, uri });
    }
  }

  const bulletinCtx = params.newsBulletins.map((b) => `[${b.region}] ${b.headline}: ${b.body}`).join('\n');
  const shoutoutCtx = (params.shoutouts || [])
    .slice(0, 4)
    .map((s) => `- ${s.displayName}: "${s.message}"`)
    .join('\n');
  const commentCtx = (params.comments || [])
    .slice(0, 3)
    .map((c) => `- ${c.displayName} commented: "${c.body}"`)
    .join('\n');

  const h1Short = (params.presenterName || persona.name).split(/\s+/)[0];
  const h2Short = coHost ? (params.hostTwoName || coHost.name).split(/\s+/)[0] : '';

  const dualDirection = params.dualHost && coHost
    ? `Format as a crisp 4-line natural two-host exchange between "${h1Short}:" and "${h2Short}:" on ${params.channelName || 'Zoin Radio'}, including "|yeah|" or "<breath>".`
    : `Write as charismatic solo Zambian FM DJ ${persona.name}, including one natural <breath>.`;

  const showBanner = params.showTitle
    ? `${params.showTitle}${params.sponsorName ? ` powered by ${params.sponsorName}` : ''}`
    : params.sponsorName
    ? `${params.channelName || 'Zoin Radio'} sponsored by ${params.sponsorName}`
    : params.channelName || 'Zoin Radio';

  const sponsorMention = params.sponsorName
    ? `Naturally credit our show sponsor "${params.sponsorName}"${params.showTitle ? ` on "${params.showTitle}"` : ''} in a warm FM radio style!`
    : '';

  const listenerContextBlock = shoutoutCtx || commentCtx
    ? `LIVE LISTENER MESSAGES TO SHOUT OUT ON AIR:\n${shoutoutCtx}${shoutoutCtx && commentCtx ? '\n' : ''}${commentCtx}`
    : 'NO QUEUED SHOUT-OUTS RIGHT NOW — warmly greet listeners tuning in across Lusaka, Ndola, Kitwe, and Livingstone and invite them to drop a live shout-out in the pop-up box!';

  const scriptPrompt =
    params.segmentType === 'news_bridge'
      ? `You are live on ${showBanner} while "${params.trackTitle}" by ${params.artistName} is fading gently down into low background music.
${dualDirection} ${sponsorMention}
Write a super natural, smooth 65-90 word talk-over segment:
1. Smoothly ease over the low background beat without sounding abrupt ("Keeping this groove nice and low right behind us...").
2. Share 2 crisp, engaging headlines pulled from these Zambian & international bulletins:
${bulletinCtx}
Online info: ${onlineFacts.slice(0, 450)}
3. Acknowledge one listener if present (${shoutoutCtx ? shoutoutCtx.split('\n')[0] : 'shout out our Copperbelt and Lusaka family'}) and close smoothly saying we are bringing "${params.trackTitle}" right back up!
Return JSON { spokenText, funFact, newsHeadline }.`
      : params.segmentType === 'shoutout_interaction'
      ? `You are an energetic, warm, interactive live radio DJ on ${showBanner} while "${params.trackTitle}" by ${params.artistName} (${params.artistCity}) is ducked softly right underneath your voice.
${dualDirection} ${sponsorMention}
Write a lively 65-90 word interactive DJ voiceover & listener shout-out break:
1. Talk directly to the audience over the low groove ("Big love to everyone locked into ${showBanner} right now!").
2. Actively read and react to these live listener messages/shout-outs by name (or give warm shout-outs across Zambian towns and invite listeners to send their shout-out in the player):
${listenerContextBlock}
3. Ask the listeners a fun quick vibe check question and hype bringing "${params.trackTitle}" back up to full volume ("Let's turn this beat back up — keep those shout-outs coming!").
Return JSON { spokenText, funFact, newsHeadline }.`
      : `You are live on ${showBanner} while "${params.trackTitle}" by ${params.artistName} (from ${params.artistCity}, genre: ${
          params.genre || 'Zed Afro-Pop'
        }) is playing softly on low volume in the background.
${dualDirection} ${sponsorMention}
Write a warm, charismatic 65-90 word interactive DJ talk-over:
1. Smoothly talk right over the low beat — introduce "${params.trackTitle}" by ${params.artistName} like a real Zambian FM presenter.
2. Share one genuinely cool music insight connecting this track or theme (${params.channelTopic || 'Zambian culture'}) from this online research:
${onlineFacts.slice(0, 450)}
3. Give a quick live listener shout-out or prompt viewers to send a shout-out (${listenerContextBlock}) and hand seamlessly back into the music ("Turning the groove right back up — keep vibing on ${showBanner}!").
Return JSON { spokenText, funFact, newsHeadline }.`;

  const structuredResp = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: scriptPrompt,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          spokenText: { type: Type.STRING },
          funFact: { type: Type.STRING },
          newsHeadline: { type: Type.STRING, nullable: true },
        },
        required: ['spokenText', 'funFact'],
      },
    },
  });

  const parsed = JSON.parse((structuredResp.text || '{}').trim()) as {
    spokenText?: string;
    funFact?: string;
    newsHeadline?: string | null;
  };

  const spokenText =
    parsed.spokenText ||
    `Big love to everyone tuned in across Zambia! Keeping the groove low behind us — you are vibing to "${params.trackTitle}" by ${params.artistName} out of ${params.artistCity}. Drop a shout-out anytime — let's turn the music right back up!`;

  const audioBase64 = await synthesizeNaturalPresenterVoice(spokenText, {
    dualHost: Boolean(params.dualHost && coHost),
    voiceName: persona.voice,
    mood: params.channelName || persona.tagline,
    hostOneName: params.presenterName || persona.name,
    hostOneVoice: persona.voice,
    hostTwoName: params.hostTwoName || coHost?.name,
    hostTwoVoice: params.hostTwoVoice || coHost?.voice,
  });

  if (!audioBase64) {
    throw new Error('Failed to synthesize presenter break audio');
  }

  const displayHosts = params.dualHost && coHost
    ? `${params.presenterName || persona.name} & ${params.hostTwoName || coHost.name}`
    : `${params.presenterName || persona.name} (AI)`;

  return {
    spokenText,
    funFact: parsed.funFact || spokenText,
    newsHeadline: parsed.newsHeadline || null,
    presenterName: displayHosts,
    presenterVoice: persona.voice,
    audioBase64,
    sources: sources.slice(0, 3),
  };
}

function isPrivateOrBlockedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts[0] === 10 || parts[0] === 127 || parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    return lower === '::1' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80');
  }
  return true;
}

async function isSafePublicHttpsUrl(rawUrl: string): Promise<URL | null> {
  try {
    const u = new URL(rawUrl.trim());
    if (u.protocol !== 'https:') return null;
    const host = u.hostname.toLowerCase();
    if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return null;
    if (net.isIP(host)) {
      return isPrivateOrBlockedIp(host) ? null : u;
    }
    const resolved = await dns.lookup(host, { all: true }).catch(() => []);
    if (!resolved.length || resolved.some((r) => isPrivateOrBlockedIp(r.address))) {
      return null;
    }
    return u;
  } catch {
    return null;
  }
}

export async function verifyReachableImageUrl(candidateUrl: string): Promise<string | null> {
  const safeUrl = await isSafePublicHttpsUrl(candidateUrl);
  if (!safeUrl) return null;
  try {
    const res = await fetch(safeUrl.toString(), {
      method: 'GET',
      headers: {
        Range: 'bytes=0-2048',
        'User-Agent': 'Mozilla/5.0 (compatible; ZoinCoverBot/1.0)',
        Accept: 'image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8',
      },
      signal: AbortSignal.timeout(5000),
      redirect: 'follow',
    });
    if (!res.ok) return null;
    const finalSafe = await isSafePublicHttpsUrl(res.url || safeUrl.toString());
    if (!finalSafe) return null;
    const ct = (res.headers.get('content-type') || '').toLowerCase().split(';')[0].trim();
    if (!ct.startsWith('image/') || ct === 'image/svg+xml') return null;
    return finalSafe.toString();
  } catch {
    return null;
  }
}

async function extractOgImageFromPageUrl(pageUrl: string): Promise<string | null> {
  const safeUrl = await isSafePublicHttpsUrl(pageUrl);
  if (!safeUrl) return null;
  try {
    const res = await fetch(safeUrl.toString(), {
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; ZoinCoverBot/1.0)',
        Accept: 'text/html,application/xhtml+xml;q=0.9,image/*;q=0.8',
      },
      signal: AbortSignal.timeout(4500),
      redirect: 'follow',
    });
    if (!res.ok) return null;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (ct.startsWith('image/') && !ct.includes('svg')) {
      return (await isSafePublicHttpsUrl(res.url || safeUrl.toString()))?.toString() || null;
    }
    if (!ct.includes('html')) return null;
    const html = (await res.text()).slice(0, 65536);
    const metaMatch =
      /<meta[^>]+(?:property|name)=["'](?:og:image|og:image:secure_url|twitter:image)["'][^>]+content=["']([^"']+)["']/i.exec(
        html
      ) ||
      /<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:image|og:image:secure_url|twitter:image)["']/i.exec(
        html
      );
    if (!metaMatch?.[1]) return null;
    const resolvedImg = new URL(metaMatch[1].replace(/&amp;/g, '&'), res.url || safeUrl.toString()).toString();
    return await verifyReachableImageUrl(resolvedImg);
  } catch {
    return null;
  }
}

function tokenOverlapCount(a: string, b: string): number {
  const tokensA = new Set(
    a
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 3)
  );
  const tokensB = b
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3);
  let hits = 0;
  for (const t of tokensB) {
    if (tokensA.has(t)) hits += 1;
  }
  return hits;
}

async function searchMusicCatalogArtworkUrl(params: {
  trackTitle: string;
  artistName: string;
  genre?: string | null;
  customQuery?: string | null;
}): Promise<{ url: string; sourceTitle: string; sourceUri: string } | null> {
  const queries = [
    params.customQuery?.trim(),
    `${params.artistName} ${params.trackTitle}`.trim(),
    params.artistName.trim(),
    `${params.trackTitle} ${params.genre || ''}`.trim(),
  ].filter((q): q is string => Boolean(q && q.length >= 2));

  // 1. iTunes Search API (official high-res 600x600 artwork CDN)
  for (const q of queries.slice(0, 3)) {
    try {
      const apiUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=song&limit=6`;
      const res = await fetch(apiUrl, { signal: AbortSignal.timeout(4500) });
      if (res.ok) {
        const json = (await res.json()) as {
          results?: Array<{ artistName?: string; trackName?: string; artworkUrl100?: string; trackViewUrl?: string }>;
        };
        for (const item of json.results || []) {
          if (!item.artworkUrl100) continue;
          const itemArtist = (item.artistName || '').trim().toLowerCase();
          const targetArtist = params.artistName.trim().toLowerCase();
          const exactArtist = Boolean(targetArtist) && itemArtist === targetArtist;
          const matchesArtist = tokenOverlapCount(item.artistName || '', params.artistName) > 0;
          const matchesTitle = tokenOverlapCount(item.trackName || '', params.trackTitle) > 0;
          const matchesCustom = params.customQuery
            ? tokenOverlapCount(`${item.artistName || ''} ${item.trackName || ''}`, params.customQuery) >= 2
            : false;
          if (!(matchesArtist && matchesTitle) && !exactArtist && !matchesCustom) continue;
          const hiRes = item.artworkUrl100.replace('100x100bb', '600x600bb');
          const verified = await verifyReachableImageUrl(hiRes);
          if (verified) {
            return {
              url: verified,
              sourceTitle: `${item.trackName || params.trackTitle} — ${item.artistName || params.artistName} (Apple Music)`,
              sourceUri: item.trackViewUrl || verified,
            };
          }
        }
      }
    } catch {
      // try next source
    }
  }

  // 2. Deezer Public Search API (cover_xl / cover_big CDN)
  for (const q of queries.slice(0, 2)) {
    try {
      const apiUrl = `https://api.deezer.com/search?q=${encodeURIComponent(q)}&limit=6`;
      const res = await fetch(apiUrl, { signal: AbortSignal.timeout(4500) });
      if (res.ok) {
        const json = (await res.json()) as {
          data?: Array<{
            title?: string;
            link?: string;
            artist?: { name?: string; picture_xl?: string };
            album?: { cover_xl?: string; cover_big?: string };
          }>;
        };
        for (const item of json.data || []) {
          const itemArtist = (item.artist?.name || '').trim().toLowerCase();
          const targetArtist = params.artistName.trim().toLowerCase();
          const exactArtist = Boolean(targetArtist) && itemArtist === targetArtist;
          const matchesArtist = tokenOverlapCount(item.artist?.name || '', params.artistName) > 0;
          const matchesTitle = tokenOverlapCount(item.title || '', params.trackTitle) > 0;
          if (!(matchesArtist && matchesTitle) && !exactArtist) continue;
          const cand = item.album?.cover_xl || item.album?.cover_big || item.artist?.picture_xl;
          if (!cand) continue;
          const verified = await verifyReachableImageUrl(cand);
          if (verified) {
            return {
              url: verified,
              sourceTitle: `${item.title || params.trackTitle} — ${item.artist?.name || params.artistName} (Deezer)`,
              sourceUri: item.link || verified,
            };
          }
        }
      }
    } catch {
      // try next source
    }
  }

  return null;
}

async function searchWikimediaImageUrl(query: string): Promise<{ url: string; sourceTitle: string; sourceUri: string } | null> {
  try {
    const apiUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
      query
    )}&gsrlimit=6&prop=imageinfo&iiprop=url|mime&iiurlwidth=800&format=json`;
    const res = await fetch(apiUrl, {
      headers: { 'User-Agent': 'ZoinCoverBot/1.0 (https://zoin.app)' },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            title?: string;
            imageinfo?: Array<{ url?: string; thumburl?: string; mime?: string; descriptionurl?: string }>;
          }
        >;
      };
    };
    const pages = Object.values(json.query?.pages || {});
    for (const page of pages) {
      const info = page.imageinfo?.[0];
      if (!info) continue;
      if (info.mime && !['image/jpeg', 'image/png', 'image/webp'].includes(info.mime.toLowerCase())) continue;
      const cand = info.thumburl || info.url;
      if (!cand) continue;
      const verified = await verifyReachableImageUrl(cand);
      if (verified) {
        return {
          url: verified,
          sourceTitle: (page.title || query).replace(/^File:/i, ''),
          sourceUri: info.descriptionurl || verified,
        };
      }
    }
  } catch {
    // ignore
  }
  return null;
}

async function searchOpenverseImageUrl(query: string): Promise<{ url: string; sourceTitle: string; sourceUri: string } | null> {
  try {
    const apiUrl = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(query)}&page_size=6`;
    const res = await fetch(apiUrl, {
      headers: { 'User-Agent': 'ZoinCoverBot/1.0 (https://zoin.app)' },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      results?: Array<{ url?: string; thumbnail?: string; title?: string; foreign_landing_url?: string }>;
    };
    for (const item of json.results || []) {
      const cand = item.thumbnail || item.url;
      if (!cand) continue;
      const verified = await verifyReachableImageUrl(cand);
      if (verified) {
        return {
          url: verified,
          sourceTitle: item.title || query,
          sourceUri: item.foreign_landing_url || verified,
        };
      }
    }
  } catch {
    // ignore
  }
  return null;
}

function buildVisualSearchQueries(params: {
  trackTitle: string;
  artistName: string;
  genre?: string | null;
  city?: string | null;
  searchQuery?: string | null;
}): string[] {
  const titleWords = params.trackTitle
    .replace(/[^\w\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3);
  const twoWordPhrase = titleWords.slice(0, 2).join(' ');
  const raw = [
    params.searchQuery?.trim(),
    `${params.trackTitle} ${params.artistName}`.trim(),
    `${params.trackTitle} ${params.city || ''}`.trim(),
    twoWordPhrase && params.city ? `${twoWordPhrase} ${params.city}`.trim() : undefined,
    params.trackTitle.trim(),
    twoWordPhrase || undefined,
    `${params.city || 'Lusaka'} ${params.genre || 'music'}`.trim(),
    `${params.city || 'Zambia'} sunset`.trim(),
  ].filter((q): q is string => Boolean(q && q.trim().length >= 3));
  return Array.from(new Set(raw));
}

export async function findOrGenerateAlbumCoverWithGemini(params: {
  trackTitle: string;
  artistName: string;
  genre?: string | null;
  city?: string | null;
  searchQuery?: string | null;
  forceGenerate?: boolean;
}): Promise<{
  coverUrl: string;
  sourceType: 'web_url' | 'ai_generated';
  researchNote: string;
  sources: Array<{ title: string; uri: string }>;
}> {
  const ai = getAiClient();
  const sources: Array<{ title: string; uri: string }> = [];
  const seenSourceUris = new Set<string>();
  const addSource = (title: string, uri: string) => {
    if (uri && !seenSourceUris.has(uri)) {
      seenSourceUris.add(uri);
      sources.push({ title: title || uri, uri });
    }
  };

  let researchNote = `${params.trackTitle} by ${params.artistName}`;

  if (!params.forceGenerate) {
    // PRIORITY 1A: Search official music artwork APIs (iTunes / Deezer) for exact song/artist cover URLs
    const catalogMatch = await searchMusicCatalogArtworkUrl({
      trackTitle: params.trackTitle,
      artistName: params.artistName,
      genre: params.genre,
      customQuery: params.searchQuery,
    });
    if (catalogMatch) {
      addSource(catalogMatch.sourceTitle, catalogMatch.sourceUri);
      return {
        coverUrl: catalogMatch.url,
        sourceType: 'web_url',
        researchNote: `Matched related online cover artwork from ${catalogMatch.sourceTitle}`,
        sources: sources.slice(0, 4),
      };
    }

    // PRIORITY 1B: Search the web with Gemini Google Search grounding to find direct HTTPS image URLs or pages with og:image
    try {
      const searchPrompt = params.searchQuery
        ? `Search the web for direct public HTTPS image URLs (ending in .jpg, .jpeg, .png, .webp or from Wikimedia/Unsplash/Pexels/Spotify/YouTube/music pages) closely related to: "${params.searchQuery}" (for track "${params.trackTitle}" by ${params.artistName}). List up to 5 candidate image URLs and summarize the visual subject concisely.`
        : `Search online for album artwork, artist photography, or related editorial photography URLs for the song "${params.trackTitle}" by "${params.artistName}" (genre: ${
            params.genre || 'African contemporary music'
          }, city: ${params.city || 'Lusaka, Zambia'}). Return any real HTTPS image URLs found online alongside a short visual description.`;

      const researchResp = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: searchPrompt,
        config: { tools: [{ googleSearch: {} }] },
      });

      researchNote = (researchResp.text || researchNote).trim();
      const chunks = researchResp.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      const candidateWebPages: string[] = [];
      for (const c of chunks) {
        const uri = (c as { web?: { uri?: string; title?: string } })?.web?.uri;
        const title = (c as { web?: { uri?: string; title?: string } })?.web?.title;
        if (uri) {
          addSource(title || uri, uri);
          candidateWebPages.push(uri);
        }
      }

      // Extract any direct HTTPS URLs mentioned in grounded search response text
      const textUrls = Array.from(new Set(researchNote.match(/https:\/\/[^\s)"'<>]+/g) || []));
      for (const candidateUrl of textUrls.slice(0, 8)) {
        const cleaned = candidateUrl.replace(/[.,;:!?]+$/, '');
        const verified = await verifyReachableImageUrl(cleaned);
        if (verified) {
          addSource('Web Image Search Match', verified);
          return {
            coverUrl: verified,
            sourceType: 'web_url',
            researchNote: `Found verified online image URL for "${params.trackTitle}"`,
            sources: sources.slice(0, 4),
          };
        }
      }

      // Inspect og:image / cover image on top grounded web pages returned by Google Search
      for (const pageUrl of candidateWebPages.slice(0, 4)) {
        const ogImg = await extractOgImageFromPageUrl(pageUrl);
        if (ogImg) {
          addSource('Web Page Cover Match', pageUrl);
          return {
            coverUrl: ogImg,
            sourceType: 'web_url',
            researchNote: `Extracted verified cover image URL from online search result`,
            sources: sources.slice(0, 4),
          };
        }
      }
    } catch {
      // Fall through cleanly to Wikimedia Commons & Openverse online image search
    }

    // PRIORITY 1C: Search Wikimedia Commons & Openverse for verified HTTPS photography/artwork URLs
    const visualQueries = buildVisualSearchQueries(params);
    for (const q of visualQueries) {
      const wikiMatch = await searchWikimediaImageUrl(q);
      if (wikiMatch) {
        addSource(wikiMatch.sourceTitle, wikiMatch.sourceUri);
        return {
          coverUrl: wikiMatch.url,
          sourceType: 'web_url',
          researchNote: `Matched verified online image from Wikimedia Commons (${wikiMatch.sourceTitle})`,
          sources: sources.slice(0, 4),
        };
      }
    }

    for (const q of visualQueries.slice(0, 4)) {
      const ovMatch = await searchOpenverseImageUrl(q);
      if (ovMatch) {
        addSource(ovMatch.sourceTitle, ovMatch.sourceUri);
        return {
          coverUrl: ovMatch.url,
          sourceType: 'web_url',
          researchNote: `Matched verified online image from Openverse (${ovMatch.sourceTitle})`,
          sources: sources.slice(0, 4),
        };
      }
    }
  }

  // PRIORITY 2 (Fallback only if no verified online image URL was found): Generate album cover via Gemini Image model
  const promptResp = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Convert this music cover research into a rich 3:4 vertical album cover art generation prompt for "${params.trackTitle}" by ${params.artistName}:
${researchNote}
Use moody deep charcoal/purple with warm amber/emerald highlights matching a music player dark theme. STRICTLY NO text, letters, logos, or watermarks inside the artwork.`,
  });

  const artPrompt = (
    promptResp.text ||
    `Editorial album cover art inspired by ${params.trackTitle} by ${params.artistName}, warm sunset amber and deep indigo studio atmosphere, no text`
  ).trim();

  const imgResp = await ai.models.generateContent({
    model: 'gemini-3.1-flash-lite-image',
    contents: { parts: [{ text: artPrompt }] },
    config: { imageConfig: { aspectRatio: '3:4' } },
  });

  let savedCoverUrl: string | null = null;
  for (const part of imgResp.candidates?.[0]?.content?.parts || []) {
    if (part.inlineData?.data) {
      const mime = part.inlineData.mimeType || 'image/png';
      const ext = mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : 'png';
      const dir = path.resolve(process.cwd(), 'public', 'uploads', 'covers');
      fs.mkdirSync(dir, { recursive: true });
      const filename = `cover_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
      fs.writeFileSync(path.join(dir, filename), Buffer.from(part.inlineData.data, 'base64'));
      savedCoverUrl = `/uploads/covers/${filename}`;
      break;
    }
  }

  if (!savedCoverUrl) {
    throw new Error('Gemini image model did not return album cover artwork');
  }

  return {
    coverUrl: savedCoverUrl,
    sourceType: 'ai_generated',
    researchNote: researchNote.slice(0, 200),
    sources: sources.slice(0, 4),
  };
}

export interface GeneratedAdvertDraft {
  brandName: string;
  title: string;
  body: string;
  suggestedCode: string;
  imageUrl: string;
  imagePrompt: string;
  sourceUrls: Array<{ title: string; uri: string }>;
}

export async function generateRadioAdvertWithGemini(params: {
  topic: string;
  brandName?: string;
  claimCode?: string;
}): Promise<GeneratedAdvertDraft> {
  const ai = getAiClient();

  // Step 1: Pull real information from the internet via Google Search grounding
  const researchResp = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Research current products, promotions, retail highlights, and brand positioning in Zambia for: "${params.topic}"${
      params.brandName ? ` (Brand: ${params.brandName})` : ''
    }. Summarize the key verifiable selling points, packaging or product look, and shopper appeal concisely.`,
    config: {
      tools: [{ googleSearch: {} }],
    },
  });

  const researchSummary = (researchResp.text || params.topic).trim();
  const chunks = researchResp.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  const sourceUrls: Array<{ title: string; uri: string }> = [];
  const seenUris = new Set<string>();
  for (const c of chunks) {
    const uri = (c as { web?: { uri?: string; title?: string } })?.web?.uri;
    const title = (c as { web?: { uri?: string; title?: string } })?.web?.title;
    if (uri && !seenUris.has(uri)) {
      seenUris.add(uri);
      sourceUrls.push({ title: title || uri, uri });
    }
  }

  // Step 2: Structure crisp advert copy and art direction from the grounded research
  const copyResp = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Based on this internet research about a brand/product promotion for Zambian shoppers on Zoin Radio:
${researchSummary}

Requested topic: ${params.topic}
${params.brandName ? `Brand override: ${params.brandName}` : ''}
${params.claimCode ? `Promo code override: ${params.claimCode}` : ''}

Produce JSON for a mobile radio player visual advert slide:
- brandName: clean brand name
- title: punchy 3-7 word advert headline
- body: concise 1-2 sentence promo copy mentioning why shoppers love it
- suggestedCode: crisp uppercase promo code 6-10 alphanumeric characters (use override if given)
- imagePrompt: rich visual commercial photography/poster prompt in warm dark-obsidian & amber-emerald lighting, NO text or words rendered inside the image`,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          brandName: { type: Type.STRING },
          title: { type: Type.STRING },
          body: { type: Type.STRING },
          suggestedCode: { type: Type.STRING },
          imagePrompt: { type: Type.STRING },
        },
        required: ['brandName', 'title', 'body', 'suggestedCode', 'imagePrompt'],
      },
    },
  });

  const structured = JSON.parse((copyResp.text || '{}').trim()) as {
    brandName?: string;
    title?: string;
    body?: string;
    suggestedCode?: string;
    imagePrompt?: string;
  };

  // Step 3: Generate bespoke commercial advert artwork with Gemini image model
  const imagePrompt = `${
    structured.imagePrompt || `Commercial advertising product poster for ${params.topic}`
  }. Vertical portrait composition, moody luxury studio lighting with warm amber and emerald rim accents, ultra-clean commercial photography aesthetic, zero embedded text.`;

  const imgResp = await ai.models.generateContent({
    model: 'gemini-3.1-flash-lite-image',
    contents: {
      parts: [{ text: imagePrompt }],
    },
    config: {
      imageConfig: {
        aspectRatio: '3:4',
      },
    },
  });

  let savedImageUrl: string | null = null;
  for (const part of imgResp.candidates?.[0]?.content?.parts || []) {
    if (part.inlineData?.data) {
      const mime = part.inlineData.mimeType || 'image/png';
      const ext = mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : 'png';
      const dir = path.resolve(process.cwd(), 'public', 'uploads', 'adverts');
      fs.mkdirSync(dir, { recursive: true });
      const filename = `advert_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
      fs.writeFileSync(path.join(dir, filename), Buffer.from(part.inlineData.data, 'base64'));
      savedImageUrl = `/uploads/adverts/${filename}`;
      break;
    }
  }

  if (!savedImageUrl) {
    throw new Error('Gemini image model did not return an advert image');
  }

  return {
    brandName: (params.brandName || structured.brandName || 'Zoin Partner').trim(),
    title: (structured.title || params.topic).trim(),
    body: (structured.body || researchSummary.slice(0, 160)).trim(),
    suggestedCode: (params.claimCode || structured.suggestedCode || 'ZOINAD26').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 12),
    imageUrl: savedImageUrl,
    imagePrompt,
    sourceUrls: sourceUrls.slice(0, 4),
  };
}

const adminTools: FunctionDeclaration[] = [
  {
    name: 'get_platform_summary',
    description: 'Get live platform summary: active campaigns, pending approvals, pending cash-outs, backed liability, and under-review receipts.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'approve_campaign',
    description: 'Approve a paid campaign so it goes live for shoppers.',
    parameters: {
      type: Type.OBJECT,
      properties: { campaignId: { type: Type.INTEGER, description: 'ID of the paid campaign to approve' } },
      required: ['campaignId'],
    },
  },
  {
    name: 'settle_marketplace_round',
    description: 'Settle and close an open marketplace item bidding round, awarding winners and refunding losers.',
    parameters: {
      type: Type.OBJECT,
      properties: { itemId: { type: Type.INTEGER, description: 'ID of the marketplace item' } },
      required: ['itemId'],
    },
  },
  {
    name: 'settle_campaign',
    description: 'Settle a campaign and move remaining campaign GBuzz balances into shopper Main wallets.',
    parameters: {
      type: Type.OBJECT,
      properties: { campaignId: { type: Type.INTEGER, description: 'ID of the campaign to settle' } },
      required: ['campaignId'],
    },
  },
  {
    name: 'update_setting',
    description: 'Update an admin-configurable platform rate, cap, or fee in the settings table.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        key: { type: Type.STRING, description: 'Settings key (e.g. management_fee_pct, daily_scan_cap, radio_gbuzz_per_min)' },
        value: { type: Type.STRING, description: 'New string/numeric value' },
      },
      required: ['key', 'value'],
    },
  },
  {
    name: 'create_radio_advert_from_web',
    description: 'Research a brand/product on the internet using live web search, generate a radio advert image and copy with AI, and post it live onto Zoin Radio with an optional claimable Juzzup promo code.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        topic: { type: Type.STRING, description: 'Product, brand, or campaign topic to look up on the internet (e.g. "Trade Kings Boom Detergent Zambia")' },
        brandName: { type: Type.STRING, description: 'Optional brand display name' },
        campaignId: { type: Type.INTEGER, description: 'Optional active campaign ID to fund Juzzup rewards when users claim the advert code' },
        claimCode: { type: Type.STRING, description: 'Optional claimable promo code shown inside the radio advert' },
        juzzupReward: { type: Type.INTEGER, description: 'Juzzup granted when a listener claims the code (default 1)' },
      },
      required: ['topic'],
    },
  },
  {
    name: 'list_tracks_and_covers',
    description: 'List tracks and playlists in the music catalog with their IDs, titles, artists, genres, and current cover_image_url so you can see which album covers are missing or need online image URLs.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'find_and_set_album_cover',
    description: 'Find a related image URL online FIRST and paste that HTTPS URL onto a track or playlist album cover. Only generates an AI cover as fallback if no verified online image URL is found (unless forceGenerate is true).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        trackId: { type: Type.INTEGER, description: 'ID of the track to update (preferred if updating a song cover)' },
        playlistId: { type: Type.INTEGER, description: 'ID of the playlist to update (if updating a playlist cover)' },
        trackTitle: { type: Type.STRING, description: 'Song title to match by name if trackId is not known' },
        searchQuery: { type: Type.STRING, description: 'Optional search query to find related online images (e.g. artist name, song title, or visual theme)' },
        directImageUrl: { type: Type.STRING, description: 'Optional verified https:// image URL to paste directly onto the album cover' },
        forceGenerate: { type: Type.BOOLEAN, description: 'Default false. Keep false so online image search runs FIRST before any AI image generation.' },
      },
    },
  },
  {
    name: 'fill_missing_album_covers',
    description: 'Check all tracks missing album covers, search online FIRST for related image URLs and paste them onto cover_image_url, and fall back to AI generation only when no verified online URL is found.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        includeExisting: { type: Type.BOOLEAN, description: 'If true, refreshes covers even on tracks that already have covers; default false (only missing covers).' },
      },
    },
  },
];

export async function runAdminAssistant(
  db: DatabaseSync,
  adminId: number,
  message: string
): Promise<{ reply: string; actionsExecuted: Array<{ name: string; args: Record<string, unknown>; result: unknown }> }> {
  const ai = getAiClient();
  const actionsExecuted: Array<{ name: string; args: Record<string, unknown>; result: unknown }> = [];

  const systemInstruction = `You are the zoin Admin Operations Assistant. You can inspect platform state, create web-researched image radio adverts, and search online for related album cover image URLs to paste onto tracks and playlists.
CRITICAL PRIORITY RULE FOR ALBUM COVERS: Whenever the admin asks to find, set, fix, fill, or generate album covers, you MUST prioritize checking online FIRST for related real image URLs and pasting those verified URLs onto the cover_image_url (via find_and_set_album_cover or fill_missing_album_covers with forceGenerate=false). Only fall back to generating an AI image when no verified online image URL is found (or when the admin explicitly demands AI generation only).
Always inspect tracks with list_tracks_and_covers if you need IDs or titles, execute the whitelisted tools, and include the pasted cover image URL and whether it came from online search (web_url) or AI fallback (ai_generated) in your concise reply.`;

  const contents: Array<Record<string, unknown>> = [{ role: 'user', parts: [{ text: message }] }];
  let finalReply = 'Completed requested action.';

  for (let turn = 0; turn < 5; turn += 1) {
    const resp = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: contents as never,
      config: {
        systemInstruction,
        tools: [{ functionDeclarations: adminTools }],
      },
    });

    const functionCalls = resp.functionCalls;
    if (!functionCalls || functionCalls.length === 0) {
      finalReply = resp.text || (actionsExecuted.length ? 'Completed requested action.' : 'How can I help manage zoin today?');
      break;
    }

    const prevContent = resp.candidates?.[0]?.content;
    if (prevContent) {
      contents.push(prevContent as unknown as Record<string, unknown>);
    }

    const functionResponses: Array<Record<string, unknown>> = [];

    for (const fc of functionCalls) {
      const args = (fc.args || {}) as Record<string, unknown>;
      let toolResult: unknown;
      try {
        if (fc.name === 'get_platform_summary') {
          const liability = getBackedLiabilitySummary(db);
          const pendingCampaigns = db.prepare(`SELECT id, title, brand_name, budget_kwacha FROM campaigns WHERE status = 'paid_pending_approval'`).all();
          const pendingReceipts = (db.prepare(`SELECT COUNT(*) as c FROM receipts WHERE status = 'under_review'`).get() as { c: number }).c;
          const pendingCashouts = (db.prepare(`SELECT COUNT(*) as c FROM cashout_requests WHERE status = 'pending'`).get() as { c: number }).c;
          const openItems = db.prepare(`SELECT id, title, quantity, round_number FROM marketplace_items WHERE status = 'open'`).all();
          toolResult = { liability, pendingCampaigns, pendingReceipts, pendingCashouts, openItems };
        } else if (fc.name === 'approve_campaign') {
          approveCampaign(db, adminId, Number(args.campaignId));
          toolResult = { ok: true, campaignId: Number(args.campaignId) };
        } else if (fc.name === 'settle_marketplace_round') {
          toolResult = closeMarketplaceRound(db, { itemId: Number(args.itemId), actorUserId: adminId, actorRole: 'admin_ai' });
        } else if (fc.name === 'settle_campaign') {
          toolResult = settleCampaign(db, Number(args.campaignId), adminId);
        } else if (fc.name === 'update_setting') {
          const key = String(args.key);
          const value = String(args.value);
          const exists = db.prepare('SELECT key FROM settings WHERE key = ?').get(key);
          if (!exists) throw new Error(`Unknown setting key: ${key}`);
          db.prepare(`UPDATE settings SET value = ?, updated_at = datetime('now') WHERE key = ?`).run(value, key);
          toolResult = { ok: true, key, value };
        } else if (fc.name === 'create_radio_advert_from_web') {
          const topic = String(args.topic || '');
          const draft = await generateRadioAdvertWithGemini({
            topic,
            brandName: args.brandName ? String(args.brandName) : undefined,
            claimCode: args.claimCode ? String(args.claimCode) : undefined,
          });
          const targetCampaignId = args.campaignId
            ? Number(args.campaignId)
            : ((db.prepare(`SELECT id FROM campaigns WHERE status = 'active' ORDER BY id ASC LIMIT 1`).get() as { id: number } | undefined)?.id ?? null);
          const rewardAmt = Math.max(1, Number(args.juzzupReward || 1));
          const ins = db.prepare(`
            INSERT INTO radio_adverts (campaign_id, brand_name, title, body, image_url, claim_code, juzzup_reward, source_urls_json, ai_prompt, is_active, created_by)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
          `).run(
            targetCampaignId,
            draft.brandName,
            draft.title,
            draft.body,
            draft.imageUrl,
            draft.suggestedCode,
            rewardAmt,
            JSON.stringify(draft.sourceUrls),
            draft.imagePrompt,
            adminId
          );
          toolResult = {
            ok: true,
            advertId: Number(ins.lastInsertRowid),
            brandName: draft.brandName,
            title: draft.title,
            claimCode: draft.suggestedCode,
            imageUrl: draft.imageUrl,
            sources: draft.sourceUrls,
          };
        } else if (fc.name === 'list_tracks_and_covers') {
          const tracks = db
            .prepare(
              `SELECT t.id, t.title, t.genre, t.cover_image_url, a.name as artist_name, a.city as artist_city
               FROM tracks t JOIN artists a ON a.id = t.artist_id ORDER BY t.id DESC LIMIT 30`
            )
            .all();
          const playlists = db
            .prepare(
              `SELECT p.id, p.title, p.cover_image_url, u.display_name as curator_name
               FROM playlists p JOIN users u ON u.id = p.user_id ORDER BY p.id DESC LIMIT 20`
            )
            .all();
          toolResult = { tracks, playlists };
        } else if (fc.name === 'find_and_set_album_cover') {
          const playlistId = args.playlistId ? Number(args.playlistId) : null;
          const directImageUrl = args.directImageUrl ? String(args.directImageUrl).trim() : null;
          const searchQuery = args.searchQuery ? String(args.searchQuery).trim() : null;
          const forceGenerate = Boolean(args.forceGenerate);

          if (playlistId) {
            const pl = db
              .prepare(`SELECT id, title, description FROM playlists WHERE id = ?`)
              .get(playlistId) as { id: number; title: string; description: string | null } | undefined;
            if (!pl) throw new Error(`Playlist #${playlistId} not found`);

            let finalUrl: string;
            let sourceType: 'web_url' | 'ai_generated' = 'web_url';
            let sources: Array<{ title: string; uri: string }> = [];
            if (directImageUrl) {
              const verified = await verifyReachableImageUrl(directImageUrl);
              if (!verified) throw new Error('Provided directImageUrl could not be verified as a reachable HTTPS image');
              finalUrl = verified;
            } else {
              const found = await findOrGenerateAlbumCoverWithGemini({
                trackTitle: pl.title,
                artistName: 'Zambia Playlist',
                genre: 'Afro-Pop Playlist',
                city: 'Lusaka',
                searchQuery: searchQuery || pl.title,
                forceGenerate,
              });
              finalUrl = found.coverUrl;
              sourceType = found.sourceType;
              sources = found.sources;
            }
            db.prepare('UPDATE playlists SET cover_image_url = ? WHERE id = ?').run(finalUrl, pl.id);
            toolResult = { ok: true, targetType: 'playlist', id: pl.id, title: pl.title, coverUrl: finalUrl, sourceType, sources };
          } else {
            let tr = args.trackId
              ? (db
                  .prepare(
                    `SELECT t.id, t.title, t.genre, a.name as artist_name, a.city as artist_city
                     FROM tracks t JOIN artists a ON a.id = t.artist_id WHERE t.id = ?`
                  )
                  .get(Number(args.trackId)) as
                  | { id: number; title: string; genre: string | null; artist_name: string; artist_city: string }
                  | undefined)
              : undefined;
            if (!tr && args.trackTitle) {
              const needle = `%${String(args.trackTitle).trim()}%`;
              tr = db
                .prepare(
                  `SELECT t.id, t.title, t.genre, a.name as artist_name, a.city as artist_city
                   FROM tracks t JOIN artists a ON a.id = t.artist_id WHERE lower(t.title) LIKE lower(?) LIMIT 1`
                )
                .get(needle) as
                | { id: number; title: string; genre: string | null; artist_name: string; artist_city: string }
                | undefined;
            }
            if (!tr) throw new Error('Track not found. Call list_tracks_and_covers first to pick a valid trackId.');

            let finalUrl: string;
            let sourceType: 'web_url' | 'ai_generated' = 'web_url';
            let sources: Array<{ title: string; uri: string }> = [];
            if (directImageUrl) {
              const verified = await verifyReachableImageUrl(directImageUrl);
              if (!verified) throw new Error('Provided directImageUrl could not be verified as a reachable HTTPS image');
              finalUrl = verified;
            } else {
              const found = await findOrGenerateAlbumCoverWithGemini({
                trackTitle: tr.title,
                artistName: tr.artist_name,
                genre: tr.genre,
                city: tr.artist_city,
                searchQuery,
                forceGenerate,
              });
              finalUrl = found.coverUrl;
              sourceType = found.sourceType;
              sources = found.sources;
            }
            db.prepare('UPDATE tracks SET cover_image_url = ? WHERE id = ?').run(finalUrl, tr.id);
            toolResult = {
              ok: true,
              targetType: 'track',
              id: tr.id,
              title: tr.title,
              artistName: tr.artist_name,
              coverUrl: finalUrl,
              sourceType,
              sources,
            };
          }
        } else if (fc.name === 'fill_missing_album_covers') {
          const includeExisting = Boolean(args.includeExisting);
          const candidates = db
            .prepare(
              `SELECT t.id, t.title, t.genre, a.name as artist_name, a.city as artist_city
               FROM tracks t JOIN artists a ON a.id = t.artist_id
               ${includeExisting ? '' : "WHERE t.cover_image_url IS NULL OR trim(t.cover_image_url) = ''"}
               ORDER BY t.id ASC LIMIT 10`
            )
            .all() as Array<{ id: number; title: string; genre: string | null; artist_name: string; artist_city: string }>;

          const updated: Array<{
            trackId: number;
            title: string;
            artistName: string;
            coverUrl: string;
            sourceType: 'web_url' | 'ai_generated';
          }> = [];
          let webUrlCount = 0;
          let aiGeneratedCount = 0;

          for (const tr of candidates) {
            const found = await findOrGenerateAlbumCoverWithGemini({
              trackTitle: tr.title,
              artistName: tr.artist_name,
              genre: tr.genre,
              city: tr.artist_city,
            });
            db.prepare('UPDATE tracks SET cover_image_url = ? WHERE id = ?').run(found.coverUrl, tr.id);
            if (found.sourceType === 'web_url') webUrlCount += 1;
            else aiGeneratedCount += 1;
            updated.push({
              trackId: tr.id,
              title: tr.title,
              artistName: tr.artist_name,
              coverUrl: found.coverUrl,
              sourceType: found.sourceType,
            });
          }

          toolResult = {
            ok: true,
            updatedCount: updated.length,
            webUrlCount,
            aiGeneratedCount,
            updated,
          };
        } else {
          throw new Error(`Action ${fc.name} is not whitelisted`);
        }

        writeAuditLog(
          db,
          adminId,
          'admin_ai',
          `AI_${fc.name.toUpperCase()}`,
          'ai_assistant',
          String(args.campaignId || args.itemId || args.trackId || args.playlistId || args.key || args.topic || 'summary'),
          { args, result: toolResult }
        );
      } catch (err) {
        toolResult = { error: err instanceof Error ? err.message : 'Execution failed' };
      }

      actionsExecuted.push({ name: fc.name || 'unknown', args, result: toolResult });
      functionResponses.push({
        functionResponse: {
          id: fc.id,
          name: fc.name,
          response: { result: toolResult },
        },
      });
    }

    contents.push({ role: 'user', parts: functionResponses });
  }

  return {
    reply: finalReply,
    actionsExecuted,
  };
}

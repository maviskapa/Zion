import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { DatabaseSync } from 'node:sqlite';

const execFileAsync = promisify(execFile);

export interface EmbeddedAudioMeta {
  title?: string;
  artistName?: string;
  albumName?: string;
  genre?: string;
  releaseYear?: number;
  bpm?: number;
  coverImageUrl?: string;
}

export interface OptimizedAudioResult {
  audioUrl: string;
  lowDataAudioUrl: string | null;
  durationSec: number | null;
  originalBytes: number;
  optimizedBytes: number;
  lowDataBytes: number | null;
  optimized: boolean;
  embeddedMeta?: EmbeddedAudioMeta;
}

export async function extractEmbeddedAudioMetadata(
  filePath: string,
  uploadsDir: string
): Promise<EmbeddedAudioMeta> {
  const out: EmbeddedAudioMeta = {};
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', filePath],
      { timeout: 10000 }
    );
    const parsed = JSON.parse(stdout || '{}') as {
      format?: { tags?: Record<string, string> };
      streams?: Array<{
        index?: number;
        codec_type?: string;
        codec_name?: string;
        disposition?: { attached_pic?: number };
        tags?: Record<string, string>;
      }>;
    };

    const rawTags: Record<string, string> = {};
    const collectTags = (src?: Record<string, string>) => {
      if (!src) return;
      for (const [k, v] of Object.entries(src)) {
        if (typeof v === 'string' && v.trim()) {
          rawTags[k.toLowerCase()] = v.trim();
        }
      }
    };
    collectTags(parsed.format?.tags);
    for (const s of parsed.streams || []) {
      collectTags(s.tags);
    }

    if (rawTags.title) out.title = rawTags.title;
    const artistVal = rawTags.artist || rawTags.album_artist || rawTags.performer || rawTags.composer;
    if (artistVal) out.artistName = artistVal;
    if (rawTags.album) out.albumName = rawTags.album;
    if (rawTags.genre) out.genre = rawTags.genre;

    const yearRaw = rawTags.date || rawTags.year || rawTags.tyer || rawTags.tdrc;
    if (yearRaw) {
      const m = /(19[5-9]\d|20\d{2}|2100)/.exec(yearRaw);
      if (m) out.releaseYear = Number.parseInt(m[1], 10);
    }

    const bpmRaw = rawTags.bpm || rawTags.tbpm || rawTags.tmpo;
    if (bpmRaw) {
      const bpmNum = Math.round(Number.parseFloat(bpmRaw));
      if (Number.isFinite(bpmNum) && bpmNum >= 55 && bpmNum <= 220) {
        out.bpm = bpmNum;
      }
    }

    const picStream = (parsed.streams || []).find(
      (s) =>
        s.codec_type === 'video' &&
        (s.disposition?.attached_pic === 1 ||
          s.codec_name === 'mjpeg' ||
          s.codec_name === 'png' ||
          s.codec_name === 'webp')
    );

    if (picStream) {
      const resolvedUploads = path.resolve(uploadsDir);
      const coversDir = path.join(resolvedUploads, 'covers');
      fs.mkdirSync(coversDir, { recursive: true });
      const covFilename = `cov_${crypto.randomUUID()}.jpg`;
      const covPath = path.join(coversDir, covFilename);
      try {
        await execFileAsync(
          'ffmpeg',
          ['-y', '-i', filePath, '-map', `0:${picStream.index ?? 'v:0'}`, '-frames:v', '1', '-q:v', '2', covPath],
          { timeout: 10000 }
        );
        if (fs.existsSync(covPath) && fs.statSync(covPath).size > 512) {
          out.coverImageUrl = `/uploads/covers/${covFilename}`;
        } else {
          fs.rmSync(covPath, { force: true });
        }
      } catch {
        fs.rmSync(covPath, { force: true });
      }
    }
  } catch {
    // Non-fatal if metadata extraction fails
  }
  return out;
}

export async function probeAudioDurationSec(filePath: string): Promise<number | null> {
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', filePath],
      { timeout: 10000 }
    );
    const val = Number.parseFloat(stdout.trim());
    return Number.isFinite(val) && val > 1 ? Math.round(val) : null;
  } catch {
    return null;
  }
}

export async function optimizeAudioForStreaming(
  sourcePublicUrl: string,
  uploadsDir: string
): Promise<OptimizedAudioResult> {
  const cleanRel = sourcePublicUrl.replace(/^\/uploads\//, '');
  const resolvedUploads = path.resolve(uploadsDir);
  const inputPath = path.resolve(resolvedUploads, cleanRel);

  if (!inputPath.startsWith(resolvedUploads + path.sep) || !fs.existsSync(inputPath)) {
    return {
      audioUrl: sourcePublicUrl,
      lowDataAudioUrl: null,
      durationSec: null,
      originalBytes: 0,
      optimizedBytes: 0,
      lowDataBytes: null,
      optimized: false,
    };
  }

  const originalBytes = fs.statSync(inputPath).size;
  const [durationSec, embeddedMeta] = await Promise.all([
    probeAudioDurationSec(inputPath),
    extractEmbeddedAudioMetadata(inputPath, uploadsDir),
  ]);
  if (originalBytes < 4096 || durationSec === null) {
    return {
      audioUrl: sourcePublicUrl,
      lowDataAudioUrl: null,
      durationSec,
      originalBytes,
      optimizedBytes: originalBytes,
      lowDataBytes: null,
      optimized: false,
      embeddedMeta,
    };
  }

  const musicDir = path.join(resolvedUploads, 'music');
  fs.mkdirSync(musicDir, { recursive: true });
  const id = crypto.randomUUID();
  const stdFilename = `std_${id}.m4a`;
  const lowFilename = `low_${id}.m4a`;
  const stdPath = path.join(musicDir, stdFilename);
  const lowPath = path.join(musicDir, lowFilename);

  try {
    // Standard 64kbps AAC-LC stereo fast-start stream with EBU R128 broadcast loudness normalization and preserved tags
    await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-i',
        inputPath,
        '-vn',
        '-map_metadata',
        '0',
        '-af',
        'loudnorm=I=-16:TP=-1.5:LRA=11',
        '-c:a',
        'aac',
        '-b:a',
        '64k',
        '-ac',
        '2',
        '-ar',
        '44100',
        '-movflags',
        '+faststart',
        stdPath,
      ],
      { timeout: 60000 }
    );

    // Ultra-low-data 20kbps mono AAC-LC fast-start stream (~150KB/min on 3G/mobile data)
    await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-i',
        inputPath,
        '-vn',
        '-map_metadata',
        '0',
        '-af',
        'loudnorm=I=-16:TP=-1.5:LRA=11',
        '-c:a',
        'aac',
        '-b:a',
        '20k',
        '-ac',
        '1',
        '-ar',
        '22050',
        '-movflags',
        '+faststart',
        lowPath,
      ],
      { timeout: 60000 }
    );

    const stdBytes = fs.existsSync(stdPath) ? fs.statSync(stdPath).size : 0;
    const lowBytes = fs.existsSync(lowPath) ? fs.statSync(lowPath).size : 0;

    if (stdBytes > 1024 && lowBytes > 512) {
      // Replace bulky raw upload with fast-start 64k stream when smaller or newly converted
      let finalStdUrl = `/uploads/music/${stdFilename}`;
      let finalStdBytes = stdBytes;

      if (stdBytes <= originalBytes * 1.05 || !inputPath.endsWith('.m4a')) {
        if (inputPath !== stdPath) {
          fs.rmSync(inputPath, { force: true });
        }
      } else {
        fs.rmSync(stdPath, { force: true });
        finalStdUrl = sourcePublicUrl;
        finalStdBytes = originalBytes;
      }

      return {
        audioUrl: finalStdUrl,
        lowDataAudioUrl: `/uploads/music/${lowFilename}`,
        durationSec,
        originalBytes,
        optimizedBytes: finalStdBytes,
        lowDataBytes: lowBytes,
        optimized: true,
        embeddedMeta,
      };
    }

    fs.rmSync(stdPath, { force: true });
    fs.rmSync(lowPath, { force: true });
  } catch {
    fs.rmSync(stdPath, { force: true });
    fs.rmSync(lowPath, { force: true });
  }

  return {
    audioUrl: sourcePublicUrl,
    lowDataAudioUrl: null,
    durationSec,
    originalBytes,
    optimizedBytes: originalBytes,
    lowDataBytes: null,
    optimized: false,
    embeddedMeta,
  };
}

let optimizationRunning = false;

export async function optimizeUnoptimizedTracks(
  db: DatabaseSync,
  uploadsDir: string
): Promise<{
  processedCount: number;
  savedBytes: number;
  tracks: Array<{ id: number; title: string; originalBytes: number; optimizedBytes: number; lowDataBytes: number | null }>;
}> {
  if (optimizationRunning) {
    return { processedCount: 0, savedBytes: 0, tracks: [] };
  }
  optimizationRunning = true;
  const results: Array<{ id: number; title: string; originalBytes: number; optimizedBytes: number; lowDataBytes: number | null }> = [];
  let totalSaved = 0;

  try {
    const rows = db
      .prepare(
        `SELECT id, title, audio_url, duration_sec
         FROM tracks
         WHERE audio_url IS NOT NULL
           AND audio_url LIKE '/uploads/%'
           AND (low_data_audio_url IS NULL OR trim(low_data_audio_url) = '')`
      )
      .all() as Array<{ id: number; title: string; audio_url: string; duration_sec: number }>;

    for (const row of rows) {
      const res = await optimizeAudioForStreaming(row.audio_url, uploadsDir);
      if (res.optimized) {
        db.prepare(
          `UPDATE tracks
           SET audio_url = ?, low_data_audio_url = ?, audio_size_bytes = ?, low_data_size_bytes = ?, duration_sec = COALESCE(?, duration_sec)
           WHERE id = ?`
        ).run(res.audioUrl, res.lowDataAudioUrl, res.optimizedBytes, res.lowDataBytes, res.durationSec, row.id);
        totalSaved += Math.max(0, res.originalBytes - res.optimizedBytes);
        results.push({
          id: row.id,
          title: row.title,
          originalBytes: res.originalBytes,
          optimizedBytes: res.optimizedBytes,
          lowDataBytes: res.lowDataBytes,
        });
      }
    }
  } finally {
    optimizationRunning = false;
  }

  return {
    processedCount: results.length,
    savedBytes: totalSaved,
    tracks: results,
  };
}

function parseWavPcmMono(wavBuf: Buffer): { sampleRate: number; channels: number; pcmStart: number; pcmEnd: number } {
  if (wavBuf.length < 44 || wavBuf.toString('ascii', 0, 4) !== 'RIFF') {
    throw new Error('Invalid WAV audio buffer');
  }
  const channels = wavBuf.readUInt16LE(22) || 1;
  const sampleRate = wavBuf.readUInt32LE(24) || 24000;
  let offset = 12;
  let pcmStart = 44;
  let pcmEnd = wavBuf.length;
  while (offset + 8 <= wavBuf.length) {
    const chunkId = wavBuf.toString('ascii', offset, offset + 4);
    const chunkSize = wavBuf.readUInt32LE(offset + 4);
    if (chunkId === 'data') {
      pcmStart = offset + 8;
      pcmEnd = Math.min(wavBuf.length, pcmStart + chunkSize);
      break;
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }
  return { sampleRate, channels, pcmStart, pcmEnd };
}

export function encodePcm16Wav(samples: Int16Array, sampleRate = 24000): Buffer {
  const byteLength = samples.length * 2;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + byteLength, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // Mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(byteLength, 40);
  return Buffer.concat([header, Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength)]);
}

export function trimWavAudioBase64(
  wavBase64: string,
  startSec: number,
  endSec?: number | null
): { audioBase64: string; durationSec: number; originalDurationSec: number } {
  const buf = Buffer.from(wavBase64, 'base64');
  const { sampleRate, channels, pcmStart, pcmEnd } = parseWavPcmMono(buf);
  const bytesPerSample = 2 * channels;
  const totalFrames = Math.floor((pcmEnd - pcmStart) / bytesPerSample);
  const origDuration = totalFrames / sampleRate;

  const sFrame = Math.max(0, Math.min(totalFrames - 1, Math.floor(Math.max(0, startSec) * sampleRate)));
  const eFrame =
    typeof endSec === 'number' && Number.isFinite(endSec) && endSec > startSec
      ? Math.max(sFrame + Math.floor(0.25 * sampleRate), Math.min(totalFrames, Math.floor(endSec * sampleRate)))
      : totalFrames;

  const outSamples = new Int16Array(Math.max(1, eFrame - sFrame));
  for (let i = 0; i < outSamples.length; i += 1) {
    const pos = pcmStart + (sFrame + i) * bytesPerSample;
    outSamples[i] = pos + 1 < pcmEnd ? buf.readInt16LE(pos) : 0;
  }

  // Smooth 15ms fade-in/out to prevent clicks after splicing
  const fadeFrames = Math.min(Math.floor(sampleRate * 0.015), Math.floor(outSamples.length / 4));
  for (let i = 0; i < fadeFrames; i += 1) {
    const g = i / Math.max(1, fadeFrames);
    outSamples[i] = Math.round(outSamples[i] * g);
    outSamples[outSamples.length - 1 - i] = Math.round(outSamples[outSamples.length - 1 - i] * g);
  }

  const outWav = encodePcm16Wav(outSamples, sampleRate);
  return {
    audioBase64: outWav.toString('base64'),
    durationSec: Math.max(1, Math.round(outSamples.length / sampleRate)),
    originalDurationSec: Math.max(1, Math.round(origDuration)),
  };
}

export function mixVoiceWithMusicBedWav(
  voiceWavBase64: string,
  options?: {
    bedPreset?: 'none' | 'afropop' | 'corporate' | 'acoustic';
    bedLevel?: number; // 0..0.5
    autoDuck?: boolean;
    addSweeper?: boolean;
  }
): { audioBase64: string; durationSec: number } {
  const buf = Buffer.from(voiceWavBase64, 'base64');
  const { sampleRate, channels, pcmStart, pcmEnd } = parseWavPcmMono(buf);
  const bytesPerSample = 2 * channels;
  const voiceFrames = Math.floor((pcmEnd - pcmStart) / bytesPerSample);
  const sweeperFrames = options?.addSweeper ? Math.floor(sampleRate * 0.85) : 0;
  const tailFrames = options?.bedPreset && options.bedPreset !== 'none' ? Math.floor(sampleRate * 0.9) : 0;
  const totalFrames = sweeperFrames + voiceFrames + tailFrames;

  const out = new Int16Array(totalFrames);
  const bedPreset = options?.bedPreset || 'afropop';
  const baseBedGain = bedPreset === 'none' ? 0 : Math.max(0, Math.min(0.45, options?.bedLevel ?? 0.16));
  const autoDuck = options?.autoDuck !== false;

  // Envelope tracker for smooth music bed auto-ducking whenever presenter speaks
  let speechEnv = 0;
  const attack = 0.012;
  const release = 0.0008;

  for (let i = 0; i < totalFrames; i += 1) {
    const t = i / sampleRate;
    let voiceSample = 0;
    const vIdx = i - sweeperFrames;
    if (vIdx >= 0 && vIdx < voiceFrames) {
      const pos = pcmStart + vIdx * bytesPerSample;
      voiceSample = pos + 1 < pcmEnd ? buf.readInt16LE(pos) / 32768 : 0;
    }

    const absV = Math.abs(voiceSample);
    speechEnv = absV > speechEnv ? speechEnv + attack * (absV - speechEnv) : speechEnv + release * (absV - speechEnv);

    // Warm station chime sweeper in first 0.85s when requested
    let sweeperSample = 0;
    if (sweeperFrames > 0 && i < sweeperFrames) {
      const p = i / sweeperFrames;
      const env = Math.sin(Math.PI * p);
      const chordFreq = p < 0.33 ? 523.25 : p < 0.66 ? 659.25 : 783.99;
      sweeperSample = Math.sin(2 * Math.PI * chordFreq * t) * env * 0.22;
    }

    // Royalty-free synthesized rhythmic/chord bed
    let bedSample = 0;
    if (baseBedGain > 0) {
      const beatPhase = (t * 2) % 1; // 120 BPM groove
      const kickEnv = Math.exp(-beatPhase * 12);
      const chordStep = Math.floor(t / 1.5) % 4;
      const roots =
        bedPreset === 'corporate'
          ? [261.63, 329.63, 392.0, 293.66]
          : bedPreset === 'acoustic'
          ? [220.0, 277.18, 329.63, 246.94]
          : [196.0, 246.94, 293.66, 220.0];
      const f = roots[chordStep];
      const harmonic =
        bedPreset === 'corporate'
          ? 0.55 * Math.sin(2 * Math.PI * f * t) + 0.3 * Math.sin(2 * Math.PI * f * 1.5 * t)
          : bedPreset === 'acoustic'
          ? 0.65 * Math.sin(2 * Math.PI * f * t) + 0.25 * Math.sin(2 * Math.PI * f * 2 * t) * Math.exp(-((t * 4) % 1) * 4)
          : 0.5 * Math.sin(2 * Math.PI * 58 * t) * kickEnv + 0.35 * Math.sin(2 * Math.PI * f * t) + 0.2 * Math.sin(2 * Math.PI * f * 1.25 * t);

      const duckFactor = autoDuck ? Math.max(0.24, 1 - Math.min(1, speechEnv * 5.5) * 0.76) : 1;
      const fadeTail = i > totalFrames - sampleRate * 0.6 ? Math.max(0, (totalFrames - i) / (sampleRate * 0.6)) : 1;
      bedSample = harmonic * baseBedGain * duckFactor * fadeTail;
    }

    const mixed = Math.max(-0.98, Math.min(0.98, voiceSample + bedSample + sweeperSample));
    out[i] = Math.round(mixed * 32767);
  }

  return {
    audioBase64: encodePcm16Wav(out, sampleRate).toString('base64'),
    durationSec: Math.max(1, Math.round(totalFrames / sampleRate)),
  };
}


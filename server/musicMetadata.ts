import { normalizeCanonicalGenre } from '../shared/musicGenres.ts';

/**
 * Online music metadata search and genre designation engine.
 * Searches online public music catalogs (Deezer, iTunes) to enrich
 * genres, albums, cover artwork, and release years while preserving
 * admin-provided track titles and artist names and rejecting UUID/hash strings.
 */

export interface EmbeddedMetaHint {
  title?: string;
  artistName?: string;
  albumName?: string;
  genre?: string;
  releaseYear?: number;
  bpm?: number;
  coverImageUrl?: string;
}

export interface EnrichedTrackMeta {
  fileName: string;
  title: string;
  artistName: string;
  artistCity: string;
  genre: string;
  albumName?: string;
  releaseYear?: number;
  bpm?: number;
  coverImageUrl?: string;
  source: 'embedded' | 'online' | 'local_heuristic';
}

const STRICT_UUID_RE = /^(?:(?:trk|std|low|cov)[_\-\s]+)?[0-9a-f]{8}[\s_-]?[0-9a-f]{4}[\s_-]?[0-9a-f]{4}[\s_-]?[0-9a-f]{4}[\s_-]?[0-9a-f]{12}$/i;
const STRICT_HEX_HASH_RE = /^(?:(?:trk|std|low|cov)[_\-\s]+)?[0-9a-f]{24,64}$/i;

export function isUuidOrHashString(str: string | null | undefined): boolean {
  if (!str) return true;
  const clean = str.trim();
  if (!clean) return true;
  if (STRICT_UUID_RE.test(clean) || STRICT_HEX_HASH_RE.test(clean)) return true;

  // Detect spaced/underscored hex-only UUID/hash groups containing digits and hex letters (no real words)
  const tokens = clean.split(/[\s_-]+/).filter(Boolean);
  if (tokens.length >= 4 && tokens.every((t) => /^[0-9a-f]{2,16}$/i.test(t)) && tokens.some((t) => /\d/.test(t))) {
    const joined = tokens.join('');
    if (joined.length >= 20) return true;
  }
  return false;
}

export function isPlaceholderTrackTitle(str: string | null | undefined): boolean {
  if (!str) return true;
  const clean = str.trim();
  if (!clean) return true;
  if (isUuidOrHashString(clean)) return true;
  const lower = clean.toLowerCase();
  return (
    lower === 'untitled track' ||
    lower === 'untitled' ||
    lower === 'zambian radio anthem' ||
    lower === 'unknown' ||
    lower === 'unknown track' ||
    lower === 'audio track' ||
    lower === 'audio_track'
  );
}

export function isPlaceholderArtistName(str: string | null | undefined): boolean {
  if (!str) return true;
  const clean = str.trim();
  if (!clean) return true;
  if (isUuidOrHashString(clean)) return true;
  const lower = clean.toLowerCase();
  return (
    lower === 'zambian artist' ||
    lower === 'unknown' ||
    lower === 'unknown artist' ||
    lower === 'various artists'
  );
}

export function sanitizeEmbeddedMeta(embedded?: EmbeddedMetaHint | null): EmbeddedMetaHint | undefined {
  if (!embedded) return undefined;
  const clean: EmbeddedMetaHint = {};
  if (embedded.title && !isPlaceholderTrackTitle(embedded.title)) {
    clean.title = embedded.title.trim();
  }
  if (embedded.artistName && !isPlaceholderArtistName(embedded.artistName)) {
    clean.artistName = embedded.artistName.trim();
  }
  if (embedded.albumName && !isUuidOrHashString(embedded.albumName)) {
    clean.albumName = embedded.albumName.trim();
  }
  if (embedded.genre && !isUuidOrHashString(embedded.genre)) {
    clean.genre = embedded.genre.trim();
  }
  if (embedded.releaseYear) clean.releaseYear = embedded.releaseYear;
  if (embedded.bpm) clean.bpm = embedded.bpm;
  if (embedded.coverImageUrl) clean.coverImageUrl = embedded.coverImageUrl;
  return clean;
}

export function cleanTrackFilename(filename: string): string {
  const withoutExt = filename.replace(/\.[a-zA-Z0-9]{2,5}$/, '').trim();
  if (!withoutExt || isUuidOrHashString(withoutExt)) {
    return '';
  }

  let working = withoutExt
    // Remove leading storage prefixes when attached to UUID/hex or underscore
    .replace(/^(?:trk|std|low|cov)[_-](?=[0-9a-f]{6,})/i, '')
    // Remove UUIDs with '-', '_', or space separators before converting '_' to spaces
    .replace(/(?:^|[\s_-])[0-9a-f]{8}[\s_-]?[0-9a-f]{4}[\s_-]?[0-9a-f]{4}[\s_-]?[0-9a-f]{4}[\s_-]?[0-9a-f]{12}(?=$|[\s_-])/gi, ' ')
    // Remove trailing/standalone 24-64 char hex hashes
    .replace(/(?:^|[\s_-])[0-9a-f]{24,64}(?=$|[\s_-])/gi, ' ')
    // Remove trailing 8-12 char alphanumeric file-hash suffixes (must contain both digit and letter, e.g. _816b82ff)
    .replace(/(?:[\s_-]+)(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,12}$/i, ' ')
    // Strip promo-only bracketed/parenthetical tags without deleting mix/feat descriptors
    .replace(/[\[(]\s*(?:official(?:\s+music)?\s*(?:video|audio|lyric\s+video|visualizer)|lyrics?|audio\s+only|hd|hq|4k|1080p|720p)\s*[\])]/gi, ' ')
    .replace(/\b(?:official\s+music\s+video|official\s+video|official\s+audio|lyric\s+video|visualizer|audio\s+only|1080p|720p)\b/gi, ' ')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[-–—\s]+|[-–—\s]+$/g, '')
    .trim();

  if (!working || working.length < 2 || isUuidOrHashString(working) || /^(?:trk|std|low|cov)$/i.test(working)) {
    return '';
  }
  return working;
}

export function extractReadableTrackFallback(filename?: string | null, fallbackIndex = 1): string {
  if (filename) {
    const cleaned = cleanTrackFilename(filename);
    if (cleaned && !isPlaceholderTrackTitle(cleaned)) {
      const parts = cleaned.split(/\s+[-–—]\s+/);
      if (parts.length >= 2) {
        const tail = parts.slice(1).join(' - ').trim();
        if (tail && !isPlaceholderTrackTitle(tail)) return tail;
      }
      return cleaned;
    }
  }
  return `Zambian Track #${fallbackIndex}`;
}

export function designateZambianGenre(artist: string, title: string, onlineGenre?: string): string {
  const combined = `${artist} ${title} ${onlineGenre || ''}`.toLowerCase();

  if (
    /chanda na kay|dope boys|76 drums|jemax|rich bizzy|40 ng['’]?ombe|b flow|general kanene|chifundo|zed beats/i.test(
      combined
    )
  ) {
    return 'Zed Beats';
  }

  if (
    /slapdee|chef 187|macky 2|bobby east|cleo ice queen|muzo|cinori xo|tim|krytic|drifta trek|hip[- ]?hop|rap|trap/i.test(
      combined
    )
  ) {
    return 'Zambian Hip-Hop';
  }

  if (
    /yo maps|daev|chile one|t-sean|roberto|jay rox|abel chungu|wezi|tiye p|afro[- ]?pop/i.test(
      combined
    )
  ) {
    return 'Zed Afro-Pop';
  }

  if (/afrobeats|afro beat/i.test(combined)) {
    return 'Afrobeats';
  }

  if (
    /pompi|ephraim|mag44|kings malembe|suwilanji|gospel|christian|worship|praise|hymn/i.test(
      combined
    )
  ) {
    return 'Gospel';
  }

  if (
    /kalindula|pk chishala|serenje|mulemena|amayenge|mashabe|folk|rhumba|tradition/i.test(
      combined
    )
  ) {
    return 'Kalindula';
  }

  if (/amapiano|piano mix|log drum/i.test(combined)) {
    return 'Amapiano';
  }

  if (/dancehall|reggae|riddim|patwa/i.test(combined)) {
    return 'Zed Dancehall';
  }

  if (/r&b|soul|acoustic/i.test(combined)) {
    return 'R&B / Soul';
  }

  if (/zamrock|witch|amanaz|ngozi|chrissy zebby|rock/i.test(combined)) {
    return 'Zamrock';
  }

  if (onlineGenre && onlineGenre !== 'Music' && onlineGenre !== 'Unknown' && onlineGenre !== 'Pop') {
    return normalizeCanonicalGenre(onlineGenre);
  }

  return 'Zed Beats';
}

function parseFilenameHeuristic(filename: string): { artistName: string; title: string; hasReadableTitle: boolean } {
  const cleaned = cleanTrackFilename(filename);
  if (!cleaned) {
    return {
      artistName: 'Zambian Artist',
      title: 'Untitled Track',
      hasReadableTitle: false,
    };
  }
  const parts = cleaned.split(/\s+[-–—]\s+/);
  if (parts.length >= 2) {
    const artist = parts[0].trim();
    const title = parts.slice(1).join(' - ').trim();
    return {
      artistName: artist && !isPlaceholderArtistName(artist) ? artist : 'Zambian Artist',
      title: title && !isPlaceholderTrackTitle(title) ? title : cleaned,
      hasReadableTitle: true,
    };
  }
  return {
    artistName: 'Zambian Artist',
    title: cleaned,
    hasReadableTitle: true,
  };
}

function normalizeTokenSet(value: string): Set<string> {
  return new Set(
    value
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 2)
  );
}

function titlesMatchLoosely(expectedTitle: string, candidateTitle: string): boolean {
  if (!expectedTitle || isPlaceholderTrackTitle(expectedTitle)) return true;
  const a = normalizeTokenSet(expectedTitle);
  const b = normalizeTokenSet(candidateTitle);
  if (a.size === 0 || b.size === 0) return false;
  let overlap = 0;
  for (const w of a) {
    if (b.has(w)) overlap += 1;
  }
  return overlap > 0 && overlap >= Math.min(a.size, b.size) * 0.5;
}

export async function searchOnlineTrackMetadata(
  filename: string,
  inputTitle?: string,
  inputArtist?: string,
  embedded?: EmbeddedMetaHint,
  options?: { includeOnlineCover?: boolean }
): Promise<EnrichedTrackMeta> {
  const allowOnlineCover = Boolean(options?.includeOnlineCover);
  const heuristic = parseFilenameHeuristic(filename);
  const safeEmbedded = sanitizeEmbeddedMeta(embedded);
  const embeddedTitle = safeEmbedded?.title;
  const embeddedArtist = safeEmbedded?.artistName;
  const embeddedAlbum = safeEmbedded?.albumName;
  const embeddedGenre = safeEmbedded?.genre ? normalizeCanonicalGenre(safeEmbedded.genre) : undefined;
  const embeddedYear = safeEmbedded?.releaseYear;
  const embeddedBpm = safeEmbedded?.bpm;
  const embeddedCover = safeEmbedded?.coverImageUrl?.trim();

  const cleanUserTitle = inputTitle && !isPlaceholderTrackTitle(inputTitle) ? inputTitle.trim() : undefined;
  const cleanUserArtist = inputArtist && !isPlaceholderArtistName(inputArtist) ? inputArtist.trim() : undefined;

  const baseTitle = cleanUserTitle || embeddedTitle || (heuristic.hasReadableTitle ? heuristic.title : 'Untitled Track');
  const baseArtist = cleanUserArtist || embeddedArtist || heuristic.artistName;

  const titleIsLocked = Boolean(cleanUserTitle || embeddedTitle || heuristic.hasReadableTitle);
  const artistIsLocked = Boolean(cleanUserArtist || embeddedArtist || heuristic.artistName !== 'Zambian Artist');

  // If embedded/user tags already supply clean title, artist, genre, and cover, skip network calls.
  if (titleIsLocked && artistIsLocked && embeddedGenre && embeddedCover) {
    return {
      fileName: filename,
      title: baseTitle,
      artistName: baseArtist,
      artistCity: 'Lusaka',
      genre: embeddedGenre,
      albumName: embeddedAlbum,
      releaseYear: embeddedYear,
      bpm: embeddedBpm,
      coverImageUrl: embeddedCover,
      source: 'embedded',
    };
  }

  // Never query public catalogs with placeholder or UUID-only strings (avoids hijacking titles with random hits)
  const cleanedQuery = cleanTrackFilename(filename);
  const hasSearchableTerm =
    !isPlaceholderTrackTitle(baseTitle) || Boolean(cleanedQuery);

  if (!hasSearchableTerm) {
    return {
      fileName: filename,
      title: baseTitle,
      artistName: baseArtist,
      artistCity: 'Lusaka',
      genre: embeddedGenre || designateZambianGenre(baseArtist, baseTitle),
      albumName: embeddedAlbum || 'Zoin Music Catalog',
      releaseYear: embeddedYear,
      bpm: embeddedBpm,
      coverImageUrl: embeddedCover,
      source: embeddedTitle || embeddedArtist || embeddedGenre ? 'embedded' : 'local_heuristic',
    };
  }

  const candidateQueries: string[] = [];
  if (!isPlaceholderArtistName(baseArtist) && !isPlaceholderTrackTitle(baseTitle)) {
    candidateQueries.push(`${baseArtist} ${baseTitle}`);
  }
  if (!isPlaceholderTrackTitle(baseTitle)) {
    candidateQueries.push(baseTitle);
  }
  if (cleanedQuery && !candidateQueries.includes(cleanedQuery)) {
    candidateQueries.push(cleanedQuery);
  }

  const parts = cleanedQuery.split(/\s+[-–—]\s+/);
  if (parts.length > 1) {
    const combo = `${parts[0]} ${parts[1]}`.trim();
    if (!candidateQueries.includes(combo)) candidateQueries.push(combo);
  }

  // 1. Query Deezer Public API
  for (const q of candidateQueries.slice(0, 3)) {
    if (!q || q.length < 3) continue;
    try {
      const res = await fetch(`https://api.deezer.com/search?q=${encodeURIComponent(q)}&limit=2`, {
        signal: AbortSignal.timeout(3500),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          data?: Array<{
            title?: string;
            artist?: { name?: string };
            album?: { id?: number; title?: string; cover_medium?: string; cover_big?: string };
          }>;
        };
        const hit = json.data?.[0];
        if (hit && hit.title && hit.artist?.name && titlesMatchLoosely(baseTitle, hit.title)) {
          let detectedGenre = '';
          let releaseYear: number | undefined = embeddedYear;
          if (hit.album?.id) {
            try {
              const albRes = await fetch(`https://api.deezer.com/album/${hit.album.id}`, {
                signal: AbortSignal.timeout(2500),
              });
              if (albRes.ok) {
                const albJson = (await albRes.json()) as {
                  genres?: { data?: Array<{ name?: string }> };
                  release_date?: string;
                };
                detectedGenre = albJson.genres?.data?.[0]?.name || '';
                if (!releaseYear && albJson.release_date) {
                  const yr = Number.parseInt(albJson.release_date.slice(0, 4), 10);
                  if (Number.isInteger(yr) && yr >= 1950 && yr <= 2100) releaseYear = yr;
                }
              }
            } catch {
              // ignore
            }
          }

          const resolvedTitle = titleIsLocked ? baseTitle : hit.title;
          const resolvedArtist = artistIsLocked ? baseArtist : hit.artist.name;
          const finalGenre = embeddedGenre || designateZambianGenre(resolvedArtist, resolvedTitle, detectedGenre);
          return {
            fileName: filename,
            title: resolvedTitle,
            artistName: resolvedArtist,
            artistCity: 'Lusaka',
            genre: finalGenre,
            albumName: embeddedAlbum || hit.album?.title || undefined,
            releaseYear,
            bpm: embeddedBpm,
            coverImageUrl: embeddedCover || (allowOnlineCover ? hit.album?.cover_big || hit.album?.cover_medium : undefined),
            source: titleIsLocked && artistIsLocked && embeddedGenre ? 'embedded' : 'online',
          };
        }
      }
    } catch {
      // try next
    }
  }

  // 2. Query iTunes Search API
  for (const q of candidateQueries.slice(0, 2)) {
    if (!q || q.length < 3) continue;
    try {
      const res = await fetch(
        `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=song&limit=2`,
        { signal: AbortSignal.timeout(3500) }
      );
      if (res.ok) {
        const json = (await res.json()) as {
          results?: Array<{
            trackName?: string;
            artistName?: string;
            collectionName?: string;
            primaryGenreName?: string;
            releaseDate?: string;
            artworkUrl100?: string;
          }>;
        };
        const hit = json.results?.[0];
        if (hit && hit.trackName && hit.artistName && titlesMatchLoosely(baseTitle, hit.trackName)) {
          const resolvedTitle = titleIsLocked ? baseTitle : hit.trackName;
          const resolvedArtist = artistIsLocked ? baseArtist : hit.artistName;
          const finalGenre = embeddedGenre || designateZambianGenre(resolvedArtist, resolvedTitle, hit.primaryGenreName);
          const hiResCover = hit.artworkUrl100 ? hit.artworkUrl100.replace('100x100bb', '600x600bb') : undefined;
          let releaseYear: number | undefined = embeddedYear;
          if (!releaseYear && hit.releaseDate) {
            const yr = Number.parseInt(hit.releaseDate.slice(0, 4), 10);
            if (Number.isInteger(yr) && yr >= 1950 && yr <= 2100) releaseYear = yr;
          }
          return {
            fileName: filename,
            title: resolvedTitle,
            artistName: resolvedArtist,
            artistCity: 'Lusaka',
            genre: finalGenre,
            albumName: embeddedAlbum || hit.collectionName || undefined,
            releaseYear,
            bpm: embeddedBpm,
            coverImageUrl: embeddedCover || (allowOnlineCover ? hiResCover : undefined),
            source: titleIsLocked && artistIsLocked && embeddedGenre ? 'embedded' : 'online',
          };
        }
      }
    } catch {
      // try next
    }
  }

  // 3. Fallback: Embedded tags or local heuristic & genre designation
  const fallbackGenre = embeddedGenre || designateZambianGenre(baseArtist, baseTitle);
  return {
    fileName: filename,
    title: baseTitle,
    artistName: baseArtist,
    artistCity: 'Lusaka',
    genre: fallbackGenre,
    albumName: embeddedAlbum || 'Zoin Music Catalog',
    releaseYear: embeddedYear,
    bpm: embeddedBpm,
    coverImageUrl: embeddedCover,
    source: embeddedTitle || embeddedArtist || embeddedGenre ? 'embedded' : 'local_heuristic',
  };
}

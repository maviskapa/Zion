/**
 * Online music metadata search and genre designation engine.
 * Searches online public music catalogs (Deezer, iTunes) to automatically identify
 * clean track titles, artist names, albums, cover artwork, and designate accurate genres
 * (e.g. Zed Beats, Zambian Hip-Hop, Zed Afro-Pop, Kalindula, Amapiano, Gospel).
 */

export interface EnrichedTrackMeta {
  fileName: string;
  title: string;
  artistName: string;
  artistCity: string;
  genre: string;
  albumName?: string;
  coverImageUrl?: string;
  source: 'online' | 'local_heuristic';
}

export function cleanTrackFilename(filename: string): string {
  return filename
    .replace(/\.[a-zA-Z0-9]{2,5}$/, '') // remove extension (.mp3, .m4a, etc.)
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ') // remove bracketed/parenthetical text like (Official Video), [HD], etc.
    .replace(/\b(official video|official audio|official music video|visualizer|lyric video|lyrics|audio only|1080p|720p)\b/gi, ' ')
    .replace(/[_\.]+/g, ' ') // replace underscores & dots with spaces
    .replace(/\b[0-9a-f]{8,}\b/gi, ' ') // remove trailing build/uuid hex hashes
    .replace(/\s+/g, ' ')
    .trim();
}

export function designateZambianGenre(artist: string, title: string, onlineGenre?: string): string {
  const combined = `${artist} ${title} ${onlineGenre || ''}`.toLowerCase();

  // 1. Specific artist & style signatures in Zambian music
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
    /yo maps|daev|chile one|t-sean|roberto|jay rox|abel chungu|wezi|tiye p|afro[- ]?pop|afrobeats|afro beat/i.test(
      combined
    )
  ) {
    return 'Zed Afro-Pop';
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

  // 2. Map online catalog genre if provided
  if (onlineGenre && onlineGenre !== 'Music' && onlineGenre !== 'Unknown' && onlineGenre !== 'Pop') {
    if (/hip[- ]?hop|rap/i.test(onlineGenre)) return 'Zambian Hip-Hop';
    if (/dance|afro/i.test(onlineGenre)) return 'Zed Afro-Pop';
    if (/gospel|christian/i.test(onlineGenre)) return 'Gospel';
    return onlineGenre;
  }

  return 'Zed Beats';
}

function parseFilenameHeuristic(filename: string): { artistName: string; title: string } {
  const cleaned = cleanTrackFilename(filename);
  const parts = cleaned.split(/\s*[-–—]\s*/);
  if (parts.length >= 2) {
    return {
      artistName: parts[0].trim() || 'Zambian Artist',
      title: parts.slice(1).join(' - ').trim() || cleaned,
    };
  }
  return {
    artistName: 'Zambian Artist',
    title: cleaned || 'Untitled Track',
  };
}

export async function searchOnlineTrackMetadata(
  filename: string,
  inputTitle?: string,
  inputArtist?: string
): Promise<EnrichedTrackMeta> {
  const heuristic = parseFilenameHeuristic(filename);
  const baseTitle = inputTitle?.trim() || heuristic.title;
  const baseArtist = inputArtist?.trim() || heuristic.artistName;

  const cleanedQuery = cleanTrackFilename(filename);
  const candidateQueries: string[] = [];

  if (baseArtist !== 'Zambian Artist' && baseTitle) {
    candidateQueries.push(`${baseArtist} ${baseTitle}`);
  }
  if (cleanedQuery) candidateQueries.push(cleanedQuery);

  const parts = cleanedQuery.split(/\s*[-–—]\s*/);
  if (parts.length > 1) {
    candidateQueries.push(`${parts[0]} ${parts[1]}`.trim());
    candidateQueries.push(parts[1].trim());
    candidateQueries.push(parts[0].trim());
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
        if (hit && hit.title && hit.artist?.name) {
          let detectedGenre = '';
          if (hit.album?.id) {
            try {
              const albRes = await fetch(`https://api.deezer.com/album/${hit.album.id}`, {
                signal: AbortSignal.timeout(2500),
              });
              if (albRes.ok) {
                const albJson = (await albRes.json()) as {
                  genres?: { data?: Array<{ name?: string }> };
                };
                detectedGenre = albJson.genres?.data?.[0]?.name || '';
              }
            } catch {
              // ignore
            }
          }

          const finalGenre = designateZambianGenre(hit.artist.name, hit.title, detectedGenre);
          return {
            fileName: filename,
            title: hit.title,
            artistName: hit.artist.name,
            artistCity: 'Lusaka',
            genre: finalGenre,
            albumName: hit.album?.title || undefined,
            coverImageUrl: hit.album?.cover_big || hit.album?.cover_medium || undefined,
            source: 'online',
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
            artworkUrl100?: string;
          }>;
        };
        const hit = json.results?.[0];
        if (hit && hit.trackName && hit.artistName) {
          const finalGenre = designateZambianGenre(hit.artistName, hit.trackName, hit.primaryGenreName);
          const hiResCover = hit.artworkUrl100 ? hit.artworkUrl100.replace('100x100bb', '600x600bb') : undefined;
          return {
            fileName: filename,
            title: hit.trackName,
            artistName: hit.artistName,
            artistCity: 'Lusaka',
            genre: finalGenre,
            albumName: hit.collectionName || undefined,
            coverImageUrl: hiResCover,
            source: 'online',
          };
        }
      }
    } catch {
      // try next
    }
  }

  // 3. Fallback: Intelligent local heuristic & genre designation
  const fallbackGenre = designateZambianGenre(baseArtist, baseTitle);
  return {
    fileName: filename,
    title: baseTitle,
    artistName: baseArtist,
    artistCity: 'Lusaka',
    genre: fallbackGenre,
    albumName: 'Zoin Music Catalog',
    source: 'local_heuristic',
  };
}

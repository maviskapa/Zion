export const CANONICAL_MUSIC_GENRES = [
  'Zed Afro-Pop',
  'Zed Beats',
  'Zambian Hip-Hop',
  'Kalindula',
  'Amapiano',
  'Gospel',
  'Zed Dancehall',
  'R&B / Soul',
  'Afrobeats',
  'Zamrock',
] as const;

export type CanonicalMusicGenre = (typeof CANONICAL_MUSIC_GENRES)[number];

export function normalizeCanonicalGenre(raw?: string | null): string {
  const val = (raw || '').trim();
  if (!val) return 'Zed Beats';
  const low = val.toLowerCase();

  if (low === 'zed afro-pop' || low === 'zed pop' || /afro[- ]?pop/i.test(low)) return 'Zed Afro-Pop';
  if (low === 'zed beats') return 'Zed Beats';
  if (low.includes('hip-hop') || low.includes('hip hop') || /\brap\b|\btrap\b/i.test(low)) {
    return 'Zambian Hip-Hop';
  }
  if (low.includes('kalindula') || /rhumba|folk/i.test(low)) return 'Kalindula';
  if (low.includes('amapiano')) return 'Amapiano';
  if (low.includes('gospel') || /worship|christian|praise/i.test(low)) return 'Gospel';
  if (low.includes('dancehall') || /reggae|riddim/i.test(low)) return 'Zed Dancehall';
  if (low.includes('r&b') || low.includes('soul') || low.includes('acoustic')) return 'R&B / Soul';
  if (low.includes('afrobeats') || low.includes('afro beat')) return 'Afrobeats';
  if (low.includes('zamrock') || low.includes('rhodesian') || /\brock\b/i.test(low)) return 'Zamrock';

  const exact = CANONICAL_MUSIC_GENRES.find((g) => g.toLowerCase() === low);
  return exact || 'Zed Beats';
}

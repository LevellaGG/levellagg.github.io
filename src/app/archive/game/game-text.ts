import type { Game } from './game.ts';

// Detect the platform from the link; `key` is the translation key of its name
export function linkSource(url: string): { cls: string; key: string } {
  const u = String(url).toLowerCase();
  if (u.includes('vkvideo.ru') || u.includes('vk.com/video') || u.includes('vk.ru/video')) return { cls: 'vkv', key: 'links.vkVideo' };
  if (u.includes('vk.com') || u.includes('vk.ru')) return { cls: 'vk', key: 'links.vk' };
  if (u.includes('youtu')) return { cls: 'yt', key: 'links.youtube' };
  if (u.includes('twitch')) return { cls: 'tw', key: 'links.twitch' };
  return { cls: '', key: 'links.generic' };
}

export function normalize(s: unknown): string {
  return String(s || '').toLowerCase().replace(/ё/g, 'е');
}

// Playthrough period, e.g. "Nov – Dec 2026", "Nov 2026 – Jan 2027", "Nov 2026 – now".
// `months` are the 12 short month names, `now` the word for an ongoing playthrough.
export function periodText(g: Game, months: readonly string[], now: string): string {
  const m = (n: number) => months[n - 1];
  const start = g.month ? m(g.month) : '';
  if (g.endMonth) {
    if (g.endYear === g.year) return `${start || '?'} – ${m(g.endMonth)} ${g.year}`;
    return `${[start, g.year].filter(Boolean).join(' ')} – ${m(g.endMonth)} ${g.endYear}`;
  }
  const s = [start, g.year].filter(Boolean).join(' ');
  return g.status === 'in_progress' ? `${s} – ${now}` : s;
}

// For sorting: playthrough start in months
export function startKey(g: Game): number {
  return g.year * 12 + (g.month || 0);
}

// Game title normalization for comparison: case, ё→е, whitespace
export function normalizeTitle(s: unknown): string {
  return String(s == null ? '' : s).toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
}

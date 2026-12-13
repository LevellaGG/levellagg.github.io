import type { Game, GameStatus } from './types.ts';

// Display order of statuses; labels are the `status.<id>` translation keys
export const STATUSES: readonly GameStatus[] = ['completed', 'in_progress', 'dropped', 'planned'];

// A link is safe only if it is http(s) or a local path
export function safeUrl(u: unknown): string {
  const s = String(u || '').trim();
  if (s.startsWith('/uploads/')) return s.slice(1); // relative path: works both locally and on the host
  return /^(https?:)?\/\//i.test(s) || s.startsWith('/') || s.startsWith('uploads/') ? s : '';
}

// Stable placeholder gradient derived from the game title
export function hashHue(str: string): number {
  let h = 0;
  for (const ch of String(str)) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  return h % 360;
}

export function placeholderStyle(title: string): string {
  // black screen with a neon grid; the glow position depends on the title
  const h = hashHue(title);
  const x = 20 + (h % 60), y = 20 + ((h * 7) % 60);
  return `background:
    radial-gradient(circle at ${x}% ${y}%, rgba(var(--neon-rgb), .22), transparent 55%),
    linear-gradient(rgba(var(--neon-rgb), .13) 1px, transparent 1px) 0 0 / 18px 18px,
    linear-gradient(90deg, rgba(var(--neon-rgb), .13) 1px, transparent 1px) 0 0 / 18px 18px,
    #000;`;
}

export function initials(title: string): string {
  const words = String(title).replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
  return (words.slice(0, 2).map(w => w[0]).join('') || '?').toUpperCase();
}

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

export function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

// Placeholder cover art for games without a cover image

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

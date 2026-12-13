// A link is safe only if it is http(s) or a local path
export function safeUrl(u: unknown): string {
  const s = String(u || '').trim();
  if (s.startsWith('/uploads/')) return s.slice(1); // relative path: works both locally and on the host
  return /^(https?:)?\/\//i.test(s) || s.startsWith('/') || s.startsWith('uploads/') ? s : '';
}

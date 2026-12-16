/** Untrusted text: single line, no control, format (bidi, zero-width, tag) or line-separator characters, bounded. */
export function clean(text: unknown, limit = 200): string {
  const value = typeof text === 'string' ? text : '';
  const flat = value
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return flat.length > limit ? `${flat.slice(0, limit - 1)}…` : flat;
}

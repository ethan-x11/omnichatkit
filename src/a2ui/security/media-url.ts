function trimCharacter(char: string) {
  return char <= " " || char === "\x7f" || /\s/.test(char);
}

/** Return a trimmed media source or null so renderers can omit invalid media. */
export function sanitizeMediaUrl(value: unknown, options?: { allowSvg?: boolean }): string | null {
  if (typeof value !== "string") return null;
  let start = 0;
  let end = value.length;
  while (start < end && trimCharacter(value.charAt(start))) start++;
  while (end > start && trimCharacter(value.charAt(end - 1))) end--;
  if (start === end) return null;

  const url = value.slice(start, end);
  if (/^https?:/i.test(url)) return url;
  if (/^data:/i.test(url)) {
    // Bound the metadata scan independently of the encoded media size.
    const header = /^data:((?:image|audio|video)\/[a-z0-9.+_-]+)(?:;[\x21-\x2b\x2d-\x7e]*)?,/i.exec(url.slice(0, 512));
    if (!header || header[0].length === url.length) return null;
    if (header[1]?.toLowerCase() === "image/svg+xml" && options?.allowSvg !== true) return null;
    return url;
  }

  // A colon before the first path/query/fragment delimiter can introduce a
  // scheme, including one disguised with tabs or newlines by the URL parser.
  if (/^[/\\]{2}|^[^/?#]*:/.test(url) || /[\\\t\n\r]/.test(url)) return null;
  return url;
}

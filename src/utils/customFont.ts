const loadedFonts = new Map<string, Promise<string>>();

/**
 * Generates a deterministic, CSS-safe font-family name for a custom font URL.
 */
export function getCustomFontFamilyName(url: string): string {
  let hash = 2166136261;
  for (let i = 0; i < url.length; i++) {
    hash ^= url.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `bw-font-${(hash >>> 0).toString(36)}`;
}

/**
 * Loads an uploaded or linked custom font (.ttf, .otf, .woff, .woff2) into document.fonts
 * and returns its CSS font-family name.
 */
export function loadCustomFont(url?: string): Promise<string | null> {
  if (!url || typeof window === 'undefined' || typeof FontFace === 'undefined') {
    return Promise.resolve(null);
  }
  const trimmed = url.trim();
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('blob:')) {
    return Promise.resolve(null);
  }

  const existing = loadedFonts.get(trimmed);
  if (existing) {
    return existing;
  }

  const family = getCustomFontFamilyName(trimmed);
  const promise = (async () => {
    try {
      const safeCssUrl = trimmed.replace(/"/g, '\\"');
      const face = new FontFace(family, `url("${safeCssUrl}")`);
      const loaded = await face.load();
      document.fonts.add(loaded);
      return family;
    } catch {
      return family;
    }
  })();

  loadedFonts.set(trimmed, promise);
  return promise;
}

/**
 * Formats a clean human-readable font label from an uploaded filename or URL.
 */
export function formatFontDisplayName(filenameOrUrl: string): string {
  const base = filenameOrUrl.split('?')[0].split('/').pop() || 'Custom Font';
  const withoutExt = base.replace(/\.(ttf|otf|woff2?)$/i, '');
  const cleaned = withoutExt
    .replace(/^media-[a-z0-9]+-[a-z0-9]+-/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();
  return (cleaned || 'Custom Font').slice(0, 80);
}

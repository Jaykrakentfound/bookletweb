export type LogoEmblem = 'crest' | 'compass' | 'wave' | 'monogram';
export type LogoTheme =
  | 'ivory-gold'
  | 'navy-gold'
  | 'transparent-gold'
  | 'transparent-ink'
  | 'transparent-white';

export interface LogoGeneratorOptions {
  title: string;
  subtitle?: string;
  emblem: LogoEmblem;
  theme: LogoTheme;
}

const THEME_PALETTES: Record<
  LogoTheme,
  { bg: string | null; ring: string; accent: string; text: string; subtext: string }
> = {
  'ivory-gold': {
    bg: '#FBF8F1',
    ring: '#B68D40',
    accent: '#134E5E',
    text: '#1C1917',
    subtext: '#78716C',
  },
  'navy-gold': {
    bg: '#0F2537',
    ring: '#D4AF37',
    accent: '#5EEAD4',
    text: '#FAF5E8',
    subtext: '#CBD5E1',
  },
  'transparent-gold': {
    bg: null,
    ring: '#D4AF37',
    accent: '#FDE68A',
    text: '#FAF5E8',
    subtext: '#E7E5E4',
  },
  'transparent-ink': {
    bg: null,
    ring: '#1C1917',
    accent: '#0F766E',
    text: '#1C1917',
    subtext: '#57534E',
  },
  'transparent-white': {
    bg: null,
    ring: '#FFFFFF',
    accent: '#FDE68A',
    text: '#FFFFFF',
    subtext: '#E7E5E4',
  },
};

function drawCompass(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string, accent: string) {
  ctx.save();
  ctx.translate(cx, cy);

  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
  ctx.stroke();

  // 4 major points
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 2);
    ctx.fillStyle = i % 2 === 0 ? color : accent;
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.lineTo(r * 0.16, -r * 0.16);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.lineTo(-r * 0.16, -r * 0.16);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.12, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawCrest(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string, accent: string) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = color;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Open book silhouette
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.35);
  ctx.quadraticCurveTo(-r * 0.48, -r * 0.58, -r * 0.88, -r * 0.34);
  ctx.lineTo(-r * 0.88, r * 0.46);
  ctx.quadraticCurveTo(-r * 0.48, r * 0.24, 0, r * 0.52);
  ctx.quadraticCurveTo(r * 0.48, r * 0.24, r * 0.88, r * 0.46);
  ctx.lineTo(r * 0.88, -r * 0.34);
  ctx.quadraticCurveTo(r * 0.48, -r * 0.58, 0, -r * 0.35);
  ctx.stroke();

  // Center spine
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.35);
  ctx.lineTo(0, r * 0.52);
  ctx.stroke();

  // Flourish spark above
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(0, -r * 0.72, r * 0.11, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawWave(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string, accent: string) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.lineCap = 'round';

  for (let i = 0; i < 3; i++) {
    const yOff = (i - 1) * (r * 0.34);
    ctx.strokeStyle = i === 1 ? accent : color;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(-r * 0.85, yOff);
    ctx.bezierCurveTo(
      -r * 0.35,
      yOff - r * 0.32,
      r * 0.35,
      yOff + r * 0.32,
      r * 0.85,
      yOff
    );
    ctx.stroke();
  }
  ctx.restore();
}

function getInitials(title: string): string {
  const words = title
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0);
  if (words.length === 0) return 'FS';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
}

export async function generateLogoPngFile(options: LogoGeneratorOptions): Promise<File> {
  const size = 800;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas is unavailable for generating a logo.');
  }

  if (document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback serif/sans fonts
    }
  }

  const palette = THEME_PALETTES[options.theme];
  const center = size / 2;

  ctx.clearRect(0, 0, size, size);

  if (palette.bg) {
    ctx.save();
    ctx.fillStyle = palette.bg;
    ctx.beginPath();
    ctx.arc(center, center, size * 0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Outer & inner editorial medallion rings
  ctx.save();
  ctx.strokeStyle = palette.ring;
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(center, center, size * 0.43, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 2.5;
  ctx.globalAlpha = 0.72;
  ctx.beginPath();
  ctx.arc(center, center, size * 0.4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  const cleanTitle = (options.title || 'Folio & Spine').trim().slice(0, 32) || 'Folio & Spine';
  const cleanSubtitle = (options.subtitle || '').trim().slice(0, 36);

  if (options.emblem === 'monogram') {
    const initials = getInitials(cleanTitle);
    ctx.save();
    ctx.fillStyle = palette.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '600 184px "Fraunces", Georgia, serif';
    ctx.fillText(initials, center, cleanSubtitle ? center - 38 : center - 8);

    if (cleanSubtitle) {
      ctx.fillStyle = palette.subtext;
      ctx.font = '600 28px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(cleanSubtitle.toUpperCase(), center, center + 115);
    } else {
      ctx.fillStyle = palette.ring;
      ctx.font = '500 32px "Lora", Georgia, serif';
      ctx.fillText(cleanTitle, center, center + 118);
    }
    ctx.restore();
  } else {
    const emblemY = center - 105;
    if (options.emblem === 'compass') {
      drawCompass(ctx, center, emblemY, 92, palette.ring, palette.accent);
    } else if (options.emblem === 'wave') {
      drawWave(ctx, center, emblemY, 90, palette.ring, palette.accent);
    } else {
      drawCrest(ctx, center, emblemY, 88, palette.ring, palette.accent);
    }

    // Divider line
    ctx.save();
    ctx.strokeStyle = palette.ring;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(center - 150, center + 16);
    ctx.lineTo(center + 150, center + 16);
    ctx.stroke();
    ctx.restore();

    // Title text (auto-fit font size)
    ctx.save();
    ctx.fillStyle = palette.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let fontSize = 54;
    while (fontSize > 26) {
      ctx.font = `600 ${fontSize}px "Fraunces", Georgia, serif`;
      if (ctx.measureText(cleanTitle).width <= 500) break;
      fontSize -= 2;
    }
    ctx.fillText(cleanTitle, center, cleanSubtitle ? center + 78 : center + 92);

    if (cleanSubtitle) {
      ctx.fillStyle = palette.subtext;
      ctx.font = '600 24px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(cleanSubtitle.toUpperCase(), center, center + 140);
    }
    ctx.restore();
  }

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((result) => resolve(result), 'image/png');
  });
  if (!blob) {
    throw new Error('Could not generate PNG image from logo canvas.');
  }

  const slug =
    cleanTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || 'cover-logo';
  return new File([blob], `${slug}-logo.png`, { type: 'image/png' });
}

const DIRECT_SERVER_IMAGE_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

const DEFAULT_MAX_IMAGE_BYTES = 3.5 * 1024 * 1024; // Comfortably inside Netlify's 6 MB function payload limit

/**
 * Converts SVG/non-standard images or downscales oversized photos so uploads fit
 * cleanly inside both local Express and Netlify Function payload limits.
 */
export async function prepareImageForUpload(
  file: File,
  options?: { preserveTransparency?: boolean; maxBytes?: number; maxDimension?: number }
): Promise<File> {
  const mime = (file.type || '').toLowerCase();
  const ext = file.name.toLowerCase().split('.').pop() || '';
  const maxBytes = options?.maxBytes ?? DEFAULT_MAX_IMAGE_BYTES;
  const maxDim = options?.maxDimension ?? (options?.preserveTransparency ? 1024 : 1920);
  const isStandardWebImage =
    DIRECT_SERVER_IMAGE_TYPES.has(mime) && ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext);

  if (isStandardWebImage && file.size <= maxBytes) {
    return file;
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Unsupported image file.'));
      el.src = objectUrl;
    });

    const natW = img.naturalWidth || 1024;
    const natH = img.naturalHeight || 1024;
    const scale = Math.min(1, maxDim / Math.max(natW, natH));
    const width = Math.max(1, Math.round(natW * scale));
    const height = Math.max(1, Math.round(natH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return file;
    }
    ctx.drawImage(img, 0, 0, width, height);

    const preferPng = Boolean(options?.preserveTransparency) || mime === 'image/png' || mime === 'image/svg+xml' || ext === 'png' || ext === 'svg';
    const encode = (type: string, quality?: number) =>
      new Promise<Blob | null>((resolve) => canvas.toBlob((res) => resolve(res), type, quality));

    let outBlob: Blob | null = null;
    let outExt = 'png';
    let outMime = 'image/png';

    if (preferPng) {
      outBlob = await encode('image/png');
    }

    if (!outBlob || outBlob.size > maxBytes) {
      for (const quality of [0.88, 0.78, 0.68]) {
        const candidate = await encode('image/jpeg', quality);
        if (candidate) {
          outBlob = candidate;
          outExt = 'jpg';
          outMime = 'image/jpeg';
          if (candidate.size <= maxBytes) break;
        }
      }
    }

    if (!outBlob) {
      return file;
    }

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'image';
    return new File([outBlob], `${baseName}.${outExt}`, { type: outMime });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function normalizeLogoFileForUpload(file: File): Promise<File> {
  return prepareImageForUpload(file, { preserveTransparency: true, maxDimension: 1024 });
}

export function buildGeneratedLogoUrl(options: LogoGeneratorOptions): string {
  const params = new URLSearchParams();
  params.set('t', (options.title || 'Folio & Spine').trim().slice(0, 32) || 'Folio & Spine');
  if (options.subtitle?.trim()) {
    params.set('s', options.subtitle.trim().slice(0, 36));
  }
  params.set('e', options.emblem);
  params.set('c', options.theme);
  const path = `/api/logo?${params.toString()}`;
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}${path}`;
  }
  return path;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderFallbackLogoDataUrl(url?: string): string | null {
  if (!url) return null;
  let parsed: URL;
  try {
    parsed = new URL(url, typeof window !== 'undefined' ? window.location.origin : 'https://localhost');
  } catch {
    return null;
  }
  if (!parsed.pathname.endsWith('/api/logo')) {
    return null;
  }

  const title = (parsed.searchParams.get('t') || 'Folio & Spine').trim().slice(0, 32) || 'Folio & Spine';
  const subtitle = (parsed.searchParams.get('s') || '').trim().slice(0, 36);
  const emblemParam = parsed.searchParams.get('e') || 'crest';
  const emblem: LogoEmblem =
    emblemParam === 'compass' || emblemParam === 'wave' || emblemParam === 'monogram'
      ? emblemParam
      : 'crest';
  const themeParam = parsed.searchParams.get('c') || 'ivory-gold';
  const theme: LogoTheme = themeParam in THEME_PALETTES ? (themeParam as LogoTheme) : 'ivory-gold';

  const palette = THEME_PALETTES[theme];
  const size = 800;
  const center = size / 2;
  const bgCircle = palette.bg
    ? `<circle cx="${center}" cy="${center}" r="${size * 0.45}" fill="${palette.bg}" />`
    : '';

  let innerMarkup = '';
  if (emblem === 'monogram') {
    const initials = escapeXml(getInitials(title));
    const mainY = subtitle ? center - 24 : center + 8;
    const subMarkup = subtitle
      ? `<text x="${center}" y="${center + 122}" text-anchor="middle" fill="${palette.subtext}" font-family="Plus Jakarta Sans, system-ui, sans-serif" font-size="28" font-weight="600" letter-spacing="4">${escapeXml(subtitle.toUpperCase())}</text>`
      : `<text x="${center}" y="${center + 124}" text-anchor="middle" fill="${palette.ring}" font-family="Lora, Georgia, serif" font-size="32" font-weight="500">${escapeXml(title)}</text>`;
    innerMarkup = `<text x="${center}" y="${mainY}" text-anchor="middle" dominant-baseline="central" fill="${palette.text}" font-family="Fraunces, Georgia, serif" font-size="184" font-weight="600">${initials}</text>${subMarkup}`;
  } else {
    const r = 90;
    const emblemSvg =
      emblem === 'compass'
        ? `<g transform="translate(${center}, ${center - 105})"><circle cx="0" cy="0" r="${r * 0.72}" fill="none" stroke="${palette.ring}" stroke-width="4" />${[0, 90, 180, 270]
            .map(
              (deg, idx) =>
                `<g transform="rotate(${deg})"><polygon points="0,${-r} ${r * 0.16},${-r * 0.16} 0,0" fill="${idx % 2 === 0 ? palette.ring : palette.accent}" /><polygon points="0,${-r} ${-r * 0.16},${-r * 0.16} 0,0" fill="${palette.accent}" /></g>`
            )
            .join('')}<circle cx="0" cy="0" r="${r * 0.12}" fill="${palette.ring}" /></g>`
        : emblem === 'wave'
          ? `<g transform="translate(${center}, ${center - 105})">${[-1, 0, 1]
              .map((i) => {
                const yOff = i * (r * 0.34);
                const color = i === 1 ? palette.accent : palette.ring;
                return `<path d="M ${-r * 0.85} ${yOff} C ${-r * 0.35} ${yOff - r * 0.32}, ${r * 0.35} ${yOff + r * 0.32}, ${r * 0.85} ${yOff}" fill="none" stroke="${color}" stroke-width="6" stroke-linecap="round" />`;
              })
              .join('')}</g>`
          : `<g transform="translate(${center}, ${center - 105})"><path d="M 0 ${-r * 0.35} Q ${-r * 0.48} ${-r * 0.58} ${-r * 0.88} ${-r * 0.34} L ${-r * 0.88} ${r * 0.46} Q ${-r * 0.48} ${r * 0.24} 0 ${r * 0.52} Q ${r * 0.48} ${r * 0.24} ${r * 0.88} ${r * 0.46} L ${r * 0.88} ${-r * 0.34} Q ${r * 0.48} ${-r * 0.58} 0 ${-r * 0.35} Z" fill="none" stroke="${palette.ring}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round" /><line x1="0" y1="${-r * 0.35}" x2="0" y2="${r * 0.52}" stroke="${palette.ring}" stroke-width="5" stroke-linecap="round" /><circle cx="0" cy="${-r * 0.72}" r="${r * 0.11}" fill="${palette.accent}" /></g>`;

    const fontSize = title.length > 24 ? 32 : title.length > 18 ? 40 : title.length > 13 ? 46 : 54;
    const titleY = subtitle ? center + 82 : center + 96;
    const subMarkup = subtitle
      ? `<text x="${center}" y="${center + 144}" text-anchor="middle" fill="${palette.subtext}" font-family="Plus Jakarta Sans, system-ui, sans-serif" font-size="24" font-weight="600" letter-spacing="3">${escapeXml(subtitle.toUpperCase())}</text>`
      : '';
    innerMarkup = `${emblemSvg}<line x1="${center - 150}" y1="${center + 16}" x2="${center + 150}" y2="${center + 16}" stroke="${palette.ring}" stroke-opacity="0.55" stroke-width="2.5" /><text x="${center}" y="${titleY}" text-anchor="middle" dominant-baseline="central" fill="${palette.text}" font-family="Fraunces, Georgia, serif" font-size="${fontSize}" font-weight="600">${escapeXml(title)}</text>${subMarkup}`;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">${bgCircle}<circle cx="${center}" cy="${center}" r="${size * 0.43}" fill="none" stroke="${palette.ring}" stroke-width="7" /><circle cx="${center}" cy="${center}" r="${size * 0.4}" fill="none" stroke="${palette.ring}" stroke-opacity="0.72" stroke-width="2.5" />${innerMarkup}</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

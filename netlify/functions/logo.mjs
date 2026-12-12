const THEME_PALETTES = {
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

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getInitials(title) {
  const words = title
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0);
  if (words.length === 0) return 'FS';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
}

function buildEmblemSvg(emblem, cx, cy, r, ring, accent) {
  if (emblem === 'compass') {
    const needles = [0, 90, 180, 270]
      .map(
        (deg, idx) => `
      <g transform="rotate(${deg})">
        <polygon points="0,${-r} ${r * 0.16},${-r * 0.16} 0,0" fill="${idx % 2 === 0 ? ring : accent}" />
        <polygon points="0,${-r} ${-r * 0.16},${-r * 0.16} 0,0" fill="${accent}" />
      </g>`
      )
      .join('');
    return `
      <g transform="translate(${cx}, ${cy})">
        <circle cx="0" cy="0" r="${r * 0.72}" fill="none" stroke="${ring}" stroke-width="4" />
        ${needles}
        <circle cx="0" cy="0" r="${r * 0.12}" fill="${ring}" />
      </g>`;
  }

  if (emblem === 'wave') {
    const paths = [-1, 0, 1]
      .map((i) => {
        const yOff = i * (r * 0.34);
        const color = i === 1 ? accent : ring;
        return `<path d="M ${-r * 0.85} ${yOff} C ${-r * 0.35} ${yOff - r * 0.32}, ${r * 0.35} ${yOff + r * 0.32}, ${r * 0.85} ${yOff}" fill="none" stroke="${color}" stroke-width="6" stroke-linecap="round" />`;
      })
      .join('');
    return `<g transform="translate(${cx}, ${cy})">${paths}</g>`;
  }

  return `
    <g transform="translate(${cx}, ${cy})">
      <path d="M 0 ${-r * 0.35} Q ${-r * 0.48} ${-r * 0.58} ${-r * 0.88} ${-r * 0.34} L ${-r * 0.88} ${r * 0.46} Q ${-r * 0.48} ${r * 0.24} 0 ${r * 0.52} Q ${r * 0.48} ${r * 0.24} ${r * 0.88} ${r * 0.46} L ${r * 0.88} ${-r * 0.34} Q ${r * 0.48} ${-r * 0.58} 0 ${-r * 0.35} Z" fill="none" stroke="${ring}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round" />
      <line x1="0" y1="${-r * 0.35}" x2="0" y2="${r * 0.52}" stroke="${ring}" stroke-width="5" stroke-linecap="round" />
      <circle cx="0" cy="${-r * 0.72}" r="${r * 0.11}" fill="${accent}" />
    </g>`;
}

export function renderLogoSvg(params) {
  const title = (params.title || 'Folio & Spine').trim().slice(0, 32) || 'Folio & Spine';
  const subtitle = (params.subtitle || '').trim().slice(0, 36);
  const emblem = ['crest', 'compass', 'wave', 'monogram'].includes(params.emblem)
    ? params.emblem
    : 'crest';
  const palette = THEME_PALETTES[params.theme] || THEME_PALETTES['ivory-gold'];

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
    innerMarkup = `
      <text x="${center}" y="${mainY}" text-anchor="middle" dominant-baseline="central" fill="${palette.text}" font-family="Fraunces, Georgia, serif" font-size="184" font-weight="600">${initials}</text>
      ${subMarkup}`;
  } else {
    const emblemSvg = buildEmblemSvg(emblem, center, center - 105, 90, palette.ring, palette.accent);
    const fontSize = title.length > 24 ? 32 : title.length > 18 ? 40 : title.length > 13 ? 46 : 54;
    const titleY = subtitle ? center + 82 : center + 96;
    const subMarkup = subtitle
      ? `<text x="${center}" y="${center + 144}" text-anchor="middle" fill="${palette.subtext}" font-family="Plus Jakarta Sans, system-ui, sans-serif" font-size="24" font-weight="600" letter-spacing="3">${escapeXml(subtitle.toUpperCase())}</text>`
      : '';
    innerMarkup = `
      ${emblemSvg}
      <line x1="${center - 150}" y1="${center + 16}" x2="${center + 150}" y2="${center + 16}" stroke="${palette.ring}" stroke-opacity="0.55" stroke-width="2.5" />
      <text x="${center}" y="${titleY}" text-anchor="middle" dominant-baseline="central" fill="${palette.text}" font-family="Fraunces, Georgia, serif" font-size="${fontSize}" font-weight="600">${escapeXml(title)}</text>
      ${subMarkup}`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">
  ${bgCircle}
  <circle cx="${center}" cy="${center}" r="${size * 0.43}" fill="none" stroke="${palette.ring}" stroke-width="7" />
  <circle cx="${center}" cy="${center}" r="${size * 0.4}" fill="none" stroke="${palette.ring}" stroke-opacity="0.72" stroke-width="2.5" />
  ${innerMarkup}
</svg>`;
}

export default async (req) => {
  const url = new URL(req.url);
  const svg = renderLogoSvg({
    title: url.searchParams.get('t') || 'Folio & Spine',
    subtitle: url.searchParams.get('s') || '',
    emblem: url.searchParams.get('e') || 'crest',
    theme: url.searchParams.get('c') || 'ivory-gold',
  });

  return new Response(svg, {
    status: 200,
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
};

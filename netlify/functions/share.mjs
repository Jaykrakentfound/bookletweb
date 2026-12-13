import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const FIREBASE_PROJECT_ID = 'peta-conquest-nlzxc';
const FIRESTORE_DATABASE_ID = 'ai-studio-foliospine-5d4cafdf-0d2d-4350-919a-dd5dd0267ffb';
const BOOKLET_ID_RE = /^[a-zA-Z0-9_-]{6,128}$/;

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function parseYouTubeId(url) {
  if (!url) return null;
  const trimmed = String(url).trim();
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtube\.com\/watch\?.+&v=)([a-zA-Z0-9_-]{11})/,
    /youtu\.be\/([a-zA-Z0-9_-]{11})/,
    /youtube\.com\/embed\/([a-zA-Z0-9_-]{11})/,
    /youtube\.com\/shorts\/([a-zA-Z0-9_-]{11})/,
    /youtube\.com\/live\/([a-zA-Z0-9_-]{11})/,
  ];
  for (const pattern of patterns) {
    const match = trimmed.match(pattern);
    if (match?.[1]) return match[1];
  }
  return null;
}

function isSvgOrLogoEndpoint(urlObj) {
  const pathname = (urlObj.pathname || '').toLowerCase();
  return pathname.endsWith('.svg') || pathname.endsWith('/api/logo');
}

function resolveRasterImageUrl(rawUrl, origin) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('blob:')) {
    return null;
  }

  let candidate = trimmed;
  if (candidate.startsWith('./')) {
    candidate = `/${candidate.slice(2)}`;
  }

  try {
    const resolved = candidate.startsWith('//')
      ? new URL(`https:${candidate}`)
      : new URL(candidate, origin);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
      return null;
    }
    if (isSvgOrLogoEndpoint(resolved)) {
      return null;
    }
    return resolved.toString();
  } catch {
    return null;
  }
}

function readFirestoreString(field) {
  return field && typeof field.stringValue === 'string' ? field.stringValue : undefined;
}

function parseFirestorePages(fields) {
  const values = fields?.pages?.arrayValue?.values;
  if (!Array.isArray(values)) return [];
  return values
    .map((entry) => {
      const f = entry?.mapValue?.fields;
      if (!f || typeof f !== 'object') return null;
      return {
        id: readFirestoreString(f.id) || '',
        layout: readFirestoreString(f.layout) || 'image',
        title: readFirestoreString(f.title) || '',
        imageUrl: readFirestoreString(f.imageUrl),
        videoUrl: readFirestoreString(f.videoUrl),
        logoUrl: readFirestoreString(f.logoUrl),
      };
    })
    .filter(Boolean);
}

function pickPagePreviewImage(page, origin) {
  if (!page) return null;
  const directImage = resolveRasterImageUrl(page.imageUrl, origin);
  if (directImage) return directImage;

  const directLogo = resolveRasterImageUrl(page.logoUrl, origin);
  if (directLogo) return directLogo;

  const ytId = parseYouTubeId(page.videoUrl);
  if (ytId) {
    return `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
  }
  return null;
}

export function resolveCoverImageForPages(pages, origin) {
  if (Array.isArray(pages) && pages.length > 0) {
    const firstCover = pickPagePreviewImage(pages[0], origin);
    if (firstCover) return firstCover;

    for (let i = 1; i < pages.length; i += 1) {
      const nextImg = pickPagePreviewImage(pages[i], origin);
      if (nextImg) return nextImg;
    }
  }
  return `${origin}/cover-preview.jpg`;
}

export async function fetchBookletShareMeta(bookId, origin) {
  const cleanId = String(bookId || '').trim();
  const safeOrigin = origin && origin.startsWith('http') ? origin.replace(/\/+$/, '') : 'https://bookletweb.netlify.app';
  const defaultMeta = {
    title: 'bookletweb — Interactive 3D Booklet Reader & Studio',
    description:
      'Interactive 3D page-flip booklet reader and studio featuring corner-peel physics, embedded MP4 and YouTube videos, tactile paper grain, and live page editing.',
    imageUrl: `${safeOrigin}/cover-preview.jpg`,
    imageAlt: 'bookletweb cover preview',
    shareUrl: `${safeOrigin}/`,
  };

  if (!BOOKLET_ID_RE.test(cleanId)) {
    return defaultMeta;
  }

  const shareUrl = `${safeOrigin}/?book=${encodeURIComponent(cleanId)}`;
  const endpoint = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/${encodeURIComponent(
    FIRESTORE_DATABASE_ID
  )}/documents/booklets/${encodeURIComponent(cleanId)}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);

  try {
    const res = await fetch(endpoint, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) {
      return { ...defaultMeta, shareUrl };
    }
    const doc = await res.json();
    const fields = doc?.fields;
    if (!fields) {
      return { ...defaultMeta, shareUrl };
    }

    const rawTitle = (readFirestoreString(fields.title) || 'Shared Booklet').trim().slice(0, 120);
    const pages = parseFirestorePages(fields);
    const coverImage = resolveCoverImageForPages(pages, safeOrigin);
    const pageCountText = pages.length > 0 ? `${pages.length}-page interactive booklet` : 'Interactive booklet';

    return {
      title: `${rawTitle} — bookletweb`,
      description: `Open "${rawTitle}" (${pageCountText}) on bookletweb.`,
      imageUrl: coverImage,
      imageAlt: `${rawTitle} cover`,
      shareUrl,
    };
  } catch {
    return { ...defaultMeta, shareUrl };
  } finally {
    clearTimeout(timer);
  }
}

function replaceOrInsertTag(html, regex, replacement) {
  if (regex.test(html)) {
    return html.replace(regex, replacement);
  }
  return html.replace('</head>', `  ${replacement}\n  </head>`);
}

export function injectShareMetaIntoHtml(html, meta) {
  const safeTitle = escapeHtml(meta.title);
  const safeDesc = escapeHtml(meta.description);
  const safeImage = escapeHtml(meta.imageUrl);
  const safeImageAlt = escapeHtml(meta.imageAlt || meta.title);
  const safeUrl = escapeHtml(meta.shareUrl);

  let out = html;
  out = replaceOrInsertTag(out, /<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);
  out = replaceOrInsertTag(
    out,
    /<meta\s+name=["']description["'][\s\S]*?>/i,
    `<meta name="description" content="${safeDesc}" />`
  );
  out = replaceOrInsertTag(
    out,
    /<meta\s+property=["']og:title["'][\s\S]*?>/i,
    `<meta property="og:title" content="${safeTitle}" />`
  );
  out = replaceOrInsertTag(
    out,
    /<meta\s+property=["']og:description["'][\s\S]*?>/i,
    `<meta property="og:description" content="${safeDesc}" />`
  );
  out = replaceOrInsertTag(
    out,
    /<meta\s+property=["']og:image["'][\s\S]*?>/i,
    `<meta property="og:image" content="${safeImage}" />`
  );
  out = replaceOrInsertTag(
    out,
    /<meta\s+property=["']og:image:alt["'][\s\S]*?>/i,
    `<meta property="og:image:alt" content="${safeImageAlt}" />`
  );
  out = replaceOrInsertTag(
    out,
    /<meta\s+property=["']og:url["'][\s\S]*?>/i,
    `<meta property="og:url" content="${safeUrl}" />`
  );
  out = replaceOrInsertTag(
    out,
    /<meta\s+name=["']twitter:title["'][\s\S]*?>/i,
    `<meta name="twitter:title" content="${safeTitle}" />`
  );
  out = replaceOrInsertTag(
    out,
    /<meta\s+name=["']twitter:description["'][\s\S]*?>/i,
    `<meta name="twitter:description" content="${safeDesc}" />`
  );
  out = replaceOrInsertTag(
    out,
    /<meta\s+name=["']twitter:image["'][\s\S]*?>/i,
    `<meta name="twitter:image" content="${safeImage}" />`
  );
  return out;
}

async function loadBaseIndexHtml(origin) {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(process.cwd(), 'dist/index.html'),
    path.resolve(__dirname, '../../dist/index.html'),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        return fs.readFileSync(candidate, 'utf8');
      }
    } catch {
      // Try next source
    }
  }

  const res = await fetch(`${origin}/index.html`, {
    headers: { Accept: 'text/html' },
  });
  if (!res.ok) {
    throw new Error(`Could not load base index.html (${res.status}).`);
  }
  return res.text();
}

export default async (req) => {
  const reqUrl = new URL(req.url);
  const proto = (req.headers.get('x-forwarded-proto') || reqUrl.protocol.replace(':', '') || 'https')
    .split(',')[0]
    .trim();
  const host = (req.headers.get('x-forwarded-host') || req.headers.get('host') || reqUrl.host)
    .split(',')[0]
    .trim();
  const origin = host ? `${proto}://${host}` : reqUrl.origin;
  const bookId = (reqUrl.searchParams.get('book') || '').trim();

  try {
    const [baseHtml, meta] = await Promise.all([
      loadBaseIndexHtml(origin),
      fetchBookletShareMeta(bookId, origin),
    ]);
    const finalHtml = injectShareMetaIntoHtml(baseHtml, meta);
    return new Response(req.method === 'HEAD' ? null : finalHtml, {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
        'Cache-Control': 'public, max-age=60, s-maxage=300',
      },
    });
  } catch {
    return Response.redirect(`${origin}/index.html${reqUrl.search}`, 302);
  }
};

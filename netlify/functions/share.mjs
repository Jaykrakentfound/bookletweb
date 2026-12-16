import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const FIREBASE_PROJECT_ID = 'peta-conquest-nlzxc';
const FIRESTORE_DATABASE_ID = 'ai-studio-foliospine-5d4cafdf-0d2d-4350-919a-dd5dd0267ffb';
const BOOKLET_ID_RE = /^[a-zA-Z0-9_-]{6,128}$/;

const BUILTIN_PREVIEW_MAP = [
  {
    match: 'cover_deep_ocean',
    path: '/previews/cover_deep_ocean.jpg',
    type: 'image/jpeg',
    width: 747,
    height: 1000,
  },
  {
    match: 'cover_logo_crest',
    path: '/previews/cover_logo_crest.jpg',
    type: 'image/jpeg',
    width: 800,
    height: 800,
  },
  {
    match: 'intro_tidepool_explorer',
    path: '/previews/intro_tidepool_explorer.jpg',
    type: 'image/jpeg',
    width: 800,
    height: 597,
  },
  {
    match: 'spread_midnight_jelly',
    path: '/previews/spread_midnight_jelly.jpg',
    type: 'image/jpeg',
    width: 800,
    height: 597,
  },
  {
    match: 'quiz_coral_sanctuary',
    path: '/previews/quiz_coral_sanctuary.jpg',
    type: 'image/jpeg',
    width: 800,
    height: 597,
  },
  {
    match: 'back_cover_compass',
    path: '/previews/back_cover_compass.jpg',
    type: 'image/jpeg',
    width: 747,
    height: 1000,
  },
];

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

function inferImageMime(urlStr) {
  const lower = urlStr.toLowerCase();
  if (lower.includes('.png')) return 'image/png';
  if (lower.includes('.webp')) return 'image/webp';
  if (lower.includes('.gif')) return 'image/gif';
  return 'image/jpeg';
}

function mapBuiltinPreview(pathname, origin) {
  const lowerPath = (pathname || '').toLowerCase();
  for (const entry of BUILTIN_PREVIEW_MAP) {
    if (lowerPath.includes(entry.match)) {
      return {
        url: `${origin}${entry.path}`,
        type: entry.type,
        width: entry.width,
        height: entry.height,
        trusted: true,
      };
    }
  }
  return null;
}

function resolveRasterCandidate(rawUrl, origin) {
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

    const builtin = mapBuiltinPreview(resolved.pathname, origin);
    if (builtin) {
      return builtin;
    }

    // Rewrite stale relative/cross-origin /api/upload paths onto the active public origin
    if (resolved.pathname === '/api/upload' && resolved.searchParams.get('id')) {
      const publicUpload = new URL(`/api/upload?id=${encodeURIComponent(resolved.searchParams.get('id'))}`, origin);
      return {
        url: publicUpload.toString(),
        type: inferImageMime(publicUpload.toString()),
        width: null,
        height: null,
        trusted: false,
      };
    }

    return {
      url: resolved.toString(),
      type: inferImageMime(resolved.toString()),
      width: null,
      height: null,
      trusted: false,
    };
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
      const firstBlockText = readFirestoreString(
        f.textBlocks?.arrayValue?.values?.[0]?.mapValue?.fields?.text
      );
      return {
        id: readFirestoreString(f.id) || '',
        layout: readFirestoreString(f.layout) || 'image',
        title: readFirestoreString(f.title) || '',
        imageUrl: readFirestoreString(f.imageUrl),
        videoUrl: readFirestoreString(f.videoUrl),
        logoUrl: readFirestoreString(f.logoUrl),
        textHeading: readFirestoreString(f.textHeading),
        textBody: readFirestoreString(f.textBody) || firstBlockText,
      };
    })
    .filter(Boolean);
}

function collectPageCandidates(page, origin) {
  const list = [];
  if (!page) return list;

  const img = resolveRasterCandidate(page.imageUrl, origin);
  if (img) list.push(img);

  const logo = resolveRasterCandidate(page.logoUrl, origin);
  if (logo) list.push(logo);

  const ytId = parseYouTubeId(page.videoUrl);
  if (ytId) {
    list.push({
      url: `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`,
      type: 'image/jpeg',
      width: 480,
      height: 360,
      trusted: true,
    });
  }
  return list;
}

async function verifyImageCandidate(candidate) {
  if (candidate.trusted) {
    return candidate;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1600);
  try {
    const res = await fetch(candidate.url, {
      method: 'HEAD',
      redirect: 'follow',
      signal: controller.signal,
    });
    if (res.status === 405) {
      return candidate;
    }
    if (!res.ok) {
      return null;
    }
    const contentType = (res.headers.get('content-type') || '').toLowerCase().split(';')[0].trim();
    if (!contentType.startsWith('image/') || contentType === 'image/svg+xml') {
      return null;
    }
    return {
      ...candidate,
      type: contentType || candidate.type,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function resolveCoverImageForPages(pages, origin) {
  if (Array.isArray(pages) && pages.length > 0) {
    for (let i = 0; i < pages.length; i += 1) {
      const candidates = collectPageCandidates(pages[i], origin);
      if (candidates.length > 0) {
        return candidates[0].url;
      }
    }
  }
  return `${origin}/cover-preview.jpg`;
}

async function resolveVerifiedCoverImage(pages, origin) {
  const fallback = {
    url: `${origin}/cover-preview.jpg`,
    type: 'image/jpeg',
    width: 747,
    height: 1000,
  };

  if (!Array.isArray(pages) || pages.length === 0) {
    return fallback;
  }

  const candidates = [];
  const seen = new Set();
  for (let i = 0; i < pages.length; i += 1) {
    for (const c of collectPageCandidates(pages[i], origin)) {
      if (!seen.has(c.url)) {
        seen.add(c.url);
        candidates.push(c);
      }
    }
  }

  for (const candidate of candidates.slice(0, 4)) {
    const verified = await verifyImageCandidate(candidate);
    if (verified) {
      return verified;
    }
  }

  return fallback;
}

export async function fetchBookletShareMeta(bookId, origin) {
  const cleanId = String(bookId || '').trim();
  const safeOrigin = origin && origin.startsWith('http') ? origin.replace(/\/+$/, '') : 'https://bookletweb.netlify.app';
  const defaultMeta = {
    title: 'bookletweb — Interactive 3D Booklet Reader & Studio',
    description:
      'Interactive 3D page-flip booklet reader and studio featuring corner-peel physics, embedded MP4 and YouTube videos, tactile paper grain, and live page editing.',
    imageUrl: `${safeOrigin}/cover-preview.jpg`,
    imageType: 'image/jpeg',
    imageWidth: 747,
    imageHeight: 1000,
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
  const timer = setTimeout(() => controller.abort(), 3200);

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
    const cover = await resolveVerifiedCoverImage(pages, safeOrigin);
    const pageCountText = pages.length > 0 ? `${pages.length}-page interactive booklet` : 'Interactive booklet';
    const firstSnippet = (pages[0]?.textHeading || pages[0]?.textBody || '').replace(/\s+/g, ' ').trim().slice(0, 110);
    const description = firstSnippet
      ? `${firstSnippet} · Open "${rawTitle}" (${pageCountText}) on bookletweb.`
      : `Open "${rawTitle}" (${pageCountText}) on bookletweb.`;

    return {
      title: `${rawTitle} — bookletweb`,
      description,
      imageUrl: cover.url,
      imageType: cover.type || 'image/jpeg',
      imageWidth: cover.width ?? null,
      imageHeight: cover.height ?? null,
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

function removeTag(html, regex) {
  return html.replace(regex, '');
}

export function injectShareMetaIntoHtml(html, meta) {
  const safeTitle = escapeHtml(meta.title);
  const safeDesc = escapeHtml(meta.description);
  const safeImage = escapeHtml(meta.imageUrl);
  const safeImageType = escapeHtml(meta.imageType || 'image/jpeg');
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
    /<meta\s+property=["']og:url["'][\s\S]*?>/i,
    `<meta property="og:url" content="${safeUrl}" />`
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
  if (meta.imageUrl.startsWith('https://')) {
    out = replaceOrInsertTag(
      out,
      /<meta\s+property=["']og:image:secure_url["'][\s\S]*?>/i,
      `<meta property="og:image:secure_url" content="${safeImage}" />`
    );
  } else {
    out = removeTag(out, /\s*<meta\s+property=["']og:image:secure_url["'][\s\S]*?>/gi);
  }
  out = replaceOrInsertTag(
    out,
    /<meta\s+property=["']og:image:type["'][\s\S]*?>/i,
    `<meta property="og:image:type" content="${safeImageType}" />`
  );
  if (typeof meta.imageWidth === 'number' && typeof meta.imageHeight === 'number') {
    out = replaceOrInsertTag(
      out,
      /<meta\s+property=["']og:image:width["'][\s\S]*?>/i,
      `<meta property="og:image:width" content="${meta.imageWidth}" />`
    );
    out = replaceOrInsertTag(
      out,
      /<meta\s+property=["']og:image:height["'][\s\S]*?>/i,
      `<meta property="og:image:height" content="${meta.imageHeight}" />`
    );
  } else {
    out = removeTag(out, /\s*<meta\s+property=["']og:image:width["'][\s\S]*?>/gi);
    out = removeTag(out, /\s*<meta\s+property=["']og:image:height["'][\s\S]*?>/gi);
  }
  out = replaceOrInsertTag(
    out,
    /<meta\s+property=["']og:image:alt["'][\s\S]*?>/i,
    `<meta property="og:image:alt" content="${safeImageAlt}" />`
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

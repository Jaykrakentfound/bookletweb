import { getStore } from '@netlify/blobs';

const STORE_NAME = 'booklet-media';
const MAX_UPLOAD_BYTES = 5.5 * 1024 * 1024; // Safe ceiling under Netlify's 6 MB function payload limit

const MIME_TO_EXT = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov',
  'font/ttf': '.ttf',
  'font/otf': '.otf',
  'font/woff': '.woff',
  'font/woff2': '.woff2',
  'application/font-woff': '.woff',
  'application/font-woff2': '.woff2',
  'application/x-font-woff': '.woff',
  'application/x-font-ttf': '.ttf',
  'application/x-font-truetype': '.ttf',
  'application/x-font-opentype': '.otf',
  'application/vnd.ms-opentype': '.otf',
};

const EXT_TO_MIME = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.m4v': 'video/mp4',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

const FONT_EXTS = new Set(['.ttf', '.otf', '.woff', '.woff2']);

function resolveExtensionAndMime(filename, mimeType) {
  const normalizedMime = String(mimeType || '').toLowerCase().split(';')[0].trim();
  const dotIdx = String(filename || '').lastIndexOf('.');
  const rawExt = dotIdx >= 0 ? String(filename).slice(dotIdx).toLowerCase() : '';

  const safeExt = EXT_TO_MIME[rawExt] ? rawExt : MIME_TO_EXT[normalizedMime] || '';
  if (!safeExt) {
    return null;
  }

  const safeMime =
    FONT_EXTS.has(safeExt)
      ? EXT_TO_MIME[safeExt]
      : normalizedMime && MIME_TO_EXT[normalizedMime]
        ? normalizedMime
        : EXT_TO_MIME[safeExt];
  const kind = FONT_EXTS.has(safeExt)
    ? 'font'
    : safeMime.startsWith('video/')
      ? 'video'
      : 'image';
  return { ext: safeExt, contentType: safeMime, kind };
}

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

export default async (req) => {
  const store = getStore(STORE_NAME);
  const url = new URL(req.url);

  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, HEAD, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Range',
      },
    });
  }

  if (req.method === 'GET' || req.method === 'HEAD') {
    const id = (url.searchParams.get('id') || '').trim();
    if (!/^[a-zA-Z0-9_.-]{4,128}$/.test(id)) {
      return jsonResponse({ error: 'Invalid media ID.' }, 400);
    }

    try {
      const result = await store.getWithMetadata(id, { type: 'arrayBuffer' });
      if (!result || !result.data) {
        return jsonResponse({ error: 'Media not found.' }, 404);
      }

      const dotIdx = id.lastIndexOf('.');
      const ext = dotIdx >= 0 ? id.slice(dotIdx).toLowerCase() : '';
      const contentType =
        (result.metadata && typeof result.metadata.contentType === 'string' && result.metadata.contentType) ||
        EXT_TO_MIME[ext] ||
        'application/octet-stream';

      const buffer = result.data;
      const totalBytes = buffer.byteLength;
      const baseHeaders = {
        'Content-Type': contentType,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'public, max-age=31536000, immutable',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Expose-Headers': 'Accept-Ranges, Content-Length, Content-Range',
        'X-Content-Type-Options': 'nosniff',
      };

      const rangeHeader = req.headers.get('range');
      if (rangeHeader && rangeHeader.toLowerCase().startsWith('bytes=') && totalBytes > 0) {
        const rangeSpec = rangeHeader.slice(6).split(',')[0].trim();
        const dashIdx = rangeSpec.indexOf('-');
        if (dashIdx === -1) {
          return new Response(null, {
            status: 416,
            headers: { ...baseHeaders, 'Content-Range': `bytes */${totalBytes}` },
          });
        }

        const startStr = rangeSpec.slice(0, dashIdx).trim();
        const endStr = rangeSpec.slice(dashIdx + 1).trim();

        let start;
        let end;
        if (startStr === '') {
          const suffixLen = Number.parseInt(endStr, 10);
          if (!Number.isFinite(suffixLen) || suffixLen <= 0) {
            return new Response(null, {
              status: 416,
              headers: { ...baseHeaders, 'Content-Range': `bytes */${totalBytes}` },
            });
          }
          start = Math.max(0, totalBytes - suffixLen);
          end = totalBytes - 1;
        } else {
          start = Number.parseInt(startStr, 10);
          end = endStr ? Math.min(totalBytes - 1, Number.parseInt(endStr, 10)) : totalBytes - 1;
        }

        if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start > end || start >= totalBytes) {
          return new Response(null, {
            status: 416,
            headers: { ...baseHeaders, 'Content-Range': `bytes */${totalBytes}` },
          });
        }

        const chunk = buffer.slice(start, end + 1);
        return new Response(req.method === 'HEAD' ? null : chunk, {
          status: 206,
          headers: {
            ...baseHeaders,
            'Content-Length': String(chunk.byteLength),
            'Content-Range': `bytes ${start}-${end}/${totalBytes}`,
          },
        });
      }

      return new Response(req.method === 'HEAD' ? null : buffer, {
        status: 200,
        headers: {
          ...baseHeaders,
          'Content-Length': String(totalBytes),
        },
      });
    } catch (err) {
      return jsonResponse(
        { error: err instanceof Error ? err.message : 'Unable to read media.' },
        500
      );
    }
  }

  if (req.method === 'POST') {
    try {
      const contentTypeHeader = (req.headers.get('content-type') || '').toLowerCase();
      if (!contentTypeHeader.includes('multipart/form-data')) {
        return jsonResponse({ error: 'Expected multipart/form-data file upload.' }, 400);
      }

      const formData = await req.formData();
      const file = formData.get('file');
      if (!file || typeof file === 'string' || typeof file.arrayBuffer !== 'function') {
        return jsonResponse({ error: 'No file received.' }, 400);
      }

      if (file.size > MAX_UPLOAD_BYTES) {
        return jsonResponse(
          { error: 'File is too large for Netlify upload (max 5.5 MB). Resize images or use a video link.' },
          413
        );
      }

      const resolved = resolveExtensionAndMime(file.name, file.type);
      if (!resolved) {
        return jsonResponse(
          { error: 'Unsupported file format. Upload JPG, PNG, WebP, GIF, MP4, WebM, MOV, TTF, OTF, WOFF, or WOFF2 files.' },
          400
        );
      }

      const randomPart =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID().replace(/-/g, '').slice(0, 10)
          : Math.random().toString(36).slice(2, 12);
      const key = `media-${Date.now().toString(36)}-${randomPart}${resolved.ext}`;

      const buffer = await file.arrayBuffer();
      await store.set(key, buffer, {
        metadata: {
          contentType: resolved.contentType,
          kind: resolved.kind,
        },
      });

      return jsonResponse({
        ok: true,
        url: `/api/upload?id=${encodeURIComponent(key)}`,
        kind: resolved.kind,
      });
    } catch (err) {
      return jsonResponse(
        { error: err instanceof Error ? err.message : 'Upload failed.' },
        500
      );
    }
  }

  return jsonResponse({ error: 'Method not allowed.' }, 405);
};

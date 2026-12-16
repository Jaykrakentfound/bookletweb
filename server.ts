import express from 'express';
import fs from 'fs';
import http from 'http';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { renderLogoSvg } from './netlify/functions/logo.mjs';
import { fetchBookletShareMeta, injectShareMetaIntoHtml } from './netlify/functions/share.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const UPLOADS_DIR = path.resolve(__dirname, 'uploads');

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const ALLOWED_IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif']);
const ALLOWED_VIDEO_EXTS = new Set(['.mp4', '.webm', '.mov', '.m4v']);
const ALLOWED_FONT_EXTS = new Set(['.ttf', '.otf', '.woff', '.woff2']);

function resolveSafeExtension(originalname: string, mimetype: string): string {
  const ext = path.extname(originalname || '').toLowerCase();
  if (ALLOWED_IMAGE_EXTS.has(ext) || ALLOWED_VIDEO_EXTS.has(ext) || ALLOWED_FONT_EXTS.has(ext)) {
    return ext;
  }
  const mime = (mimetype || '').toLowerCase().split(';')[0].trim();
  if (mime === 'image/png') return '.png';
  if (mime === 'image/jpeg' || mime === 'image/jpg') return '.jpg';
  if (mime === 'image/webp') return '.webp';
  if (mime === 'image/gif') return '.gif';
  if (mime === 'video/mp4') return '.mp4';
  if (mime === 'video/webm') return '.webm';
  if (mime === 'video/quicktime') return '.mov';
  if (mime === 'font/woff2' || mime === 'application/font-woff2') return '.woff2';
  if (mime === 'font/woff' || mime === 'application/font-woff' || mime === 'application/x-font-woff') return '.woff';
  if (mime === 'font/ttf' || mime === 'application/x-font-ttf' || mime === 'application/x-font-truetype') return '.ttf';
  if (mime === 'font/otf' || mime === 'application/x-font-opentype' || mime === 'application/vnd.ms-opentype') return '.otf';
  return '';
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (_req, file, cb) => {
    const safeExt = resolveSafeExtension(file.originalname || '', file.mimetype || '');
    const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    cb(null, `media-${unique}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 100 * 1024 * 1024, // 100MB max
  },
  fileFilter: (_req, file, cb) => {
    const ext = resolveSafeExtension(file.originalname || '', file.mimetype || '');
    const mime = (file.mimetype || '').toLowerCase();
    const isAllowedImage = ALLOWED_IMAGE_EXTS.has(ext) && (!mime || mime.startsWith('image/'));
    const isAllowedVideo = ALLOWED_VIDEO_EXTS.has(ext) && (!mime || mime.startsWith('video/'));
    const isAllowedFont =
      ALLOWED_FONT_EXTS.has(ext) &&
      (!mime ||
        mime.startsWith('font/') ||
        mime.includes('font') ||
        mime === 'application/octet-stream' ||
        mime === 'application/vnd.ms-opentype');

    if (isAllowedImage || isAllowedVideo || isAllowedFont) {
      cb(null, true);
    } else {
      cb(
        new Error(
          'Unsupported file format. Upload JPG, PNG, WebP, GIF, MP4, WebM, MOV, TTF, OTF, WOFF, or WOFF2 files.'
        )
      );
    }
  },
});

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '1mb' }));

  // Serve uploaded media and font files with CORS & range support
  app.use(
    '/uploads',
    express.static(UPLOADS_DIR, {
      maxAge: '7d',
      fallthrough: false,
      setHeaders: (res) => {
        res.setHeader('Access-Control-Allow-Origin', '*');
      },
    })
  );

  app.get('/api/health', (_req, res) => {
    res.status(200).json({ ok: true });
  });

  app.get('/api/logo', (req, res) => {
    const svg = renderLogoSvg({
      title: typeof req.query.t === 'string' ? req.query.t : 'Folio & Spine',
      subtitle: typeof req.query.s === 'string' ? req.query.s : '',
      emblem: typeof req.query.e === 'string' ? req.query.e : 'crest',
      theme: typeof req.query.c === 'string' ? req.query.c : 'ivory-gold',
    });
    res.status(200);
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.send(svg);
  });

  app.post('/api/upload', (req, res) => {
    upload.single('file')(req, res, (err) => {
      if (err) {
        const isSizeError =
          err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE';
        const status = isSizeError ? 413 : 400;
        const message = isSizeError
          ? 'File is too large. Maximum allowed upload size is 100MB.'
          : err instanceof Error
            ? err.message
            : 'Upload failed.';
        res.status(status).json({ error: message });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: 'No file received.' });
        return;
      }

      const ext = path.extname(req.file.filename).toLowerCase();
      const kind = ALLOWED_VIDEO_EXTS.has(ext)
        ? 'video'
        : ALLOWED_FONT_EXTS.has(ext)
          ? 'font'
          : 'image';
      res.status(200).json({
        ok: true,
        url: `/uploads/${req.file.filename}`,
        kind,
      });
    });
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (!req.path.startsWith('/api')) {
      next(err);
      return;
    }
    const status =
      typeof err === 'object' &&
      err !== null &&
      'status' in err &&
      typeof (err as { status: unknown }).status === 'number'
        ? (err as { status: number }).status
        : 500;
    const message =
      err instanceof Error && err.message
        ? err.message
        : 'Unexpected server error.';
    if (!res.headersSent) {
      res.status(status).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.get('/', async (req, res, next) => {
      const bookId = typeof req.query.book === 'string' ? req.query.book.trim() : '';
      if (!bookId) {
        next();
        return;
      }
      try {
        const proto = (req.get('x-forwarded-proto') || req.protocol || 'http').split(',')[0].trim();
        const host = (req.get('x-forwarded-host') || req.get('host') || `localhost:${PORT}`).split(',')[0].trim();
        const origin = `${proto}://${host}`;
        const rawHtml = fs.readFileSync(path.resolve(__dirname, 'index.html'), 'utf8');
        const transformedHtml = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        const meta = await fetchBookletShareMeta(bookId, origin);
        res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8' }).end(injectShareMetaIntoHtml(transformedHtml, meta));
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.get('/', async (req, res, next) => {
      const bookId = typeof req.query.book === 'string' ? req.query.book.trim() : '';
      if (!bookId) {
        next();
        return;
      }
      try {
        const proto = (req.get('x-forwarded-proto') || req.protocol || 'http').split(',')[0].trim();
        const host = (req.get('x-forwarded-host') || req.get('host') || `localhost:${PORT}`).split(',')[0].trim();
        const origin = `${proto}://${host}`;
        const rawHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
        const meta = await fetchBookletShareMeta(bookId, origin);
        res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8' }).end(injectShareMetaIntoHtml(rawHtml, meta));
      } catch (err) {
        next(err);
      }
    });
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

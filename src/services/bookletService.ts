import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { auth, db, handleFirestoreError, OperationType, storage } from '../firebase';
import type { BookPage } from '../types/booklet';

export interface SharedBookletRecord {
  id: string;
  ownerId: string;
  title: string;
  pages: BookPage[];
  updatedAtMs?: number;
}

function sanitizeUrl(url?: string): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('blob:')) {
    return undefined;
  }
  return trimmed.slice(0, 1000);
}

function sanitizePagesForFirestore(pages: BookPage[]): BookPage[] {
  return pages.slice(0, 24).map((page, idx) => {
    const cleanLayout: BookPage['layout'] =
      page.layout === 'video' ? 'video' : page.layout === 'cover' ? 'cover' : 'image';
    const clean: BookPage = {
      id: (page.id || `page-${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || `page-${idx + 1}`,
      layout: cleanLayout,
      title: (page.title || `Page ${idx + 1}`).trim().slice(0, 120) || `Page ${idx + 1}`,
    };
    const img = sanitizeUrl(page.imageUrl);
    const vid = sanitizeUrl(page.videoUrl);
    const logo = sanitizeUrl(page.logoUrl);
    if (img) clean.imageUrl = img;
    if (vid) clean.videoUrl = vid;
    if (logo) clean.logoUrl = logo;
    if (typeof page.logoX === 'number' && Number.isFinite(page.logoX)) {
      clean.logoX = Math.round(Math.max(0, Math.min(100, page.logoX)) * 10) / 10;
    }
    if (typeof page.logoY === 'number' && Number.isFinite(page.logoY)) {
      clean.logoY = Math.round(Math.max(0, Math.min(100, page.logoY)) * 10) / 10;
    }
    if (typeof page.logoScale === 'number' && Number.isFinite(page.logoScale)) {
      clean.logoScale = Math.round(Math.max(10, Math.min(100, page.logoScale)) * 10) / 10;
    }
    return clean;
  });
}

function generateShareId(): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return `bk_${rand}`;
}

function parseTimestampMs(val: unknown): number {
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: unknown }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return 0;
}

export function buildShareLink(bookletId: string): string {
  const encodedId = encodeURIComponent(bookletId);
  if (typeof window === 'undefined') {
    return `?book=${encodedId}`;
  }
  const { origin, pathname } = window.location;
  const cleanedPath = (pathname || '/')
    .replace(/\/404(?:\.html)?\/?$/i, '/')
    .replace(/\/index\.html\/?$/i, '/');
  const normalizedPath = cleanedPath.endsWith('/') ? cleanedPath : `${cleanedPath}/`;
  const base =
    origin && origin !== 'null'
      ? `${origin}${normalizedPath}`
      : normalizedPath;
  return `${base}?book=${encodedId}`;
}

export async function fetchSharedBooklet(bookletId: string): Promise<SharedBookletRecord | null> {
  if (!/^[a-zA-Z0-9_-]{6,128}$/.test(bookletId)) {
    return null;
  }
  const path = `booklets/${bookletId}`;
  try {
    const snap = await getDoc(doc(db, 'booklets', bookletId));
    if (!snap.exists()) return null;
    const data = snap.data();
    const rawPages = Array.isArray(data.pages) ? (data.pages as BookPage[]) : [];
    if (rawPages.length < 2) return null;
    return {
      id: snap.id,
      ownerId: String(data.ownerId || ''),
      title: String(data.title || 'Shared Booklet'),
      pages: rawPages,
      updatedAtMs: parseTimestampMs(data.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function listUserBooklets(ownerId: string): Promise<SharedBookletRecord[]> {
  const path = 'booklets';
  try {
    const q = query(
      collection(db, 'booklets'),
      where('ownerId', '==', ownerId),
      limit(50)
    );
    const snap = await getDocs(q);
    const records: SharedBookletRecord[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data();
      const rawPages = Array.isArray(data.pages) ? (data.pages as BookPage[]) : [];
      if (rawPages.length >= 2) {
        records.push({
          id: docSnap.id,
          ownerId: String(data.ownerId || ownerId),
          title: String(data.title || 'Untitled Booklet'),
          pages: rawPages,
          updatedAtMs: parseTimestampMs(data.updatedAt) || parseTimestampMs(data.createdAt),
        });
      }
    });
    records.sort((a, b) => (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0));
    return records;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteSharedBooklet(bookletId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Please sign in with a verified Google account to delete booklets.');
  }
  if (!/^[a-zA-Z0-9_-]{6,128}$/.test(bookletId)) {
    throw new Error('Invalid booklet ID.');
  }
  const path = `booklets/${bookletId}`;
  try {
    await deleteDoc(doc(db, 'booklets', bookletId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveSharedBooklet(params: {
  existingId?: string | null;
  existingOwnerId?: string | null;
  forceCreateNew?: boolean;
  title: string;
  pages: BookPage[];
}): Promise<SharedBookletRecord> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Please sign in with a verified Google account to save and share.');
  }

  const localOnlyIdx = params.pages.findIndex((p) => {
    const urlsToCheck =
      p.layout === 'video'
        ? [p.videoUrl]
        : p.layout === 'cover'
          ? [p.imageUrl, p.logoUrl]
          : [p.imageUrl];
    return urlsToCheck.some((u) => Boolean(u && (u.startsWith('blob:') || u.startsWith('data:'))));
  });
  if (localOnlyIdx !== -1) {
    throw new Error(
      `Page ${localOnlyIdx + 1} uses a local device file preview that cannot be opened from a share link. Paste a public image, logo, or video URL on Page ${localOnlyIdx + 1} before sharing.`
    );
  }

  const sanitizedPages = sanitizePagesForFirestore(params.pages);
  if (sanitizedPages.length < 2) {
    throw new Error('A booklet needs at least 2 pages.');
  }

  const cleanTitle = (params.title || 'Shared Booklet').trim().slice(0, 120) || 'Shared Booklet';
  const canUpdateExisting =
    !params.forceCreateNew &&
    Boolean(params.existingId) &&
    Boolean(params.existingOwnerId) &&
    params.existingOwnerId === user.uid;

  if (canUpdateExisting && params.existingId) {
    const path = `booklets/${params.existingId}`;
    try {
      await updateDoc(doc(db, 'booklets', params.existingId), {
        title: cleanTitle,
        pages: sanitizedPages,
        updatedAt: serverTimestamp(),
      });
      return {
        id: params.existingId,
        ownerId: user.uid,
        title: cleanTitle,
        pages: sanitizedPages,
        updatedAtMs: Date.now(),
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  const newId = generateShareId();
  const path = `booklets/${newId}`;
  try {
    await setDoc(doc(db, 'booklets', newId), {
      ownerId: user.uid,
      title: cleanTitle,
      pages: sanitizedPages,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      id: newId,
      ownerId: user.uid,
      title: cleanTitle,
      pages: sanitizedPages,
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function formatServiceError(err: unknown, fallback: string): string {
  const errCode =
    typeof err === 'object' && err !== null && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
      ? (err as { code: string }).code
      : '';
  const errMsg =
    err instanceof Error && err.message
      ? err.message.trim()
      : typeof err === 'string'
        ? err.trim()
        : '';
  const msg = `${errCode} ${errMsg}`.trim();
  if (!msg) return fallback;
  if (
    msg.includes('storage/unknown') ||
    msg.includes('storage/bucket-not-found') ||
    msg.includes('storage/project-not-found') ||
    msg.includes('storage/unauthorized') ||
    msg.includes('storage/unauthenticated') ||
    msg.includes('storage/object-not-found') ||
    msg.includes('storage/retry-limit-exceeded')
  ) {
    return 'Upload endpoint is missing here (static drag-and-drop deploys do not run Netlify Functions) and Firebase Storage is not enabled. Deploy the repo via Git or Netlify CLI so /api/upload runs with Netlify Blobs, or paste a public URL.';
  }
  if (msg.includes('auth/unauthorized-domain')) {
    const host =
      typeof window !== 'undefined' && window.location.hostname
        ? window.location.hostname
        : 'this domain';
    return `Domain "${host}" is not authorized for Google Sign-In in Firebase. Add "${host}" under Firebase Console -> Authentication -> Settings -> Authorized domains.`;
  }
  if (msg.includes('auth/operation-not-allowed')) {
    return 'Google Sign-In is disabled in this Firebase project. Enable Google under Firebase Console -> Authentication -> Sign-in method.';
  }
  if (msg.includes('auth/popup-blocked')) {
    return 'Sign-in popup was blocked by your browser or preview frame. Allow popups, open in a new tab, or use Redirect Sign-In.';
  }
  if (msg.includes('auth/popup-closed-by-user') || msg.includes('auth/cancelled-popup-request')) {
    return 'Google Sign-In window was closed before finishing. If your browser blocks popups or third-party cookies, try Redirect Sign-In below.';
  }
  if (msg.includes('auth/operation-not-supported-in-this-environment')) {
    return 'Popup sign-in is not supported in this embedded frame. Open the app in a new tab and sign in there.';
  }
  if (msg.includes('auth/web-storage-unsupported')) {
    return 'Browser storage/cookies are blocked in this window, which prevents Google Sign-In. Enable site cookies or open in a regular browser window.';
  }
  if (msg.includes('auth/network-request-failed')) {
    return 'Network error while contacting Google Sign-In. Check your connection and try again.';
  }
  if (msg.includes('auth/invalid-api-key') || msg.includes('auth/app-not-authorized')) {
    return 'Firebase configuration error for Google Sign-In. Please check your Firebase project settings.';
  }
  if (errMsg.startsWith('{')) {
    try {
      const parsed = JSON.parse(errMsg) as { error?: string };
      if (parsed && typeof parsed.error === 'string' && parsed.error.trim()) {
        if (parsed.error.includes('Missing or insufficient permissions')) {
          return 'Permission denied. Please make sure you are signed in with your Google account.';
        }
        return parsed.error;
      }
    } catch {
      // Fall through to raw message
    }
  }
  return errMsg || errCode || fallback;
}

async function probeEndpointReachable(
  url: string,
  mode: RequestMode = 'no-cors',
  timeoutMs = 3500
): Promise<boolean> {
  if (typeof fetch !== 'function') return true;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      mode,
      cache: 'no-store',
      signal: controller.signal,
    });
    return mode === 'no-cors' ? true : res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function diagnoseAuthNetworkError(err?: unknown): Promise<string> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return 'Your device appears to be offline. Reconnect to the internet and try again.';
  }

  const customDataMsg =
    typeof err === 'object' &&
    err !== null &&
    'customData' in err &&
    typeof (err as { customData?: { message?: unknown } }).customData?.message === 'string'
      ? String((err as { customData: { message: string } }).customData.message)
      : '';

  const apiKey = auth.app.options.apiKey;
  const authDomain = auth.app.options.authDomain || 'peta-conquest-nlzxc.firebaseapp.com';
  const targets: Array<{ label: string; url: string; mode: RequestMode }> = [
    { label: 'apis.google.com', url: 'https://apis.google.com/js/api.js', mode: 'no-cors' },
    {
      label: authDomain,
      url: `https://${authDomain}/__/auth/iframe`,
      mode: 'no-cors',
    },
    apiKey
      ? {
          label: 'identitytoolkit.googleapis.com',
          url: `https://identitytoolkit.googleapis.com/v1/projects?key=${encodeURIComponent(apiKey)}`,
          mode: 'cors',
        }
      : {
          label: 'identitytoolkit.googleapis.com',
          url: 'https://identitytoolkit.googleapis.com/',
          mode: 'no-cors',
        },
  ];

  const results = await Promise.all(
    targets.map(async (t) => ({ label: t.label, ok: await probeEndpointReachable(t.url, t.mode) }))
  );
  const blocked = results.filter((r) => !r.ok).map((r) => r.label);

  if (blocked.length > 0) {
    return `Your browser or network blocked ${blocked.join(', ')}. Turn off ad blockers, Brave Shields, VPN/DNS filters, or switch networks and try again.`;
  }

  const isFramed = typeof window !== 'undefined' && window.self !== window.top;
  if (isFramed) {
    return 'Google Sign-In could not connect from inside this embedded preview. Open the site in a full browser tab and try again.';
  }

  const hint = customDataMsg ? ` (${customDataMsg})` : '';
  return `Google Sign-In could not complete the connection${hint}. Refresh the page, allow popups and cookies for this site, and disable any ad or tracking blocker before trying again.`;
}

function toFullUrl(rawUrl: string): string {
  if (typeof window === 'undefined') return rawUrl;
  try {
    return new URL(rawUrl, window.location.origin).toString();
  } catch {
    return rawUrl;
  }
}

async function uploadToFirebaseStorageFallback(
  file: File,
  kind: 'image' | 'video'
): Promise<{ url: string; kind: 'image' | 'video'; isLocalPreview: boolean }> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error(
      'Upload server is unavailable here. Sign in with Google to save media to cloud storage, or paste a public URL.'
    );
  }
  const safeName =
    file.name
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || `media-${Date.now()}`;
  const storagePath = `uploads/${user.uid}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeName}`;
  const storageRef = ref(storage, storagePath);
  await uploadBytes(storageRef, file, {
    contentType: file.type || (kind === 'video' ? 'video/mp4' : 'image/png'),
  });
  const url = await getDownloadURL(storageRef);
  return { url, kind, isLocalPreview: false };
}

export async function uploadMediaFile(
  file: File,
  options?: { skipCloudFallback?: boolean }
): Promise<{ url: string; kind: 'image' | 'video'; isLocalPreview: boolean }> {
  const kind: 'image' | 'video' = file.type.startsWith('video/') ? 'video' : 'image';
  const skipCloudFallback = options?.skipCloudFallback ?? false;

  const formData = new FormData();
  formData.append('file', file);

  let response: Response;
  try {
    response = await fetch('/api/upload', {
      method: 'POST',
      body: formData,
    });
  } catch {
    if (skipCloudFallback) {
      throw new Error('Local upload endpoint unavailable.');
    }
    return uploadToFirebaseStorageFallback(file, kind);
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  const text = await response.text();
  const trimmed = text.trim();

  if (response.status === 413) {
    throw new Error(
      'File is too large for Netlify upload (max 5.5 MB). Use a smaller clip or paste a YouTube / public MP4 URL.'
    );
  }

  if (
    response.status === 404 ||
    response.status === 405 ||
    response.status === 501 ||
    contentType.includes('text/html') ||
    trimmed.startsWith('<')
  ) {
    if (skipCloudFallback) {
      throw new Error('Local upload endpoint unavailable.');
    }
    return uploadToFirebaseStorageFallback(file, kind);
  }

  let parsed: { url?: string; kind?: 'image' | 'video'; error?: string } | null = null;
  if (trimmed.length > 0) {
    try {
      parsed = JSON.parse(trimmed) as { url?: string; kind?: 'image' | 'video'; error?: string };
    } catch {
      if (!response.ok) {
        throw new Error(`Upload failed (HTTP ${response.status}).`);
      }
      throw new Error('The upload server returned an unexpected response.');
    }
  }

  if (!response.ok) {
    if (response.status === 413) {
      throw new Error(
        parsed?.error || 'The file is too large for the server to accept (HTTP 413).'
      );
    }
    throw new Error(
      parsed?.error || `The upload server could not complete the request (HTTP ${response.status}).`
    );
  }

  if (!parsed?.url || !parsed?.kind) {
    throw new Error(parsed?.error || 'Upload response was missing media details.');
  }

  return { url: toFullUrl(parsed.url), kind: parsed.kind, isLocalPreview: false };
}

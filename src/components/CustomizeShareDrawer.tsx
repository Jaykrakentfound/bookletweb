import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  Copy,
  CopyPlus,
  Film,
  Image as ImageIcon,
  Link2,
  LogIn,
  LogOut,
  Plus,
  RotateCcw,
  Share2,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import { auth } from '../firebase';
import {
  buildShareLink,
  diagnoseAuthNetworkError,
  formatServiceError,
  saveSharedBooklet,
  type SharedBookletRecord,
  uploadMediaFile,
} from '../services/bookletService';
import {
  DEFAULT_COVER_IMAGE,
  DEFAULT_COVER_LOGO,
  DEFAULT_VIDEO_URL,
  SAMPLE_IMAGE_PRESETS,
} from '../data/sampleBooklet';
import type { BookPage } from '../types/booklet';
import {
  buildGeneratedLogoUrl,
  generateLogoPngFile,
  prepareImageForUpload,
  renderFallbackLogoDataUrl,
  type LogoEmblem,
  type LogoTheme,
} from '../utils/logoGenerator';
import { detectVideoSource, resolveMediaUrl } from '../utils/media';

interface CustomizeShareDrawerProps {
  isOpen: boolean;
  pages: BookPage[];
  bookletTitle: string;
  selectedPageIndex: number;
  sharedId: string | null;
  sharedOwnerId: string | null;
  authReady: boolean;
  user: User | null;
  userBooklets: SharedBookletRecord[];
  isLoadingBooklets: boolean;
  bookletsError?: string | null;
  authError?: string | null;
  onClose: () => void;
  onSelectPage: (index: number) => void;
  onJumpToPageInBook: (index: number) => void;
  onUpdatePages: (nextPages: BookPage[]) => void;
  onUpdateTitle: (title: string) => void;
  onResetSample: () => void;
  onNewBooklet: () => void;
  onOpenBooklet: (record: SharedBookletRecord) => void;
  onDeleteBooklet: (bookletId: string) => Promise<void>;
  onBookletSaved: (record: SharedBookletRecord) => void;
  onUserSignedIn?: (signedInUser: User) => void;
}

export const CustomizeShareDrawer: React.FC<CustomizeShareDrawerProps> = ({
  isOpen,
  pages,
  bookletTitle,
  selectedPageIndex,
  sharedId,
  sharedOwnerId,
  authReady,
  user,
  userBooklets,
  isLoadingBooklets,
  bookletsError,
  authError,
  onClose,
  onSelectPage,
  onJumpToPageInBook,
  onUpdatePages,
  onUpdateTitle,
  onResetSample,
  onNewBooklet,
  onOpenBooklet,
  onDeleteBooklet,
  onBookletSaved,
  onUserSignedIn,
}) => {
  const [isUploading, setIsUploading] = useState(false);
  const [isGeneratingLogo, setIsGeneratingLogo] = useState(false);
  const [logoGenTitle, setLogoGenTitle] = useState(bookletTitle || 'bookletweb');
  const [logoGenSubtitle, setLogoGenSubtitle] = useState('FIELD EDITION');
  const [logoGenEmblem, setLogoGenEmblem] = useState<LogoEmblem>('crest');
  const [logoGenTheme, setLogoGenTheme] = useState<LogoTheme>('ivory-gold');
  const [isSaving, setIsSaving] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [deletingBookletId, setDeletingBookletId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedBookletId, setCopiedBookletId] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copiedLogoUrl, setCopiedLogoUrl] = useState(false);
  const [isDraggingPad, setIsDraggingPad] = useState(false);
  const shareInputRef = useRef<HTMLInputElement>(null);
  const logoPadRef = useRef<HTMLDivElement>(null);

  if (!isOpen) return null;

  const safeIdx = Math.max(0, Math.min(selectedPageIndex, pages.length - 1));
  const currentPage = pages[safeIdx];

  const updateCurrentPage = (patch: Partial<BookPage>) => {
    const next = pages.map((p, idx) => (idx === safeIdx ? { ...p, ...patch } : p));
    onUpdatePages(next);
    setStatusError(null);
  };

  const updateLogoPadFromPointer = (clientX: number, clientY: number) => {
    const pad = logoPadRef.current;
    if (!pad) return;
    const rect = pad.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nextX = Math.max(5, Math.min(95, ((clientX - rect.left) / rect.width) * 100));
    const nextY = Math.max(5, Math.min(95, ((clientY - rect.top) / rect.height) * 100));
    updateCurrentPage({
      logoX: Math.round(nextX * 10) / 10,
      logoY: Math.round(nextY * 10) / 10,
    });
  };

  const handleSelectPage = (idx: number) => {
    onSelectPage(idx);
    onJumpToPageInBook(idx);
    setStatusError(null);
  };

  const handleAddCover = () => {
    if (pages[0]?.layout === 'cover') {
      handleSelectPage(0);
      return;
    }
    if (pages.length >= 24) {
      setStatusError('Booklets can have up to 24 pages.');
      return;
    }
    const coverPage: BookPage = {
      id: `cover-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      layout: 'cover',
      title: 'Cover',
      imageUrl: DEFAULT_COVER_IMAGE,
      logoUrl: DEFAULT_COVER_LOGO,
    };
    const next = [coverPage, ...pages];
    onUpdatePages(next);
    onSelectPage(0);
    onJumpToPageInBook(0);
    setStatusError(null);
  };

  const handleAddPage = (layout: 'image' | 'video') => {
    if (pages.length >= 24) {
      setStatusError('Booklets can have up to 24 pages.');
      return;
    }
    const newPage: BookPage = {
      id: `page-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      layout,
      title: layout === 'video' ? `Video Page ${pages.length + 1}` : `Photo Page ${pages.length + 1}`,
      ...(layout === 'image'
        ? { imageUrl: DEFAULT_COVER_IMAGE }
        : { videoUrl: DEFAULT_VIDEO_URL }),
    };
    const insertAt = safeIdx + 1;
    const next = [...pages.slice(0, insertAt), newPage, ...pages.slice(insertAt)];
    onUpdatePages(next);
    onSelectPage(insertAt);
    onJumpToPageInBook(insertAt);
    setStatusError(null);
  };

  const handleDeletePage = (idx: number) => {
    if (pages.length <= 2) return;
    const next = pages.filter((_, i) => i !== idx);
    onUpdatePages(next);
    const nextIdx = Math.max(0, Math.min(idx, next.length - 1));
    onSelectPage(nextIdx);
    onJumpToPageInBook(nextIdx);
  };

  const handleMovePage = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= pages.length) return;
    const next = [...pages];
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    onUpdatePages(next);
    onSelectPage(target);
    onJumpToPageInBook(target);
  };

  const handleFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'image' | 'video' | 'logo' | 'cover-bg'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsUploading(true);
    setStatusError(null);
    setStatusMessage(null);

    try {
      const preparedFile =
        target === 'logo'
          ? await prepareImageForUpload(file, { preserveTransparency: true, maxDimension: 1024 })
          : target === 'cover-bg' || (target === 'image' && !file.type.startsWith('video/'))
            ? await prepareImageForUpload(file, { maxDimension: 1920 })
            : file;
      const uploaded = await uploadMediaFile(preparedFile);
      if (target === 'logo') {
        updateCurrentPage({
          layout: 'cover',
          logoUrl: uploaded.url,
        });
        setStatusMessage(`Uploaded "${file.name}" and created its logo link.`);
      } else if (target === 'cover-bg') {
        updateCurrentPage({
          layout: 'cover',
          imageUrl: uploaded.url,
        });
        setStatusMessage(`Uploaded "${file.name}" and created its image link.`);
      } else if (uploaded.kind === 'video' || target === 'video') {
        updateCurrentPage({
          layout: 'video',
          videoUrl: uploaded.url,
          title: file.name.replace(/\.[^.]+$/, '') || currentPage.title,
        });
        setStatusMessage(`Uploaded "${file.name}" and created its video link.`);
      } else {
        updateCurrentPage({
          layout: 'image',
          imageUrl: uploaded.url,
          title: file.name.replace(/\.[^.]+$/, '') || currentPage.title,
        });
        setStatusMessage(`Uploaded "${file.name}" and created its image link.`);
      }
    } catch (err) {
      setStatusError(formatServiceError(err, 'Upload failed.'));
    } finally {
      setIsUploading(false);
    }
  };

  const handleGenerateLogo = async () => {
    setIsGeneratingLogo(true);
    setStatusError(null);
    setStatusMessage(null);

    const options = {
      title: logoGenTitle || bookletTitle || 'bookletweb',
      subtitle: logoGenSubtitle,
      emblem: logoGenEmblem,
      theme: logoGenTheme,
    };

    try {
      let logoUrl: string;
      try {
        const generatedFile = await generateLogoPngFile(options);
        const uploaded = await uploadMediaFile(generatedFile, { skipCloudFallback: true });
        logoUrl = uploaded.url;
      } catch {
        // Static hosting (e.g. Netlify) uses the /api/logo function URL directly
        logoUrl = buildGeneratedLogoUrl(options);
      }

      updateCurrentPage({
        layout: 'cover',
        logoUrl,
      });
      setStatusMessage('Generated logo image and created its link on the cover.');
    } catch (err) {
      setStatusError(formatServiceError(err, 'Could not generate logo image.'));
    } finally {
      setIsGeneratingLogo(false);
    }
  };

  const resetStaleAuthResolverCache = () => {
    try {
      const resolver = (
        auth as unknown as {
          _popupRedirectResolver?: { originValidationPromises?: Record<string, unknown> };
        }
      )._popupRedirectResolver;
      if (resolver?.originValidationPromises) {
        for (const key of Object.keys(resolver.originValidationPromises)) {
          delete resolver.originValidationPromises[key];
        }
      }
    } catch {
      // Ignore SDK internal changes
    }
  };

  const handleSignIn = async () => {
    setIsSigningIn(true);
    setStatusError(null);
    setStatusMessage(null);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const credential = await signInWithPopup(auth, provider);
      if (credential?.user) {
        onUserSignedIn?.(credential.user);
      }
    } catch (err) {
      resetStaleAuthResolverCache();
      const formatted = formatServiceError(
        err,
        'Google Sign-In could not complete. Please try again.'
      );
      const rawCode =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      const rawMsg = err instanceof Error ? err.message : '';
      if (`${rawCode} ${rawMsg}`.includes('network-request-failed')) {
        const detail = await diagnoseAuthNetworkError(err);
        setStatusError(detail);
      } else {
        setStatusError(formatted);
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignInRedirect = async () => {
    setIsSigningIn(true);
    setStatusError(null);
    setStatusMessage(null);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithRedirect(auth, provider);
    } catch (err) {
      resetStaleAuthResolverCache();
      const formatted = formatServiceError(err, 'Redirect sign-in failed. Please try again.');
      const rawCode =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      const rawMsg = err instanceof Error ? err.message : '';
      if (`${rawCode} ${rawMsg}`.includes('network-request-failed')) {
        const detail = await diagnoseAuthNetworkError(err);
        setStatusError(detail);
      } else {
        setStatusError(formatted);
      }
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
      setStatusMessage(null);
      setConfirmDeleteId(null);
    } catch {
      // Ignore
    }
  };

  const copyText = async (text: string): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      try {
        const el = document.createElement('textarea');
        el.value = text;
        el.setAttribute('readonly', '');
        el.style.position = 'fixed';
        el.style.opacity = '0';
        document.body.appendChild(el);
        el.select();
        const copiedOk = document.execCommand('copy');
        document.body.removeChild(el);
        return copiedOk;
      } catch {
        return false;
      }
    }
  };

  const handleSaveAndShare = async (forceCreateNew = false) => {
    setIsSaving(true);
    setStatusError(null);
    setStatusMessage(null);

    try {
      const saved = await saveSharedBooklet({
        existingId: sharedId,
        existingOwnerId: sharedOwnerId,
        forceCreateNew,
        title: bookletTitle,
        pages,
      });
      onBookletSaved(saved);

      const shareLink = buildShareLink(saved.id);
      const ok = await copyText(shareLink);
      if (ok) {
        setCopied(true);
        setTimeout(() => setCopied(false), 2200);
        setStatusMessage(
          forceCreateNew
            ? `Saved "${saved.title}" as a new booklet and copied its link.`
            : 'Saved and copied share link.'
        );
      } else {
        setStatusMessage('Saved! Copy your share link below.');
      }
    } catch (err) {
      setStatusError(formatServiceError(err, 'Failed to save booklet.'));
    } finally {
      setIsSaving(false);
    }
  };

  const shareUrl = sharedId ? buildShareLink(sharedId) : null;

  const handleCopyShareUrl = async () => {
    if (!shareUrl) return;
    const ok = await copyText(shareUrl);
    if (!ok) {
      shareInputRef.current?.select();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2200);
  };

  const handleCopyBookletLink = async (id: string) => {
    const link = buildShareLink(id);
    const ok = await copyText(link);
    if (ok) {
      setCopiedBookletId(id);
      setTimeout(() => setCopiedBookletId(null), 2000);
      setStatusMessage('Copied share link.');
      setStatusError(null);
    } else {
      setStatusError('Open the booklet to copy its share link.');
    }
  };

  const handleConfirmDeleteBooklet = async (id: string) => {
    setDeletingBookletId(id);
    setStatusError(null);
    setStatusMessage(null);
    try {
      await onDeleteBooklet(id);
      setConfirmDeleteId(null);
      setStatusMessage('Booklet deleted.');
    } catch (err) {
      setStatusError(formatServiceError(err, 'Failed to delete booklet.'));
    } finally {
      setDeletingBookletId(null);
    }
  };

  const isOwnerOfCurrentShare = Boolean(user && sharedId && sharedOwnerId === user.uid);
  const detectedVideo = detectVideoSource(currentPage.videoUrl);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-stone-950/20 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <aside
        aria-label="Edit photos, videos, and share booklet"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md h-full bg-white text-stone-900 border-l border-stone-200 shadow-2xl flex flex-col"
      >
        {/* Drawer Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-stone-200">
          <h2 className="text-sm font-semibold text-stone-900">Edit Photos, Videos &amp; Share</h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onResetSample();
                setStatusMessage('Restored default sample pages.');
                setStatusError(null);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-stone-200 text-xs text-stone-600 hover:text-stone-900 hover:bg-stone-50 cursor-pointer"
              title="Reset to sample pages"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close editor"
              className="p-1.5 rounded-lg text-stone-500 hover:text-stone-900 hover:bg-stone-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 subtle-scroll">
          {(statusError || bookletsError || authError) && (
            <div className="px-3 py-2 rounded-lg border border-rose-200 bg-rose-50 text-xs text-rose-800">
              {statusError || bookletsError || authError}
            </div>
          )}
          {statusMessage && (
            <div className="px-3 py-2 rounded-lg border border-emerald-200 bg-emerald-50 text-xs text-emerald-800">
              {statusMessage}
            </div>
          )}

          {/* My Booklets Switcher & Creator */}
          <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 text-stone-600" />
                <span className="text-xs font-semibold text-stone-900">
                  My Booklets{user ? ` (${userBooklets.length})` : ''}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  onNewBooklet();
                  setConfirmDeleteId(null);
                  setStatusMessage('Started a new booklet. Add your photos/videos and save to share.');
                  setStatusError(null);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-stone-900 text-white hover:bg-stone-800 text-[11px] font-medium cursor-pointer transition-colors"
              >
                <Plus className="w-3 h-3" />
                <span>New Booklet</span>
              </button>
            </div>

            {!authReady ? (
              <p className="text-[11px] text-stone-500">Checking account...</p>
            ) : !user ? (
              <p className="text-[11px] text-stone-500">
                Sign in with Google below to save multiple booklets and access their share links anytime.
              </p>
            ) : isLoadingBooklets ? (
              <p className="text-[11px] text-stone-500">Loading your booklets...</p>
            ) : userBooklets.length === 0 ? (
              <p className="text-[11px] text-stone-500">
                No saved booklets yet. Click &ldquo;Save &amp; Create Share Link&rdquo; below to save this one.
              </p>
            ) : (
              <div className="max-h-40 overflow-y-auto space-y-1.5 pr-0.5 subtle-scroll">
                {userBooklets.map((book) => {
                  const isActive = book.id === sharedId;
                  const isConfirmingDelete = confirmDeleteId === book.id;
                  const isDeletingThis = deletingBookletId === book.id;
                  return (
                    <div
                      key={book.id}
                      className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-xs transition-colors ${
                        isActive
                          ? 'border-stone-900 bg-white shadow-2xs'
                          : 'border-stone-200 bg-white/80 hover:border-stone-300'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onOpenBooklet(book);
                          setConfirmDeleteId(null);
                          setStatusMessage(`Opened "${book.title}".`);
                          setStatusError(null);
                        }}
                        className="flex-1 min-w-0 text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium text-stone-900 truncate">
                            {book.title}
                          </span>
                          {isActive && (
                            <span className="shrink-0 text-[10px] font-medium text-stone-500">
                              (Open)
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] text-stone-500">
                          {book.pages.length} pages
                        </span>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        {isConfirmingDelete ? (
                          <>
                            <button
                              type="button"
                              disabled={isDeletingThis}
                              onClick={() => handleConfirmDeleteBooklet(book.id)}
                              className="px-2 py-1 rounded bg-rose-600 text-white hover:bg-rose-700 text-[10px] font-medium cursor-pointer disabled:opacity-50"
                            >
                              {isDeletingThis ? '...' : 'Delete'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-1.5 py-1 rounded border border-stone-200 text-[10px] text-stone-600 hover:bg-stone-100 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => handleCopyBookletLink(book.id)}
                              aria-label={`Copy share link for ${book.title}`}
                              title="Copy share link"
                              className="p-1.5 rounded-md text-stone-500 hover:text-stone-900 hover:bg-stone-100 cursor-pointer"
                            >
                              {copiedBookletId === book.id ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <Link2 className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(book.id)}
                              aria-label={`Delete ${book.title}`}
                              title="Delete booklet"
                              className="p-1.5 rounded-md text-stone-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Page Strip Selector */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-stone-600">
                Pages ({pages.length})
              </span>
              <div className="flex items-center gap-1.5">
                {pages[0]?.layout !== 'cover' && (
                  <button
                    type="button"
                    onClick={handleAddCover}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-stone-200 text-[11px] font-medium text-stone-700 hover:bg-stone-50 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Cover</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleAddPage('image')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-stone-200 text-[11px] font-medium text-stone-700 hover:bg-stone-50 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Photo</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleAddPage('video')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-stone-200 text-[11px] font-medium text-stone-700 hover:bg-stone-50 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Video</span>
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2 overflow-x-auto pb-1 subtle-scroll">
              {pages.map((page, idx) => {
                const isSelected = idx === safeIdx;
                return (
                  <button
                    key={page.id}
                    type="button"
                    onClick={() => handleSelectPage(idx)}
                    className={`shrink-0 w-16 h-20 rounded-lg border overflow-hidden relative flex items-center justify-center transition-all cursor-pointer ${
                      isSelected
                        ? 'border-stone-900 ring-2 ring-stone-900/15 bg-stone-100'
                        : 'border-stone-200 bg-stone-50 hover:border-stone-400'
                    }`}
                  >
                    {page.layout === 'cover' ? (
                      <>
                        {page.imageUrl && (
                          <img
                            src={resolveMediaUrl(page.imageUrl)}
                            alt={page.title}
                            referrerPolicy="no-referrer"
                            className="absolute inset-0 w-full h-full object-cover"
                          />
                        )}
                        {page.logoUrl ? (
                          <img
                            src={resolveMediaUrl(page.logoUrl)}
                            alt="Cover logo"
                            referrerPolicy="no-referrer"
                            onError={(e) => {
                              const fallback = renderFallbackLogoDataUrl(page.logoUrl);
                              if (fallback && e.currentTarget.src !== fallback) {
                                e.currentTarget.src = fallback;
                              }
                            }}
                            className="relative z-10 max-w-[72%] max-h-[55%] object-contain drop-shadow-xs"
                          />
                        ) : !page.imageUrl ? (
                          <Sparkles className="relative z-10 w-5 h-5 text-stone-500" />
                        ) : null}
                      </>
                    ) : page.layout === 'image' && page.imageUrl ? (
                      <img
                        src={resolveMediaUrl(page.imageUrl)}
                        alt={page.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Film className="w-5 h-5 text-stone-500" />
                    )}
                    <span className="absolute bottom-1 right-1 z-20 px-1 py-0.5 rounded bg-black/75 text-[10px] font-medium tabular-nums text-white leading-none">
                      {page.layout === 'cover' ? 'Cover' : idx + 1}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Page Controls */}
          <div className="pt-4 border-t border-stone-200 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-stone-900 tabular-nums">
                {currentPage.layout === 'cover'
                  ? 'Front Cover'
                  : `Page ${safeIdx + 1} of ${pages.length}`}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleMovePage(safeIdx, -1)}
                  disabled={safeIdx === 0 || (safeIdx === 1 && pages[0]?.layout === 'cover')}
                  aria-label="Move page earlier"
                  className="p-1.5 rounded-md border border-stone-200 text-stone-600 hover:bg-stone-50 disabled:opacity-30 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleMovePage(safeIdx, 1)}
                  disabled={safeIdx === pages.length - 1 || currentPage.layout === 'cover'}
                  aria-label="Move page later"
                  className="p-1.5 rounded-md border border-stone-200 text-stone-600 hover:bg-stone-50 disabled:opacity-30 cursor-pointer"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDeletePage(safeIdx)}
                  disabled={pages.length <= 2}
                  aria-label="Delete page"
                  className="p-1.5 rounded-md border border-stone-200 text-stone-600 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-30 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Type Toggle: Cover (page 1 only) / Photo / Video */}
            <div className={`grid gap-1.5 p-1 rounded-lg bg-stone-100 ${safeIdx === 0 ? 'grid-cols-3' : 'grid-cols-2'}`}>
              {safeIdx === 0 && (
                <button
                  type="button"
                  onClick={() =>
                    updateCurrentPage({
                      layout: 'cover',
                      title: 'Cover',
                      imageUrl: currentPage.imageUrl,
                      logoUrl: currentPage.logoUrl || DEFAULT_COVER_LOGO,
                    })
                  }
                  className={`inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    currentPage.layout === 'cover'
                      ? 'bg-white text-stone-900 shadow-xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Cover</span>
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  updateCurrentPage({
                    layout: 'image',
                    imageUrl: currentPage.imageUrl || DEFAULT_COVER_IMAGE,
                  })
                }
                className={`inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  currentPage.layout === 'image'
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>Photo</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  updateCurrentPage({
                    layout: 'video',
                    videoUrl: currentPage.videoUrl || DEFAULT_VIDEO_URL,
                  })
                }
                className={`inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  currentPage.layout === 'video'
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <Film className="w-3.5 h-3.5" />
                <span>Video</span>
              </button>
            </div>

            {currentPage.layout === 'cover' ? (
              <div className="space-y-4">
                {/* Logo Generator, Crest Preset, Upload, & URL */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-stone-700">Cover Logo</span>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          updateCurrentPage({
                            layout: 'cover',
                            logoUrl: DEFAULT_COVER_LOGO,
                          });
                          setStatusMessage('Applied Crest Logo image to the cover.');
                          setStatusError(null);
                        }}
                        className="text-[11px] font-medium text-stone-600 hover:text-stone-900 cursor-pointer"
                      >
                        Use Crest Logo
                      </button>
                      {currentPage.logoUrl && (
                        <button
                          type="button"
                          onClick={() => updateCurrentPage({ logoUrl: undefined })}
                          className="text-[11px] text-stone-500 hover:text-rose-600 cursor-pointer"
                        >
                          Remove logo
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Built-in Logo Image Generator */}
                  <div className="rounded-lg border border-stone-200 bg-stone-50/80 p-3 space-y-2.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-stone-800">
                      <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                      <span>Generate Cover Logo Image</span>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={logoGenTitle}
                        onChange={(e) => setLogoGenTitle(e.target.value)}
                        maxLength={32}
                        placeholder="Logo title"
                        className="w-full px-2.5 py-1.5 rounded-md border border-stone-200 bg-white text-xs text-stone-900 focus:outline-none focus:border-stone-900"
                      />
                      <input
                        type="text"
                        value={logoGenSubtitle}
                        onChange={(e) => setLogoGenSubtitle(e.target.value)}
                        maxLength={36}
                        placeholder="Subtitle (optional)"
                        className="w-full px-2.5 py-1.5 rounded-md border border-stone-200 bg-white text-xs text-stone-900 focus:outline-none focus:border-stone-900"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={logoGenEmblem}
                        onChange={(e) => setLogoGenEmblem(e.target.value as LogoEmblem)}
                        aria-label="Logo emblem style"
                        className="w-full px-2 py-1.5 rounded-md border border-stone-200 bg-white text-xs text-stone-900 focus:outline-none focus:border-stone-900"
                      >
                        <option value="crest">Open Book Crest</option>
                        <option value="compass">Compass Rose</option>
                        <option value="wave">Ocean Waves</option>
                        <option value="monogram">Monogram Initials</option>
                      </select>

                      <select
                        value={logoGenTheme}
                        onChange={(e) => setLogoGenTheme(e.target.value as LogoTheme)}
                        aria-label="Logo color theme"
                        className="w-full px-2 py-1.5 rounded-md border border-stone-200 bg-white text-xs text-stone-900 focus:outline-none focus:border-stone-900"
                      >
                        <option value="ivory-gold">Ivory &amp; Gold Badge</option>
                        <option value="navy-gold">Deep Navy &amp; Gold</option>
                        <option value="transparent-gold">Transparent Gold</option>
                        <option value="transparent-white">Transparent White</option>
                        <option value="transparent-ink">Transparent Ink</option>
                      </select>
                    </div>

                    <button
                      type="button"
                      disabled={isGeneratingLogo || isUploading}
                      onClick={handleGenerateLogo}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md bg-stone-900 text-white hover:bg-stone-800 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>
                        {isGeneratingLogo ? 'Generating logo image...' : 'Generate & Put on Cover'}
                      </span>
                    </button>
                  </div>

                  <label className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-dashed border-stone-300 bg-stone-50 hover:bg-stone-100 hover:border-stone-400 text-xs font-medium text-stone-700 cursor-pointer transition-colors">
                    <Upload className="w-4 h-4" />
                    <span>{isUploading ? 'Uploading logo...' : 'Upload Logo (PNG, JPG, WebP, SVG)'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                      disabled={isUploading || isGeneratingLogo}
                      onChange={(e) => handleFileUpload(e, 'logo')}
                      className="sr-only"
                    />
                  </label>

                  <div>
                    <label className="block text-[11px] font-medium text-stone-600 mb-1">
                      Logo Image Link (auto-created or paste URL)
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="url"
                        value={
                          currentPage.logoUrl && !currentPage.logoUrl.startsWith('http') && typeof window !== 'undefined'
                            ? (() => {
                                try {
                                  return new URL(
                                    resolveMediaUrl(currentPage.logoUrl) || currentPage.logoUrl,
                                    window.location.href
                                  ).toString();
                                } catch {
                                  return currentPage.logoUrl;
                                }
                              })()
                            : currentPage.logoUrl || ''
                        }
                        onChange={(e) =>
                          updateCurrentPage({ logoUrl: e.target.value || undefined })
                        }
                        placeholder="https://.../logo.png"
                        className="flex-1 px-3 py-2 rounded-lg border border-stone-200 text-xs text-stone-900 focus:outline-none focus:border-stone-900"
                      />
                      {currentPage.logoUrl && (
                        <button
                          type="button"
                          onClick={async () => {
                            const raw = currentPage.logoUrl || '';
                            let linkToCopy = raw;
                            if (raw && !raw.startsWith('http') && typeof window !== 'undefined') {
                              try {
                                linkToCopy = new URL(
                                  resolveMediaUrl(raw) || raw,
                                  window.location.href
                                ).toString();
                              } catch {
                                linkToCopy = raw;
                              }
                            }
                            const ok = await copyText(linkToCopy);
                            if (ok) {
                              setCopiedLogoUrl(true);
                              setTimeout(() => setCopiedLogoUrl(false), 2000);
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-[11px] font-medium text-stone-700 shrink-0 cursor-pointer"
                          title="Copy logo link"
                        >
                          {copiedLogoUrl ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedLogoUrl ? 'Copied' : 'Copy'}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {currentPage.logoUrl && (
                    <div className="rounded-lg border border-stone-200 bg-stone-50/80 p-3 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-stone-700">
                          Move &amp; Resize Logo (drag cover or pad)
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateCurrentPage({ logoX: 50, logoY: 50, logoScale: 55 })
                          }
                          className="text-[11px] font-medium text-stone-600 hover:text-stone-900 cursor-pointer"
                        >
                          Center
                        </button>
                      </div>

                      {/* Interactive mini-cover position pad */}
                      <div
                        ref={logoPadRef}
                        onPointerDown={(e) => {
                          e.preventDefault();
                          e.currentTarget.setPointerCapture(e.pointerId);
                          setIsDraggingPad(true);
                          updateLogoPadFromPointer(e.clientX, e.clientY);
                        }}
                        onPointerMove={(e) => {
                          if (!isDraggingPad) return;
                          updateLogoPadFromPointer(e.clientX, e.clientY);
                        }}
                        onPointerUp={(e) => {
                          if (!isDraggingPad) return;
                          try {
                            e.currentTarget.releasePointerCapture(e.pointerId);
                          } catch {
                            // Ignore
                          }
                          setIsDraggingPad(false);
                        }}
                        onPointerCancel={() => setIsDraggingPad(false)}
                        className="relative w-32 aspect-[4/5] mx-auto rounded-md border border-stone-300 bg-white overflow-hidden select-none touch-none cursor-crosshair shadow-2xs"
                      >
                        {currentPage.imageUrl && (
                          <img
                            src={resolveMediaUrl(currentPage.imageUrl)}
                            alt=""
                            draggable={false}
                            referrerPolicy="no-referrer"
                            className="absolute inset-0 w-full h-full object-cover opacity-85 pointer-events-none"
                          />
                        )}
                        <img
                          src={resolveMediaUrl(currentPage.logoUrl)}
                          alt="Logo preview"
                          draggable={false}
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            const fallback = renderFallbackLogoDataUrl(currentPage.logoUrl);
                            if (fallback && e.currentTarget.src !== fallback) {
                              e.currentTarget.src = fallback;
                            }
                          }}
                          style={{
                            left: `${typeof currentPage.logoX === 'number' ? currentPage.logoX : 50}%`,
                            top: `${typeof currentPage.logoY === 'number' ? currentPage.logoY : 50}%`,
                            width: `${typeof currentPage.logoScale === 'number' ? currentPage.logoScale : 55}%`,
                          }}
                          className="absolute -translate-x-1/2 -translate-y-1/2 h-auto object-contain pointer-events-none drop-shadow-xs"
                        />
                      </div>

                      <div className="space-y-2">
                        <div>
                          <div className="flex items-center justify-between text-[11px] text-stone-600 mb-0.5">
                            <span>Logo Size</span>
                            <span className="tabular-nums font-medium">
                              {Math.round(
                                typeof currentPage.logoScale === 'number'
                                  ? currentPage.logoScale
                                  : 55
                              )}
                              %
                            </span>
                          </div>
                          <input
                            type="range"
                            min={15}
                            max={90}
                            step={1}
                            value={
                              typeof currentPage.logoScale === 'number'
                                ? currentPage.logoScale
                                : 55
                            }
                            onChange={(e) =>
                              updateCurrentPage({ logoScale: Number(e.target.value) })
                            }
                            className="w-full accent-stone-900 cursor-pointer"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-2.5">
                          <div>
                            <div className="flex items-center justify-between text-[11px] text-stone-600 mb-0.5">
                              <span>Left / Right</span>
                              <span className="tabular-nums">
                                {Math.round(
                                  typeof currentPage.logoX === 'number' ? currentPage.logoX : 50
                                )}
                                %
                              </span>
                            </div>
                            <input
                              type="range"
                              min={5}
                              max={95}
                              step={1}
                              value={
                                typeof currentPage.logoX === 'number' ? currentPage.logoX : 50
                              }
                              onChange={(e) =>
                                updateCurrentPage({ logoX: Number(e.target.value) })
                              }
                              className="w-full accent-stone-900 cursor-pointer"
                            />
                          </div>
                          <div>
                            <div className="flex items-center justify-between text-[11px] text-stone-600 mb-0.5">
                              <span>Up / Down</span>
                              <span className="tabular-nums">
                                {Math.round(
                                  typeof currentPage.logoY === 'number' ? currentPage.logoY : 50
                                )}
                                %
                              </span>
                            </div>
                            <input
                              type="range"
                              min={5}
                              max={95}
                              step={1}
                              value={
                                typeof currentPage.logoY === 'number' ? currentPage.logoY : 50
                              }
                              onChange={(e) =>
                                updateCurrentPage({ logoY: Number(e.target.value) })
                              }
                              className="w-full accent-stone-900 cursor-pointer"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Optional Cover Background Photo */}
                <div className="pt-3 border-t border-stone-100 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-stone-700">
                      Cover Background (Optional)
                    </span>
                    {currentPage.imageUrl && (
                      <button
                        type="button"
                        onClick={() => updateCurrentPage({ imageUrl: undefined })}
                        className="text-[11px] text-stone-500 hover:text-rose-600 cursor-pointer"
                      >
                        Use plain cover
                      </button>
                    )}
                  </div>

                  <label className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-dashed border-stone-300 bg-stone-50 hover:bg-stone-100 hover:border-stone-400 text-xs font-medium text-stone-700 cursor-pointer transition-colors">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{isUploading ? 'Uploading...' : 'Upload Background Photo'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      disabled={isUploading}
                      onChange={(e) => handleFileUpload(e, 'cover-bg')}
                      className="sr-only"
                    />
                  </label>

                  <input
                    type="url"
                    value={currentPage.imageUrl || ''}
                    onChange={(e) =>
                      updateCurrentPage({ imageUrl: e.target.value || undefined })
                    }
                    placeholder="https://.../cover-background.jpg"
                    className="w-full px-3 py-2 rounded-lg border border-stone-200 text-xs text-stone-900 focus:outline-none focus:border-stone-900"
                  />

                  <div className="space-y-1.5">
                    <span className="block text-[11px] font-medium text-stone-600">
                      Or pick from site gallery
                    </span>
                    <div className="grid grid-cols-5 gap-1.5">
                      {SAMPLE_IMAGE_PRESETS.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => updateCurrentPage({ imageUrl: preset.url })}
                          title={preset.label}
                          className={`aspect-square rounded-md overflow-hidden border transition-all cursor-pointer ${
                            currentPage.imageUrl === preset.url
                              ? 'border-stone-900 ring-2 ring-stone-900/20'
                              : 'border-stone-200 hover:border-stone-400'
                          }`}
                        >
                          <img
                            src={resolveMediaUrl(preset.url)}
                            alt={preset.label}
                            className="w-full h-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            ) : currentPage.layout === 'image' ? (
              <div className="space-y-3">
                <label className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-dashed border-stone-300 bg-stone-50 hover:bg-stone-100 hover:border-stone-400 text-xs font-medium text-stone-700 cursor-pointer transition-colors">
                  <Upload className="w-4 h-4" />
                  <span>{isUploading ? 'Uploading photo...' : 'Upload Photo from Device'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    disabled={isUploading}
                    onChange={(e) => handleFileUpload(e, 'image')}
                    className="sr-only"
                  />
                </label>

                <div>
                  <label className="block text-[11px] font-medium text-stone-600 mb-1">
                    Or paste photo URL
                  </label>
                  <input
                    type="url"
                    value={currentPage.imageUrl || ''}
                    onChange={(e) => updateCurrentPage({ imageUrl: e.target.value })}
                    placeholder="https://..."
                    className="w-full px-3 py-2 rounded-lg border border-stone-200 text-xs text-stone-900 focus:outline-none focus:border-stone-900"
                  />
                </div>

                <div className="space-y-1.5">
                  <span className="block text-[11px] font-medium text-stone-600">
                    Or pick from site gallery
                  </span>
                  <div className="grid grid-cols-5 gap-1.5">
                    {SAMPLE_IMAGE_PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => updateCurrentPage({ imageUrl: preset.url })}
                        title={preset.label}
                        className={`aspect-square rounded-md overflow-hidden border transition-all cursor-pointer ${
                          currentPage.imageUrl === preset.url
                            ? 'border-stone-900 ring-2 ring-stone-900/20'
                            : 'border-stone-200 hover:border-stone-400'
                        }`}
                      >
                        <img
                          src={resolveMediaUrl(preset.url)}
                          alt={preset.label}
                          className="w-full h-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <label className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-dashed border-stone-300 bg-stone-50 hover:bg-stone-100 hover:border-stone-400 text-xs font-medium text-stone-700 cursor-pointer transition-colors">
                  <Upload className="w-4 h-4" />
                  <span>{isUploading ? 'Uploading video...' : 'Upload Video (.mp4, .webm, .mov)'}</span>
                  <input
                    type="file"
                    accept="video/mp4,video/webm,video/quicktime"
                    disabled={isUploading}
                    onChange={(e) => handleFileUpload(e, 'video')}
                    className="sr-only"
                  />
                </label>

                <div>
                  <label className="block text-[11px] font-medium text-stone-600 mb-1">
                    Or paste MP4 / YouTube URL
                  </label>
                  <input
                    type="url"
                    value={currentPage.videoUrl || ''}
                    onChange={(e) => updateCurrentPage({ videoUrl: e.target.value })}
                    placeholder="https://youtube.com/... or https://.../clip.mp4"
                    className="w-full px-3 py-2 rounded-lg border border-stone-200 text-xs text-stone-900 focus:outline-none focus:border-stone-900"
                  />
                  <p className="mt-1 text-[11px] text-stone-500">
                    Source type: <span className="font-medium uppercase">{detectedVideo}</span>
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Share Booklet Section */}
          <div className="pt-4 border-t border-stone-200 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-stone-900">Share This Booklet</span>
              {user && (
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1 text-[11px] text-stone-500 hover:text-stone-900 cursor-pointer"
                >
                  <LogOut className="w-3 h-3" />
                  <span>Sign out</span>
                </button>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-medium text-stone-600 mb-1">
                Booklet Name
              </label>
              <input
                type="text"
                value={bookletTitle}
                onChange={(e) => onUpdateTitle(e.target.value)}
                maxLength={120}
                className="w-full px-3 py-2 rounded-lg border border-stone-200 text-xs text-stone-900 focus:outline-none focus:border-stone-900"
              />
            </div>

            {!authReady ? (
              <p className="text-xs text-stone-500">Checking account status...</p>
            ) : !user ? (
              <div className="space-y-2">
                {(statusError || authError) && (
                  <div className="px-3 py-2 rounded-lg border border-rose-200 bg-rose-50 text-xs text-rose-800">
                    {statusError || authError}
                  </div>
                )}
                <button
                  type="button"
                  onClick={handleSignIn}
                  disabled={isSigningIn}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-stone-900 text-white hover:bg-stone-800 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>{isSigningIn ? 'Signing in...' : 'Sign in with Google to Save & Share'}</span>
                </button>
                {typeof window !== 'undefined' && window.self === window.top ? (
                  <button
                    type="button"
                    onClick={handleSignInRedirect}
                    disabled={isSigningIn}
                    className="w-full py-1.5 text-[11px] font-medium text-stone-600 hover:text-stone-900 underline underline-offset-2 cursor-pointer disabled:opacity-50"
                  >
                    Popup blocked? Use Redirect Sign-In instead
                  </button>
                ) : typeof window !== 'undefined' ? (
                  <a
                    href={window.location.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block text-center py-1 text-[11px] font-medium text-stone-600 hover:text-stone-900 underline underline-offset-2"
                  >
                    Embedded preview blocking login? Open in a new tab
                  </a>
                ) : null}
              </div>
            ) : (
              <div className="space-y-2">
                {statusError && (
                  <div className="px-3 py-2 rounded-lg border border-rose-200 bg-rose-50 text-xs text-rose-800">
                    {statusError}
                  </div>
                )}
                <p className="text-[11px] text-stone-500 truncate">
                  Signed in as {user.displayName || user.email}
                </p>
                <button
                  type="button"
                  onClick={() => handleSaveAndShare(false)}
                  disabled={isSaving || isUploading || isGeneratingLogo}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-stone-900 text-white hover:bg-stone-800 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>
                    {isSaving
                      ? 'Saving...'
                      : isOwnerOfCurrentShare
                        ? 'Save Changes & Copy Link'
                        : 'Save & Create Share Link'}
                  </span>
                </button>

                {isOwnerOfCurrentShare && (
                  <button
                    type="button"
                    onClick={() => handleSaveAndShare(true)}
                    disabled={isSaving || isUploading || isGeneratingLogo}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-stone-200 bg-white text-stone-700 hover:bg-stone-50 hover:text-stone-900 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <CopyPlus className="w-3.5 h-3.5" />
                    <span>Save as Separate New Booklet</span>
                  </button>
                )}
              </div>
            )}

            {shareUrl && (
              <div className="rounded-lg border border-stone-200 bg-stone-50 p-2.5 space-y-2">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-stone-600">
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Anyone with this link can view your booklet</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    ref={shareInputRef}
                    type="text"
                    readOnly
                    value={shareUrl}
                    onFocus={(e) => e.target.select()}
                    className="flex-1 px-2.5 py-1.5 rounded border border-stone-200 bg-white text-[11px] text-stone-700"
                  />
                  <button
                    type="button"
                    onClick={handleCopyShareUrl}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-stone-200 bg-white hover:bg-stone-100 text-[11px] font-medium text-stone-800 shrink-0 cursor-pointer"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
};

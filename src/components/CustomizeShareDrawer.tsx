import React, { useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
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
  Type,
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
import type {
  BookPage,
  PageBgThemeType,
  PageTextBlock,
  TextAlignType,
  TextFontType,
  TextSizeType,
  TextThemeType,
} from '../types/booklet';
import { formatFontDisplayName, loadCustomFont } from '../utils/customFont';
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
  selectedTextBlockId?: string | null;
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
  onSelectTextBlock?: (blockId: string | null) => void;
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
  selectedTextBlockId = null,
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
  onSelectTextBlock,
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
  const [isDraggingTextPad, setIsDraggingTextPad] = useState(false);
  const shareInputRef = useRef<HTMLInputElement>(null);
  const logoPadRef = useRef<HTMLDivElement>(null);
  const textPadRef = useRef<HTMLDivElement>(null);
  const textBoxInputRef = useRef<HTMLTextAreaElement>(null);

  if (!isOpen) return null;

  const safeIdx = Math.max(0, Math.min(selectedPageIndex, pages.length - 1));
  const currentPage = pages[safeIdx];

  const updateCurrentPage = (patch: Partial<BookPage>) => {
    const next = pages.map((p, idx) => (idx === safeIdx ? { ...p, ...patch } : p));
    onUpdatePages(next);
    setStatusError(null);
  };

  const pageTextBlocks = Array.isArray(currentPage.textBlocks) ? currentPage.textBlocks : [];
  const activeTextBlock =
    pageTextBlocks.find((b) => b.id === selectedTextBlockId) || pageTextBlocks[0] || null;

  const handleAddTextBlock = () => {
    if (pageTextBlocks.length >= 12) {
      setStatusError('Up to 12 text boxes can be placed per page.');
      return;
    }
    const isPlainLightCover = currentPage.layout === 'cover' && !currentPage.imageUrl;
    const defaultTheme: TextThemeType =
      currentPage.layout === 'text'
        ? currentPage.pageBg === 'navy' || currentPage.pageBg === 'charcoal'
          ? 'light'
          : 'dark'
        : isPlainLightCover
          ? 'dark'
          : currentPage.layout === 'video'
            ? 'dark'
            : 'light';
    const offset = (pageTextBlocks.length % 4) * 8;
    const hasCoverLogo = currentPage.layout === 'cover' && Boolean(currentPage.logoUrl);
    const defaultY = hasCoverLogo
      ? pageTextBlocks.length === 0
        ? 80
        : pageTextBlocks.length === 1
          ? 18
          : Math.min(88, 28 + offset)
      : currentPage.layout === 'video'
        ? Math.min(88, 12 + offset)
        : Math.min(86, 50 + offset);
    const newBlock: PageTextBlock = {
      id: `txt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      text: safeIdx === 0 ? 'Cover title or text' : 'Your text here',
      x: 50,
      y: defaultY,
      width: 76,
      align: 'center',
      font: 'serif',
      size: safeIdx === 0 && pageTextBlocks.length === 0 ? 'lg' : 'md',
      theme: defaultTheme,
    };
    updateCurrentPage({ textBlocks: [...pageTextBlocks, newBlock] });
    onSelectTextBlock?.(newBlock.id);
    setTimeout(() => {
      textBoxInputRef.current?.focus();
      textBoxInputRef.current?.select();
    }, 0);
  };

  const updateActiveTextBlock = (patch: Partial<PageTextBlock>) => {
    if (!activeTextBlock) return;
    updateCurrentPage({
      textBlocks: pageTextBlocks.map((b) =>
        b.id === activeTextBlock.id ? { ...b, ...patch } : b
      ),
    });
  };

  const handleRemoveTextBlock = (blockId: string) => {
    const remaining = pageTextBlocks.filter((b) => b.id !== blockId);
    updateCurrentPage({ textBlocks: remaining.length > 0 ? remaining : undefined });
    onSelectTextBlock?.(remaining[0]?.id || null);
  };

  const updateTextPadFromPointer = (clientX: number, clientY: number) => {
    const pad = textPadRef.current;
    if (!pad || !activeTextBlock) return;
    const rect = pad.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nextX = Math.max(4, Math.min(96, ((clientX - rect.left) / rect.width) * 100));
    const nextY = Math.max(4, Math.min(96, ((clientY - rect.top) / rect.height) * 100));
    updateActiveTextBlock({
      x: Math.round(nextX * 10) / 10,
      y: Math.round(nextY * 10) / 10,
    });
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
    onSelectTextBlock?.(pages[idx]?.textBlocks?.[0]?.id || null);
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

  const handleAddPage = (layout: 'image' | 'video' | 'text') => {
    if (pages.length >= 24) {
      setStatusError('Booklets can have up to 24 pages.');
      return;
    }
    const newPage: BookPage = {
      id: `page-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      layout,
      title:
        layout === 'video'
          ? `Video Page ${pages.length + 1}`
          : layout === 'text'
            ? `Text Page ${pages.length + 1}`
            : `Photo Page ${pages.length + 1}`,
      ...(layout === 'image'
        ? { imageUrl: DEFAULT_COVER_IMAGE }
        : layout === 'video'
          ? { videoUrl: DEFAULT_VIDEO_URL }
          : {
              textHeading: '',
              textBody: '',
              textAlign: 'left',
              textFont: 'serif',
              textSize: 'md',
              pageBg: 'white',
            }),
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
    target: 'image' | 'video' | 'logo' | 'corner-logo' | 'cover-bg'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsUploading(true);
    setStatusError(null);
    setStatusMessage(null);

    try {
      const preparedFile =
        target === 'logo' || target === 'corner-logo'
          ? await prepareImageForUpload(file, {
              preserveTransparency: true,
              maxDimension: 1024,
              maxBytes: 250 * 1024,
            })
          : target === 'cover-bg'
            ? await prepareImageForUpload(file, { maxDimension: 1400, maxBytes: 250 * 1024 })
            : target === 'image' && !file.type.startsWith('video/')
              ? await prepareImageForUpload(file, {
                  maxDimension: safeIdx === 0 ? 1400 : 1920,
                  maxBytes: safeIdx === 0 ? 250 * 1024 : 900 * 1024,
                })
              : file;
      const uploaded = await uploadMediaFile(preparedFile);
      if (target === 'logo') {
        updateCurrentPage({
          layout: 'cover',
          logoUrl: uploaded.url,
        });
        setStatusMessage(`Uploaded "${file.name}" and created its logo link.`);
      } else if (target === 'corner-logo') {
        updateCurrentPage({
          logoUrl: uploaded.url,
          logoX: typeof currentPage.logoX === 'number' ? currentPage.logoX : 88,
          logoY: typeof currentPage.logoY === 'number' ? currentPage.logoY : 88,
          logoScale: typeof currentPage.logoScale === 'number' ? currentPage.logoScale : 18,
        });
        setStatusMessage(`Uploaded "${file.name}" to the page corner.`);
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

  const handleFontUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'block' | 'page'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!/\.(ttf|otf|woff2?)$/i.test(file.name)) {
      setStatusError('Please upload a .ttf, .otf, .woff, or .woff2 font file.');
      return;
    }

    setIsUploading(true);
    setStatusError(null);
    setStatusMessage(null);

    try {
      const uploaded = await uploadMediaFile(file);
      const fontName = formatFontDisplayName(file.name);
      void loadCustomFont(uploaded.url);
      if (target === 'block' && activeTextBlock) {
        updateActiveTextBlock({
          customFontUrl: uploaded.url,
          customFontName: fontName,
        });
      } else {
        updateCurrentPage({
          customFontUrl: uploaded.url,
          customFontName: fontName,
        });
      }
      setStatusMessage(`Uploaded font "${fontName}" and applied it.`);
    } catch (err) {
      setStatusError(formatServiceError(err, 'Font upload failed.'));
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
  const otherLogoPage = pages.find((pg, idx) => idx !== safeIdx && Boolean(pg.logoUrl));
  const reusableBookletLogoUrl = otherLogoPage?.logoUrl || DEFAULT_COVER_LOGO;
  const cornerLogoX = typeof currentPage.logoX === 'number' ? currentPage.logoX : 88;
  const cornerLogoY = typeof currentPage.logoY === 'number' ? currentPage.logoY : 88;
  const cornerLogoScale = typeof currentPage.logoScale === 'number' ? currentPage.logoScale : 18;

  const uploadedBookletFonts: Array<{ url: string; name: string }> = [];
  const seenFontUrls = new Set<string>();
  for (const pg of pages) {
    if (pg.customFontUrl && !seenFontUrls.has(pg.customFontUrl)) {
      seenFontUrls.add(pg.customFontUrl);
      uploadedBookletFonts.push({
        url: pg.customFontUrl,
        name: pg.customFontName || formatFontDisplayName(pg.customFontUrl),
      });
    }
    if (Array.isArray(pg.textBlocks)) {
      for (const blk of pg.textBlocks) {
        if (blk.customFontUrl && !seenFontUrls.has(blk.customFontUrl)) {
          seenFontUrls.add(blk.customFontUrl);
          uploadedBookletFonts.push({
            url: blk.customFontUrl,
            name: blk.customFontName || formatFontDisplayName(blk.customFontUrl),
          });
        }
      }
    }
  }

  const TEXT_COLOR_SWATCHES = [
    '#ffffff',
    '#1c1917',
    '#d4af37',
    '#f43f5e',
    '#fb923c',
    '#10b981',
    '#38bdf8',
    '#a855f7',
  ];

  const freeTextSection = (
    <div className="rounded-lg border border-stone-200 bg-stone-50/70 p-3 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Type className="w-3.5 h-3.5 text-stone-700" />
          <span className="text-[11px] font-semibold text-stone-800">
            {currentPage.layout === 'text'
              ? 'Extra Floating Text (Optional)'
              : safeIdx === 0
                ? 'Text on Cover (Optional)'
                : 'Text on Page (Optional)'}
          </span>
        </div>
        <button
          type="button"
          onClick={handleAddTextBlock}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-stone-300 bg-white hover:bg-stone-900 hover:text-white hover:border-stone-900 text-[11px] font-medium text-stone-800 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
        >
          <Plus className="w-3 h-3" />
          <span>
            {pageTextBlocks.length > 0
              ? 'Add Another'
              : safeIdx === 0
                ? 'Add Text on Cover'
                : 'Add Text'}
          </span>
        </button>
      </div>

      {pageTextBlocks.length === 0 ? (
        <p className="text-[11px] text-stone-500">
          {safeIdx === 0
            ? 'Add optional text directly onto the cover and drag it anywhere you want.'
            : 'Add optional text onto this page and drag it anywhere you want.'}
        </p>
      ) : activeTextBlock ? (
        <div className="space-y-3">
          {pageTextBlocks.length > 1 && (
            <div className="flex items-center gap-1.5 flex-wrap">
              {pageTextBlocks.map((blk, bIdx) => {
                const isSel = blk.id === activeTextBlock.id;
                return (
                  <button
                    key={blk.id}
                    type="button"
                    onClick={() => onSelectTextBlock?.(blk.id)}
                    className={`px-2 py-1 rounded-md border text-[11px] font-medium cursor-pointer transition-colors ${
                      isSel
                        ? 'border-stone-900 bg-stone-900 text-white'
                        : 'border-stone-200 bg-white text-stone-700 hover:border-stone-400'
                    }`}
                  >
                    Text {bIdx + 1}
                  </button>
                );
              })}
            </div>
          )}

          <div className="rounded-lg border border-stone-200 bg-white p-3 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-stone-700">
                {pageTextBlocks.length > 1
                  ? `Text Box ${pageTextBlocks.findIndex((b) => b.id === activeTextBlock.id) + 1}`
                  : safeIdx === 0
                    ? 'Cover Text Box'
                    : 'Text Box'}
              </span>
              <button
                type="button"
                onClick={() => handleRemoveTextBlock(activeTextBlock.id)}
                className="inline-flex items-center gap-1 text-[11px] text-stone-500 hover:text-rose-600 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                <span>Remove</span>
              </button>
            </div>

            <div>
              <textarea
                ref={textBoxInputRef}
                value={activeTextBlock.text}
                onChange={(e) => updateActiveTextBlock({ text: e.target.value })}
                rows={2}
                maxLength={2000}
                placeholder={
                  safeIdx === 0
                    ? 'Type text to show on the cover...'
                    : 'Type text to place anywhere on this page...'
                }
                className="w-full px-3 py-2 rounded-lg border border-stone-200 bg-white text-xs text-stone-900 focus:outline-none focus:border-stone-900 resize-y subtle-scroll"
              />
            </div>

            {/* Font Type & Align */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <span className="block text-[10px] font-medium text-stone-500 mb-1">Font Style</span>
                <div className="grid grid-cols-2 gap-0.5 p-0.5 rounded-md bg-stone-200/70">
                  {(['serif', 'sans'] as TextFontType[]).map((fontOpt) => (
                    <button
                      key={fontOpt}
                      type="button"
                      onClick={() =>
                        updateActiveTextBlock({
                          font: fontOpt,
                          customFontUrl: undefined,
                          customFontName: undefined,
                        })
                      }
                      className={`py-1 rounded text-[11px] font-medium capitalize cursor-pointer ${
                        !activeTextBlock.customFontUrl &&
                        (activeTextBlock.font || 'serif') === fontOpt
                          ? 'bg-white text-stone-900 shadow-2xs'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      {fontOpt}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-[10px] font-medium text-stone-500 mb-1">Align</span>
                <div className="grid grid-cols-3 gap-0.5 p-0.5 rounded-md bg-stone-200/70">
                  {(
                    [
                      { id: 'left', icon: AlignLeft, label: 'Align left' },
                      { id: 'center', icon: AlignCenter, label: 'Align center' },
                      { id: 'right', icon: AlignRight, label: 'Align right' },
                    ] as Array<{ id: TextAlignType; icon: typeof AlignLeft; label: string }>
                  ).map((opt) => {
                    const Icon = opt.icon;
                    const active = (activeTextBlock.align || 'center') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-label={opt.label}
                        onClick={() => updateActiveTextBlock({ align: opt.id })}
                        className={`py-1 flex items-center justify-center rounded cursor-pointer ${
                          active
                            ? 'bg-white text-stone-900 shadow-2xs'
                            : 'text-stone-600 hover:text-stone-900'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Upload Your Own Font */}
            <div className="rounded-md border border-stone-200 bg-stone-50/80 p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-medium text-stone-600">
                  Custom Font {activeTextBlock.customFontUrl ? `(${activeTextBlock.customFontName || 'Uploaded'})` : '(.ttf, .otf, .woff, .woff2)'}
                </span>
                {activeTextBlock.customFontUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      updateActiveTextBlock({ customFontUrl: undefined, customFontName: undefined })
                    }
                    className="text-[10px] text-stone-500 hover:text-rose-600 cursor-pointer"
                  >
                    Remove
                  </button>
                )}
              </div>

              <label className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md border border-dashed border-stone-300 bg-white hover:bg-stone-100 hover:border-stone-400 text-[11px] font-medium text-stone-700 cursor-pointer transition-colors">
                <Upload className="w-3.5 h-3.5" />
                <span>{isUploading ? 'Uploading font...' : 'Upload Your Own Font'}</span>
                <input
                  type="file"
                  accept=".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2"
                  disabled={isUploading}
                  onChange={(e) => handleFontUpload(e, 'block')}
                  className="sr-only"
                />
              </label>

              {uploadedBookletFonts.length > 0 && (
                <div className="flex items-center gap-1 flex-wrap">
                  <span className="text-[10px] text-stone-500 mr-0.5">Saved:</span>
                  {uploadedBookletFonts.map((f) => {
                    const isUsed = activeTextBlock.customFontUrl === f.url;
                    return (
                      <button
                        key={f.url}
                        type="button"
                        onClick={() => {
                          void loadCustomFont(resolveMediaUrl(f.url));
                          updateActiveTextBlock({
                            customFontUrl: f.url,
                            customFontName: f.name,
                          });
                        }}
                        className={`px-2 py-0.5 rounded border text-[10px] font-medium cursor-pointer truncate max-w-[140px] ${
                          isUsed
                            ? 'border-stone-900 bg-stone-900 text-white'
                            : 'border-stone-200 bg-white text-stone-700 hover:border-stone-400'
                        }`}
                      >
                        {f.name}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Text Size: Quick Presets + Exact px Slider */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-medium text-stone-500">Text Size</span>
                <div className="flex items-center gap-1.5">
                  <div className="flex items-center gap-0.5 p-0.5 rounded-md bg-stone-200/70">
                    {(
                      [
                        { id: 'sm', px: 13, label: 'S' },
                        { id: 'md', px: 18, label: 'M' },
                        { id: 'lg', px: 28, label: 'L' },
                      ] as Array<{ id: TextSizeType; px: number; label: string }>
                    ).map((sz) => {
                      const currentPx =
                        typeof activeTextBlock.fontSizePx === 'number'
                          ? activeTextBlock.fontSizePx
                          : activeTextBlock.size === 'sm'
                            ? 13
                            : activeTextBlock.size === 'lg'
                              ? 28
                              : 18;
                      const active = currentPx === sz.px;
                      return (
                        <button
                          key={sz.id}
                          type="button"
                          onClick={() =>
                            updateActiveTextBlock({ size: sz.id, fontSizePx: sz.px })
                          }
                          className={`px-2 py-0.5 rounded text-[10px] font-medium cursor-pointer ${
                            active
                              ? 'bg-white text-stone-900 shadow-2xs'
                              : 'text-stone-600 hover:text-stone-900'
                          }`}
                        >
                          {sz.label}
                        </button>
                      );
                    })}
                  </div>
                  <span className="text-[10px] tabular-nums font-medium text-stone-600 w-9 text-right">
                    {Math.round(
                      typeof activeTextBlock.fontSizePx === 'number'
                        ? activeTextBlock.fontSizePx
                        : activeTextBlock.size === 'sm'
                          ? 13
                          : activeTextBlock.size === 'lg'
                            ? 28
                            : 18
                    )}
                    px
                  </span>
                </div>
              </div>
              <input
                type="range"
                min={10}
                max={72}
                step={1}
                aria-label="Text size in pixels"
                value={
                  typeof activeTextBlock.fontSizePx === 'number'
                    ? activeTextBlock.fontSizePx
                    : activeTextBlock.size === 'sm'
                      ? 13
                      : activeTextBlock.size === 'lg'
                        ? 28
                        : 18
                }
                onChange={(e) =>
                  updateActiveTextBlock({ fontSizePx: Number(e.target.value) })
                }
                className="w-full accent-stone-900 cursor-pointer"
              />
            </div>

            {/* Text Colour Picker + Quick Card/Style Presets */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-medium text-stone-500">Text Colour</span>
                {activeTextBlock.color && (
                  <button
                    type="button"
                    onClick={() => updateActiveTextBlock({ color: undefined })}
                    className="text-[10px] text-stone-500 hover:text-stone-900 cursor-pointer"
                  >
                    Reset colour
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                <label
                  title="Pick any text colour"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-stone-200 bg-white hover:border-stone-400 cursor-pointer"
                >
                  <input
                    type="color"
                    aria-label="Custom text colour"
                    value={
                      activeTextBlock.color ||
                      (activeTextBlock.theme === 'dark' || activeTextBlock.theme === 'card-light'
                        ? '#1c1917'
                        : activeTextBlock.theme === 'gold'
                          ? '#fcd34d'
                          : '#ffffff')
                    }
                    onChange={(e) => updateActiveTextBlock({ color: e.target.value })}
                    className="w-4 h-4 p-0 border-0 bg-transparent cursor-pointer"
                  />
                  <span className="text-[10px] font-medium text-stone-700">Pick</span>
                </label>

                {TEXT_COLOR_SWATCHES.map((hex) => {
                  const isSel = activeTextBlock.color?.toLowerCase() === hex.toLowerCase();
                  return (
                    <button
                      key={hex}
                      type="button"
                      aria-label={`Text colour ${hex}`}
                      onClick={() => updateActiveTextBlock({ color: hex })}
                      style={{ backgroundColor: hex }}
                      className={`w-5 h-5 rounded-full border cursor-pointer transition-transform ${
                        isSel
                          ? 'ring-2 ring-stone-900 ring-offset-1 scale-110 border-stone-400'
                          : 'border-stone-300 hover:scale-105'
                      }`}
                    />
                  );
                })}
              </div>

              <div>
                <span className="block text-[10px] font-medium text-stone-500 mb-1">
                  Background Card / Style
                </span>
                <div className="grid grid-cols-5 gap-1">
                  {(
                    [
                      { id: 'light', label: 'No Card', clearColor: '#ffffff' },
                      { id: 'dark', label: 'Ink', clearColor: '#1c1917' },
                      { id: 'gold', label: 'Gold', clearColor: '#fcd34d' },
                      { id: 'card-light', label: 'Ivory Card', clearColor: null },
                      { id: 'card-dark', label: 'Dark Card', clearColor: null },
                    ] as Array<{ id: TextThemeType; label: string; clearColor: string | null }>
                  ).map((themeOpt) => (
                    <button
                      key={themeOpt.id}
                      type="button"
                      onClick={() =>
                        updateActiveTextBlock({
                          theme: themeOpt.id,
                          ...(themeOpt.clearColor ? { color: undefined } : {}),
                        })
                      }
                      className={`py-1.5 px-1 rounded-md border text-[10px] font-medium cursor-pointer whitespace-nowrap ${
                        (activeTextBlock.theme || 'light') === themeOpt.id
                          ? 'border-stone-900 bg-stone-900 text-white'
                          : 'border-stone-200 bg-white text-stone-700 hover:border-stone-400'
                      }`}
                    >
                      {themeOpt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Interactive Mini-Page Placement Pad */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-medium text-stone-600">
                  Place Anywhere (drag directly on book or pad)
                </span>
                <button
                  type="button"
                  onClick={() => updateActiveTextBlock({ x: 50, y: 50 })}
                  className="text-[10px] font-medium text-stone-600 hover:text-stone-900 cursor-pointer"
                >
                  Center
                </button>
              </div>

              <div
                ref={textPadRef}
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setIsDraggingTextPad(true);
                  updateTextPadFromPointer(e.clientX, e.clientY);
                }}
                onPointerMove={(e) => {
                  if (!isDraggingTextPad) return;
                  updateTextPadFromPointer(e.clientX, e.clientY);
                }}
                onPointerUp={(e) => {
                  if (!isDraggingTextPad) return;
                  try {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  } catch {
                    // Ignore
                  }
                  setIsDraggingTextPad(false);
                }}
                onPointerCancel={() => setIsDraggingTextPad(false)}
                className="relative w-32 aspect-[4/5] mx-auto rounded-md border border-stone-300 bg-white overflow-hidden select-none touch-none cursor-crosshair shadow-2xs"
              >
                {currentPage.imageUrl && currentPage.layout !== 'text' && (
                  <img
                    src={resolveMediaUrl(currentPage.imageUrl)}
                    alt=""
                    draggable={false}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover opacity-80 pointer-events-none"
                  />
                )}
                {currentPage.logoUrl && (
                  <img
                    src={resolveMediaUrl(currentPage.logoUrl)}
                    alt=""
                    draggable={false}
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      const fallback = renderFallbackLogoDataUrl(currentPage.logoUrl);
                      if (fallback && e.currentTarget.src !== fallback) {
                        e.currentTarget.src = fallback;
                      }
                    }}
                    style={{
                      left: `${
                        typeof currentPage.logoX === 'number'
                          ? currentPage.logoX
                          : currentPage.layout === 'cover'
                            ? 50
                            : 88
                      }%`,
                      top: `${
                        typeof currentPage.logoY === 'number'
                          ? currentPage.logoY
                          : currentPage.layout === 'cover'
                            ? 50
                            : 88
                      }%`,
                      width: `${
                        typeof currentPage.logoScale === 'number'
                          ? currentPage.logoScale
                          : currentPage.layout === 'cover'
                            ? 55
                            : 18
                      }%`,
                    }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 h-auto object-contain opacity-80 pointer-events-none"
                  />
                )}
                {pageTextBlocks.map((blk, bIdx) => {
                  const isSel = blk.id === activeTextBlock.id;
                  return (
                    <span
                      key={blk.id}
                      style={{
                        left: `${blk.x}%`,
                        top: `${blk.y}%`,
                        maxWidth: `${typeof blk.width === 'number' ? blk.width : 76}%`,
                      }}
                      className={`absolute -translate-x-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded text-[8px] font-semibold leading-tight truncate pointer-events-none shadow-xs ${
                        isSel
                          ? 'bg-amber-600 text-white ring-2 ring-white'
                          : 'bg-stone-900/75 text-white/90'
                      }`}
                    >
                      {blk.text.trim() ? blk.text.trim().slice(0, 14) : `Text ${bIdx + 1}`}
                    </span>
                  );
                })}
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <div className="flex items-center justify-between text-[10px] text-stone-600 mb-0.5">
                    <span>Left/Right</span>
                    <span className="tabular-nums">{Math.round(activeTextBlock.x)}%</span>
                  </div>
                  <input
                    type="range"
                    min={4}
                    max={96}
                    step={1}
                    value={activeTextBlock.x}
                    onChange={(e) =>
                      updateActiveTextBlock({ x: Number(e.target.value) })
                    }
                    className="w-full accent-stone-900 cursor-pointer"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between text-[10px] text-stone-600 mb-0.5">
                    <span>Up/Down</span>
                    <span className="tabular-nums">{Math.round(activeTextBlock.y)}%</span>
                  </div>
                  <input
                    type="range"
                    min={4}
                    max={96}
                    step={1}
                    value={activeTextBlock.y}
                    onChange={(e) =>
                      updateActiveTextBlock({ y: Number(e.target.value) })
                    }
                    className="w-full accent-stone-900 cursor-pointer"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between text-[10px] text-stone-600 mb-0.5">
                    <span>Width</span>
                    <span className="tabular-nums">
                      {Math.round(
                        typeof activeTextBlock.width === 'number'
                          ? activeTextBlock.width
                          : 76
                      )}
                      %
                    </span>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={95}
                    step={1}
                    value={
                      typeof activeTextBlock.width === 'number'
                        ? activeTextBlock.width
                        : 76
                    }
                    onChange={(e) =>
                      updateActiveTextBlock({ width: Number(e.target.value) })
                    }
                    className="w-full accent-stone-900 cursor-pointer"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-stone-950/20 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <aside
        aria-label="Edit pages and share booklet"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md h-full bg-white text-stone-900 border-l border-stone-200 shadow-2xl flex flex-col"
      >
        {/* Drawer Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-stone-200">
          <h2 className="text-sm font-semibold text-stone-900">Edit Pages &amp; Share</h2>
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
              <div className="flex items-center gap-1 flex-wrap justify-end">
                {pages[0]?.layout !== 'cover' && (
                  <button
                    type="button"
                    onClick={handleAddCover}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-stone-200 text-[11px] font-medium text-stone-700 hover:bg-stone-50 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Cover</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleAddPage('image')}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-stone-200 text-[11px] font-medium text-stone-700 hover:bg-stone-50 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3 h-3" />
                  <span>Photo</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleAddPage('video')}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-stone-200 text-[11px] font-medium text-stone-700 hover:bg-stone-50 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3 h-3" />
                  <span>Video</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleAddPage('text')}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-stone-200 text-[11px] font-medium text-stone-700 hover:bg-stone-50 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3 h-3" />
                  <span>Text</span>
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2 overflow-x-auto pb-1 subtle-scroll">
              {pages.map((page, idx) => {
                const isSelected = idx === safeIdx;
                const hasOverlayText = Boolean(
                  (page.textHeading && page.textHeading.trim()) ||
                    (page.textBody && page.textBody.trim()) ||
                    (Array.isArray(page.textBlocks) &&
                      page.textBlocks.some((b) => b.text && b.text.trim()))
                );
                const thumbBg =
                  page.pageBg === 'navy'
                    ? 'bg-[#0f2537] text-[#faf5e8]'
                    : page.pageBg === 'charcoal'
                      ? 'bg-[#1c1917] text-stone-100'
                      : page.pageBg === 'sage'
                        ? 'bg-[#eef3ee] text-[#14261c]'
                        : page.pageBg === 'cream'
                          ? 'bg-[#f5ede0] text-stone-900'
                          : page.pageBg === 'white'
                            ? 'bg-white text-stone-900'
                            : 'bg-white text-stone-900';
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
                            className="relative z-10 max-w-[72%] max-h-[55%] object-contain"
                          />
                        ) : !page.imageUrl && !hasOverlayText ? (
                          <Sparkles className="relative z-10 w-5 h-5 text-stone-500" />
                        ) : null}
                      </>
                    ) : page.layout === 'text' ? (
                      <div className={`w-full h-full p-1.5 flex flex-col items-center justify-center ${thumbBg}`}>
                        {hasOverlayText ? (
                          <span className="text-[8px] leading-tight font-medium line-clamp-4 text-center break-words">
                            {page.textHeading?.trim() ||
                              page.textBody?.trim() ||
                              page.textBlocks?.[0]?.text?.trim()}
                          </span>
                        ) : (
                          <Type className="w-4 h-4 opacity-60" />
                        )}
                      </div>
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
                    {page.layout !== 'cover' && page.logoUrl && (
                      <img
                        src={resolveMediaUrl(page.logoUrl)}
                        alt=""
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          const fallback = renderFallbackLogoDataUrl(page.logoUrl);
                          if (fallback && e.currentTarget.src !== fallback) {
                            e.currentTarget.src = fallback;
                          }
                        }}
                        style={{
                          left: `${typeof page.logoX === 'number' ? page.logoX : 88}%`,
                          top: `${typeof page.logoY === 'number' ? page.logoY : 88}%`,
                          width: `${typeof page.logoScale === 'number' ? page.logoScale : 18}%`,
                        }}
                        className="absolute z-10 -translate-x-1/2 -translate-y-1/2 h-auto object-contain pointer-events-none"
                      />
                    )}
                    {page.layout !== 'text' && hasOverlayText && (
                      <span className="absolute top-1 left-1 z-20 px-1 py-0.5 rounded bg-stone-900/80 text-[9px] font-semibold text-white leading-none">
                        T
                      </span>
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

            {/* Type Toggle: Cover (page 1 only) / Photo / Video / Text */}
            <div className={`grid gap-1 p-1 rounded-lg bg-stone-100 ${safeIdx === 0 ? 'grid-cols-4' : 'grid-cols-3'}`}>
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
                  className={`inline-flex items-center justify-center gap-1 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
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
                className={`inline-flex items-center justify-center gap-1 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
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
                className={`inline-flex items-center justify-center gap-1 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  currentPage.layout === 'video'
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <Film className="w-3.5 h-3.5" />
                <span>Video</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  updateCurrentPage({
                    layout: 'text',
                    title: currentPage.textHeading?.trim() || currentPage.title || `Text Page ${safeIdx + 1}`,
                  })
                }
                className={`inline-flex items-center justify-center gap-1 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  currentPage.layout === 'text'
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <Type className="w-3.5 h-3.5" />
                <span>Text</span>
              </button>
            </div>

            {currentPage.layout !== 'text' && freeTextSection}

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
                          className="absolute -translate-x-1/2 -translate-y-1/2 h-auto object-contain pointer-events-none"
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
            ) : currentPage.layout === 'video' ? (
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
            ) : (
              <div className="space-y-3">
                <div>
                  <span className="block text-[11px] font-medium text-stone-600 mb-1.5">
                    Page Paper Tone
                  </span>
                  <div className="grid grid-cols-5 gap-1.5">
                    {(
                      [
                        { id: 'white', label: 'White', swatch: 'bg-white border-stone-300' },
                        { id: 'cream', label: 'Cream', swatch: 'bg-[#f5ede0] border-stone-300' },
                        { id: 'sage', label: 'Sage', swatch: 'bg-[#eef3ee] border-stone-300' },
                        { id: 'navy', label: 'Navy', swatch: 'bg-[#0f2537] border-[#0f2537]' },
                        { id: 'charcoal', label: 'Ink', swatch: 'bg-[#1c1917] border-[#1c1917]' },
                      ] as Array<{ id: PageBgThemeType; label: string; swatch: string }>
                    ).map((bg) => {
                      const active =
                        bg.id === 'white'
                          ? !currentPage.pageBg || currentPage.pageBg === 'white' || currentPage.pageBg === 'paper'
                          : currentPage.pageBg === bg.id;
                      return (
                        <button
                          key={bg.id}
                          type="button"
                          onClick={() => updateCurrentPage({ pageBg: bg.id })}
                          title={bg.label}
                          className={`flex flex-col items-center gap-1 p-1 rounded-md border text-[10px] cursor-pointer transition-all ${
                            active
                              ? 'border-stone-900 bg-stone-100 font-semibold text-stone-900'
                              : 'border-transparent hover:border-stone-200 text-stone-600'
                          }`}
                        >
                          <span className={`w-5 h-5 rounded-full border ${bg.swatch}`} />
                          <span>{bg.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* Text Page Main Editorial Content OR Optional Floating Text Boxes Anywhere */}
            {currentPage.layout === 'text' && (
              <div className="pt-3 border-t border-stone-100 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-stone-700">Page Text</span>
                  <div className="flex items-center gap-2.5">
                    {(typeof currentPage.textX === 'number' || typeof currentPage.textY === 'number') && (
                      <button
                        type="button"
                        onClick={() =>
                          updateCurrentPage({ textX: undefined, textY: undefined })
                        }
                        className="text-[11px] font-medium text-stone-600 hover:text-stone-900 cursor-pointer"
                      >
                        Reset center
                      </button>
                    )}
                    {(currentPage.textHeading || currentPage.textBody) && (
                      <button
                        type="button"
                        onClick={() =>
                          updateCurrentPage({
                            textHeading: undefined,
                            textBody: undefined,
                            textX: undefined,
                            textY: undefined,
                          })
                        }
                        className="text-[11px] text-stone-500 hover:text-rose-600 cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-stone-600 mb-1">
                    Heading
                  </label>
                  <input
                    type="text"
                    value={currentPage.textHeading || ''}
                    onChange={(e) => {
                      const nextHeading = e.target.value;
                      updateCurrentPage({
                        textHeading: nextHeading || undefined,
                        ...(nextHeading.trim()
                          ? { title: nextHeading.trim().slice(0, 120) }
                          : {}),
                      });
                    }}
                    maxLength={160}
                    placeholder="Chapter or page heading..."
                    className="w-full px-3 py-2 rounded-lg border border-stone-200 text-xs text-stone-900 focus:outline-none focus:border-stone-900"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-medium text-stone-600">Body Text</label>
                    <span className="text-[10px] tabular-nums text-stone-400">
                      {(currentPage.textBody || '').length}/4000
                    </span>
                  </div>
                  <textarea
                    value={currentPage.textBody || ''}
                    onChange={(e) =>
                      updateCurrentPage({
                        textBody: e.target.value.length > 0 ? e.target.value : undefined,
                      })
                    }
                    rows={4}
                    maxLength={4000}
                    placeholder="Write your story, notes, poem, or details here..."
                    className="w-full px-3 py-2 rounded-lg border border-stone-200 text-xs text-stone-900 focus:outline-none focus:border-stone-900 resize-y subtle-scroll"
                  />
                </div>

                <div className="rounded-lg border border-stone-200 bg-stone-50/80 p-3 space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <span className="block text-[10px] font-medium text-stone-500 mb-1">Font Style</span>
                      <div className="grid grid-cols-2 gap-0.5 p-0.5 rounded-md bg-stone-200/70">
                        {(['serif', 'sans'] as TextFontType[]).map((fontOpt) => (
                          <button
                            key={fontOpt}
                            type="button"
                            onClick={() =>
                              updateCurrentPage({
                                textFont: fontOpt,
                                customFontUrl: undefined,
                                customFontName: undefined,
                              })
                            }
                            className={`py-1 rounded text-[11px] font-medium capitalize cursor-pointer ${
                              !currentPage.customFontUrl &&
                              (currentPage.textFont || 'serif') === fontOpt
                                ? 'bg-white text-stone-900 shadow-2xs'
                                : 'text-stone-600 hover:text-stone-900'
                            }`}
                          >
                            {fontOpt}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <span className="block text-[10px] font-medium text-stone-500 mb-1">Align</span>
                      <div className="grid grid-cols-3 gap-0.5 p-0.5 rounded-md bg-stone-200/70">
                        {(
                          [
                            { id: 'left', icon: AlignLeft, label: 'Align left' },
                            { id: 'center', icon: AlignCenter, label: 'Align center' },
                            { id: 'right', icon: AlignRight, label: 'Align right' },
                          ] as Array<{ id: TextAlignType; icon: typeof AlignLeft; label: string }>
                        ).map((opt) => {
                          const Icon = opt.icon;
                          const active = (currentPage.textAlign || 'left') === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              aria-label={opt.label}
                              onClick={() => updateCurrentPage({ textAlign: opt.id })}
                              className={`py-1 flex items-center justify-center rounded cursor-pointer ${
                                active
                                  ? 'bg-white text-stone-900 shadow-2xs'
                                  : 'text-stone-600 hover:text-stone-900'
                              }`}
                            >
                              <Icon className="w-3.5 h-3.5" />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Upload Your Own Font for Text Page */}
                  <div className="rounded-md border border-stone-200 bg-white p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-medium text-stone-600">
                        Custom Font {currentPage.customFontUrl ? `(${currentPage.customFontName || 'Uploaded'})` : '(.ttf, .otf, .woff, .woff2)'}
                      </span>
                      {currentPage.customFontUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            updateCurrentPage({ customFontUrl: undefined, customFontName: undefined })
                          }
                          className="text-[10px] text-stone-500 hover:text-rose-600 cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    <label className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md border border-dashed border-stone-300 bg-stone-50 hover:bg-stone-100 hover:border-stone-400 text-[11px] font-medium text-stone-700 cursor-pointer transition-colors">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{isUploading ? 'Uploading font...' : 'Upload Your Own Font'}</span>
                      <input
                        type="file"
                        accept=".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2"
                        disabled={isUploading}
                        onChange={(e) => handleFontUpload(e, 'page')}
                        className="sr-only"
                      />
                    </label>
                    {uploadedBookletFonts.length > 0 && (
                      <div className="flex items-center gap-1 flex-wrap">
                        <span className="text-[10px] text-stone-500 mr-0.5">Saved:</span>
                        {uploadedBookletFonts.map((f) => {
                          const isUsed = currentPage.customFontUrl === f.url;
                          return (
                            <button
                              key={f.url}
                              type="button"
                              onClick={() => {
                                void loadCustomFont(resolveMediaUrl(f.url));
                                updateCurrentPage({
                                  customFontUrl: f.url,
                                  customFontName: f.name,
                                });
                              }}
                              className={`px-2 py-0.5 rounded border text-[10px] font-medium cursor-pointer truncate max-w-[140px] ${
                                isUsed
                                  ? 'border-stone-900 bg-stone-900 text-white'
                                  : 'border-stone-200 bg-white text-stone-700 hover:border-stone-400'
                              }`}
                            >
                              {f.name}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Size Slider + S/M/L */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-medium text-stone-500">Text Size</span>
                      <div className="flex items-center gap-1.5">
                        <div className="flex items-center gap-0.5 p-0.5 rounded-md bg-stone-200/70">
                          {(
                            [
                              { id: 'sm', px: 13, label: 'S' },
                              { id: 'md', px: 15, label: 'M' },
                              { id: 'lg', px: 18, label: 'L' },
                            ] as Array<{ id: TextSizeType; px: number; label: string }>
                          ).map((sz) => {
                            const currentPx =
                              typeof currentPage.textFontSizePx === 'number'
                                ? currentPage.textFontSizePx
                                : currentPage.textSize === 'sm'
                                  ? 13
                                  : currentPage.textSize === 'lg'
                                    ? 18
                                    : 15;
                            const active = currentPx === sz.px;
                            return (
                              <button
                                key={sz.id}
                                type="button"
                                onClick={() =>
                                  updateCurrentPage({ textSize: sz.id, textFontSizePx: sz.px })
                                }
                                className={`px-2 py-0.5 rounded text-[10px] font-medium cursor-pointer ${
                                  active
                                    ? 'bg-white text-stone-900 shadow-2xs'
                                    : 'text-stone-600 hover:text-stone-900'
                                }`}
                              >
                                {sz.label}
                              </button>
                            );
                          })}
                        </div>
                        <span className="text-[10px] tabular-nums font-medium text-stone-600 w-9 text-right">
                          {Math.round(
                            typeof currentPage.textFontSizePx === 'number'
                              ? currentPage.textFontSizePx
                              : currentPage.textSize === 'sm'
                                ? 13
                                : currentPage.textSize === 'lg'
                                  ? 18
                                  : 15
                          )}
                          px
                        </span>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={48}
                      step={1}
                      aria-label="Page text size in pixels"
                      value={
                        typeof currentPage.textFontSizePx === 'number'
                          ? currentPage.textFontSizePx
                          : currentPage.textSize === 'sm'
                            ? 13
                            : currentPage.textSize === 'lg'
                              ? 18
                              : 15
                      }
                      onChange={(e) =>
                        updateCurrentPage({ textFontSizePx: Number(e.target.value) })
                      }
                      className="w-full accent-stone-900 cursor-pointer"
                    />
                  </div>

                  {/* Text Colour Picker */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-medium text-stone-500">Text Colour</span>
                      {currentPage.textColor && (
                        <button
                          type="button"
                          onClick={() => updateCurrentPage({ textColor: undefined })}
                          className="text-[10px] text-stone-500 hover:text-stone-900 cursor-pointer"
                        >
                          Reset colour
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <label
                        title="Pick any text colour"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-stone-200 bg-white hover:border-stone-400 cursor-pointer"
                      >
                        <input
                          type="color"
                          aria-label="Custom page text colour"
                          value={
                            currentPage.textColor ||
                            (currentPage.pageBg === 'navy' || currentPage.pageBg === 'charcoal'
                              ? '#faf5e8'
                              : '#1c1917')
                          }
                          onChange={(e) => updateCurrentPage({ textColor: e.target.value })}
                          className="w-4 h-4 p-0 border-0 bg-transparent cursor-pointer"
                        />
                        <span className="text-[10px] font-medium text-stone-700">Pick</span>
                      </label>
                      {TEXT_COLOR_SWATCHES.map((hex) => {
                        const isSel = currentPage.textColor?.toLowerCase() === hex.toLowerCase();
                        return (
                          <button
                            key={hex}
                            type="button"
                            aria-label={`Page text colour ${hex}`}
                            onClick={() => updateCurrentPage({ textColor: hex })}
                            style={{ backgroundColor: hex }}
                            className={`w-5 h-5 rounded-full border cursor-pointer transition-transform ${
                              isSel
                                ? 'ring-2 ring-stone-900 ring-offset-1 scale-110 border-stone-400'
                                : 'border-stone-300 hover:scale-105'
                            }`}
                          />
                        );
                      })}
                    </div>
                  </div>

                  <p className="text-[10px] text-stone-500">
                    Tip: Drag text directly on the page to move it anywhere, or add extra text boxes below.
                  </p>
                </div>
              </div>
            )}

            {/* Legacy heading/caption compatibility block if an existing Cover/Photo/Video page already uses it */}
            {currentPage.layout !== 'text' && (currentPage.textHeading || currentPage.textBody) && (
              <div className="pt-3 border-t border-stone-100 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-stone-700">Page Caption</span>
                  <button
                    type="button"
                    onClick={() =>
                      updateCurrentPage({
                        textHeading: undefined,
                        textBody: undefined,
                      })
                    }
                    className="text-[11px] text-stone-500 hover:text-rose-600 cursor-pointer"
                  >
                    Clear caption
                  </button>
                </div>
                <input
                  type="text"
                  value={currentPage.textHeading || ''}
                  onChange={(e) =>
                    updateCurrentPage({ textHeading: e.target.value || undefined })
                  }
                  maxLength={160}
                  placeholder="Heading..."
                  className="w-full px-3 py-1.5 rounded-lg border border-stone-200 text-xs text-stone-900 focus:outline-none focus:border-stone-900"
                />
                <textarea
                  value={currentPage.textBody || ''}
                  onChange={(e) =>
                    updateCurrentPage({
                      textBody: e.target.value.length > 0 ? e.target.value : undefined,
                    })
                  }
                  rows={2}
                  maxLength={4000}
                  placeholder="Caption..."
                  className="w-full px-3 py-1.5 rounded-lg border border-stone-200 text-xs text-stone-900 focus:outline-none focus:border-stone-900 resize-y"
                />
              </div>
            )}

            {/* Optional Extra Floating Text on Text Pages */}
            {currentPage.layout === 'text' && (
              <div className="pt-3 border-t border-stone-100">
                {freeTextSection}
              </div>
            )}

            {/* Optional Corner Logo on Any Non-Cover Page (Text, Video, Photo) */}
            {currentPage.layout !== 'cover' && (
              <div className="pt-3 border-t border-stone-100 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-stone-700" />
                    <span className="text-[11px] font-semibold text-stone-800">
                      Corner Logo (Optional)
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        updateCurrentPage({
                          logoUrl: reusableBookletLogoUrl,
                          logoX: typeof currentPage.logoX === 'number' ? currentPage.logoX : 88,
                          logoY: typeof currentPage.logoY === 'number' ? currentPage.logoY : 88,
                          logoScale:
                            typeof currentPage.logoScale === 'number' ? currentPage.logoScale : 18,
                        });
                        setStatusMessage(
                          otherLogoPage
                            ? 'Placed your booklet logo in the bottom corner.'
                            : 'Placed crest logo in the bottom corner.'
                        );
                      }}
                      className="text-[11px] font-medium text-stone-600 hover:text-stone-900 cursor-pointer"
                    >
                      {otherLogoPage ? 'Use Booklet Logo' : 'Use Crest Logo'}
                    </button>
                    {currentPage.logoUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          updateCurrentPage({
                            logoUrl: undefined,
                            logoX: undefined,
                            logoY: undefined,
                            logoScale: undefined,
                          })
                        }
                        className="text-[11px] text-stone-500 hover:text-rose-600 cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>

                <label className="w-full flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg border border-dashed border-stone-300 bg-stone-50 hover:bg-stone-100 hover:border-stone-400 text-xs font-medium text-stone-700 cursor-pointer transition-colors">
                  <Upload className="w-3.5 h-3.5" />
                  <span>
                    {isUploading ? 'Uploading logo...' : 'Upload Corner Logo (PNG, SVG, WebP)'}
                  </span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                    disabled={isUploading || isGeneratingLogo}
                    onChange={(e) => handleFileUpload(e, 'corner-logo')}
                    className="sr-only"
                  />
                </label>

                <input
                  type="url"
                  value={currentPage.logoUrl || ''}
                  onChange={(e) => {
                    const nextUrl = e.target.value || undefined;
                    updateCurrentPage({
                      logoUrl: nextUrl,
                      ...(nextUrl
                        ? {
                            logoX: typeof currentPage.logoX === 'number' ? currentPage.logoX : 88,
                            logoY: typeof currentPage.logoY === 'number' ? currentPage.logoY : 88,
                            logoScale:
                              typeof currentPage.logoScale === 'number'
                                ? currentPage.logoScale
                                : 18,
                          }
                        : {}),
                    });
                  }}
                  placeholder="Or paste logo URL (https://.../logo.png)"
                  className="w-full px-3 py-1.5 rounded-lg border border-stone-200 text-xs text-stone-900 focus:outline-none focus:border-stone-900"
                />

                {currentPage.logoUrl && (
                  <div className="rounded-lg border border-stone-200 bg-stone-50/80 p-3 space-y-2.5">
                    <div>
                      <span className="block text-[10px] font-medium text-stone-500 mb-1.5">
                        Corner Position (or drag directly on the page)
                      </span>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(
                          [
                            { label: 'Bottom Left', x: 12, y: 88 },
                            { label: 'Bottom Right', x: 88, y: 88 },
                            { label: 'Top Left', x: 12, y: 12 },
                            { label: 'Top Right', x: 88, y: 12 },
                          ] as const
                        ).map((corner) => {
                          const isCurrentCorner =
                            Math.abs(cornerLogoX - corner.x) <= 4 &&
                            Math.abs(cornerLogoY - corner.y) <= 4;
                          return (
                            <button
                              key={corner.label}
                              type="button"
                              onClick={() =>
                                updateCurrentPage({ logoX: corner.x, logoY: corner.y })
                              }
                              className={`py-1.5 px-2 rounded-md border text-[11px] font-medium cursor-pointer transition-colors ${
                                isCurrentCorner
                                  ? 'border-stone-900 bg-stone-900 text-white'
                                  : 'border-stone-200 bg-white text-stone-700 hover:border-stone-400'
                              }`}
                            >
                              {corner.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-[11px] text-stone-600 mb-0.5">
                        <span>Logo Size</span>
                        <span className="tabular-nums font-medium">
                          {Math.round(cornerLogoScale)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={10}
                        max={45}
                        step={1}
                        aria-label="Corner logo size"
                        value={Math.max(10, Math.min(45, cornerLogoScale))}
                        onChange={(e) =>
                          updateCurrentPage({ logoScale: Number(e.target.value) })
                        }
                        className="w-full accent-stone-900 cursor-pointer"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <div className="flex items-center justify-between text-[10px] text-stone-600 mb-0.5">
                          <span>Left / Right</span>
                          <span className="tabular-nums">{Math.round(cornerLogoX)}%</span>
                        </div>
                        <input
                          type="range"
                          min={5}
                          max={95}
                          step={1}
                          aria-label="Corner logo horizontal position"
                          value={cornerLogoX}
                          onChange={(e) => updateCurrentPage({ logoX: Number(e.target.value) })}
                          className="w-full accent-stone-900 cursor-pointer"
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between text-[10px] text-stone-600 mb-0.5">
                          <span>Up / Down</span>
                          <span className="tabular-nums">{Math.round(cornerLogoY)}%</span>
                        </div>
                        <input
                          type="range"
                          min={5}
                          max={95}
                          step={1}
                          aria-label="Corner logo vertical position"
                          value={cornerLogoY}
                          onChange={(e) => updateCurrentPage({ logoY: Number(e.target.value) })}
                          className="w-full accent-stone-900 cursor-pointer"
                        />
                      </div>
                    </div>

                    {pages.filter((pg) => pg.layout !== 'cover').length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          const next = pages.map((pg) =>
                            pg.layout === 'cover'
                              ? pg
                              : {
                                  ...pg,
                                  logoUrl: currentPage.logoUrl,
                                  logoX: cornerLogoX,
                                  logoY: cornerLogoY,
                                  logoScale: cornerLogoScale,
                                }
                          );
                          onUpdatePages(next);
                          setStatusMessage('Applied corner logo to all inner pages.');
                        }}
                        className="w-full py-1.5 px-3 rounded-md border border-stone-300 bg-white hover:bg-stone-900 hover:text-white hover:border-stone-900 text-[11px] font-medium text-stone-800 transition-colors cursor-pointer"
                      >
                        {pages[0]?.layout === 'cover'
                          ? 'Apply to All Inner Pages'
                          : 'Apply to All Pages'}
                      </button>
                    )}
                  </div>
                )}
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

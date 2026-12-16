import React, { useEffect, useRef, useState } from 'react';
import { Film, Image as ImageIcon, Move, Sparkles, Type } from 'lucide-react';
import type { BookPage, PageBgThemeType, PageTextBlock, TextThemeType } from '../types/booklet';
import { getCustomFontFamilyName, loadCustomFont } from '../utils/customFont';
import { renderFallbackLogoDataUrl } from '../utils/logoGenerator';
import { detectVideoSource, getYouTubeEmbedUrl, interactiveZoneHandlers, resolveMediaUrl } from '../utils/media';

interface BookPageViewProps {
  page: BookPage;
  pageIndex: number;
  totalPages?: number;
  bookTitle?: string;
  hasCover?: boolean;
  singlePage?: boolean;
  isCoverEditable?: boolean;
  selectedTextBlockId?: string | null;
  onSelectTextBlock?: (pageId: string, blockId: string) => void;
  onUpdatePage?: (pageId: string, patch: Partial<BookPage>) => void;
}

const PAGE_BG_CLASSES: Record<PageBgThemeType, { container: string; divider: string; muted: string }> = {
  paper: {
    container: 'bg-white text-stone-900',
    divider: 'bg-stone-900/15',
    muted: 'text-stone-500',
  },
  white: {
    container: 'bg-white text-stone-900',
    divider: 'bg-stone-900/15',
    muted: 'text-stone-500',
  },
  cream: {
    container: 'bg-[#f5ede0] text-stone-900',
    divider: 'bg-stone-800/20',
    muted: 'text-stone-600',
  },
  sage: {
    container: 'bg-[#eef3ee] text-[#14261c]',
    divider: 'bg-[#14261c]/20',
    muted: 'text-[#4d6658]',
  },
  navy: {
    container: 'bg-[#0f2537] text-[#faf5e8]',
    divider: 'bg-[#d4af37]/45',
    muted: 'text-slate-300',
  },
  charcoal: {
    container: 'bg-[#1c1917] text-stone-100',
    divider: 'bg-stone-100/20',
    muted: 'text-stone-400',
  },
};

const OVERLAY_THEME_CLASSES: Record<TextThemeType, string> = {
  light: 'text-white [text-shadow:0_2px_12px_rgba(0,0,0,0.85)]',
  dark: 'text-stone-900 [text-shadow:0_1px_8px_rgba(255,255,255,0.92)]',
  gold: 'text-amber-300 [text-shadow:0_2px_12px_rgba(0,0,0,0.82)]',
  'card-light':
    'bg-[#fbf8f1]/92 backdrop-blur-xs text-stone-900 border border-stone-900/10 shadow-lg rounded-xl px-3.5 py-2',
  'card-dark':
    'bg-stone-950/82 backdrop-blur-xs text-white border border-white/15 shadow-lg rounded-xl px-3.5 py-2',
};

type DragTarget =
  | { kind: 'logo' }
  | { kind: 'legacy-text' }
  | { kind: 'block'; blockId: string };

export const BookPageView: React.FC<BookPageViewProps> = ({
  page,
  pageIndex,
  hasCover = false,
  singlePage = false,
  isCoverEditable = false,
  selectedTextBlockId = null,
  onSelectTextBlock,
  onUpdatePage,
}) => {
  const [imgError, setImgError] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [logoError, setLogoError] = useState(false);
  const [logoFallbackSrc, setLogoFallbackSrc] = useState<string | null>(null);
  const [dragTarget, setDragTarget] = useState<DragTarget | null>(null);
  const pageOuterRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setImgError(false);
  }, [page.imageUrl]);

  useEffect(() => {
    setVideoError(false);
  }, [page.videoUrl]);

  useEffect(() => {
    setLogoError(false);
    setLogoFallbackSrc(null);
  }, [page.logoUrl]);

  const customFontUrlsKey = [
    resolveMediaUrl(page.customFontUrl) || '',
    ...(Array.isArray(page.textBlocks)
      ? page.textBlocks.map((b) => resolveMediaUrl(b.customFontUrl) || '')
      : []),
  ]
    .filter(Boolean)
    .join('|');

  useEffect(() => {
    if (!customFontUrlsKey) return;
    const urls = customFontUrlsKey.split('|').filter(Boolean);
    urls.forEach((url) => {
      void loadCustomFont(url);
    });
  }, [customFontUrlsKey]);

  // When showCover is true, page 0 is the front cover, odd indices sit LEFT, even (>0) sit RIGHT.
  // When showCover is false, even indices (0, 2, 4...) sit LEFT, odd indices sit RIGHT.
  const isCover = page.layout === 'cover';
  const isTextPage = page.layout === 'text';
  const isLeftPage = hasCover ? pageIndex % 2 === 1 : pageIndex % 2 === 0;
  const sideClass =
    isCover || singlePage ? '' : isLeftPage ? 'book-page-left' : 'book-page-right';

  const resolvedImageUrl = resolveMediaUrl(page.imageUrl);
  const resolvedLogoUrl = resolveMediaUrl(page.logoUrl);
  const effectiveLogoSrc = logoFallbackSrc || resolvedLogoUrl;
  const resolvedVideoUrl = resolveMediaUrl(page.videoUrl);

  const videoSourceType = detectVideoSource(resolvedVideoUrl);
  const youtubeEmbed = videoSourceType === 'youtube' ? getYouTubeEmbedUrl(resolvedVideoUrl) : null;

  const logoX = typeof page.logoX === 'number' ? page.logoX : isCover ? 50 : 88;
  const logoY = typeof page.logoY === 'number' ? page.logoY : isCover ? 50 : 88;
  const logoScale = typeof page.logoScale === 'number' ? page.logoScale : isCover ? 55 : 18;

  const heading = (page.textHeading || '').trim();
  const body = page.textBody || '';
  const hasBody = body.trim().length > 0;
  const hasLegacyText = Boolean(heading) || hasBody;
  const textBlocks = Array.isArray(page.textBlocks) ? page.textBlocks : [];
  const hasFreeBlocks = textBlocks.length > 0;
  const hasAnyText = hasLegacyText || hasFreeBlocks;

  const textX = typeof page.textX === 'number' ? page.textX : 50;
  const textY = typeof page.textY === 'number' ? page.textY : isTextPage ? 50 : 82;
  const textAlign = page.textAlign || (isTextPage ? 'left' : 'center');
  const textFont = page.textFont || 'serif';
  const textSize = page.textSize || 'md';
  const textTheme = page.textTheme || 'light';
  const pageBg = page.pageBg || 'white';

  const textFontSizePx =
    typeof page.textFontSizePx === 'number' && Number.isFinite(page.textFontSizePx)
      ? page.textFontSizePx
      : undefined;
  const resolvedPageCustomFontUrl = resolveMediaUrl(page.customFontUrl);
  const pageCustomFontFamily = resolvedPageCustomFontUrl
    ? `"${getCustomFontFamilyName(resolvedPageCustomFontUrl)}", ${
        textFont === 'sans' ? 'sans-serif' : 'serif'
      }`
    : undefined;
  const pageCustomColor = page.textColor || undefined;

  const alignClass =
    textAlign === 'left' ? 'text-left' : textAlign === 'right' ? 'text-right' : 'text-center';
  const headingFontClass = pageCustomFontFamily
    ? 'font-semibold'
    : textFont === 'sans'
      ? 'font-sans font-bold tracking-tight'
      : 'font-display font-semibold';
  const bodyFontClass = pageCustomFontFamily
    ? ''
    : textFont === 'sans'
      ? 'font-sans'
      : 'font-serif';

  const overlayHeadingSizeClass =
    textSize === 'sm'
      ? 'text-sm sm:text-base leading-snug'
      : textSize === 'lg'
        ? 'text-xl sm:text-2xl leading-tight'
        : 'text-base sm:text-xl leading-snug';
  const overlayBodySizeClass =
    textSize === 'sm'
      ? 'text-[11px] sm:text-xs leading-relaxed'
      : textSize === 'lg'
        ? 'text-sm sm:text-base leading-relaxed'
        : 'text-xs sm:text-sm leading-relaxed';

  const textPageHeadingSizeClass =
    textSize === 'sm'
      ? 'text-lg sm:text-xl leading-snug'
      : textSize === 'lg'
        ? 'text-2xl sm:text-[28px] leading-tight'
        : 'text-xl sm:text-2xl leading-snug';
  const textPageBodySizeClass =
    textSize === 'sm'
      ? 'text-xs sm:text-[13px] leading-relaxed'
      : textSize === 'lg'
        ? 'text-[15px] sm:text-[17px] leading-relaxed'
        : 'text-[13px] sm:text-[15px] leading-relaxed';

  const updateDragFromPointer = (target: DragTarget, clientX: number, clientY: number) => {
    const container = pageOuterRef.current;
    if (!container || !onUpdatePage) return;
    const rect = container.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nextX = Math.max(4, Math.min(96, ((clientX - rect.left) / rect.width) * 100));
    const nextY = Math.max(4, Math.min(96, ((clientY - rect.top) / rect.height) * 100));
    const roundedX = Math.round(nextX * 10) / 10;
    const roundedY = Math.round(nextY * 10) / 10;

    if (target.kind === 'logo') {
      onUpdatePage(page.id, { logoX: roundedX, logoY: roundedY });
    } else if (target.kind === 'legacy-text') {
      onUpdatePage(page.id, { textX: roundedX, textY: roundedY });
    } else {
      const nextBlocks = (page.textBlocks || []).map((b) =>
        b.id === target.blockId ? { ...b, x: roundedX, y: roundedY } : b
      );
      onUpdatePage(page.id, { textBlocks: nextBlocks });
    }
  };

  const handleDragPointerDown = (
    target: DragTarget,
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    if (!isCoverEditable || !onUpdatePage) return;
    e.stopPropagation();
    e.preventDefault();
    if (target.kind === 'block') {
      onSelectTextBlock?.(page.id, target.blockId);
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragTarget(target);
    updateDragFromPointer(target, e.clientX, e.clientY);
  };

  const handleDragPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragTarget) return;
    e.stopPropagation();
    updateDragFromPointer(dragTarget, e.clientX, e.clientY);
  };

  const handleDragPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragTarget) return;
    e.stopPropagation();
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer already released
    }
    setDragTarget(null);
  };

  const renderLegacyOverlayTextBlock = () => {
    if (!hasLegacyText) return null;
    const isCenteredDefaultTextPage =
      isTextPage && typeof page.textX !== 'number' && typeof page.textY !== 'number';
    if (isCenteredDefaultTextPage) return null;

    const effectiveTheme: TextThemeType = isTextPage
      ? pageBg === 'navy' || pageBg === 'charcoal'
        ? 'light'
        : 'dark'
      : textTheme;

    return (
      <div
        {...(isCoverEditable ? interactiveZoneHandlers : {})}
        onPointerDown={(e) => handleDragPointerDown({ kind: 'legacy-text' }, e)}
        onPointerMove={handleDragPointerMove}
        onPointerUp={handleDragPointerUp}
        onPointerCancel={handleDragPointerUp}
        style={{
          left: `${textX}%`,
          top: `${textY}%`,
          ...(pageCustomColor ? { color: pageCustomColor } : {}),
          ...(pageCustomFontFamily ? { fontFamily: pageCustomFontFamily } : {}),
        }}
        title={isCoverEditable ? 'Drag to move text anywhere' : undefined}
        className={`absolute z-30 -translate-x-1/2 -translate-y-1/2 w-fit max-w-[86%] select-none transition-shadow ${alignClass} ${
          OVERLAY_THEME_CLASSES[effectiveTheme]
        } ${
          isCoverEditable
            ? 'cursor-grab active:cursor-grabbing touch-none ring-1 ring-white/80 outline-1 outline-dashed outline-stone-900/50 rounded-xl p-2'
            : 'pointer-events-none'
        }`}
      >
        {heading && (
          <h3
            style={
              textFontSizePx
                ? { fontSize: `${Math.round(textFontSizePx * 1.35)}px`, lineHeight: 1.2 }
                : undefined
            }
            className={`${headingFontClass} ${
              textFontSizePx ? '' : overlayHeadingSizeClass
            } text-balance break-words`}
          >
            {heading}
          </h3>
        )}
        {hasBody && (
          <p
            style={
              textFontSizePx
                ? { fontSize: `${textFontSizePx}px`, lineHeight: 1.45 }
                : undefined
            }
            className={`${bodyFontClass} ${
              textFontSizePx ? '' : overlayBodySizeClass
            } whitespace-pre-wrap break-words ${heading ? 'mt-1.5 opacity-95' : ''}`}
          >
            {body}
          </p>
        )}
        {isCoverEditable && (
          <span className="absolute -top-2.5 -right-2.5 w-5 h-5 rounded-full bg-stone-900 text-white shadow-xs flex items-center justify-center pointer-events-none">
            <Move className="w-3 h-3" />
          </span>
        )}
      </div>
    );
  };

  const renderFreeTextBlock = (block: PageTextBlock) => {
    const content = block.text || '';
    if (!content.trim() && !isCoverEditable) return null;

    const bAlign = block.align || 'center';
    const bFont = block.font || 'serif';
    const bSize = block.size || 'md';
    const bTheme: TextThemeType =
      block.theme ||
      (isTextPage
        ? pageBg === 'navy' || pageBg === 'charcoal'
          ? 'light'
          : 'dark'
        : 'light');
    const bWidth = typeof block.width === 'number' ? block.width : 76;

    const bAlignClass =
      bAlign === 'left' ? 'text-left' : bAlign === 'right' ? 'text-right' : 'text-center';
    const resolvedBlockFontUrl = resolveMediaUrl(block.customFontUrl);
    const blockCustomFontFamily = resolvedBlockFontUrl
      ? `"${getCustomFontFamilyName(resolvedBlockFontUrl)}", ${
          bFont === 'sans' ? 'sans-serif' : 'serif'
        }`
      : undefined;
    const bFontClass = blockCustomFontFamily
      ? ''
      : bFont === 'sans'
        ? 'font-sans font-medium'
        : 'font-serif';
    const bFontSizePx =
      typeof block.fontSizePx === 'number' && Number.isFinite(block.fontSizePx)
        ? block.fontSizePx
        : undefined;
    const bSizeClass =
      bSize === 'sm'
        ? 'text-xs sm:text-sm leading-snug'
        : bSize === 'lg'
          ? 'text-lg sm:text-2xl leading-snug font-semibold'
          : 'text-sm sm:text-base leading-relaxed';
    const isSelectedBlock = isCoverEditable && selectedTextBlockId === block.id;

    return (
      <div
        key={block.id}
        {...(isCoverEditable ? interactiveZoneHandlers : {})}
        onPointerDown={(e) => handleDragPointerDown({ kind: 'block', blockId: block.id }, e)}
        onPointerMove={handleDragPointerMove}
        onPointerUp={handleDragPointerUp}
        onPointerCancel={handleDragPointerUp}
        style={{
          left: `${block.x}%`,
          top: `${block.y}%`,
          maxWidth: `${bWidth}%`,
          ...(block.color ? { color: block.color } : {}),
          ...(blockCustomFontFamily ? { fontFamily: blockCustomFontFamily } : {}),
        }}
        title={isCoverEditable ? 'Drag to place text anywhere' : undefined}
        className={`absolute z-30 -translate-x-1/2 -translate-y-1/2 w-fit min-w-[44px] select-none transition-shadow ${bAlignClass} ${
          OVERLAY_THEME_CLASSES[bTheme]
        } ${
          isCoverEditable
            ? `cursor-grab active:cursor-grabbing touch-none rounded-xl px-2.5 py-1.5 ${
                isSelectedBlock
                  ? 'ring-2 ring-amber-400 outline-1 outline-dashed outline-stone-900/70'
                  : 'ring-1 ring-white/80 outline-1 outline-dashed outline-stone-900/45'
              }`
            : 'pointer-events-none'
        }`}
      >
        <p
          style={
            bFontSizePx
              ? { fontSize: `${bFontSizePx}px`, lineHeight: 1.25 }
              : undefined
          }
          className={`${bFontClass} ${bFontSizePx ? '' : bSizeClass} whitespace-pre-wrap break-words`}
        >
          {content.trim() ? content : 'Type your text...'}
        </p>
        {isCoverEditable && (
          <span
            className={`absolute -top-2.5 -right-2.5 w-5 h-5 rounded-full text-white shadow-xs flex items-center justify-center pointer-events-none ${
              isSelectedBlock ? 'bg-amber-600' : 'bg-stone-900'
            }`}
          >
            <Move className="w-3 h-3" />
          </span>
        )}
      </div>
    );
  };

  const bgSpec = PAGE_BG_CLASSES[pageBg] || PAGE_BG_CLASSES.paper;

  return (
    <div
      ref={pageOuterRef}
      data-page-index={pageIndex}
      className={`relative w-full h-full overflow-hidden flex items-center justify-center ${
        isTextPage ? bgSpec.container : 'bg-white'
      } ${isCover ? 'p-0' : 'p-3 sm:p-4'} ${sideClass}`}
    >
      {/* Realistic spine crease shadow on inner spread pages */}
      {!isCover && !singlePage && (
        <div
          aria-hidden="true"
          className="spine-crease-shadow pointer-events-none absolute inset-0 z-20"
        />
      )}

      {isCover ? (
        <div className="relative z-10 w-full h-full overflow-hidden bg-white">
          {resolvedImageUrl && !imgError && (
            <img
              src={resolvedImageUrl}
              alt={page.title}
              draggable={false}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="absolute inset-0 w-full h-full object-cover select-none"
            />
          )}

          {effectiveLogoSrc && !logoError ? (
            <div
              {...(isCoverEditable ? interactiveZoneHandlers : {})}
              onPointerDown={(e) => handleDragPointerDown({ kind: 'logo' }, e)}
              onPointerMove={handleDragPointerMove}
              onPointerUp={handleDragPointerUp}
              onPointerCancel={handleDragPointerUp}
              style={{
                left: `${logoX}%`,
                top: `${logoY}%`,
                width: `${logoScale}%`,
              }}
              className={`absolute z-10 -translate-x-1/2 -translate-y-1/2 select-none ${
                isCoverEditable
                  ? 'cursor-grab active:cursor-grabbing touch-none'
                  : 'pointer-events-none'
              }`}
              title={isCoverEditable ? 'Drag to move logo' : undefined}
            >
              <img
                src={effectiveLogoSrc}
                alt={`${page.title} logo`}
                draggable={false}
                referrerPolicy="no-referrer"
                onError={() => {
                  if (!logoFallbackSrc && resolvedLogoUrl) {
                    const fallback = renderFallbackLogoDataUrl(resolvedLogoUrl);
                    if (fallback) {
                      setLogoFallbackSrc(fallback);
                      return;
                    }
                  }
                  setLogoError(true);
                }}
                className="w-full h-auto max-h-64 object-contain select-none"
              />
              {isCoverEditable && (
                <span className="absolute -top-2.5 -right-2.5 w-5 h-5 rounded-full bg-stone-900 text-white shadow-xs flex items-center justify-center pointer-events-none">
                  <Move className="w-3 h-3" />
                </span>
              )}
            </div>
          ) : (!resolvedImageUrl || imgError) && !hasAnyText ? (
            <div className="relative z-10 w-full h-full flex flex-col items-center justify-center gap-2 text-stone-400">
              <Sparkles className="w-7 h-7" strokeWidth={1.5} />
              <span className="text-xs font-medium tracking-wide uppercase">Cover Logo</span>
            </div>
          ) : null}
        </div>
      ) : isTextPage ? (
        <div className="relative z-10 w-full h-full flex flex-col justify-center p-4 sm:p-7 overflow-hidden">
          {hasLegacyText && typeof page.textX !== 'number' && typeof page.textY !== 'number' ? (
            <div
              {...(isCoverEditable ? interactiveZoneHandlers : {})}
              onPointerDown={(e) => handleDragPointerDown({ kind: 'legacy-text' }, e)}
              onPointerMove={handleDragPointerMove}
              onPointerUp={handleDragPointerUp}
              onPointerCancel={handleDragPointerUp}
              title={isCoverEditable ? 'Drag to place text anywhere' : undefined}
              style={{
                ...(pageCustomColor ? { color: pageCustomColor } : {}),
                ...(pageCustomFontFamily ? { fontFamily: pageCustomFontFamily } : {}),
              }}
              className={`w-full max-h-full overflow-y-auto subtle-scroll flex flex-col ${
                textAlign === 'center'
                  ? 'items-center'
                  : textAlign === 'right'
                    ? 'items-end'
                    : 'items-start'
              } ${alignClass} ${
                isCoverEditable ? 'cursor-grab active:cursor-grabbing touch-none rounded-lg p-1.5 hover:ring-1 hover:ring-stone-400/60' : ''
              }`}
            >
              {heading && (
                <h2
                  style={
                    textFontSizePx
                      ? { fontSize: `${Math.round(textFontSizePx * 1.45)}px`, lineHeight: 1.2 }
                      : undefined
                  }
                  className={`${headingFontClass} ${
                    textFontSizePx ? '' : textPageHeadingSizeClass
                  } text-balance break-words w-full`}
                >
                  {heading}
                </h2>
              )}
              {heading && hasBody && (
                <div className={`w-10 h-px my-3 shrink-0 ${bgSpec.divider}`} />
              )}
              {hasBody && (
                <p
                  style={
                    textFontSizePx
                      ? { fontSize: `${textFontSizePx}px`, lineHeight: 1.55 }
                      : undefined
                  }
                  className={`${bodyFontClass} ${
                    textFontSizePx ? '' : textPageBodySizeClass
                  } whitespace-pre-wrap break-words w-full`}
                >
                  {body}
                </p>
              )}
            </div>
          ) : !hasAnyText ? (
            <div className={`w-full h-full flex flex-col items-center justify-center gap-2 ${bgSpec.muted}`}>
              <Type className="w-6 h-6" strokeWidth={1.5} />
              <span className="text-xs font-medium">
                {isCoverEditable ? 'Write text or add a text box' : 'Blank Text Page'}
              </span>
            </div>
          ) : null}
        </div>
      ) : page.layout === 'video' ? (
        <div className="relative z-10 w-full h-full flex flex-col items-center justify-center">
          <div
            {...interactiveZoneHandlers}
            className="relative w-full aspect-[4/3] rounded-sm overflow-hidden bg-stone-950 shadow-sm cursor-auto shrink-0"
          >
            {videoSourceType === 'mp4' && resolvedVideoUrl && !videoError ? (
              <video
                key={resolvedVideoUrl}
                {...interactiveZoneHandlers}
                data-book-video="true"
                data-page-index={pageIndex}
                src={resolvedVideoUrl}
                controls
                playsInline
                preload="metadata"
                onError={() => setVideoError(true)}
                className="w-full h-full object-cover bg-stone-950"
              />
            ) : videoSourceType === 'mp4' && videoError ? (
              <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 px-4 text-center text-stone-300 bg-stone-900">
                <Film className="w-6 h-6 text-stone-400" strokeWidth={1.5} />
                <span className="text-xs font-medium">Video could not load</span>
                {resolvedVideoUrl?.includes('ais-dev-') && (
                  <span className="text-[10px] text-stone-400 leading-snug max-w-[220px]">
                    This video was uploaded from the private AI Studio preview. Re-upload it on Netlify or paste a public URL.
                  </span>
                )}
              </div>
            ) : videoSourceType === 'youtube' && youtubeEmbed ? (
              <iframe
                {...interactiveZoneHandlers}
                data-book-youtube="true"
                data-page-index={pageIndex}
                src={youtubeEmbed}
                title={page.title}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="w-full h-full border-0"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-stone-400">
                <Film className="w-7 h-7" strokeWidth={1.5} />
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="relative z-10 w-full h-full overflow-hidden rounded-[2px] bg-stone-100">
          {resolvedImageUrl && !imgError ? (
            <img
              src={resolvedImageUrl}
              alt={page.title}
              draggable={false}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover select-none"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-stone-200 text-stone-400">
              <ImageIcon className="w-7 h-7" strokeWidth={1.5} />
            </div>
          )}
        </div>
      )}

      {/* Optional corner / page logo on inner pages (Text, Video, Photo) */}
      {!isCover && effectiveLogoSrc && !logoError && (
        <div
          {...(isCoverEditable ? interactiveZoneHandlers : {})}
          onPointerDown={(e) => handleDragPointerDown({ kind: 'logo' }, e)}
          onPointerMove={handleDragPointerMove}
          onPointerUp={handleDragPointerUp}
          onPointerCancel={handleDragPointerUp}
          style={{
            left: `${logoX}%`,
            top: `${logoY}%`,
            width: `${logoScale}%`,
          }}
          className={`absolute z-[25] -translate-x-1/2 -translate-y-1/2 select-none ${
            isCoverEditable
              ? 'cursor-grab active:cursor-grabbing touch-none'
              : 'pointer-events-none'
          }`}
          title={isCoverEditable ? 'Drag to move corner logo' : undefined}
        >
          <img
            src={effectiveLogoSrc}
            alt={`${page.title} logo`}
            draggable={false}
            referrerPolicy="no-referrer"
            onError={() => {
              if (!logoFallbackSrc && resolvedLogoUrl) {
                const fallback = renderFallbackLogoDataUrl(resolvedLogoUrl);
                if (fallback) {
                  setLogoFallbackSrc(fallback);
                  return;
                }
              }
              setLogoError(true);
            }}
            className="w-full h-auto max-h-40 object-contain select-none"
          />
          {isCoverEditable && (
            <span className="absolute -top-2 -right-2 w-4 h-4 rounded-full bg-stone-900 text-white shadow-xs flex items-center justify-center pointer-events-none">
              <Move className="w-2.5 h-2.5" />
            </span>
          )}
        </div>
      )}

      {/* Freely positioned text overlays on ANY page type (Cover, Photo, Video, Text) */}
      {renderLegacyOverlayTextBlock()}
      {textBlocks.map(renderFreeTextBlock)}
    </div>
  );
};

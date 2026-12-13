import React, { useEffect, useRef, useState } from 'react';
import { Film, Image as ImageIcon, Move, Sparkles } from 'lucide-react';
import type { BookPage } from '../types/booklet';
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
  onUpdateCoverLogo?: (
    pageId: string,
    patch: { logoX?: number; logoY?: number; logoScale?: number }
  ) => void;
}

export const BookPageView: React.FC<BookPageViewProps> = ({
  page,
  pageIndex,
  hasCover = false,
  singlePage = false,
  isCoverEditable = false,
  onUpdateCoverLogo,
}) => {
  const [imgError, setImgError] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [logoError, setLogoError] = useState(false);
  const [logoFallbackSrc, setLogoFallbackSrc] = useState<string | null>(null);
  const [isDraggingLogo, setIsDraggingLogo] = useState(false);
  const coverContainerRef = useRef<HTMLDivElement>(null);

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

  // When showCover is true, page 0 is the front cover, odd indices sit LEFT, even (>0) sit RIGHT.
  // When showCover is false, even indices (0, 2, 4...) sit LEFT, odd indices sit RIGHT.
  const isCover = page.layout === 'cover';
  const isLeftPage = hasCover ? pageIndex % 2 === 1 : pageIndex % 2 === 0;
  const sideClass =
    isCover || singlePage ? '' : isLeftPage ? 'book-page-left' : 'book-page-right';

  const resolvedImageUrl = resolveMediaUrl(page.imageUrl);
  const resolvedLogoUrl = resolveMediaUrl(page.logoUrl);
  const effectiveLogoSrc = logoFallbackSrc || resolvedLogoUrl;
  const resolvedVideoUrl = resolveMediaUrl(page.videoUrl);

  const videoSourceType = detectVideoSource(resolvedVideoUrl);
  const youtubeEmbed = videoSourceType === 'youtube' ? getYouTubeEmbedUrl(resolvedVideoUrl) : null;

  const logoX = typeof page.logoX === 'number' ? page.logoX : 50;
  const logoY = typeof page.logoY === 'number' ? page.logoY : 50;
  const logoScale = typeof page.logoScale === 'number' ? page.logoScale : 55;

  const updateLogoFromPointer = (clientX: number, clientY: number) => {
    const container = coverContainerRef.current;
    if (!container || !onUpdateCoverLogo) return;
    const rect = container.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nextX = Math.max(5, Math.min(95, ((clientX - rect.left) / rect.width) * 100));
    const nextY = Math.max(5, Math.min(95, ((clientY - rect.top) / rect.height) * 100));
    onUpdateCoverLogo(page.id, {
      logoX: Math.round(nextX * 10) / 10,
      logoY: Math.round(nextY * 10) / 10,
    });
  };

  const handleLogoPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isCoverEditable || !onUpdateCoverLogo) return;
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDraggingLogo(true);
    updateLogoFromPointer(e.clientX, e.clientY);
  };

  const handleLogoPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingLogo) return;
    e.stopPropagation();
    updateLogoFromPointer(e.clientX, e.clientY);
  };

  const handleLogoPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingLogo) return;
    e.stopPropagation();
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer already released
    }
    setIsDraggingLogo(false);
  };

  return (
    <div
      data-page-index={pageIndex}
      className={`relative w-full h-full paper-grain overflow-hidden flex items-center justify-center ${
        isCover ? 'p-0' : 'p-3 sm:p-4'
      } ${sideClass}`}
    >
      {/* Realistic spine crease shadow on inner spread pages */}
      {!isCover && !singlePage && (
        <div
          aria-hidden="true"
          className="spine-crease-shadow pointer-events-none absolute inset-0 z-20"
        />
      )}

      {isCover ? (
        <div
          ref={coverContainerRef}
          className="relative z-10 w-full h-full overflow-hidden bg-stone-50"
        >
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
              onPointerDown={handleLogoPointerDown}
              onPointerMove={handleLogoPointerMove}
              onPointerUp={handleLogoPointerUp}
              onPointerCancel={handleLogoPointerUp}
              style={{
                left: `${logoX}%`,
                top: `${logoY}%`,
                width: `${logoScale}%`,
              }}
              className={`absolute z-10 -translate-x-1/2 -translate-y-1/2 select-none ${
                isCoverEditable
                  ? 'cursor-grab active:cursor-grabbing touch-none rounded-md p-1 ring-1 ring-white/80 outline-1 outline-dashed outline-stone-900/50 bg-black/5'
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
                className="w-full h-auto max-h-64 object-contain select-none drop-shadow-md"
              />
              {isCoverEditable && (
                <span className="absolute -top-2.5 -right-2.5 w-5 h-5 rounded-full bg-stone-900 text-white shadow-xs flex items-center justify-center pointer-events-none">
                  <Move className="w-3 h-3" />
                </span>
              )}
            </div>
          ) : !resolvedImageUrl || imgError ? (
            <div className="relative z-10 w-full h-full flex flex-col items-center justify-center gap-2 text-stone-400">
              <Sparkles className="w-7 h-7" strokeWidth={1.5} />
              <span className="text-xs font-medium tracking-wide uppercase">Cover Logo</span>
            </div>
          ) : null}
        </div>
      ) : page.layout === 'video' ? (
        <div
          {...interactiveZoneHandlers}
          className="relative z-10 w-full aspect-[4/3] rounded-sm overflow-hidden bg-stone-950 shadow-sm cursor-auto"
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
    </div>
  );
};

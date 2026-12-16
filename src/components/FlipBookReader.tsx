import React, { useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PageFlip } from 'page-flip';
import type { BookPage } from '../types/booklet';
import { playPageTurnSound } from '../utils/pageSound';
import { BookPageView } from './BookPageView';

export interface FlipBookHandle {
  flipNext: () => void;
  flipPrev: () => void;
  flipToPage: (pageIndex: number) => void;
}

interface FlipBookReaderProps {
  pages: BookPage[];
  bookTitle: string;
  initialPage?: number;
  isMuted: boolean;
  singlePage?: boolean;
  isCoverEditable?: boolean;
  selectedTextBlockId?: string | null;
  onSelectTextBlock?: (pageId: string, blockId: string) => void;
  onUpdatePage?: (pageId: string, patch: Partial<BookPage>) => void;
  onPageChange: (pageIndex: number) => void;
}

interface Point2D {
  x: number;
  y: number;
}

interface InternalFlipCalculation {
  getDirection: () => number;
  getCorner: () => string;
  getPosition: () => Point2D;
  calc: (localPos: Point2D) => boolean;
}

interface InternalFlipController {
  start: (globalPos: Point2D) => boolean;
  fold: (globalPos: Point2D) => void;
  flip: (globalPos: Point2D) => void;
  stopMove: () => void;
  showCorner: (globalPos: Point2D) => void;
  setState: (state: string) => void;
  getState: () => string;
  animateFlippingTo: (
    start: Point2D,
    dest: Point2D,
    isTurned: boolean,
    needReset?: boolean
  ) => void;
  calc?: InternalFlipCalculation | null;
}

export const FlipBookReader = React.forwardRef<FlipBookHandle, FlipBookReaderProps>(
  (
    {
      pages,
      bookTitle,
      initialPage = 0,
      isMuted,
      singlePage = false,
      isCoverEditable = false,
      selectedTextBlockId = null,
      onSelectTextBlock,
      onUpdatePage,
      onPageChange,
    },
    ref
  ) => {
    const hostRef = useRef<HTMLDivElement>(null);
    const pageFlipRef = useRef<PageFlip | null>(null);
    const isMutedRef = useRef(isMuted);
    const onPageChangeRef = useRef(onPageChange);
    const currentPageRef = useRef(initialPage);
    const [portalNodes, setPortalNodes] = useState<Array<{ page: BookPage; node: HTMLDivElement }>>([]);

    isMutedRef.current = isMuted;
    onPageChangeRef.current = onPageChange;

    const hasCover = pages[0]?.layout === 'cover';

    const structuralKey = useMemo(
      () =>
        `${singlePage ? 'single' : 'spread'}|${pages.map((p) => `${p.id}:${p.layout}`).join('|')}`,
      [pages, singlePage]
    );

    const pauseHiddenVideos = (activeIndex: number) => {
      const container = hostRef.current;
      if (!container) return;

      const visibleIndices = new Set<number>();
      const isPortrait = singlePage || pageFlipRef.current?.getOrientation() === 'portrait';
      if (isPortrait) {
        visibleIndices.add(activeIndex);
      } else if (hasCover) {
        if (activeIndex === 0) {
          visibleIndices.add(0);
        } else {
          const leftIdx = activeIndex % 2 === 1 ? activeIndex : activeIndex - 1;
          visibleIndices.add(leftIdx);
          if (leftIdx + 1 < pages.length) {
            visibleIndices.add(leftIdx + 1);
          }
        }
      } else {
        const leftIdx = activeIndex % 2 === 0 ? activeIndex : activeIndex - 1;
        visibleIndices.add(leftIdx);
        if (leftIdx + 1 < pages.length) {
          visibleIndices.add(leftIdx + 1);
        }
      }

      const videos = container.querySelectorAll<HTMLVideoElement>('video[data-book-video="true"]');
      videos.forEach((video) => {
        const idxAttr = video.getAttribute('data-page-index');
        const pageIdx = idxAttr ? Number.parseInt(idxAttr, 10) : -1;
        if (!visibleIndices.has(pageIdx) && !video.paused) {
          video.pause();
        }
      });

      const iframes = container.querySelectorAll<HTMLIFrameElement>('iframe[data-book-youtube="true"]');
      iframes.forEach((iframe) => {
        const idxAttr = iframe.getAttribute('data-page-index');
        const pageIdx = idxAttr ? Number.parseInt(idxAttr, 10) : -1;
        if (!visibleIndices.has(pageIdx)) {
          try {
            iframe.contentWindow?.postMessage(
              JSON.stringify({ event: 'command', func: 'pauseVideo', args: '' }),
              '*'
            );
          } catch {
            // Ignore cross-origin frame restrictions
          }
        }
      });
    };

    useImperativeHandle(
      ref,
      () => ({
        flipNext: () => {
          pageFlipRef.current?.flipNext();
        },
        flipPrev: () => {
          const instance = pageFlipRef.current;
          if (!instance) return;
          if (instance.getOrientation() === 'portrait') {
            const ctrl = instance.getFlipController() as InternalFlipController | null;
            const rect = instance.getBoundsRect();
            if (ctrl && rect) {
              ctrl.flip({ x: rect.left + rect.pageWidth + 12, y: rect.top + 8 });
              return;
            }
          }
          instance.flipPrev();
        },
        flipToPage: (targetIdx: number) => {
          const instance = pageFlipRef.current;
          if (!instance) return;
          const clamped = Math.max(0, Math.min(targetIdx, pages.length - 1));
          if (clamped === instance.getCurrentPageIndex()) return;
          instance.flip(clamped);
        },
      }),
      [pages.length]
    );

    useEffect(() => {
      const host = hostRef.current;
      if (!host || pages.length === 0) return;

      host.innerHTML = '';
      const mountTarget = document.createElement('div');
      mountTarget.className = 'w-full flex items-center justify-center will-change-transform';
      host.appendChild(mountTarget);

      const nodesWithPages = pages.map((page) => {
        const el = document.createElement('div');
        el.className = 'book-page-shell w-full h-full overflow-hidden cursor-pointer';
        el.setAttribute('data-density', 'soft');
        return { page, node: el };
      });

      setPortalNodes(nodesWithPages);

      const safeStartPage = Math.max(0, Math.min(currentPageRef.current, pages.length - 1));

      const pageFlip = new PageFlip(mountTarget, {
        width: singlePage ? 460 : 480,
        height: singlePage ? 575 : 600,
        size: 'stretch',
        minWidth: singlePage ? 280 : 260,
        maxWidth: singlePage ? 460 : 520,
        minHeight: singlePage ? 350 : 340,
        maxHeight: singlePage ? 575 : 640,
        drawShadow: true,
        maxShadowOpacity: 0.42,
        flippingTime: 780,
        usePortrait: true,
        startZIndex: 0,
        autoSize: true,
        showCover: singlePage ? false : hasCover,
        mobileScrollSupport: false,
        clickEventForward: true,
        useMouseEvents: true,
        swipeDistance: 24,
        showPageCorners: true,
        disableFlipByClick: false,
        startPage: safeStartPage,
      });

      pageFlipRef.current = pageFlip;
      pageFlip.loadFromHTML(nodesWithPages.map((item) => item.node));

      const syncCoverCenterOffset = (pageIndexOverride?: number, animate = false) => {
        mountTarget.style.transition = animate
          ? 'transform 780ms cubic-bezier(0.22, 1, 0.36, 1)'
          : 'none';
        if (singlePage || !hasCover) {
          mountTarget.style.transform = 'translateX(0px)';
          return;
        }
        const orientation = pageFlip.getOrientation();
        if (orientation !== 'landscape') {
          mountTarget.style.transform = 'translateX(0px)';
          return;
        }
        const rect = pageFlip.getBoundsRect();
        const pageWidth = rect?.pageWidth || 0;
        if (!pageWidth) {
          mountTarget.style.transform = 'translateX(0px)';
          return;
        }
        const idx =
          typeof pageIndexOverride === 'number'
            ? pageIndexOverride
            : pageFlip.getCurrentPageIndex();
        const isFrontCover = idx <= 0;
        const isSoloBackCover = pages.length % 2 === 0 && idx >= pages.length - 1;
        if (isFrontCover) {
          mountTarget.style.transform = `translateX(${-Math.round(pageWidth / 2)}px)`;
        } else if (isSoloBackCover) {
          mountTarget.style.transform = `translateX(${Math.round(pageWidth / 2)}px)`;
        } else {
          mountTarget.style.transform = 'translateX(0px)';
        }
      };

      // Support natural middle-edge page turns (alongside top/bottom corner turns)
      // and keep hover lifts fixed and subtle so corners never chase the mouse.
      const flipCtrl = pageFlip.getFlipController() as InternalFlipController | null;
      if (flipCtrl) {
        const MIDDLE_Y = 0.4;
        let activeTurnZone: 'middle' | 'corner' = 'corner';
        let activeHoverKey: string | null = null;

        const origStart = flipCtrl.start.bind(flipCtrl);
        const origFold = flipCtrl.fold.bind(flipCtrl);
        const origFlip = flipCtrl.flip.bind(flipCtrl);
        const origStopMove = flipCtrl.stopMove.bind(flipCtrl);
        const origShowCorner = flipCtrl.showCorner.bind(flipCtrl);
        const origAnimateFlippingTo = flipCtrl.animateFlippingTo.bind(flipCtrl);

        flipCtrl.animateFlippingTo = (start, dest, isTurned, needReset) => {
          if (isTurned && hasCover && !singlePage) {
            const dir = flipCtrl.calc?.getDirection?.();
            const cur = pageFlip.getCurrentPageIndex();
            let predictedIdx = cur;
            if (dir === 0) {
              predictedIdx = cur === 0 ? 1 : cur + 2;
            } else if (dir === 1) {
              predictedIdx = cur <= 2 ? 0 : cur - 2;
            }
            syncCoverCenterOffset(predictedIdx, true);
          }
          origAnimateFlippingTo(start, dest, isTurned, needReset);
        };

        const isMiddleRelY = (relY: number, height: number) =>
          relY >= height * 0.25 && relY <= height * 0.75;

        flipCtrl.start = (globalPos: Point2D) => {
          const rect = pageFlip.getBoundsRect();
          const relY = globalPos.y - rect.top;
          activeTurnZone = isMiddleRelY(relY, rect.height) ? 'middle' : 'corner';
          if (activeTurnZone === 'middle') {
            return origStart({ x: globalPos.x, y: rect.top + MIDDLE_Y });
          }
          return origStart(globalPos);
        };

        flipCtrl.fold = (globalPos: Point2D) => {
          if (flipCtrl.getState() === 'fold_corner') {
            pageFlip.getRender().finishAnimation();
          }
          if (flipCtrl.calc === null || flipCtrl.calc === undefined) {
            flipCtrl.start(globalPos);
          }
          if (activeTurnZone === 'middle') {
            const rect = pageFlip.getBoundsRect();
            const leftBound =
              pageFlip.getOrientation() === 'portrait' ? rect.left + rect.pageWidth : rect.left;
            const dir = flipCtrl.calc?.getDirection?.();
            const clampedX =
              dir === 1
                ? Math.max(globalPos.x, leftBound + 16)
                : Math.min(globalPos.x, rect.left + rect.width - 16);
            origFold({ x: clampedX, y: rect.top + MIDDLE_Y });
            return;
          }
          origFold(globalPos);
        };

        flipCtrl.stopMove = () => {
          if (activeTurnZone === 'middle' && flipCtrl.calc) {
            const pos = flipCtrl.calc.getPosition();
            const rect = pageFlip.getBoundsRect();
            if (pos.x <= 0) {
              flipCtrl.animateFlippingTo(pos, { x: -rect.pageWidth, y: MIDDLE_Y }, true);
            } else {
              flipCtrl.animateFlippingTo(pos, { x: rect.pageWidth, y: MIDDLE_Y }, false);
            }
            return;
          }
          origStopMove();
        };

        flipCtrl.flip = (globalPos: Point2D) => {
          const rect = pageFlip.getBoundsRect();
          const relY = globalPos.y - rect.top;
          if (isMiddleRelY(relY, rect.height)) {
            if (flipCtrl.calc !== null && flipCtrl.calc !== undefined) {
              pageFlip.getRender().finishAnimation();
            }
            if (!flipCtrl.start(globalPos)) return;
            flipCtrl.setState('flipping');
            const startX = rect.pageWidth - 18;
            flipCtrl.calc?.calc({ x: startX, y: MIDDLE_Y });
            flipCtrl.animateFlippingTo(
              { x: startX, y: MIDDLE_Y },
              { x: -rect.pageWidth, y: MIDDLE_Y },
              true
            );
            return;
          }
          origFlip(globalPos);
        };

        flipCtrl.showCorner = (globalPos: Point2D) => {
          const state = flipCtrl.getState();
          if (state !== 'read' && state !== 'fold_corner') return;

          const rect = pageFlip.getBoundsRect();
          const isPortrait = pageFlip.getOrientation() === 'portrait';
          const leftEdgeRelX = isPortrait ? rect.pageWidth : 0;
          const relX = globalPos.x - rect.left;
          const relY = globalPos.y - rect.top;
          const edgeBand = 48;

          const inBookY = relY >= 0 && relY <= rect.height;
          const onLeftEdge = inBookY && relX >= leftEdgeRelX && relX <= leftEdgeRelX + edgeBand;
          const onRightEdge = inBookY && relX >= rect.width - edgeBand && relX <= rect.width;

          if (onLeftEdge || onRightEdge) {
            const zone: 'top' | 'middle' | 'bottom' = isMiddleRelY(relY, rect.height)
              ? 'middle'
              : relY < rect.height / 2
                ? 'top'
                : 'bottom';
            const side = onRightEdge ? 'right' : 'left';
            const hoverKey = `${side}:${zone}`;

            if (state === 'fold_corner' && flipCtrl.calc && activeHoverKey === hoverKey) {
              return;
            }

            if (state === 'fold_corner' && flipCtrl.calc && activeHoverKey !== hoverKey) {
              pageFlip.getRender().finishAnimation();
              origShowCorner({
                x: rect.left + leftEdgeRelX + (rect.width - leftEdgeRelX) / 2,
                y: rect.top + rect.height / 2,
              });
              activeHoverKey = null;
              return;
            }

            activeHoverKey = hoverKey;
            const edgeX = onLeftEdge ? rect.left + leftEdgeRelX + 20 : rect.left + rect.width - 20;

            if (zone === 'middle') {
              activeTurnZone = 'middle';
              if (!origStart({ x: edgeX, y: rect.top + MIDDLE_Y })) return;
              flipCtrl.setState('fold_corner');
              flipCtrl.calc?.calc({ x: rect.pageWidth - 16, y: MIDDLE_Y });
              flipCtrl.animateFlippingTo(
                { x: rect.pageWidth - 16, y: MIDDLE_Y },
                { x: rect.pageWidth - 36, y: MIDDLE_Y },
                false,
                false
              );
              return;
            }

            activeTurnZone = 'corner';
            const cornerOffset = 32;
            const mappedY =
              zone === 'bottom' ? rect.top + rect.height - cornerOffset : rect.top + cornerOffset;
            origShowCorner({ x: edgeX, y: mappedY });
            return;
          }

          if (state === 'fold_corner') {
            activeHoverKey = null;
            pageFlip.getRender().finishAnimation();
            flipCtrl.stopMove();
          }
        };
      }

      pageFlip.on('init', () => {
        syncCoverCenterOffset(safeStartPage, false);
      });

      pageFlip.on('update', () => {
        syncCoverCenterOffset(undefined, false);
      });

      pageFlip.on('changeOrientation', () => {
        syncCoverCenterOffset(undefined, false);
      });

      pageFlip.on('flip', (event) => {
        const nextIndex = typeof event.data === 'number' ? event.data : pageFlip.getCurrentPageIndex();
        currentPageRef.current = nextIndex;
        onPageChangeRef.current(nextIndex);
        pauseHiddenVideos(nextIndex);
        syncCoverCenterOffset(nextIndex, true);

        if (!isMutedRef.current) {
          playPageTurnSound(false);
        }
      });

      syncCoverCenterOffset(safeStartPage, false);
      onPageChangeRef.current(safeStartPage);

      const handleResize = () => {
        syncCoverCenterOffset(undefined, false);
      };
      window.addEventListener('resize', handleResize);

      return () => {
        window.removeEventListener('resize', handleResize);
        pageFlipRef.current = null;
        try {
          pageFlip.destroy();
        } catch {
          // Safe cleanup on fast mode switch
        }
        host.innerHTML = '';
        setPortalNodes([]);
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [structuralKey]);

    const latestPagesMap = useMemo(() => {
      const map = new Map<string, { page: BookPage; index: number }>();
      pages.forEach((p, idx) => map.set(p.id, { page: p, index: idx }));
      return map;
    }, [pages]);

    return (
      <>
        <div
          ref={hostRef}
          className={`w-full mx-auto flex items-center justify-center ${
            singlePage ? 'max-w-[460px]' : 'max-w-[1040px]'
          }`}
        />
        {portalNodes.map(({ page: initialNodePage, node }) => {
          const latest = latestPagesMap.get(initialNodePage.id);
          const pageToRender = latest ? latest.page : initialNodePage;
          const idx = latest ? latest.index : 0;
          return createPortal(
            <BookPageView
              page={pageToRender}
              pageIndex={idx}
              totalPages={pages.length}
              bookTitle={bookTitle}
              hasCover={hasCover}
              singlePage={singlePage}
              isCoverEditable={isCoverEditable}
              selectedTextBlockId={selectedTextBlockId}
              onSelectTextBlock={onSelectTextBlock}
              onUpdatePage={onUpdatePage}
            />,
            node,
            initialNodePage.id
          );
        })}
      </>
    );
  }
);

FlipBookReader.displayName = 'FlipBookReader';

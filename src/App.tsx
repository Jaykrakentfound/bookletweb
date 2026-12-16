import { useEffect, useRef, useState } from 'react';
import { getRedirectResult, onAuthStateChanged, type User } from 'firebase/auth';
import { ChevronLeft, ChevronRight, SlidersHorizontal } from 'lucide-react';
import { BookPageView } from './components/BookPageView';
import { CustomizeShareDrawer } from './components/CustomizeShareDrawer';
import { FlipBookReader, type FlipBookHandle } from './components/FlipBookReader';
import { createBlankBooklet, INITIAL_BOOKLET } from './data/sampleBooklet';
import { auth } from './firebase';
import {
  deleteSharedBooklet,
  fetchSharedBooklet,
  formatServiceError,
  listUserBooklets,
  type SharedBookletRecord,
} from './services/bookletService';
import type { BookPage } from './types/booklet';

export interface AppProps {
  initialBookId?: string;
  readOnly?: boolean;
  embedded?: boolean;
  className?: string;
}

export default function App({
  initialBookId,
  readOnly = false,
  embedded = false,
  className = '',
}: AppProps = {}) {
  const [bookletTitle, setBookletTitle] = useState(INITIAL_BOOKLET.title);
  const [pages, setPages] = useState<BookPage[]>(INITIAL_BOOKLET.pages);
  const [currentPageIndex, setCurrentPageIndex] = useState(0);
  const [selectedEditIndex, setSelectedEditIndex] = useState(0);
  const [selectedTextBlockId, setSelectedTextBlockId] = useState<string | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [bookSessionKey, setBookSessionKey] = useState(0);
  const [readerView, setReaderView] = useState<'single' | 'pdf'>('single');

  const [urlBookId] = useState<string | null>(() => {
    if (initialBookId) return initialBookId;
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('book');
  });

  const [isReaderOnly] = useState<boolean>(() => {
    if (readOnly || initialBookId) return true;
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    return Boolean(params.get('book')) || params.get('embed') === '1';
  });
  const [sharedId, setSharedId] = useState<string | null>(null);
  const [sharedOwnerId, setSharedOwnerId] = useState<string | null>(null);
  const [isLoadingShared, setIsLoadingShared] = useState<boolean>(Boolean(urlBookId));
  const [loadError, setLoadError] = useState<string | null>(null);

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [userBooklets, setUserBooklets] = useState<SharedBookletRecord[]>([]);
  const [isLoadingBooklets, setIsLoadingBooklets] = useState(false);
  const [bookletsError, setBookletsError] = useState<string | null>(null);

  const flipBookRef = useRef<FlipBookHandle>(null);
  const pdfScrollRef = useRef<HTMLDivElement>(null);
  const pdfPageRefs = useRef<Array<HTMLDivElement | null>>([]);
  const currentPageIndexRef = useRef(currentPageIndex);
  currentPageIndexRef.current = currentPageIndex;

  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(
      auth,
      (nextUser) => {
        if (!active) return;
        setUser(nextUser);
        setAuthReady(true);
        if (nextUser) {
          setAuthError(null);
        }
      },
      (err) => {
        if (!active) return;
        setAuthError(formatServiceError(err, 'Unable to verify sign-in status.'));
        setAuthReady(true);
      }
    );

    getRedirectResult(auth)
      .then((result) => {
        if (active && result?.user) {
          setUser(result.user);
          setAuthReady(true);
          setAuthError(null);
        }
      })
      .catch((err) => {
        if (active) {
          setAuthError(formatServiceError(err, 'Google Sign-In redirect failed.'));
        }
      });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  // Fetch the signed-in user's saved booklets (studio view only)
  useEffect(() => {
    if (isReaderOnly || !authReady) return;
    if (!user) {
      setUserBooklets([]);
      setIsLoadingBooklets(false);
      setBookletsError(null);
      return;
    }

    let cancelled = false;
    setIsLoadingBooklets(true);
    setBookletsError(null);
    listUserBooklets(user.uid)
      .then((records) => {
        if (!cancelled) {
          setUserBooklets(records);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setBookletsError(formatServiceError(err, 'Unable to load your saved booklets.'));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingBooklets(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isReaderOnly, authReady, user]);

  // Load shared booklet if ?book=<id> or initialBookId is provided
  useEffect(() => {
    if (!urlBookId) return;

    let cancelled = false;
    setIsLoadingShared(true);
    setLoadError(null);

    fetchSharedBooklet(urlBookId)
      .then((record) => {
        if (cancelled) return;
        if (record) {
          setBookletTitle(record.title);
          setPages(record.pages);
          setSharedId(record.id);
          setSharedOwnerId(record.ownerId);
          setCurrentPageIndex(0);
          setSelectedEditIndex(0);
          setBookSessionKey((k) => k + 1);
        } else {
          setLoadError('Shared booklet could not be found.');
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(formatServiceError(err, 'Unable to load shared booklet.'));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingShared(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [urlBookId]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (isReaderOnly && bookletTitle.trim()) {
      document.title = `${bookletTitle.trim()} — bookletweb`;
    } else {
      document.title = 'bookletweb — Interactive 3D Booklet Reader & Studio';
    }
  }, [isReaderOnly, bookletTitle]);

  const scrollToPdfPage = (targetIdx: number, behavior: ScrollBehavior = 'smooth') => {
    const clamped = Math.max(0, Math.min(targetIdx, pages.length - 1));
    const el = pdfPageRefs.current[clamped];
    if (el) {
      el.scrollIntoView({ behavior, block: 'center' });
    }
    setCurrentPageIndex(clamped);
  };

  // Keep page index synced while scrolling in PDF Scroll mode
  useEffect(() => {
    if (!isReaderOnly || readerView !== 'pdf' || isLoadingShared) return;

    const rootEl = pdfScrollRef.current;
    if (!rootEl) return;

    const targetEl = pdfPageRefs.current[currentPageIndexRef.current];
    if (targetEl && currentPageIndexRef.current > 0) {
      targetEl.scrollIntoView({ behavior: 'auto', block: 'center' });
    }

    const observer = new IntersectionObserver(
      (entries) => {
        let bestIdx = -1;
        let bestRatio = 0;
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio > bestRatio) {
            const rawIdx = (entry.target as HTMLElement).dataset.pdfIndex;
            const parsed = rawIdx ? Number.parseInt(rawIdx, 10) : -1;
            if (parsed >= 0) {
              bestRatio = entry.intersectionRatio;
              bestIdx = parsed;
            }
          }
        }
        if (bestIdx >= 0) {
          setCurrentPageIndex(bestIdx);
        }
      },
      {
        root: rootEl,
        threshold: [0.35, 0.6, 0.85],
      }
    );

    pdfPageRefs.current = pdfPageRefs.current.slice(0, pages.length);
    pdfPageRefs.current.forEach((node) => {
      if (node && node.isConnected) observer.observe(node);
    });

    return () => observer.disconnect();
  }, [isReaderOnly, readerView, isLoadingShared, pages.length, bookSessionKey]);

  // Keyboard arrow navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || tag === 'video') return;
      if (isReaderOnly && readerView === 'pdf') {
        if (e.key === 'ArrowRight') {
          scrollToPdfPage(currentPageIndexRef.current + 1);
        } else if (e.key === 'ArrowLeft') {
          scrollToPdfPage(currentPageIndexRef.current - 1);
        }
        return;
      }
      if (e.key === 'ArrowRight') {
        flipBookRef.current?.flipNext();
      } else if (e.key === 'ArrowLeft') {
        flipBookRef.current?.flipPrev();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReaderOnly, readerView, pages.length]);

  const handleStepPrev = () => {
    if (isReaderOnly && readerView === 'pdf') {
      scrollToPdfPage(currentPageIndex - 1);
    } else {
      flipBookRef.current?.flipPrev();
    }
  };

  const handleStepNext = () => {
    if (isReaderOnly && readerView === 'pdf') {
      scrollToPdfPage(currentPageIndex + 1);
    } else {
      flipBookRef.current?.flipNext();
    }
  };

  const handleResetSample = () => {
    setBookletTitle(INITIAL_BOOKLET.title);
    setPages(INITIAL_BOOKLET.pages);
    setSharedId(null);
    setSharedOwnerId(null);
    setCurrentPageIndex(0);
    setSelectedEditIndex(0);
    setBookSessionKey((k) => k + 1);
  };

  const handleNewBooklet = () => {
    const fresh = createBlankBooklet(userBooklets.length);
    setBookletTitle(fresh.title);
    setPages(fresh.pages);
    setSharedId(null);
    setSharedOwnerId(null);
    setCurrentPageIndex(0);
    setSelectedEditIndex(0);
    setBookSessionKey((k) => k + 1);
  };

  const handleOpenBooklet = (record: SharedBookletRecord) => {
    setBookletTitle(record.title);
    setPages(record.pages);
    setSharedId(record.id);
    setSharedOwnerId(record.ownerId);
    setCurrentPageIndex(0);
    setSelectedEditIndex(0);
    setBookSessionKey((k) => k + 1);
  };

  const handleBookletSaved = (saved: SharedBookletRecord) => {
    setSharedId(saved.id);
    setSharedOwnerId(saved.ownerId);
    setUserBooklets((prev) => [saved, ...prev.filter((b) => b.id !== saved.id)]);
  };

  const handleDeleteBooklet = async (bookletId: string) => {
    await deleteSharedBooklet(bookletId);
    setUserBooklets((prev) => prev.filter((b) => b.id !== bookletId));
    if (sharedId === bookletId) {
      setSharedId(null);
      setSharedOwnerId(null);
    }
  };

  const overlayPosition = embedded ? 'absolute' : 'fixed';
  const hasCover = pages[0]?.layout === 'cover';

  if (isReaderOnly) {
    return (
      <main
        className={`relative overflow-hidden flex flex-col ${
          readerView === 'pdf' ? 'bg-stone-100/75' : 'bg-white'
        } ${embedded ? 'w-full h-full min-h-[420px]' : 'h-dvh w-full'} ${className}`.trim()}
      >
        {loadError && (
          <div
            className={`${overlayPosition} top-3 left-1/2 -translate-x-1/2 z-40 px-3.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-xs text-rose-800 shadow-xs`}
          >
            {loadError}
          </div>
        )}

        {isLoadingShared ? (
          <div className="flex-1 flex items-center justify-center p-6">
            <p className="text-xs text-stone-500">Loading shared booklet...</p>
          </div>
        ) : readerView === 'pdf' ? (
          <div
            ref={pdfScrollRef}
            className="flex-1 min-h-0 overflow-y-auto subtle-scroll py-5 sm:py-7 px-3 sm:px-6"
          >
            <div className="w-full max-w-[460px] mx-auto flex flex-col gap-5">
              {pages.map((page, idx) => (
                <div
                  key={page.id}
                  ref={(el) => {
                    pdfPageRefs.current[idx] = el;
                  }}
                  data-pdf-index={idx}
                  className="w-full aspect-[4/5] rounded-xs overflow-hidden ring-1 ring-stone-300/70 shadow-[0_10px_28px_rgba(28,25,23,0.1)] bg-white"
                >
                  <BookPageView
                    page={page}
                    pageIndex={idx}
                    totalPages={pages.length}
                    bookTitle={bookletTitle}
                    hasCover={hasCover}
                    singlePage
                  />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex-1 min-h-0 overflow-hidden flex items-center justify-center p-3 sm:p-5">
            <div
              className={`w-full mx-auto flex items-center justify-center ${
                embedded ? 'max-w-[460px]' : 'max-w-[min(460px,calc((100dvh-116px)*0.8))]'
              }`}
            >
              <FlipBookReader
                key={`${bookSessionKey}-single`}
                ref={flipBookRef}
                pages={pages}
                bookTitle={bookletTitle}
                initialPage={currentPageIndex}
                isMuted={false}
                singlePage
                onPageChange={setCurrentPageIndex}
              />
            </div>
          </div>
        )}

        {!isLoadingShared && pages.length > 0 && (
          <div className="shrink-0 border-t border-stone-200/80 bg-white/95 px-3 sm:px-4 py-2 flex items-center justify-center gap-3 sm:gap-5">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleStepPrev}
                disabled={currentPageIndex <= 0}
                aria-label="Previous page"
                className="p-1.5 rounded-md text-stone-700 hover:text-stone-950 hover:bg-stone-100 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="tabular-nums text-xs font-medium text-stone-600 min-w-[46px] text-center whitespace-nowrap">
                {currentPageIndex + 1} / {pages.length}
              </span>
              <button
                type="button"
                onClick={handleStepNext}
                disabled={currentPageIndex >= pages.length - 1}
                aria-label="Next page"
                className="p-1.5 rounded-md text-stone-700 hover:text-stone-950 hover:bg-stone-100 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-0.5 p-0.5 bg-stone-100 rounded-lg border border-stone-200/70">
              <button
                type="button"
                onClick={() => setReaderView('single')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  readerView === 'single'
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                Single Page
              </button>
              <button
                type="button"
                onClick={() => setReaderView('pdf')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  readerView === 'pdf'
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                PDF Scroll
              </button>
            </div>
          </div>
        )}
      </main>
    );
  }

  return (
    <main
      className={`relative overflow-hidden bg-white flex items-center justify-center p-3 sm:p-6 ${
        embedded ? 'w-full h-full min-h-[420px]' : 'h-dvh w-full'
      } ${className}`.trim()}
    >
      {/* Unobtrusive top-right Edit & Share button (hidden on shared/embedded reader views) */}
      <button
        type="button"
        onClick={() => {
          setSelectedEditIndex(currentPageIndex);
          setIsDrawerOpen(true);
        }}
        className={`${overlayPosition} top-3 right-3 z-40 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 bg-white/95 text-stone-700 hover:text-stone-950 hover:border-stone-300 shadow-xs text-xs font-medium transition-colors cursor-pointer`}
      >
        <SlidersHorizontal className="w-3.5 h-3.5" />
        <span>Edit &amp; Share</span>
      </button>

      {loadError && (
        <div
          className={`${overlayPosition} top-3 left-1/2 -translate-x-1/2 z-40 px-3.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-xs text-rose-800 shadow-xs`}
        >
          {loadError}
        </div>
      )}

      {isLoadingShared ? (
        <p className="text-xs text-stone-500">Loading shared booklet...</p>
      ) : (
        <div className="w-full max-w-[1080px] mx-auto flex items-center justify-center">
          <FlipBookReader
            key={bookSessionKey}
            ref={flipBookRef}
            pages={pages}
            bookTitle={bookletTitle}
            initialPage={0}
            isMuted={false}
            isCoverEditable={isDrawerOpen}
            selectedTextBlockId={selectedTextBlockId}
            onSelectTextBlock={(pageId, blockId) => {
              const idx = pages.findIndex((p) => p.id === pageId);
              if (idx >= 0) {
                setSelectedEditIndex(idx);
              }
              setSelectedTextBlockId(blockId);
            }}
            onUpdatePage={(pageId, patch) => {
              setPages((prev) =>
                prev.map((p) => (p.id === pageId ? { ...p, ...patch } : p))
              );
            }}
            onPageChange={setCurrentPageIndex}
          />
        </div>
      )}

      <CustomizeShareDrawer
        isOpen={isDrawerOpen}
        pages={pages}
        bookletTitle={bookletTitle}
        selectedPageIndex={selectedEditIndex}
        selectedTextBlockId={selectedTextBlockId}
        sharedId={sharedId}
        sharedOwnerId={sharedOwnerId}
        authReady={authReady}
        user={user}
        userBooklets={userBooklets}
        isLoadingBooklets={isLoadingBooklets}
        bookletsError={bookletsError}
        authError={authError}
        onClose={() => setIsDrawerOpen(false)}
        onSelectPage={setSelectedEditIndex}
        onSelectTextBlock={setSelectedTextBlockId}
        onJumpToPageInBook={(idx) => flipBookRef.current?.flipToPage(idx)}
        onUpdatePages={setPages}
        onUpdateTitle={setBookletTitle}
        onResetSample={handleResetSample}
        onNewBooklet={handleNewBooklet}
        onOpenBooklet={handleOpenBooklet}
        onDeleteBooklet={handleDeleteBooklet}
        onBookletSaved={handleBookletSaved}
        onUserSignedIn={(signedInUser) => {
          setUser(signedInUser);
          setAuthReady(true);
          setAuthError(null);
        }}
      />
    </main>
  );
}

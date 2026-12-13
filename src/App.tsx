import { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { SlidersHorizontal } from 'lucide-react';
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
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [bookSessionKey, setBookSessionKey] = useState(0);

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
  const [userBooklets, setUserBooklets] = useState<SharedBookletRecord[]>([]);
  const [isLoadingBooklets, setIsLoadingBooklets] = useState(false);
  const [bookletsError, setBookletsError] = useState<string | null>(null);

  const flipBookRef = useRef<FlipBookHandle>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsubscribe;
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

  // Keyboard arrow navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || tag === 'video') return;
      if (e.key === 'ArrowRight') {
        flipBookRef.current?.flipNext();
      } else if (e.key === 'ArrowLeft') {
        flipBookRef.current?.flipPrev();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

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

  return (
    <main
      className={`relative overflow-hidden bg-white flex items-center justify-center p-3 sm:p-6 ${
        embedded ? 'w-full h-full min-h-[420px]' : 'h-dvh w-full'
      } ${className}`.trim()}
    >
      {/* Unobtrusive top-right Edit & Share button (hidden on shared/embedded reader views) */}
      {!isReaderOnly && (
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
      )}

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
            isCoverEditable={!isReaderOnly && isDrawerOpen}
            onUpdateCoverLogo={(pageId, patch) => {
              setPages((prev) =>
                prev.map((p) => (p.id === pageId ? { ...p, ...patch } : p))
              );
            }}
            onPageChange={setCurrentPageIndex}
          />
        </div>
      )}

      {!isReaderOnly && (
        <CustomizeShareDrawer
          isOpen={isDrawerOpen}
          pages={pages}
          bookletTitle={bookletTitle}
          selectedPageIndex={selectedEditIndex}
          sharedId={sharedId}
          sharedOwnerId={sharedOwnerId}
          authReady={authReady}
          user={user}
          userBooklets={userBooklets}
          isLoadingBooklets={isLoadingBooklets}
          bookletsError={bookletsError}
          onClose={() => setIsDrawerOpen(false)}
          onSelectPage={setSelectedEditIndex}
          onJumpToPageInBook={(idx) => flipBookRef.current?.flipToPage(idx)}
          onUpdatePages={setPages}
          onUpdateTitle={setBookletTitle}
          onResetSample={handleResetSample}
          onNewBooklet={handleNewBooklet}
          onOpenBooklet={handleOpenBooklet}
          onDeleteBooklet={handleDeleteBooklet}
          onBookletSaved={handleBookletSaved}
        />
      )}
    </main>
  );
}

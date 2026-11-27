// src/components/InfiniteScroll.jsx
// <InfiniteScroll hasMore={…} loading={…} onLoadMore={…}> …cards… </InfiniteScroll>
//
// An invisible SENTINEL <div> sits after the last card. An IntersectionObserver tells
// us when it comes within 300px of the viewport, and we ask for the next page.
// No scroll listeners, no maths with scrollTop: the browser does the watching.
//
// After a page loads, `loading` goes false and the effect creates a NEW observer. A
// new observer always reports the current state once, so if the sentinel is STILL
// visible (a tall screen, a short page) the next page is requested right away.
//
// The "Load more" button is the fallback: keyboard users, browsers without
// IntersectionObserver, and retrying after an error.
import { useEffect, useRef } from 'react';
import { Spinner } from './Spinner.jsx';

export function InfiniteScroll({ hasMore, loading, onLoadMore, endMessage = "You're all caught up", children }) {
  const sentinel = useRef(null);

  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasMore || loading || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) onLoadMore();
      },
      { rootMargin: '0px 0px 300px 0px' } // start loading a bit BEFORE the end is visible
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, loading, onLoadMore]);

  return (
    <>
      {children}
      <div ref={sentinel} className="sentinel" aria-hidden="true" />
      <div className="list-end">
        {loading && <Spinner label="Loading more…" />}
        {!loading && hasMore && (
          <button type="button" className="button button--ghost" onClick={onLoadMore}>
            Load more
          </button>
        )}
        {!hasMore && endMessage && <p className="muted">{endMessage}</p>}
      </div>
    </>
  );
}

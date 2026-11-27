// src/hooks/usePostFeed.js
// One cursor-paginated list of posts, ready for <InfiniteScroll>:
//   const { posts, totalCount, hasNextPage, loading, loadingMore, error, loadMore } =
//     usePostFeed({ filter, orderBy });
//
// First render: GetFeed(first: 10, filter, orderBy), from the cache if this exact
// filter + sort was loaded before (keyArgs), otherwise from the server.
// loadMore(): fetchMore({ variables: { after: endCursor } }) sends the SAME query with
// one extra variable. Apollo does NOT put the result on screen by itself: the
// relayStylePagination merge function appends its edges to the cached list, and
// this query re-renders with 20, 30… posts.
import { useCallback, useRef, useState } from 'react';
import { NetworkStatus } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import { GET_FEED } from '../graphql/queries.js';
import { PAGE_SIZE } from '../services/feedParams.js';

export function usePostFeed({ filter, orderBy, first = PAGE_SIZE }) {
  const { data, loading, error, fetchMore, networkStatus } = useQuery(GET_FEED, {
    variables: { first, filter, orderBy },
    // Re-render on networkStatus changes, so "loading more" (NetworkStatus.fetchMore = 3)
    // can show a spinner below the list while the posts already shown stay visible.
    notifyOnNetworkStatusChange: true,
  });
  const [moreError, setMoreError] = useState(null);

  const connection = data?.posts;
  const pageInfo = connection?.pageInfo;
  const loadingMore = networkStatus === NetworkStatus.fetchMore;

  // The sentinel can fire twice before React re-renders with loadingMore = true:
  // a ref blocks the second call synchronously, so a page is never requested twice.
  const inFlight = useRef(false);
  const loadMore = useCallback(async () => {
    if (inFlight.current || !pageInfo?.hasNextPage) return;
    inFlight.current = true;
    setMoreError(null);
    try {
      await fetchMore({ variables: { after: pageInfo.endCursor } });
    } catch (err) {
      setMoreError(err); // keep the posts already shown; the "Load more" button retries
    } finally {
      inFlight.current = false;
    }
  }, [fetchMore, pageInfo]);

  return {
    posts: connection?.edges.map((edge) => edge.node) ?? [],
    totalCount: connection?.totalCount ?? 0,
    hasNextPage: Boolean(pageInfo?.hasNextPage),
    loading: loading && !connection, // first page only; not while loading more
    loadingMore,
    error: error ?? moreError,
    loadMore,
  };
}

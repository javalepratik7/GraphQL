// src/pages/FeedPage.jsx   /   and e.g.   /?tag=graphql&sort=likes&search=cache
// Filters come from the URL (FeedFilters writes it); the list is one Relay connection
// per filter + sort, loaded 10 at a time as you scroll (usePostFeed + InfiniteScroll).
import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { usePostFeed } from '../hooks/usePostFeed.js';
import { feedVariablesFromParams } from '../services/feedParams.js';
import { FeedFilters } from '../components/FeedFilters.jsx';
import { InfiniteScroll } from '../components/InfiniteScroll.jsx';
import { PostCard } from '../components/PostCard.jsx';
import { Spinner } from '../components/Spinner.jsx';
import { ErrorMessage } from '../components/ErrorMessage.jsx';

const HEADINGS = {
  CREATED_ATDESC: 'Latest posts',
  CREATED_ATASC: 'Oldest posts',
  LIKESDESC: 'Most liked posts',
  TITLEASC: 'Posts A–Z',
};

export function FeedPage() {
  const [params] = useSearchParams();
  const paramString = params.toString();
  // Rebuilt only when the URL changes. (useQuery compares variables by value anyway;
  // this just keeps loadMore's identity stable between renders.)
  const { filter, orderBy } = useMemo(() => feedVariablesFromParams(new URLSearchParams(paramString)), [paramString]);
  const { posts, totalCount, hasNextPage, loading, loadingMore, error, loadMore } = usePostFeed({ filter, orderBy });

  const heading = filter.search
    ? `Posts matching “${filter.search}”`
    : filter.tag
      ? `Posts tagged #${filter.tag}`
      : (HEADINGS[orderBy.field + orderBy.direction] ?? 'Posts');

  return (
    <section>
      <div className="page-title">
        <h1>{heading}</h1>
        {!loading && posts.length > 0 && (
          <span className="muted">
            {posts.length} of {totalCount}
          </span>
        )}
      </div>
      <FeedFilters />
      {loading && <Spinner />}
      <ErrorMessage error={error} title="Couldn't load the feed" />
      {!loading && !error && posts.length === 0 && <p className="muted">No posts match these filters.</p>}
      {posts.length > 0 && (
        <InfiniteScroll hasMore={hasNextPage} loading={loadingMore} onLoadMore={loadMore}>
          <div className="post-list">
            {posts.map((post) => (
              <PostCard key={post.id} post={post} />
            ))}
          </div>
        </InfiniteScroll>
      )}
    </section>
  );
}

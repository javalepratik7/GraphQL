// src/pages/FeedPage.jsx   /   and   /?tag=graphql
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@apollo/client/react';
import { GET_FEED } from '../graphql/queries.js';
import { PostCard } from '../components/PostCard.jsx';
import { Spinner } from '../components/Spinner.jsx';
import { ErrorMessage } from '../components/ErrorMessage.jsx';

export function FeedPage() {
  const [params] = useSearchParams();
  const tag = params.get('tag') || null;

  // Default fetchPolicy is cache-first: coming BACK to the feed renders from the
  // cache with no request. (notes/step07.md compares the other policies.)
  const { data, loading, error } = useQuery(GET_FEED, { variables: { tag } });

  return (
    <section>
      <div className="page-title">
        <h1>{tag ? `Posts tagged #${tag}` : 'Latest posts'}</h1>
        {tag && (
          <Link to="/" className="button button--ghost">
            Clear filter
          </Link>
        )}
      </div>
      {loading && !data && <Spinner />}
      <ErrorMessage error={error} title="Couldn't load the feed" />
      {data?.posts.length === 0 && <p className="muted">No posts {tag ? `tagged #${tag}` : 'yet'}.</p>}
      <div className="post-list">
        {data?.posts.map((post) => (
          <PostCard key={post.id} post={post} />
        ))}
      </div>
    </section>
  );
}

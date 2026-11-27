// src/pages/UserPage.jsx   /users/:id   (e.g. /users/u2)
// The profile + their posts, 10 at a time. User.posts is a connection like the feed;
// relayStylePagination() on User.posts (services/apolloClient.js) appends each page.
import { useCallback, useRef } from 'react';
import { Link, useParams } from 'react-router-dom';
import { NetworkStatus } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import { GET_USER } from '../graphql/queries.js';
import { Avatar } from '../components/Avatar.jsx';
import { RoleBadge } from '../components/RoleBadge.jsx';
import { PostCard } from '../components/PostCard.jsx';
import { InfiniteScroll } from '../components/InfiniteScroll.jsx';
import { Spinner } from '../components/Spinner.jsx';
import { ErrorMessage } from '../components/ErrorMessage.jsx';
import { useAuth } from '../hooks/useAuth.js';
import { formatDate } from '../services/format.js';
import { PAGE_SIZE } from '../services/feedParams.js';

export function UserPage() {
  const { id } = useParams();
  const { user: me } = useAuth();
  const { data, loading, error, fetchMore, networkStatus } = useQuery(GET_USER, {
    variables: { id, first: PAGE_SIZE },
    notifyOnNetworkStatusChange: true,
  });
  const user = data?.user;
  const pageInfo = user?.posts.pageInfo;

  // Same pattern as hooks/usePostFeed.js, for User.posts.
  const inFlight = useRef(false);
  const loadMore = useCallback(async () => {
    if (inFlight.current || !pageInfo?.hasNextPage) return;
    inFlight.current = true;
    try {
      await fetchMore({ variables: { after: pageInfo.endCursor } });
    } finally {
      inFlight.current = false;
    }
  }, [fetchMore, pageInfo]);

  if (loading && !user) return <Spinner />;
  if (error) return <ErrorMessage error={error} title="Couldn't load this profile" />;
  if (!user) {
    return (
      <div className="card">
        <h1>User not found</h1>
        <Link to="/">Back to the feed</Link>
      </div>
    );
  }

  const isMe = me?.id === user.id;
  const posts = user.posts.edges.map((edge) => edge.node);

  return (
    <section>
      <div className="card profile">
        <Avatar user={user} size={72} />
        <div>
          <h1>
            {user.name} <RoleBadge role={user.role} />
          </h1>
          {user.bio && <p>{user.bio}</p>}
          <p className="muted">
            Member since {formatDate(user.createdAt)}
            {/* email is null unless it's you (or you're an admin): field-level rule */}
            {user.email && <> · {user.email}</>}
          </p>
        </div>
      </div>
      {/* totalCount counts drafts too when you may see them (your own profile, admins) */}
      <h2>
        {isMe ? 'Your posts' : 'Posts'} ({user.posts.totalCount})
      </h2>
      {posts.length === 0 && <p className="muted">No posts yet.</p>}
      {posts.length > 0 && (
        <InfiniteScroll
          hasMore={pageInfo.hasNextPage}
          loading={networkStatus === NetworkStatus.fetchMore}
          onLoadMore={loadMore}
          endMessage={posts.length > PAGE_SIZE ? "That's everything." : null}
        >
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

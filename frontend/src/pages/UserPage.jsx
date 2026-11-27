// src/pages/UserPage.jsx   /users/:id   (e.g. /users/u2)
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@apollo/client/react';
import { GET_USER } from '../graphql/queries.js';
import { Avatar } from '../components/Avatar.jsx';
import { RoleBadge } from '../components/RoleBadge.jsx';
import { PostCard } from '../components/PostCard.jsx';
import { Spinner } from '../components/Spinner.jsx';
import { ErrorMessage } from '../components/ErrorMessage.jsx';
import { useAuth } from '../hooks/useAuth.js';
import { formatDate } from '../services/format.js';

export function UserPage() {
  const { id } = useParams();
  const { user: me } = useAuth();
  const { data, loading, error } = useQuery(GET_USER, { variables: { id } });
  const user = data?.user;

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
  const drafts = user.posts.filter((p) => p.status === 'DRAFT').length;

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
      <h2>
        {isMe ? 'Your posts' : 'Posts'} ({user.posts.length}
        {drafts > 0 && `, ${drafts} draft${drafts > 1 ? 's' : ''}`})
      </h2>
      {user.posts.length === 0 && <p className="muted">No posts yet.</p>}
      <div className="post-list">
        {user.posts.map((post) => (
          <PostCard key={post.id} post={post} />
        ))}
      </div>
    </section>
  );
}

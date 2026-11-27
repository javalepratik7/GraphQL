// src/components/PostCard.jsx
// Renders exactly the fields of the PostCard fragment (src/graphql/fragments.js).
// "Fragment colocation": the fragment is this component's data contract. Any query
// that renders <PostCard> spreads ...PostCard, so it always gets these fields.
import { Link } from 'react-router-dom';
import { Avatar } from './Avatar.jsx';
import { TagList } from './TagList.jsx';
import { formatDate } from '../services/format.js';

export function PostCard({ post }) {
  return (
    <article className="card post-card">
      <header className="post-card__meta">
        <Link to={`/users/${post.author.id}`} className="author">
          <Avatar user={post.author} size={28} />
          {post.author.name}
        </Link>
        <time dateTime={post.createdAt}>{formatDate(post.createdAt)}</time>
        {post.status === 'DRAFT' && <span className="badge badge--draft">DRAFT</span>}
      </header>
      <h2 className="post-card__title">
        <Link to={`/posts/${post.id}`}>{post.title}</Link>
      </h2>
      <p className="post-card__excerpt">{post.excerpt}</p>
      <footer className="post-card__footer">
        <TagList tags={post.tags} />
        <span className="counts">
          <span title={post.likedByMe ? 'You liked this' : 'Likes'} className={post.likedByMe ? 'liked' : ''}>
            {post.likedByMe ? '♥' : '♡'} {post.likeCount}
          </span>
          <span title="Comments">💬 {post.commentCount}</span>
        </span>
      </footer>
    </article>
  );
}

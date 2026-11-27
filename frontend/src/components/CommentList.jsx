// src/components/CommentList.jsx
// Renders the CommentFields fragment.
import { Link } from 'react-router-dom';
import { Avatar } from './Avatar.jsx';
import { formatDate } from '../services/format.js';

export function CommentList({ comments }) {
  if (comments.length === 0) return <p className="muted">No comments yet.</p>;
  return (
    <ol className="comments">
      {comments.map((comment) => (
        <li key={comment.id} className="comment">
          <Avatar user={comment.author} size={28} />
          <div>
            <p className="comment__meta">
              <Link to={`/users/${comment.author.id}`}>{comment.author.name}</Link>
              <time dateTime={comment.createdAt}>{formatDate(comment.createdAt)}</time>
            </p>
            <p className="comment__body">{comment.body}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

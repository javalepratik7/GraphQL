// src/components/CommentList.jsx
// Renders the CommentFields fragment. A comment whose id starts with "temp-" is the
// optimistic one, not confirmed by the server yet: shown greyed, no delete button.
import { Link } from 'react-router-dom';
import { Avatar } from './Avatar.jsx';
import { formatDate } from '../services/format.js';
import { useAuth } from '../hooks/useAuth.js';
import { useCommentMutations } from '../hooks/useCommentMutations.js';
import { canDeleteComment } from '../services/permissions.js';

export function CommentList({ comments, post }) {
  const { user } = useAuth();
  const { deleteComment } = useCommentMutations(post.id);

  if (comments.length === 0) return <p className="muted">No comments yet.</p>;

  return (
    <ol className="comments">
      {comments.map((comment) => {
        const pending = comment.id.startsWith('temp-');
        return (
          <li key={comment.id} className={`comment${pending ? ' comment--pending' : ''}`} data-id={comment.id}>
            <Avatar user={comment.author} size={28} />
            <div className="comment__main">
              <p className="comment__meta">
                <Link to={`/users/${comment.author.id}`}>{comment.author.name}</Link>
                <time dateTime={comment.createdAt}>{pending ? 'sending…' : formatDate(comment.createdAt)}</time>
                {!pending && canDeleteComment(user, comment, post) && (
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => deleteComment(comment.id).catch(() => {})}
                  >
                    Delete
                  </button>
                )}
              </p>
              <p className="comment__body">{comment.body}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

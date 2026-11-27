// src/components/LikeButton.jsx
// Optimistic toggle: the heart and count change on click (0 ms); if the request fails
// (try the dev "Simulate failure" switch) Apollo drops the optimistic layer and they
// jump back. Logged out: just shows the count.
import { useAuth } from '../hooks/useAuth.js';
import { useToggleLike } from '../hooks/usePostMutations.js';

export function LikeButton({ post }) {
  const { user } = useAuth();
  const toggleLike = useToggleLike();

  if (!user) {
    return (
      <span className="like" title="Log in to like posts">
        ♡ {post.likeCount}
      </span>
    );
  }

  const onClick = () => {
    // The rejection is expected on failure: the ErrorLink already showed a toast and
    // the cache already rolled back, so there is nothing left to do here.
    toggleLike(post).catch(() => {});
  };

  return (
    <button
      type="button"
      className={`like like--button${post.likedByMe ? ' liked' : ''}`}
      aria-pressed={post.likedByMe}
      title={post.likedByMe ? 'Unlike' : 'Like'}
      onClick={onClick}
    >
      {post.likedByMe ? '♥' : '♡'} {post.likeCount}
    </button>
  );
}

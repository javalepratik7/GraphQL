// src/pages/PostPage.jsx   /posts/:id   (id is the public id, e.g. /posts/p12)
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useState } from 'react';
import { useQuery } from '@apollo/client/react';
import { GET_POST } from '../graphql/queries.js';
import { Avatar } from '../components/Avatar.jsx';
import { TagList } from '../components/TagList.jsx';
import { CommentList } from '../components/CommentList.jsx';
import { CommentForm } from '../components/CommentForm.jsx';
import { LikeButton } from '../components/LikeButton.jsx';
import { Spinner } from '../components/Spinner.jsx';
import { ErrorMessage } from '../components/ErrorMessage.jsx';
import { formatDate } from '../services/format.js';
import { canEditPost } from '../services/permissions.js';
import { useAuth } from '../hooks/useAuth.js';
import { usePostMutations } from '../hooks/usePostMutations.js';
import { useToast } from '../hooks/useToast.js';

export function PostPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { publishPost, deletePost } = usePostMutations();
  const toast = useToast();
  const [actionError, setActionError] = useState(null);
  const [deleting, setDeleting] = useState(false);
  // returnPartialData + the Query.post cache redirect (apolloClient.js): if we came
  // from the feed, Post:{id} is already cached with title/author/tags, so the page
  // renders those at once while body + comments are fetched.
  // skip while deleting: see onDelete.
  const { data, loading, error } = useQuery(GET_POST, { variables: { id }, returnPartialData: true, skip: deleting });
  const post = data?.post;

  if (deleting) return <Spinner label="Deleting…" />;

  if (error) return <ErrorMessage error={error} title="Couldn't load this post" />;
  if (!post) {
    if (loading) return <Spinner />;
    // null = no such post, or a draft you may not see (the server doesn't say which)
    return (
      <div className="card">
        <h1>Post not found</h1>
        <p>
          It may have been deleted, or it's a draft. <Link to="/">Back to the feed</Link>
        </p>
      </div>
    );
  }

  // Buttons only for the owner or an admin. UX only: the server checks again.
  const mayEdit = canEditPost(user, post);

  const onPublish = () => publishPost(post.id).catch(setActionError);
  const onDelete = async () => {
    if (!window.confirm(`Delete "${post.title}"? Its comments and likes are deleted too.`)) return;
    const { id: postId, title } = post;
    // Stop watching this post BEFORE it is evicted. Otherwise this page's GetPost sees
    // its data vanish from the cache and refetches it: a wasted request for a post
    // that no longer exists (measured in step 8). navigate() alone was too late:
    // React Router applies it as a low-priority transition, and the local API
    // answered first. A state update in a click handler is applied synchronously.
    setDeleting(true);
    navigate('/', { replace: true });
    try {
      await deletePost(postId);
      toast.show(`Deleted "${title}"`);
    } catch (err) {
      toast.show(`Couldn't delete "${title}": ${err.message}`, 'error');
    }
  };

  return (
    <article className="card post">
      {post.status === 'DRAFT' && <span className="badge badge--draft">DRAFT: only you can see this</span>}
      <h1>{post.title}</h1>
      {post.author && (
        <p className="post__meta">
          <Link to={`/users/${post.author.id}`} className="author">
            <Avatar user={post.author} size={32} />
            {post.author.name}
          </Link>
          <time dateTime={post.createdAt}>{formatDate(post.createdAt)}</time>
          <LikeButton post={post} />
          <span>💬 {post.commentCount}</span>
        </p>
      )}
      {mayEdit && (
        <div className="post__actions">
          <Link className="button button--ghost" to={`/posts/${post.id}/edit`}>
            Edit
          </Link>
          {post.status === 'DRAFT' && (
            <button type="button" className="button" onClick={onPublish}>
              Publish
            </button>
          )}
          <button type="button" className="button button--danger" onClick={onDelete}>
            Delete
          </button>
        </div>
      )}
      <ErrorMessage error={actionError} title="That didn't work" />
      <TagList tags={post.tags} />
      {post.body ? (
        post.body.split(/\n{2,}/).map((paragraph, i) => <p key={i}>{paragraph}</p>)
      ) : (
        <p className="muted">{post.excerpt}</p>
      )}
      <section className="post__comments">
        <h2>Comments</h2>
        {post.comments ? <CommentList comments={post.comments} post={post} /> : <Spinner label="Loading comments…" />}
        {user ? (
          <CommentForm postId={post.id} />
        ) : (
          <p className="muted">
            <Link to="/login" state={{ from: { pathname: `/posts/${post.id}` } }}>
              Log in
            </Link>{' '}
            to comment.
          </p>
        )}
      </section>
    </article>
  );
}

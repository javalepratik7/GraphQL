// src/pages/PostPage.jsx   /posts/:id   (id is the public id, e.g. /posts/p12)
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@apollo/client/react';
import { GET_POST } from '../graphql/queries.js';
import { Avatar } from '../components/Avatar.jsx';
import { TagList } from '../components/TagList.jsx';
import { CommentList } from '../components/CommentList.jsx';
import { Spinner } from '../components/Spinner.jsx';
import { ErrorMessage } from '../components/ErrorMessage.jsx';
import { formatDate } from '../services/format.js';

export function PostPage() {
  const { id } = useParams();
  // returnPartialData + the Query.post cache redirect (apolloClient.js): if we came
  // from the feed, Post:{id} is already cached with title/author/tags, so the page
  // renders those at once while body + comments are fetched.
  const { data, loading, error } = useQuery(GET_POST, { variables: { id }, returnPartialData: true });
  const post = data?.post;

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
          <span>
            {post.likedByMe ? '♥' : '♡'} {post.likeCount} · 💬 {post.commentCount}
          </span>
        </p>
      )}
      <TagList tags={post.tags} />
      {post.body ? (
        post.body.split(/\n{2,}/).map((paragraph, i) => <p key={i}>{paragraph}</p>)
      ) : (
        <p className="muted">{post.excerpt}</p>
      )}
      <section className="post__comments">
        <h2>Comments</h2>
        {post.comments ? <CommentList comments={post.comments} /> : <Spinner label="Loading comments…" />}
      </section>
    </article>
  );
}

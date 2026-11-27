// src/pages/EditPostPage.jsx   /posts/:id/edit
// Cache technique: AUTOMATIC normalized update. UPDATE_POST returns the post's id +
// changed fields; Apollo merges them into Post:{id}, so the feed card, this post's
// page and the author's profile all show the new title with no refetch.
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@apollo/client/react';
import { GET_POST } from '../graphql/queries.js';
import { PostForm } from '../components/PostForm.jsx';
import { Spinner } from '../components/Spinner.jsx';
import { ErrorMessage } from '../components/ErrorMessage.jsx';
import { useAuth } from '../hooks/useAuth.js';
import { usePostMutations } from '../hooks/usePostMutations.js';
import { canEditPost } from '../services/permissions.js';

export function EditPostPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { updatePost } = usePostMutations();
  const { data, loading, error } = useQuery(GET_POST, { variables: { id } });
  const post = data?.post;

  if (loading && !post) return <Spinner />;
  if (error) return <ErrorMessage error={error} title="Couldn't load this post" />;
  if (!post) return <p className="card">Post not found. <Link to="/">Back to the feed</Link></p>;
  if (!canEditPost(user, post)) {
    return <p className="card">Only the author or an admin can edit this post.</p>;
  }

  const onSubmit = async ({ title, body, tags }) => {
    // Status is changed with the Publish button; send only what this form edits.
    await updatePost(post.id, { title, body, tags });
    navigate(`/posts/${post.id}`);
  };

  return (
    <section>
      <h1 className="page-title">Edit post</h1>
      <PostForm initial={post} submitLabel="Save changes" onSubmit={onSubmit} showStatus={false} />
    </section>
  );
}

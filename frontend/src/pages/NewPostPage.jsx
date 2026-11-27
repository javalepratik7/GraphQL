// src/pages/NewPostPage.jsx   /posts/new  (behind <ProtectedRoute roles={['AUTHOR','ADMIN']}>)
// Cache technique: refetchQueries (see usePostMutations.js), the simplest one.
import { useNavigate } from 'react-router-dom';
import { PostForm } from '../components/PostForm.jsx';
import { usePostMutations } from '../hooks/usePostMutations.js';

export function NewPostPage() {
  const navigate = useNavigate();
  const { createPost } = usePostMutations();

  const onSubmit = async (input) => {
    const post = await createPost(input); // throws → PostForm shows fieldErrors
    navigate(`/posts/${post.id}`);
  };

  return (
    <section>
      <h1 className="page-title">New post</h1>
      <PostForm submitLabel="Create post" onSubmit={onSubmit} />
    </section>
  );
}

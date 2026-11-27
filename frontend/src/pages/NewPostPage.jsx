// src/pages/NewPostPage.jsx   /posts/new  (behind <ProtectedRoute roles={['AUTHOR','ADMIN']}>)
// Placeholder: the form with useMutation(CREATE_POST) and cache updates is step 8.
import { useAuth } from '../hooks/useAuth.js';

export function NewPostPage() {
  const { user } = useAuth();
  return (
    <div className="card">
      <h1>New post</h1>
      <p>
        Hi {user.name}, the editor arrives in step 8 (mutations from the UI). You can only see this page because
        you're logged in as an {user.role}.
      </p>
    </div>
  );
}

// src/App.jsx: the routes. Route params are PUBLIC ids: /posts/p12, /users/u2.
import { Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout.jsx';
import { ProtectedRoute } from './components/ProtectedRoute.jsx';
import { FeedPage } from './pages/FeedPage.jsx';
import { PostPage } from './pages/PostPage.jsx';
import { UserPage } from './pages/UserPage.jsx';
import { SearchPage } from './pages/SearchPage.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { SignupPage } from './pages/SignupPage.jsx';
import { NewPostPage } from './pages/NewPostPage.jsx';
import { EditPostPage } from './pages/EditPostPage.jsx';
import { NotFoundPage } from './pages/NotFoundPage.jsx';
import { AdminUsersPage } from './pages/AdminUsersPage.jsx';

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<FeedPage />} />
        {/* /posts/new must come before /posts/:id, or "new" would be read as an id.
            (React Router ranks static segments above params anyway; explicit is clearer.) */}
        <Route
          path="posts/new"
          element={
            <ProtectedRoute roles={['AUTHOR', 'ADMIN']}>
              <NewPostPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="posts/:id/edit"
          element={
            <ProtectedRoute roles={['AUTHOR', 'ADMIN']}>
              <EditPostPage />
            </ProtectedRoute>
          }
        />
        <Route path="posts/:id" element={<PostPage />} />
        <Route path="users/:id" element={<UserPage />} />
        <Route path="search" element={<SearchPage />} />
        <Route
          path="admin/users"
          element={
            <ProtectedRoute roles={['ADMIN']}>
              <AdminUsersPage />
            </ProtectedRoute>
          }
        />
        <Route path="login" element={<LoginPage />} />
        <Route path="signup" element={<SignupPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

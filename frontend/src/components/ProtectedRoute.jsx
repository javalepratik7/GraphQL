// src/components/ProtectedRoute.jsx
// <ProtectedRoute roles={['AUTHOR','ADMIN']}><NewPostPage /></ProtectedRoute>
//   still checking a stored token → spinner (don't bounce a logged-in user to /login)
//   logged out                    → /login, remembering where to come back to
//   wrong role                    → explain instead of rendering the page
// This is only UX. The real protection is on the server (@auth + services): anyone
// can bypass a React redirect, nobody can bypass the API's checks.
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.js';
import { Spinner } from './Spinner.jsx';

export function ProtectedRoute({ children, roles }) {
  const { user, initializing } = useAuth();
  const location = useLocation();

  if (initializing) return <Spinner label="Checking your session…" />;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  if (roles && !roles.includes(user.role)) {
    return (
      <div className="card">
        <h1>Not for your role</h1>
        <p>
          This page needs one of: {roles.join(', ')}. You are {user.role}.
        </p>
      </div>
    );
  }
  return children;
}

// src/pages/LoginPage.jsx   /login
// After success, go back to the page that sent us here (ProtectedRoute stored it
// in location.state.from), or to the feed.
import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.js';
import { ErrorMessage } from '../components/ErrorMessage.jsx';

export function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from?.pathname ?? '/';
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  if (user && !busy) return <Navigate to={from} replace />;

  const onSubmit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(form.email, form.password);
      navigate(from, { replace: true });
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };

  const update = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  return (
    <form className="card form" onSubmit={onSubmit}>
      <h1>Log in</h1>
      {from !== '/' && <p className="muted">Log in to continue to {from}.</p>}
      <label>
        Email
        <input type="email" autoComplete="email" required value={form.email} onChange={update('email')} />
      </label>
      <label>
        Password
        <input type="password" autoComplete="current-password" required value={form.password} onChange={update('password')} />
      </label>
      <ErrorMessage error={error} title="Couldn't log you in" />
      <button className="button" type="submit" disabled={busy}>
        {busy ? 'Logging in…' : 'Log in'}
      </button>
      <p className="muted">
        No account? <Link to="/signup" state={location.state}>Sign up</Link>
      </p>
      <details className="muted">
        <summary>Dev accounts (seed data)</summary>
        rohan@inkwell.dev (AUTHOR), kavya@inkwell.dev (AUTHOR), meera@inkwell.dev (READER), asha@inkwell.dev
        (ADMIN), all with password <code>password123</code>
      </details>
    </form>
  );
}

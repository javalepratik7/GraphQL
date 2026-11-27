// src/pages/SignupPage.jsx   /signup
// Server-side rules (step 6): name 2–80, valid email, password 8–72 bytes.
// BAD_USER_INPUT comes with extensions.fieldErrors, shown next to each field.
import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.js';
import { ErrorMessage } from '../components/ErrorMessage.jsx';
import { describeError } from '../services/describeError.js';

export function SignupPage() {
  const { user, signup } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from?.pathname ?? '/';
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  if (user && !busy) return <Navigate to={from} replace />;

  // BAD_USER_INPUT carries { name: [...], email: [...], password: [...] } (step 4's validate()).
  const fieldErrors = error ? describeError(error).fieldErrors : {};

  const onSubmit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signup(form);
      navigate(from, { replace: true });
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };

  const field = (name, label, type, autoComplete) => (
    <label>
      {label}
      <input
        type={type}
        autoComplete={autoComplete}
        required
        value={form[name]}
        onChange={(e) => setForm({ ...form, [name]: e.target.value })}
        aria-invalid={Boolean(fieldErrors[name])}
      />
      {fieldErrors[name] && <span className="field-error">{fieldErrors[name].join(' ')}</span>}
    </label>
  );

  return (
    <form className="card form" onSubmit={onSubmit}>
      <h1>Create an account</h1>
      <p className="muted">New accounts can write posts right away (role AUTHOR).</p>
      {field('name', 'Name', 'text', 'name')}
      {field('email', 'Email', 'email', 'email')}
      {field('password', 'Password (8+ characters)', 'password', 'new-password')}
      <ErrorMessage error={error} title="Couldn't create the account" />
      <button className="button" type="submit" disabled={busy}>
        {busy ? 'Creating…' : 'Sign up'}
      </button>
      <p className="muted">
        Already registered? <Link to="/login" state={location.state}>Log in</Link>
      </p>
    </form>
  );
}

// src/components/Layout.jsx
// Header (logo, search, who's logged in) + the current page (<Outlet />).
import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.js';
import { RoleBadge } from './RoleBadge.jsx';
import { DevPanel } from './DevPanel.jsx';
import { canWritePosts } from '../services/permissions.js';

export function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [term, setTerm] = useState(params.get('q') ?? '');

  const onSearch = (event) => {
    event.preventDefault();
    const q = term.trim();
    if (q) navigate(`/search?q=${encodeURIComponent(q)}`);
  };

  const onLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <>
      <header className="site-header">
        <div className="site-header__inner">
          <Link to="/" className="logo">
            Inkwell
          </Link>
          <form className="search" role="search" onSubmit={onSearch}>
            <input
              type="search"
              placeholder="Search posts, people, comments…"
              aria-label="Search"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
            />
          </form>
          <nav className="nav">
            {user ? (
              <>
                {canWritePosts(user) && <NavLink to="/posts/new">New post</NavLink>}
                {user.role === 'ADMIN' && <NavLink to="/admin/users">Users</NavLink>}
                <Link to={`/users/${user.id}`} className="nav__user">
                  {user.name} <RoleBadge role={user.role} />
                </Link>
                <button type="button" className="button button--ghost" onClick={onLogout}>
                  Log out
                </button>
              </>
            ) : (
              <>
                <NavLink to="/login">Log in</NavLink>
                <NavLink to="/signup" className="button">
                  Sign up
                </NavLink>
              </>
            )}
          </nav>
        </div>
      </header>
      <main className="page">
        <Outlet />
      </main>
      <DevPanel />
    </>
  );
}

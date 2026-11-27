// src/pages/AdminUsersPage.jsx   /admin/users?page=2&size=3   (ADMIN only)
// OFFSET pagination, to compare with the feed's cursors:
//   + numbered pages, "jump to page 7", "page 2 of 4": you know total and page size
//   - each page is LIMIT size OFFSET (page - 1) * size: if a user signs up while you're
//     on page 1, page 2 starts with someone you've already seen (npm run demo:offset)
//   - OFFSET 100000 still makes MySQL read and skip 100 000 rows
// Fine for a small admin table; the feed uses cursors.
//
// Page and size live in the URL (Back goes to the previous page). Each (page, size) is
// its own cache entry, so revisiting a page is instant.
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@apollo/client/react';
import { ADMIN_USERS } from '../graphql/queries.js';
import { Avatar } from '../components/Avatar.jsx';
import { RoleBadge } from '../components/RoleBadge.jsx';
import { Spinner } from '../components/Spinner.jsx';
import { ErrorMessage } from '../components/ErrorMessage.jsx';
import { formatDate } from '../services/format.js';

// Small sizes on purpose: the seed has only 4 users, and one page shows nothing.
const SIZES = [2, 3, 10, 20];
const DEFAULT_SIZE = 3;

const positiveInt = (value, fallback) => {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : fallback;
};

export function AdminUsersPage() {
  const [params, setParams] = useSearchParams();
  const page = positiveInt(params.get('page'), 1);
  const pageSize = SIZES.includes(positiveInt(params.get('size'), 0)) ? Number(params.get('size')) : DEFAULT_SIZE;

  const { data, previousData, loading, error } = useQuery(ADMIN_USERS, { variables: { page, pageSize } });
  // While page 3 loads, keep showing page 2 (dimmed) instead of an empty table.
  const result = (data ?? previousData)?.adminUsers;
  const totalPages = result ? Math.max(1, Math.ceil(result.total / result.pageSize)) : 1;

  const href = (p, size = pageSize) => `?page=${p}${size === DEFAULT_SIZE ? '' : `&size=${size}`}`;
  const first = result ? (result.page - 1) * result.pageSize + 1 : 0;
  const last = result ? first + result.items.length - 1 : 0;

  return (
    <section>
      <div className="page-title">
        <h1>Users</h1>
        <label className="muted">
          Per page{' '}
          <select value={pageSize} onChange={(e) => setParams({ page: '1', size: e.target.value })}>
            {SIZES.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="muted">
        Offset pagination: <code>adminUsers(page: {page}, pageSize: {pageSize})</code> →{' '}
        <code>
          LIMIT {pageSize} OFFSET {(page - 1) * pageSize}
        </code>
      </p>

      {loading && !result && <Spinner />}
      <ErrorMessage error={error} title="Couldn't load users" />

      {result && (
        <>
          <div className={`card table-wrap${loading ? ' is-stale' : ''}`}>
            <table className="admin-table">
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">User</th>
                  <th scope="col">Email</th>
                  <th scope="col">Role</th>
                  <th scope="col">Joined</th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((user, i) => (
                  <tr key={user.id}>
                    <td className="muted">{first + i}</td>
                    <td>
                      <Link to={`/users/${user.id}`} className="author">
                        <Avatar user={user} size={24} />
                        {user.name}
                      </Link>
                    </td>
                    <td>{user.email}</td>
                    <td>
                      <RoleBadge role={user.role} />
                    </td>
                    <td>{formatDate(user.createdAt)}</td>
                  </tr>
                ))}
                {result.items.length === 0 && (
                  <tr>
                    <td colSpan={5} className="muted">
                      No users on page {page}. <Link to={href(1)}>Go to page 1</Link>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <nav className="pagination" aria-label="Pages">
            <span className="muted">
              {result.items.length > 0 ? `${first}–${last} of ${result.total}` : `${result.total} users`}
            </span>
            {page > 1 ? <Link to={href(page - 1)}>‹ Prev</Link> : <span className="muted">‹ Prev</span>}
            {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) =>
              p === page ? (
                <span key={p} className="pagination__current" aria-current="page">
                  {p}
                </span>
              ) : (
                <Link key={p} to={href(p)}>
                  {p}
                </Link>
              )
            )}
            {page < totalPages ? <Link to={href(page + 1)}>Next ›</Link> : <span className="muted">Next ›</span>}
          </nav>
        </>
      )}
    </section>
  );
}

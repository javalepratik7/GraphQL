// src/pages/NotFoundPage.jsx   any unknown URL
import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <div className="card">
      <h1>Page not found</h1>
      <p>
        <Link to="/">Back to the feed</Link>
      </p>
    </div>
  );
}

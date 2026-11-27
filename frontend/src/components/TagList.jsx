// src/components/TagList.jsx
// Each tag links to the feed filtered by it: /?tag=graphql
import { Link } from 'react-router-dom';

export function TagList({ tags }) {
  if (!tags?.length) return null;
  return (
    <ul className="tags">
      {tags.map((tag) => (
        <li key={tag}>
          <Link className="tag" to={`/?tag=${encodeURIComponent(tag)}`}>
            #{tag}
          </Link>
        </li>
      ))}
    </ul>
  );
}

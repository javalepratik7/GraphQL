// src/components/FeedFilters.jsx
// Search box + tag select + sort select. The URL is the single source of truth:
//   /?search=hooks&tag=react&sort=likes
// Each control WRITES the URL; FeedPage READS it (services/feedParams.js). So refresh,
// shared links and Back/Forward all just work, with no extra state to keep in sync.
//
// The search box is the one exception: it keeps what you type in local state and
// writes it to the URL 300 ms after you stop typing (debounce), so "graphql" is one
// request, not seven ("g", "gr", "gra"…).
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@apollo/client/react';
import { GET_TAGS } from '../graphql/queries.js';
import { DEFAULT_SORT, MIN_SEARCH, SORTS } from '../services/feedParams.js';

const DEBOUNCE_MS = 300;

export function FeedFilters() {
  const [params, setParams] = useSearchParams();
  const { data: tagData } = useQuery(GET_TAGS);
  const urlSearch = params.get('search') ?? '';
  const tag = params.get('tag') ?? '';
  const sort = SORTS[params.get('sort')] ? params.get('sort') : DEFAULT_SORT;

  /** Change some URL params, keep the others. '' / null / the default removes a param. */
  const update = useCallback(
    (changes, { replace = false } = {}) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [key, value] of Object.entries(changes)) {
            if (value) next.set(key, value);
            else next.delete(key);
          }
          return next;
        },
        { replace }
      ),
    [setParams]
  );

  // What's in the box. Starts from the URL; follows the URL when IT changes from
  // outside (Back button, a #tag link, "Clear"), but not when the change is our own
  // debounced write (we'd overwrite letters typed in the meantime).
  const [text, setText] = useState(urlSearch);
  const [seenUrlSearch, setSeenUrlSearch] = useState(urlSearch);
  const [written, setWritten] = useState(urlSearch);
  if (urlSearch !== seenUrlSearch) {
    // "Adjusting state when a prop changes" (react.dev): set during render, no effect.
    setSeenUrlSearch(urlSearch);
    if (urlSearch !== written) setText(urlSearch);
  }

  useEffect(() => {
    const value = text.trim();
    if (value === urlSearch) return undefined;
    const timer = setTimeout(() => {
      setWritten(value);
      // Starting a search PUSHES a history entry (Back returns to the unfiltered
      // feed); refining it REPLACES that entry (Back doesn't replay every word).
      update({ search: value }, { replace: urlSearch !== '' });
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer); // typed again within 300 ms: restart the wait
  }, [text, urlSearch, update]);

  const tooShort = text.trim().length > 0 && text.trim().length < MIN_SEARCH;
  const filtered = urlSearch || tag || sort !== DEFAULT_SORT;

  return (
    <form className="feed-filters" role="search" onSubmit={(e) => e.preventDefault()}>
      <label className="feed-filters__search">
        <span className="visually-hidden">Search the feed</span>
        <input
          type="search"
          placeholder="Search titles and text…"
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-describedby={tooShort ? 'feed-search-hint' : undefined}
        />
      </label>
      <label>
        <span className="visually-hidden">Tag</span>
        <select value={tag} onChange={(e) => update({ tag: e.target.value })}>
          <option value="">All tags</option>
          {/* A tag from the URL may not be in the list (yet): keep it selectable. */}
          {tag && !tagData?.tags.includes(tag) && <option value={tag}>#{tag}</option>}
          {tagData?.tags.map((t) => (
            <option key={t} value={t}>
              #{t}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span className="visually-hidden">Sort by</span>
        <select value={sort} onChange={(e) => update({ sort: e.target.value === DEFAULT_SORT ? '' : e.target.value })}>
          {Object.entries(SORTS).map(([key, { label }]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {filtered && (
        <button
          type="button"
          className="button button--ghost"
          onClick={() => {
            setText('');
            update({ search: '', tag: '', sort: '' });
          }}
        >
          Clear
        </button>
      )}
      {tooShort && (
        <p id="feed-search-hint" className="muted feed-filters__hint">
          Type at least {MIN_SEARCH} letters to search.
        </p>
      )}
    </form>
  );
}

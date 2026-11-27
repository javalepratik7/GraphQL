// src/services/feedParams.js
// The feed's filters live in the URL:   /?tag=react&sort=likes&search=hooks
// so they survive a refresh, can be shared as a link, and Back undoes a change.
// This file is the ONE translation between that URL and the GraphQL variables.
//
// Why it matters for the cache: Apollo keys each cached list by its filter and orderBy
// values (keyArgs, services/apolloClient.js). { tag: null } and {} are DIFFERENT keys,
// so variables must always be built the same way: empty values are left out and
// orderBy is always sent in full.

export const PAGE_SIZE = 10;

/** Sort options for the select. `orderBy` is what the server receives. */
export const SORTS = {
  new: { label: 'Newest', orderBy: { field: 'CREATED_AT', direction: 'DESC' } },
  old: { label: 'Oldest', orderBy: { field: 'CREATED_AT', direction: 'ASC' } },
  likes: { label: 'Most liked', orderBy: { field: 'LIKES', direction: 'DESC' } },
  title: { label: 'Title A–Z', orderBy: { field: 'TITLE', direction: 'ASC' } },
};
export const DEFAULT_SORT = 'new';

// The server ignores words shorter than 3 letters (MySQL FULLTEXT). Sending them would
// only create another cache entry holding the same unfiltered list.
export const MIN_SEARCH = 3;

/** URLSearchParams → { filter, orderBy } for GET_FEED. */
export function feedVariablesFromParams(params) {
  const tag = params.get('tag')?.trim().toLowerCase();
  const search = params.get('search')?.trim();
  const sort = SORTS[params.get('sort')] ?? SORTS[DEFAULT_SORT];
  // The feed is for reading: published posts only, also for authors (their drafts
  // are on their profile). Same as step 7's posts(status: PUBLISHED).
  const filter = { status: 'PUBLISHED' };
  if (tag) filter.tag = tag;
  if (search && search.length >= MIN_SEARCH) filter.search = search;
  return { filter, orderBy: sort.orderBy };
}

/** The variables of the default feed ("/"), e.g. for refetchQueries. */
export const DEFAULT_FEED_VARIABLES = feedVariablesFromParams(new URLSearchParams());

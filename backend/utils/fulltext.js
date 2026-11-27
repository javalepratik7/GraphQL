// utils/fulltext.js
// MySQL FULLTEXT helpers shared by Query.search (searchService) and the feed's
// filter.search (postService.listConnection). Step 3 explains the details.
import { sql } from 'drizzle-orm';
import { posts } from '../models/schema.js';

// InnoDB's FULLTEXT ignores words shorter than innodb_ft_min_token_size (3 by default)
// and common stopwords ("the", "about"...). Requiring such a word with + would
// match nothing, so we drop short words from the FULLTEXT part.
const MIN_FT_WORD = 3;

/**
 * "graphql resolvers" → "+graphql* +resolvers*"  (BOOLEAN MODE: every word required,
 * prefix match). Operator characters are stripped so user input can't change the
 * search syntax. This is about search *syntax*, not injection: the string is still
 * sent as a ? parameter. Returns '' when no word is long enough.
 */
export function toBooleanQuery(term) {
  return term
    .split(/\s+/)
    .map((w) => w.replace(/[^\p{L}\p{N}_]/gu, ''))
    .filter((w) => w.length >= MIN_FT_WORD)
    .map((w) => `+${w}*`)
    .join(' ');
}

/**
 * MATCH(title, body) AGAINST(? IN BOOLEAN MODE), served by the posts_title_body_ft
 * index. The sql`` template keeps ${ftQuery} as a ? placeholder (safe); columns are
 * inlined as quoted identifiers. sql.raw(ftQuery) would paste the user's text into
 * the SQL itself: that's SQL injection (Drizzle.md §13).
 */
export const matchPosts = (ftQuery) =>
  sql`MATCH(${posts.title}, ${posts.body}) AGAINST(${ftQuery} IN BOOLEAN MODE)`;

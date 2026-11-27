// services/searchService.js
// One search box across three tables.
//   users, comments: LIKE '%term%'   simple; can't use a normal index (leading %), so
//                                    MySQL scans the table. Fine for small tables.
//   posts:           FULLTEXT MATCH … AGAINST   uses the posts_title_body_ft index,
//                                    matches whole words, ranks by relevance.
import { GraphQLError } from 'graphql';
import { and, desc, eq, getTableColumns, like, or, sql } from 'drizzle-orm';
import { db } from '../config/db.js';
import { users, posts, comments } from '../models/schema.js';
import { publicUserColumns } from './userService.js';
import { visiblePosts } from './postService.js';

const LIMIT_PER_TYPE = 20;

// InnoDB's FULLTEXT ignores words shorter than innodb_ft_min_token_size (3 by default)
// and common stopwords ("the", "about"...). Requiring such a word with + would
// match nothing, so we drop short words from the FULLTEXT part.
const MIN_FT_WORD = 3;

/** Escape LIKE wildcards so a search for "50%" means a literal percent sign. */
const escapeLike = (s) => s.replace(/[\\%_]/g, '\\$&');

/**
 * "graphql resolvers" → "+graphql* +resolvers*"  (BOOLEAN MODE: every word required,
 * prefix match). Operator characters are stripped so user input can't change the
 * search syntax. This is about search *syntax*, not injection: the string is still
 * sent as a ? parameter.
 */
function toBooleanQuery(term) {
  return term
    .split(/\s+/)
    .map((w) => w.replace(/[^\p{L}\p{N}_]/gu, ''))
    .filter((w) => w.length >= MIN_FT_WORD)
    .map((w) => `+${w}*`)
    .join(' ');
}

/** `viewer` decides which drafts (and comments on drafts) may appear. */
export async function search(rawTerm, viewer) {
  const term = rawTerm.trim();
  if (term.length < 2) {
    throw new GraphQLError('search(term:) needs at least 2 characters', {
      extensions: { code: 'BAD_USER_INPUT' },
    });
  }

  const pattern = `%${escapeLike(term)}%`;
  const ftQuery = toBooleanQuery(term);

  // The sql`` template keeps ${ftQuery} as a ? placeholder (safe). Columns are
  // inlined as quoted identifiers. sql.raw(ftQuery) would paste the user's text into
  // the SQL itself: that's SQL injection (Drizzle.md §13).
  const matchPosts = sql`MATCH(${posts.title}, ${posts.body}) AGAINST(${ftQuery} IN BOOLEAN MODE)`;

  const [userRows, postRows, commentRows] = await Promise.all([
    db
      .select(publicUserColumns)
      .from(users)
      .where(or(like(users.name, pattern), like(users.bio, pattern)))
      .limit(LIMIT_PER_TYPE),
    ftQuery
      ? db
          .select()
          .from(posts)
          .where(and(matchPosts, visiblePosts(viewer)))
          .orderBy(desc(matchPosts))
          .limit(LIMIT_PER_TYPE)
      : [],
    // Comments only from posts the viewer may see (join + the same shared rule).
    db
      .select(getTableColumns(comments))
      .from(comments)
      .innerJoin(posts, eq(posts.id, comments.postId))
      .where(and(like(comments.body, pattern), visiblePosts(viewer)))
      .orderBy(desc(comments.createdAt))
      .limit(LIMIT_PER_TYPE),
  ]);

  // A mixed list of plain rows; SearchResult.__resolveType tells them apart.
  return [...userRows, ...postRows, ...commentRows];
}

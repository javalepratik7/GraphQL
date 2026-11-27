// services/searchService.js
// One search box across three tables.
//   users, comments: LIKE '%term%'   simple; can't use a normal index (leading %), so
//                                    MySQL scans the table. Fine for small tables.
//   posts:           FULLTEXT MATCH … AGAINST   uses the posts_title_body_ft index,
//                                    matches whole words, ranks by relevance.
import { GraphQLError } from 'graphql';
import { and, desc, eq, getTableColumns, like, or } from 'drizzle-orm';
import { db } from '../config/db.js';
import { users, posts, comments } from '../models/schema.js';
import { publicUserColumns } from './userService.js';
import { visiblePosts } from './postService.js';
import { toBooleanQuery, matchPosts as matchPostsSql } from '../utils/fulltext.js';

const LIMIT_PER_TYPE = 20;

/** Escape LIKE wildcards so a search for "50%" means a literal percent sign. */
const escapeLike = (s) => s.replace(/[\\%_]/g, '\\$&');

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

  // FULLTEXT helpers live in utils/fulltext.js (shared with the feed's filter.search).
  const matchPosts = matchPostsSql(ftQuery);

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

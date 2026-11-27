// graphql/dataloaders/countLoaders.js
// COUNT loaders: key = post id, value = a number. One GROUP BY query for all keys
// instead of one COUNT(*) per post. Posts with no rows don't appear in a GROUP BY
// result at all, so missing → 0.
import { count, inArray } from 'drizzle-orm';
import { db } from '../../config/db.js';
import { comments, likes } from '../../models/schema.js';
import { createLoader } from './helpers.js';

/** Rule 1 + 2 for counts: one number per key, in key order, 0 if absent. */
const countsInKeyOrder = (keys, rows) => {
  const byKey = new Map(rows.map((row) => [row.postId, row.n]));
  return keys.map((key) => byKey.get(key) ?? 0);
};

// SELECT post_id, count(*) FROM likes WHERE post_id IN (…) GROUP BY post_id
// → served by likes_post_id_idx
export const createLikeCountByPostLoader = () =>
  createLoader('likeCountByPost', async (postIds) => {
    const rows = await db
      .select({ postId: likes.postId, n: count() })
      .from(likes)
      .where(inArray(likes.postId, postIds))
      .groupBy(likes.postId);
    return countsInKeyOrder(postIds, rows);
  });

// SELECT post_id, count(*) FROM comments WHERE post_id IN (…) GROUP BY post_id
// → served by comments_post_id_created_at_idx (post_id is its first column)
export const createCommentCountByPostLoader = () =>
  createLoader('commentCountByPost', async (postIds) => {
    const rows = await db
      .select({ postId: comments.postId, n: count() })
      .from(comments)
      .where(inArray(comments.postId, postIds))
      .groupBy(comments.postId);
    return countsInKeyOrder(postIds, rows);
  });

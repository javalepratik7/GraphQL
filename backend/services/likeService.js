// services/likeService.js
import { and, eq, sql } from 'drizzle-orm';
import { db } from '../config/db.js';
import { likes, posts } from '../models/schema.js';
import { withDbErrors } from '../utils/dbErrors.js';
import { requireAuth } from '../utils/authz.js';
import * as postService from './postService.js';

const isDuplicateKey = (error) => (error?.cause ?? error)?.code === 'ER_DUP_ENTRY';

/**
 * posts.like_count ± 1, computed BY MYSQL: UPDATE posts SET like_count = like_count + 1.
 *
 * Never read-modify-write in JS (SELECT like_count → 4, then SET like_count = 5):
 * two likes arriving at the same moment both read 4, both write 5, and one like is
 * lost forever. `like_count + 1` is evaluated inside the UPDATE while MySQL holds the
 * row lock, so concurrent increments queue up and none is lost.
 *
 * `updatedAt: sql\`${posts.updatedAt}\`` keeps updated_at as it is. Without it,
 * Drizzle's $onUpdate (models/columns.js) would set it to now(): a like would look
 * like an edit ("updated 1 minute ago").
 */
const bumpLikeCount = (t, postId, delta) =>
  t
    .update(posts)
    .set({
      likeCount: delta > 0 ? sql`${posts.likeCount} + 1` : sql`${posts.likeCount} - 1`,
      updatedAt: sql`${posts.updatedAt}`,
    })
    .where(eq(posts.id, postId));

/**
 * Like ↔ unlike. Returns the post (so the client gets the new likeCount).
 *
 *   1. DELETE the like. affectedRows = 1 → it existed → now unliked → like_count - 1.
 *   2. Otherwise INSERT it → like_count + 1.
 *      If two toggles race (double click), the second INSERT hits the PRIMARY KEY
 *      (user_id, post_id): ER_DUP_ENTRY. We treat that as "already liked" and do NOT
 *      touch like_count. The count only moves when a like row REALLY changed.
 *
 * Why not step 4's ON DUPLICATE KEY UPDATE any more? To know whether a row was really
 * inserted we need affectedRows, and mysql2 connects with the FOUND_ROWS flag: a
 * no-op ON DUPLICATE KEY UPDATE then reports affectedRows = 1, exactly like a real
 * insert (measured, notes/step09.md). Counting on it would double-count a double click.
 * A failed statement inside a transaction only undoes THAT statement in MySQL, so
 * catching ER_DUP_ENTRY and carrying on is safe.
 *
 * Like row and counter change in ONE transaction: both or neither.
 * A missing post, or someone else's draft → NOT_FOUND (checked first, with the
 * shared visibility rule; the post_id foreign key remains the backstop).
 */
export async function toggle(user, postId, tx = db) {
  requireAuth({ user });
  await postService.getVisibleOrThrow(postId, user, tx);
  const mine = and(eq(likes.userId, user.id), eq(likes.postId, postId));

  await withDbErrors(() =>
    tx.transaction(async (t) => {
      const [deleted] = await t.delete(likes).where(mine);
      if (deleted.affectedRows === 1) {
        await bumpLikeCount(t, postId, -1);
        return;
      }
      try {
        await t.insert(likes).values({ userId: user.id, postId });
      } catch (error) {
        if (isDuplicateKey(error)) return; // a concurrent toggle inserted it first
        throw error;
      }
      await bumpLikeCount(t, postId, +1);
    })
  );

  return postService.findById(postId, user, tx);
}

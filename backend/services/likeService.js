// services/likeService.js
import { and, eq, sql } from 'drizzle-orm';
import { db } from '../config/db.js';
import { likes } from '../models/schema.js';
import { withDbErrors } from '../utils/dbErrors.js';
import { requireAuth } from '../utils/authz.js';
import * as postService from './postService.js';

/**
 * Like ↔ unlike. Returns the post (so the client gets the new likeCount).
 *
 *   1. DELETE the like. affectedRows = 1 → it existed → now unliked. Done.
 *   2. Otherwise INSERT it. The PRIMARY KEY (user_id, post_id) makes a duplicate
 *      impossible. If two toggles race (double click), the second INSERT hits the
 *      key, and ON DUPLICATE KEY UPDATE user_id = user_id turns that into a no-op
 *      instead of an error (Drizzle.md §12: preferred over INSERT IGNORE, which would
 *      also hide unrelated errors).
 *   A missing post, or someone else's draft → NOT_FOUND (checked first, with the
 *   shared visibility rule; the post_id foreign key remains the backstop).
 */
export async function toggle(user, postId, tx = db) {
  requireAuth({ user });
  await postService.getVisibleOrThrow(postId, user, tx);
  const mine = and(eq(likes.userId, user.id), eq(likes.postId, postId));

  await withDbErrors(() =>
    tx.transaction(async (t) => {
      const [deleted] = await t.delete(likes).where(mine);
      if (deleted.affectedRows === 0) {
        await t
          .insert(likes)
          .values({ userId: user.id, postId })
          .onDuplicateKeyUpdate({ set: { userId: sql`${likes.userId}` } });
      }
    })
  );

  return postService.findById(postId, user, tx);
}

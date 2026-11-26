// services/likeService.js
import { and, count, eq, sql } from 'drizzle-orm';
import { db } from '../config/db.js';
import { likes } from '../models/schema.js';
import { withDbErrors } from '../utils/dbErrors.js';
import { requireUser } from './permissions.js';
import * as postService from './postService.js';

/** Served by likes_post_id_idx (the PK starts with user_id, so it can't help). */
export async function countByPost(postId, tx = db) {
  const [row] = await tx.select({ n: count() }).from(likes).where(eq(likes.postId, postId));
  return row.n;
}

/**
 * Like ↔ unlike. Returns the post (so the client gets the new likeCount).
 *
 *   1. DELETE the like. affectedRows = 1 → it existed → now unliked. Done.
 *   2. Otherwise INSERT it. The PRIMARY KEY (user_id, post_id) makes a duplicate
 *      impossible. If two toggles race (double click), the second INSERT hits the
 *      key, and ON DUPLICATE KEY UPDATE user_id = user_id turns that into a no-op
 *      instead of an error (Drizzle.md §12: preferred over INSERT IGNORE, which would
 *      also hide unrelated errors).
 *   A missing post → the post_id foreign key rejects the INSERT → NOT_FOUND.
 */
export async function toggle(user, postId, tx = db) {
  requireUser(user);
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

  return postService.findById(postId, tx);
}

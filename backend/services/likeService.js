// services/likeService.js
import { count, eq } from 'drizzle-orm';
import { db } from '../config/db.js';
import { likes } from '../models/schema.js';

/** Served by likes_post_id_idx (the PK starts with user_id, so it can't help). */
export async function countByPost(postId) {
  const [row] = await db.select({ n: count() }).from(likes).where(eq(likes.postId, postId));
  return row.n;
}

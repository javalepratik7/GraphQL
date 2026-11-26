// services/commentService.js
import { asc, count, eq } from 'drizzle-orm';
import { db } from '../config/db.js';
import { comments } from '../models/schema.js';

export async function findById(id) {
  const [comment] = await db.select().from(comments).where(eq(comments.id, id));
  return comment ?? null;
}

/** Oldest first, like a conversation. Served by comments_post_id_created_at_idx. */
export async function listByPost(postId) {
  return db
    .select()
    .from(comments)
    .where(eq(comments.postId, postId))
    .orderBy(asc(comments.createdAt), asc(comments.id));
}

/** SELECT count(*) instead of fetching every comment just to count them. */
export async function countByPost(postId) {
  const [row] = await db.select({ n: count() }).from(comments).where(eq(comments.postId, postId));
  return row.n;
}

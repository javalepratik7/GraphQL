// services/commentService.js
import { z } from 'zod';
import { asc, count, eq } from 'drizzle-orm';
import { db } from '../config/db.js';
import { comments, posts } from '../models/schema.js';
import { validate } from '../utils/validate.js';
import { notFound } from '../utils/errors.js';
import { withDbErrors } from '../utils/dbErrors.js';
import { requireUser, assertCanDeleteComment } from './permissions.js';

export const AddCommentSchema = z.object({
  postId: z.number().int().positive(), // already decoded from "p12" by the resolver
  body: z.string().trim().min(1, 'Comment cannot be empty').max(1000, 'At most 1000 characters'),
});

// ---- Reads ------------------------------------------------------------------------
export async function findById(id, tx = db) {
  const [comment] = await tx.select().from(comments).where(eq(comments.id, id));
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

// ---- Writes -----------------------------------------------------------------------

/**
 * No "does the post exist?" SELECT first: we just insert. If post_id points
 * nowhere, MySQL's foreign key rejects the row (ER_NO_REFERENCED_ROW_2) and
 * withDbErrors turns that into NOT_FOUND "Post not found". One query instead of
 * two, and no race between the check and the insert.
 */
export async function add(user, input, tx = db) {
  requireUser(user);
  const data = validate(AddCommentSchema, input);

  const [{ id }] = await withDbErrors(() =>
    tx
      .insert(comments)
      .values({ postId: data.postId, authorId: user.id, body: data.body })
      .$returningId()
  );
  return findById(id, tx);
}

export async function remove(user, id, tx = db) {
  const comment = await findById(id, tx);
  if (!comment) throw notFound('Comment');
  const [post] = await tx.select().from(posts).where(eq(posts.id, comment.postId));
  assertCanDeleteComment(user, comment, post);

  const [result] = await tx.delete(comments).where(eq(comments.id, id));
  if (result.affectedRows === 0) throw notFound('Comment');
  return { id, success: true };
}

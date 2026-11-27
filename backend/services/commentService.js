// services/commentService.js
import { z } from 'zod';
import { and, eq, getTableColumns } from 'drizzle-orm';
import { db } from '../config/db.js';
import { comments, posts } from '../models/schema.js';
import { validate } from '../utils/validate.js';
import { forbidden, notFound } from '../utils/errors.js';
import { withDbErrors } from '../utils/dbErrors.js';
import { requireAuth, canDeleteComment } from '../utils/authz.js';
import { visiblePosts, getVisibleOrThrow } from './postService.js';

export const AddCommentSchema = z.object({
  postId: z.number().int().positive(), // already decoded from "p12" by the resolver
  body: z.string().trim().min(1, 'Comment cannot be empty').max(1000, 'At most 1000 characters'),
});

// ---- Reads ------------------------------------------------------------------------
// Relations (author, tags, comments, counts…) are loaded in batches by
// graphql/dataloaders/, not here: one query per LIST instead of one per item.

/**
 * A comment is visible only if its POST is visible to the viewer (a comment on
 * someone's draft must not leak through node(id: "c…") or search). So we join the
 * post and reuse the shared visiblePosts() condition.
 */
export async function findById(id, viewer, tx = db) {
  const [comment] = await tx
    .select(getTableColumns(comments))
    .from(comments)
    .innerJoin(posts, eq(posts.id, comments.postId))
    .where(and(eq(comments.id, id), visiblePosts(viewer)));
  return comment ?? null;
}

// ---- Writes -----------------------------------------------------------------------

/**
 * Step 4 inserted blindly and let the post_id foreign key report a missing post.
 * Since step 6 we must first check that the viewer may SEE the post: commenting on
 * someone else's draft must fail exactly like commenting on a missing post
 * (NOT_FOUND). The FK stays as the last line of defence (e.g. the post is deleted
 * between our SELECT and the INSERT).
 */
export async function add(user, input, tx = db) {
  requireAuth({ user });
  const data = validate(AddCommentSchema, input);
  await getVisibleOrThrow(data.postId, user, tx);

  const [{ id }] = await withDbErrors(() =>
    tx
      .insert(comments)
      .values({ postId: data.postId, authorId: user.id, body: data.body })
      .$returningId()
  );
  return findById(id, user, tx);
}

/** The comment's author, the post's author, or an admin. */
export async function remove(user, id, tx = db) {
  requireAuth({ user });
  const comment = await findById(id, user, tx);
  if (!comment) throw notFound('Comment');
  const post = await getVisibleOrThrow(comment.postId, user, tx);
  if (!canDeleteComment(user, comment, post)) {
    throw forbidden('Only the comment author, the post author or an admin can delete this');
  }

  const [result] = await tx.delete(comments).where(eq(comments.id, id));
  if (result.affectedRows === 0) throw notFound('Comment');
  return { id, postId: comment.postId, success: true };
}

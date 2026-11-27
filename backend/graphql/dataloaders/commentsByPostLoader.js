// graphql/dataloaders/commentsByPostLoader.js
// commentsByPost: ONE-TO-MANY. Key = post id, value = that post's comments (an array).
import { asc, inArray } from 'drizzle-orm';
import { db } from '../../config/db.js';
import { comments } from '../../models/schema.js';
import { createLoader, manyByKey } from './helpers.js';

export const createCommentsByPostLoader = () =>
  createLoader('commentsByPost', async (postIds) => {
    // Oldest first within each post; served by comments_post_id_created_at_idx.
    const rows = await db
      .select()
      .from(comments)
      .where(inArray(comments.postId, postIds))
      .orderBy(asc(comments.postId), asc(comments.createdAt), asc(comments.id));
    // Rule 1 + 2: one ARRAY per post id, in key order; no comments → [] (not null).
    return manyByKey(postIds, rows, (comment) => comment.postId);
  });

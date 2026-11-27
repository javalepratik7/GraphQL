// graphql/dataloaders/likedByViewerLoader.js
// likedByViewer: key = post id, value = true/false: "did THE CURRENT USER like it?"
// The answer depends on who is asking, which is one more reason loaders must be
// created per request: a shared one would answer user B with user A's likes.
import { and, eq, inArray } from 'drizzle-orm';
import { db } from '../../config/db.js';
import { likes } from '../../models/schema.js';
import { createLoader } from './helpers.js';

export const createLikedByViewerLoader = (viewer) =>
  createLoader('likedByViewer', async (postIds) => {
    // Logged out: nobody to ask about. Answer false for every key without SQL.
    if (!viewer) return postIds.map(() => false);

    // Served by the PRIMARY KEY (user_id, post_id).
    const rows = await db
      .select({ postId: likes.postId })
      .from(likes)
      .where(and(eq(likes.userId, viewer.id), inArray(likes.postId, postIds)));
    const liked = new Set(rows.map((row) => row.postId));
    // Rule 1 + 2: one boolean per key, in key order.
    return postIds.map((postId) => liked.has(postId));
  });

// graphql/dataloaders/postLoader.js
// postById: one-to-one. Used by Comment.post, Query.post, node(id: "p…").
// Created per request FOR A VIEWER: drafts the viewer may not see come back as null,
// exactly like missing posts (same visiblePosts() rule as postService).
import { and, inArray } from 'drizzle-orm';
import { db } from '../../config/db.js';
import { posts } from '../../models/schema.js';
import { visiblePosts } from '../../services/postService.js';
import { createLoader, oneByKey } from './helpers.js';

export const createPostByIdLoader = (viewer) =>
  createLoader('postById', async (ids) => {
    const rows = await db
      .select()
      .from(posts)
      .where(and(inArray(posts.id, ids), visiblePosts(viewer)));
    // Rule 1 + 2: same length, same order; a missing post → null.
    return oneByKey(ids, rows, (post) => post.id);
  });

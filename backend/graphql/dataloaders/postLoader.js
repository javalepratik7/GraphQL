// graphql/dataloaders/postLoader.js
// postById: one-to-one. Used by Comment.post, Query.post, node(id: "p…").
import { inArray } from 'drizzle-orm';
import { db } from '../../config/db.js';
import { posts } from '../../models/schema.js';
import { createLoader, oneByKey } from './helpers.js';

export const createPostByIdLoader = () =>
  createLoader('postById', async (ids) => {
    const rows = await db.select().from(posts).where(inArray(posts.id, ids));
    // Rule 1 + 2: same length, same order; a missing post → null.
    return oneByKey(ids, rows, (post) => post.id);
  });

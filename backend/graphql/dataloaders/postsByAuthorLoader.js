// graphql/dataloaders/postsByAuthorLoader.js
// postsByAuthor: ONE-TO-MANY. Key = user id, value = their posts, newest first.
import { desc, inArray } from 'drizzle-orm';
import { db } from '../../config/db.js';
import { posts } from '../../models/schema.js';
import { createLoader, manyByKey } from './helpers.js';

export const createPostsByAuthorLoader = () =>
  createLoader('postsByAuthor', async (authorIds) => {
    const rows = await db
      .select()
      .from(posts)
      .where(inArray(posts.authorId, authorIds))
      .orderBy(desc(posts.createdAt), desc(posts.id));
    // Rule 1 + 2: one array per author id, in key order; a reader with no posts → [].
    return manyByKey(authorIds, rows, (post) => post.authorId);
  });

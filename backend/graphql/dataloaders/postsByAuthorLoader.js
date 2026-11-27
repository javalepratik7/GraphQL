// graphql/dataloaders/postsByAuthorLoader.js
// postsByAuthor: ONE-TO-MANY. Key = user id, value = their posts, newest first.
// Only the posts the viewer may see: user(id: "u2") { posts } shows Rohan's drafts
// to Rohan and admins only.
import { and, desc, inArray } from 'drizzle-orm';
import { db } from '../../config/db.js';
import { posts } from '../../models/schema.js';
import { visiblePosts } from '../../services/postService.js';
import { createLoader, manyByKey } from './helpers.js';

export const createPostsByAuthorLoader = (viewer) =>
  createLoader('postsByAuthor', async (authorIds) => {
    const rows = await db
      .select()
      .from(posts)
      .where(and(inArray(posts.authorId, authorIds), visiblePosts(viewer)))
      .orderBy(desc(posts.createdAt), desc(posts.id));
    // Rule 1 + 2: one array per author id, in key order; a reader with no posts → [].
    return manyByKey(authorIds, rows, (post) => post.authorId);
  });

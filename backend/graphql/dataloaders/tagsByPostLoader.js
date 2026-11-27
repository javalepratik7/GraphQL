// graphql/dataloaders/tagsByPostLoader.js
// tagsByPost: ONE-TO-MANY from the post_tags join table. Value = ["api", "graphql"].
import { asc, inArray } from 'drizzle-orm';
import { db } from '../../config/db.js';
import { postTags } from '../../models/schema.js';
import { createLoader, manyByKey } from './helpers.js';

export const createTagsByPostLoader = () =>
  createLoader('tagsByPost', async (postIds) => {
    // Reads only the PRIMARY KEY (post_id, tag): already sorted that way.
    const rows = await db
      .select({ postId: postTags.postId, tag: postTags.tag })
      .from(postTags)
      .where(inArray(postTags.postId, postIds))
      .orderBy(asc(postTags.postId), asc(postTags.tag));
    // Rule 1 + 2: one array of strings per post id, in key order; untagged → [].
    return manyByKey(postIds, rows, (row) => row.postId).map((list) => list.map((row) => row.tag));
  });

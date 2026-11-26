// services/postService.js
import { and, asc, desc, eq, gt, inArray } from 'drizzle-orm';
import { db } from '../config/db.js';
import { posts, postTags } from '../models/schema.js';

// Newest first; id breaks ties (matches index posts_status_created_at_id_idx).
const newestFirst = [desc(posts.createdAt), desc(posts.id)];

export async function findById(id) {
  const [post] = await db.select().from(posts).where(eq(posts.id, id));
  return post ?? null;
}

/**
 * Optional filters, built as an array of conditions (Drizzle.md §7).
 * and() ignores `undefined`, so a filter that wasn't given simply disappears.
 */
export async function list({ status, tag, createdAfter } = {}) {
  const conditions = [
    status ? eq(posts.status, status) : undefined,
    createdAfter ? gt(posts.createdAt, createdAfter) : undefined,
    // posts.id IN (SELECT post_id FROM post_tags WHERE tag = ?)  → uses post_tags_tag_idx
    tag
      ? inArray(
          posts.id,
          db.select({ id: postTags.postId }).from(postTags).where(eq(postTags.tag, tag.toLowerCase()))
        )
      : undefined,
  ];
  return db.select().from(posts).where(and(...conditions)).orderBy(...newestFirst);
}

export async function listByAuthor(authorId) {
  return db.select().from(posts).where(eq(posts.authorId, authorId)).orderBy(...newestFirst);
}

/** ["api", "graphql"]: plain strings, alphabetical (read from the PK). */
export async function tagsForPost(postId) {
  const rows = await db
    .select({ tag: postTags.tag })
    .from(postTags)
    .where(eq(postTags.postId, postId))
    .orderBy(asc(postTags.tag));
  return rows.map((r) => r.tag);
}

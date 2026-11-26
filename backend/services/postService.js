// services/postService.js
// Reads and writes for posts (+ their tags). Every write:
//   1. checks permissions          (services/permissions.js)
//   2. validates the input         (zod schemas below → BAD_USER_INPUT + fieldErrors)
//   3. writes inside a transaction (all-or-nothing), translating MySQL errors
//   4. re-selects and returns the fresh row (MySQL has no RETURNING)
//
// Every function that touches the DB takes an optional `tx = db` as its last argument,
// so a caller can make it part of a bigger transaction.
import { z } from 'zod';
import { and, asc, desc, eq, gt, inArray } from 'drizzle-orm';
import { db } from '../config/db.js';
import { posts, postTags } from '../models/schema.js';
import { validate } from '../utils/validate.js';
import { notFound } from '../utils/errors.js';
import { withDbErrors } from '../utils/dbErrors.js';
import { requireAuthor, assertCanEditPost } from './permissions.js';

// ---- Validation schemas ---------------------------------------------------------
// GraphQL already guaranteed the TYPES (title is a string, status is DRAFT|PUBLISHED).
// These add the RULES. .trim() and .toLowerCase() also clean the data on the way in.
const title = z.string().trim().min(3, 'Title must be at least 3 characters').max(120);
const body = z.string().trim().min(1, 'Body cannot be empty').max(10_000);
const tag = z
  .string()
  .trim()
  .toLowerCase()
  .max(20, 'Tags are at most 20 characters')
  .regex(/^[a-z0-9-]+$/, 'Tags may only contain a-z, 0-9 and -');
const tags = z
  .array(tag)
  .max(5, 'At most 5 tags')
  .transform((list) => [...new Set(list)]); // "GraphQL" and "graphql" → one tag
const status = z.enum(['DRAFT', 'PUBLISHED']);

export const CreatePostSchema = z.object({
  title,
  body,
  // CreatePostInput has `tags: [String!] = []`, but a client may still send null.
  tags: tags.nullish().transform((t) => t ?? []),
  status: status.default('DRAFT'),
});

// Partial update: every field optional. An ABSENT field means "don't touch";
// an explicit null is rejected (title can't become NULL; send [] to clear tags).
export const UpdatePostSchema = z
  .object({ title, body, tags, status })
  .partial()
  .refine((input) => Object.keys(input).length > 0, 'Send at least one field to update');

// ---- Reads ------------------------------------------------------------------------
// Newest first; id breaks ties (matches index posts_status_created_at_id_idx).
const newestFirst = [desc(posts.createdAt), desc(posts.id)];

export async function findById(id, tx = db) {
  const [post] = await tx.select().from(posts).where(eq(posts.id, id));
  return post ?? null;
}

/** Like findById, but a missing post is an error (for writes). */
async function getOrThrow(id, tx = db) {
  const post = await findById(id, tx);
  if (!post) throw notFound('Post');
  return post;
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
export async function tagsForPost(postId, tx = db) {
  const rows = await tx
    .select({ tag: postTags.tag })
    .from(postTags)
    .where(eq(postTags.postId, postId))
    .orderBy(asc(postTags.tag));
  return rows.map((r) => r.tag);
}

// ---- Writes -----------------------------------------------------------------------

/** Insert the post AND its tags in one transaction: both or neither. */
export async function create(user, input, tx = db) {
  requireAuthor(user);
  const data = validate(CreatePostSchema, input);

  const id = await withDbErrors(() =>
    // tx.transaction(): a real transaction when tx is `db`, a SAVEPOINT when the
    // caller already opened one. Commits when the callback returns; rolls back
    // if it throws.
    tx.transaction(async (t) => {
      // MySQL has no INSERT … RETURNING: $returningId() gives back the new id(s).
      const [{ id: postId }] = await t
        .insert(posts)
        .values({ authorId: user.id, title: data.title, body: data.body, status: data.status })
        .$returningId();

      if (data.tags.length > 0) {
        await t.insert(postTags).values(data.tags.map((tag) => ({ postId, tag })));
      }
      return postId;
    })
  );

  return findById(id, tx); // re-select: the fresh row with DB defaults (created_at…)
}

/** Only the columns that were sent are updated; tags are replaced only if sent. */
export async function update(user, id, input, tx = db) {
  const data = validate(UpdatePostSchema, input);

  await withDbErrors(() =>
    tx.transaction(async (t) => {
      assertCanEditPost(user, await getOrThrow(id, t));

      // { title?, body?, status? }: undefined keys are skipped by Drizzle's .set().
      const { tags: newTags, ...columns } = data;
      // Always touch updated_at, also when only the tags (another table) changed.
      await t
        .update(posts)
        .set({ ...columns, updatedAt: new Date() })
        .where(eq(posts.id, id));

      if (newTags !== undefined) {
        await t.delete(postTags).where(eq(postTags.postId, id));
        if (newTags.length > 0) {
          await t.insert(postTags).values(newTags.map((tag) => ({ postId: id, tag })));
        }
      }
    })
  );

  return findById(id, tx);
}

/** Idempotent: publishing a published post just returns it. */
export async function publish(user, id, tx = db) {
  const post = await getOrThrow(id, tx);
  assertCanEditPost(user, post);
  if (post.status === 'PUBLISHED') return post;

  await tx
    .update(posts)
    .set({ status: 'PUBLISHED', updatedAt: new Date() })
    .where(eq(posts.id, id));
  return findById(id, tx);
}

/**
 * Deletes the post. Its comments, likes and tags go with it: the foreign keys
 * were created with ON DELETE CASCADE, so MySQL removes them itself.
 */
export async function remove(user, id, tx = db) {
  assertCanEditPost(user, await getOrThrow(id, tx));

  // Drizzle (mysql2) returns [ResultSetHeader, …]; affectedRows = rows deleted.
  const [result] = await withDbErrors(() => tx.delete(posts).where(eq(posts.id, id)));
  if (result.affectedRows === 0) throw notFound('Post'); // deleted by someone else meanwhile
  return { id, success: true };
}

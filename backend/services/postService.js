// services/postService.js
// Reads and writes for posts (+ their tags). Every write:
//   1. checks permissions          (utils/authz.js)
//   2. validates the input         (zod schemas below → BAD_USER_INPUT + fieldErrors)
//   3. writes inside a transaction (all-or-nothing), translating MySQL errors
//   4. re-selects and returns the fresh row (MySQL has no RETURNING)
//
// Every function that touches the DB takes an optional `tx = db` as its last argument,
// so a caller can make it part of a bigger transaction.
//
// Reads take the `viewer` (context.user or null) because WHAT EXISTS depends on who
// asks: drafts are only visible to their author and to admins (visiblePosts below).
import { z } from 'zod';
import { and, desc, eq, gt, inArray, or } from 'drizzle-orm';
import { db } from '../config/db.js';
import { posts, postTags } from '../models/schema.js';
import { validate } from '../utils/validate.js';
import { notFound } from '../utils/errors.js';
import { withDbErrors } from '../utils/dbErrors.js';
import { forbidden } from '../utils/errors.js';
import { requireRole, canEditPost, isAdmin } from '../utils/authz.js';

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

// ---- Visibility: the ONE rule for drafts --------------------------------------------
/**
 * Which posts may `viewer` see? Returned as a Drizzle condition so every query can
 * AND it in:
 *   admin          → undefined  (no filter: and(undefined, …) simply drops it)
 *   logged in      → status = 'PUBLISHED' OR author_id = viewer.id   (own drafts too)
 *   logged out     → status = 'PUBLISHED'
 *
 * GraphQL.md §10.3 warns: a post is reachable through MANY paths (posts, post(id),
 * user.posts, search, node(id), comment.post, toggleLike/addComment on a post id…).
 * A check written in Query.post alone leaks drafts through all the others. So this
 * single function is used by every read in this file, by searchService, by the
 * comment/like services and by the postById/postsByAuthor DataLoaders.
 */
export function visiblePosts(viewer) {
  if (isAdmin(viewer)) return undefined;
  const published = eq(posts.status, 'PUBLISHED');
  return viewer ? or(published, eq(posts.authorId, viewer.id)) : published;
}

// ---- Reads ------------------------------------------------------------------------
// Relations (author, tags, comments, counts…) are loaded in batches by
// graphql/dataloaders/, not here: one query per LIST instead of one per item.
// Newest first; id breaks ties (matches index posts_status_created_at_id_idx).
const newestFirst = [desc(posts.createdAt), desc(posts.id)];

/** The post, or null if it doesn't exist OR the viewer may not see it (a draft). */
export async function findById(id, viewer, tx = db) {
  const [post] = await tx
    .select()
    .from(posts)
    .where(and(eq(posts.id, id), visiblePosts(viewer)));
  return post ?? null;
}

/**
 * Like findById, but "missing" is an error (for writes). Someone else's draft is
 * NOT_FOUND, not FORBIDDEN: answering FORBIDDEN would confirm the draft exists.
 */
export async function getVisibleOrThrow(id, viewer, tx = db) {
  const post = await findById(id, viewer, tx);
  if (!post) throw notFound('Post');
  return post;
}

/**
 * Optional filters, built as an array of conditions (Drizzle.md §7).
 * and() ignores `undefined`, so a filter that wasn't given simply disappears.
 */
export async function list(viewer, { status, tag, createdAfter } = {}) {
  const conditions = [
    visiblePosts(viewer),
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

// ---- Writes -----------------------------------------------------------------------
// Authorization happens HERE, with the loaded row (ownership can't be checked
// without it). The @auth directive in the schema only says who may CALL a mutation;
// these checks decide which ROWS that caller may touch.

const assertCanEdit = (user, post) => {
  if (!canEditPost(user, post)) throw forbidden('Only the author or an admin can change this post');
};

/** Insert the post AND its tags in one transaction: both or neither. */
export async function create(user, input, tx = db) {
  // Also enforced by @auth(requires: AUTHOR) on createPost. Services check again so
  // they stay safe when called from somewhere without the directive (scripts, tests).
  requireRole({ user }, 'AUTHOR');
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

  return findById(id, user, tx); // re-select: the fresh row with DB defaults (created_at…)
}

/** Only the columns that were sent are updated; tags are replaced only if sent. */
export async function update(user, id, input, tx = db) {
  requireRole({ user }, 'AUTHOR');
  const data = validate(UpdatePostSchema, input);

  await withDbErrors(() =>
    tx.transaction(async (t) => {
      assertCanEdit(user, await getVisibleOrThrow(id, user, t));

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

  return findById(id, user, tx);
}

/** Idempotent: publishing a published post just returns it. */
export async function publish(user, id, tx = db) {
  requireRole({ user }, 'AUTHOR');
  const post = await getVisibleOrThrow(id, user, tx);
  assertCanEdit(user, post);
  if (post.status === 'PUBLISHED') return post;

  await tx
    .update(posts)
    .set({ status: 'PUBLISHED', updatedAt: new Date() })
    .where(eq(posts.id, id));
  return findById(id, user, tx);
}

/**
 * Deletes the post. Its comments, likes and tags go with it: the foreign keys
 * were created with ON DELETE CASCADE, so MySQL removes them itself.
 */
export async function remove(user, id, tx = db) {
  requireRole({ user }, 'AUTHOR');
  const post = await getVisibleOrThrow(id, user, tx);
  assertCanEdit(user, post);

  // Drizzle (mysql2) returns [ResultSetHeader, …]; affectedRows = rows deleted.
  const [result] = await withDbErrors(() => tx.delete(posts).where(eq(posts.id, id)));
  if (result.affectedRows === 0) throw notFound('Post'); // deleted by someone else meanwhile
  return { id, authorId: post.authorId, success: true };
}

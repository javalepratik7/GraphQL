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
import { and, asc, count, desc, eq, exists, gt, lt, or } from 'drizzle-orm';
import { db } from '../config/db.js';
import { posts, postTags } from '../models/schema.js';
import { validate } from '../utils/validate.js';
import { badInput, notFound } from '../utils/errors.js';
import { encodeCursor, decodeCursor } from '../utils/cursor.js';
import { toBooleanQuery, matchPosts } from '../utils/fulltext.js';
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
 * comment/like services and by the postById DataLoader.
 */
export function visiblePosts(viewer) {
  if (isAdmin(viewer)) return undefined;
  const published = eq(posts.status, 'PUBLISHED');
  return viewer ? or(published, eq(posts.authorId, viewer.id)) : published;
}

// ---- Reads ------------------------------------------------------------------------
// Relations (author, tags, comments, counts…) are loaded in batches by
// graphql/dataloaders/, not here: one query per LIST instead of one per item.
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

// ---- The paginated feed: Relay connection (step 9, GraphQL.md §12) --------------

export const DEFAULT_PAGE_SIZE = 10;
// Why a cap? `first` comes from the client. Without one, posts(first: 1000000) makes
// MySQL read and the server serialize the whole table in one request: slow for
// everyone, and an easy denial of service. 50 is plenty for any screen. Larger
// values are clamped (not rejected), as GitHub's and Shopify's APIs do.
export const MAX_PAGE_SIZE = 50;

/**
 * THE ORDER BY WHITELIST. The client picks a sort with an ENUM value; the enum is
 * mapped to a Drizzle COLUMN OBJECT here. User text never reaches ORDER BY.
 *
 * Why so strict? Values in SQL travel as ? placeholders, so they can't change the
 * query. But ORDER BY names a COLUMN, an identifier, and identifiers can't be
 * placeholders: "ORDER BY ?" sorts by a constant string, not by that column.
 * So the only way to sort by a client-chosen column is to put its name in the SQL
 * text itself, e.g. sql.raw(args.sortBy). That is SQL injection:
 * sortBy = "(SELECT IF(SUBSTR(password_hash,1,1)='$',SLEEP(3),0) FROM users LIMIT 1)"
 * Mapping enum → column object means only these three columns can ever appear.
 *
 * `kind` says how the cursor stores the column's value (utils/cursor.js).
 */
const SORT_COLUMNS = {
  CREATED_AT: { column: posts.createdAt, kind: 'date', key: 'createdAt' },
  LIKES: { column: posts.likeCount, kind: 'int', key: 'likeCount' },
  TITLE: { column: posts.title, kind: 'string', key: 'title' },
};

/**
 * The FILTER: every condition as an array; and(...) drops the undefined ones, so a
 * filter that wasn't sent simply disappears (Drizzle.md §7). `authorId` is a DB id
 * (the resolver decoded "u2" → 2). The viewer's visibility rule is ALWAYS included.
 */
function filterConditions(viewer, filter) {
  // filter: null is valid GraphQL; a JS default (= {}) only covers undefined.
  const { search, tag, authorId, status } = filter ?? {};
  const ftQuery = search ? toBooleanQuery(search) : '';
  const normalizedTag = tag?.trim().toLowerCase();
  return [
    visiblePosts(viewer), // step 6: drafts only for their author and admins
    status ? eq(posts.status, status) : undefined,
    authorId ? eq(posts.authorId, authorId) : undefined,
    // Words shorter than 3 letters can't be FULLTEXT-searched (step 3): ignored.
    ftQuery ? matchPosts(ftQuery) : undefined,
    // EXISTS (SELECT … FROM post_tags WHERE post_id = posts.id AND tag = ?)
    // A correlated semi-join: "does at least one matching tag row exist?". Each post
    // appears at most ONCE. The alternative, innerJoin(postTags), returns one row per
    // MATCHING TAG ROW; harmless with a single tag (the PK stops duplicates) but a
    // future tags: ["react","css"] filter would return a post tagged both TWICE,
    // and the page would be short / show a duplicate, totalCount would be too high.
    // A JOIN then needs DISTINCT or GROUP BY; EXISTS never does.
    normalizedTag
      ? exists(
          db
            .select({ one: postTags.postId })
            .from(postTags)
            .where(and(eq(postTags.postId, posts.id), eq(postTags.tag, normalizedTag)))
        )
      : undefined,
  ];
}

/**
 * THE KEYSET CONDITION: "rows that sort AFTER the bookmark (v, id)".
 * For DESC (newest/most liked first):
 *     col < v                  strictly after on the sort column
 *  OR (col = v AND id < id)    same value: the id decides (the TIE-BREAKER)
 * For ASC the comparisons flip to >. ORDER BY uses the same (col, id) pair, so
 * "after" in the WHERE and "after" in the ORDER BY always agree.
 *
 * Without the tie-breaker, 5 posts with like_count = 4 and a page that ends in the
 * middle of them: "like_count < 4" skips the rest, "like_count <= 4" repeats them.
 *
 * MySQL also accepts the row-constructor form (like_count, id) < (4, 29). It means
 * the same thing, but MySQL's optimizer has historically been unreliable at turning
 * row comparisons into an index RANGE (especially mixed with other conditions), and
 * it only works when both columns go the same direction. The expanded OR form is what
 * reliably becomes a range scan on (status, like_count, id); EXPLAIN in notes/step09.md.
 */
function keysetCondition({ column }, direction, { sortValue, id }) {
  const after = direction === 'DESC' ? lt : gt;
  return or(after(column, sortValue), and(eq(column, sortValue), after(posts.id, id)));
}

/**
 * Builds (does NOT run) the two queries of one connection request. Exported so
 * scripts/feed-explain.js can print their SQL and EXPLAIN them.
 *
 * Drizzle's .$dynamic() (Drizzle.md §15): normally each builder method may be called
 * once, in a fixed order, and TypeScript checks it. $dynamic() turns that off so
 * small helper functions can each add their part to the same query.
 */
export function buildConnectionQuery({ viewer, first, after, filter, orderBy } = {}) {
  if (first != null && first < 1) {
    throw badInput('first must be at least 1', { first: ['first must be at least 1'] });
  }
  const take = Math.min(first ?? DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE);
  const field = orderBy?.field ?? 'CREATED_AT';
  const direction = orderBy?.direction ?? 'DESC';
  const sort = SORT_COLUMNS[field];
  if (!sort) throw badInput(`Unknown sort field ${field}`); // unreachable through GraphQL (enum)

  const where = filterConditions(viewer, filter);
  const cursor = after != null ? decodeCursor(after, { field, direction, kind: sort.kind }) : null;

  const dir = direction === 'DESC' ? desc : asc;
  const withSort = (qb) => qb.orderBy(dir(sort.column), dir(posts.id));
  // first + 1: ask for ONE extra row. If it comes back, there IS a next page; we
  // drop it from the response. No second query and no COUNT needed for hasNextPage.
  const withPageSize = (qb) => qb.limit(take + 1);
  const withWhere = (qb, conditions) => qb.where(and(...conditions));

  let pageQuery = db.select().from(posts).$dynamic();
  pageQuery = withWhere(pageQuery, cursor ? [...where, keysetCondition(sort, direction, cursor)] : where);
  pageQuery = withSort(pageQuery);
  pageQuery = withPageSize(pageQuery);

  // Same filter, NO cursor, no order, no limit: how many posts match in total.
  const countQuery = withWhere(db.select({ n: count() }).from(posts).$dynamic(), where);

  return { pageQuery, countQuery, take, field, direction, sort };
}

/**
 * posts(first, after, filter, orderBy) → { edges, pageInfo, totalCount }.
 * Rows are plain post rows; Post field resolvers do the rest as before.
 */
export async function listConnection(args) {
  const { pageQuery, countQuery, take, field, direction, sort } = buildConnectionQuery(args);
  const rows = await pageQuery;

  const hasNextPage = rows.length > take;
  const page = hasNextPage ? rows.slice(0, take) : rows;
  const edges = page.map((post) => ({
    node: post,
    cursor: encodeCursor({ field, direction, sortValue: post[sort.key], id: post.id }),
  }));

  return {
    edges,
    pageInfo: {
      hasNextPage,
      // Forward-only pagination (first/after). The Relay spec allows false here when
      // it can't be computed cheaply; "you came with a cursor, so something was before
      // it" is cheap and true unless that post was deleted meanwhile.
      hasPreviousPage: args.after != null,
      startCursor: edges[0]?.cursor ?? null,
      endCursor: edges.at(-1)?.cursor ?? null,
    },
    // A FUNCTION, not a number: graphql-js's default resolver calls function-valued
    // properties. So the COUNT(*) query runs only if the client selected totalCount.
    totalCount: async () => (await countQuery)[0].n,
  };
}

/** Distinct tags on posts the viewer may see, A–Z (for the feed's tag select). */
export async function listTags(viewer) {
  const rows = await db
    .selectDistinct({ tag: postTags.tag })
    .from(postTags)
    .innerJoin(posts, eq(posts.id, postTags.postId))
    .where(visiblePosts(viewer))
    .orderBy(asc(postTags.tag));
  return rows.map((r) => r.tag);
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

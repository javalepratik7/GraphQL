# Step 9: Relay cursor pagination, filter/sort, infinite scroll, offset admin list

> Theory: GraphQL.md §12 (pagination, filtering, sorting), §14.6 (type policies), §8 (evolving
> a schema); Drizzle.md §15 (`$dynamic()`), §17 (migrations).
> Code: `backend/services/postService.js` (`listConnection`), `utils/cursor.js`,
> `services/likeService.js`, `models/posts.js`, `drizzle/0002`–`0004`;
> `frontend/src/hooks/usePostFeed.js`, `components/InfiniteScroll.jsx`, `FeedFilters.jsx`,
> `services/apolloClient.js`, `hooks/usePostMutations.js`, `pages/AdminUsersPage.jsx`.
> Numbers below were measured on this machine: scripts in `backend/scripts/`, the browser
> parts in headless Chrome over the DevTools protocol (requests by `operationName`).

---

## In simple English

**Two ways to ask for "the next page".**

- **Offset = "skip 20 rows, give me 10."** Like saying "start reading at line 21". Easy, and
  you can jump to page 7. But if someone adds a line at the top while you read, every line
  moves down by one: line 21 is now what used to be line 20, and you read it **twice**.
  If a line is deleted, you **skip** one without noticing.
- **Cursor = "continue after this bookmark."** The bookmark says *which post* you stopped at
  ("the one from 13 Nov 11:26, id 24"). New posts at the top don't move the bookmark: the
  next page is still "everything older than post 24". It can't jump to page 7, but it never
  repeats or skips, and it's just as fast on page 500 as on page 1.

**Why do bookmarks survive new posts?** An offset counts *positions*, and positions change
when the list changes. A cursor remembers a *value* (the date, the like count, the title)
plus the id, and values don't change when other rows are added. "Older than post 24" means
the same thing before and after someone publishes.

**The tie-breaker.** Sorting by likes, 23 posts have exactly 4 likes. A bookmark that only
says "4 likes" can't tell where you stopped inside that group. So every bookmark also
carries the post's **id**: "4 likes, and among those, id below 28".

**Sorting by likes needs a stored number.** "How many likes" is normally counted from the
likes table. To sort by it, MySQL would have to count the likes of *every* post on *every*
page request. So each post now keeps its own `like_count`, updated whenever someone likes or
unlikes. That's **denormalization**: storing a copy of something you could compute, to make
reading fast.

**On the client, the cache must know which pages belong together.** Page 2 of "#react"
must be glued to page 1 of "#react", not to page 1 of "all posts". `keyArgs` tells Apollo:
"a different `filter` or `orderBy` is a different list; a different `after` is the same list,
continued."

---

## 1. Offset vs cursor: my duplicate demo (`npm run demo:offset`)

Page 1, then someone publishes a post, then page 2. Same 5-per-page feed both times:

```
── OFFSET: LIMIT 5 OFFSET (page - 1) * 5 ─────────────────────────────
   page 1 (OFFSET 0)
     p29   N+1 queries: spot them early
     p28   Dark mode done right
     p26   Writing a seed script you can trust
     p25   Rate limiting a public API
     p24   Apollo Client cache basics

   ✎ meanwhile, "New post (offset demo)" (p31) is published

   page 2 (OFFSET 5)
     p24   Apollo Client cache basics   ← DUPLICATE (already on page 1)
     p23   CORS explained once and for all
     ...
── CURSOR: posts(first: 5, after: endCursor) ───────────────────────────
   page 1 (no cursor)   p29 p28 p26 p25 p24
   endCursor = eyJmIjoiQ1JFQVRFRF9BVCIsImQiOiJERVNDIiwidiI6IjIwMjYtMTEtMTNUMTE6MjY6MzAuODkzWiIsImlkIjoyNH0
             = {"f":"CREATED_AT","d":"DESC","v":"2026-11-13T11:26:30.893Z","id":24}

   ✎ meanwhile, "New post (cursor demo)" (p31) is published

   page 2 (after endCursor)   p23 p22 p21 p20 p19

Result: OFFSET showed 1 duplicate(s); CURSOR showed 0.
```

| | Offset (`adminUsers`) | Cursor (`posts`) |
|---|---|---|
| Request | `page: 3, pageSize: 20` → `LIMIT 20 OFFSET 40` | `first: 20, after: "<cursor>"` → `WHERE (col, id) after cursor LIMIT 21` |
| Insert/delete while paging | duplicates / skips (above) | stable |
| Deep pages | MySQL reads and throws away all skipped rows | seeks straight to the cursor (§7) |
| "Page 7 of 12", jump to page | yes | no (only "next") |
| Good for | small admin tables, search results with page numbers | feeds, infinite scroll, anything that changes while you read |

The admin page `/admin/users` uses offset on purpose: numbered pages, `total`, and Back/Forward
through `?page=2`. Measured in the browser: page 1 → page 2 sent `AdminUsers(page 2, size 3)`;
back to page 1 sent **nothing** (each `(page, pageSize)` is its own cache entry, the default
`keyArgs` = all arguments, which is exactly right for numbered pages).

---

## 2. The connection shape, annotated (a real response)

```graphql
{ posts(first: 2, orderBy: { field: LIKES, direction: DESC }) {
    totalCount pageInfo { hasNextPage hasPreviousPage startCursor endCursor }
    edges { cursor node { id title likeCount } } } }
```

```jsonc
{
  "data": {
    "posts": {                          // PostConnection: one PAGE of a list
      "totalCount": 26,                 // all matching posts, all pages (one COUNT query, only if selected)
      "pageInfo": {
        "hasNextPage": true,            // we asked for first + 1 = 3 rows and got 3 → more exist
        "hasPreviousPage": false,       // no `after` was sent: this is the first page
        "startCursor": "eyJmIjoiTElLRVMiLCJkIjoiREVTQyIsInYiOjQsImlkIjoyOX0",
        "endCursor":   "eyJmIjoiTElLRVMiLCJkIjoiREVTQyIsInYiOjQsImlkIjoyOH0"
                                        // send this as `after` for page 2
                                        // = base64url({"f":"LIKES","d":"DESC","v":4,"id":28})
      },
      "edges": [                        // edge = node + its own bookmark
        { "cursor": "eyJ…6Mjl9",        // {"f":"LIKES","d":"DESC","v":4,"id":29}
          "node": { "id": "p29", "title": "N+1 queries: spot them early", "likeCount": 4 } },
        { "cursor": "eyJ…6Mjh9",        // {"f":"LIKES","d":"DESC","v":4,"id":28}  ← same cursor as endCursor
          "node": { "id": "p28", "title": "Dark mode done right", "likeCount": 4 } }
      ]
    }
  }
}
```

- **Why `edges` and not just `[Post]`?** Each item gets its own cursor (resume after *any*
  item, not only the last), and an edge can carry data about the *relationship*, e.g.
  `FriendEdge.since`. `pageInfo` holds facts about the page, not about any post.
- **The cursor is opaque.** It's base64url of JSON, so anyone *can* decode it; the encoding
  only says "don't build or parse this". The server can change the format any time.
  The cursor records **which sort** it belongs to: a LIKES cursor sent with orderBy CREATED_AT
  gets `BAD_USER_INPUT: This cursor belongs to orderBy LIKES DESC, not CREATED_AT DESC`.
  Without that check, `created_at < 4` would silently return nonsense.
- **Junk cursors are user input.** `after: "not-a-cursor"` → `BAD_USER_INPUT: Invalid cursor`.
  A forged cursor with `"v": "1 OR 1=1"` for a date sort → `Invalid cursor` (it must parse as a
  date). Even if it got through, it would be a `?` parameter, never SQL text.
- **`first` is capped at 50.** `first` comes from the client. Without a cap,
  `posts(first: 1000000)` reads and serializes the whole table in one request: slow for
  everyone, an easy denial of service. Measured with 206 posts: `first: 500` → **50** edges,
  `hasNextPage: true`. `first: 0` → `BAD_USER_INPUT`. (Clamping instead of rejecting is what
  GitHub and Shopify do; either is fine if documented.)
- **`hasPreviousPage`** is `true` when you came with a cursor. The Relay spec allows `false`
  when it can't be computed cheaply during forward pagination; "you came with a bookmark, so
  something was before it" is cheap.
- **`totalCount` is a function on the server.** `listConnection` returns
  `totalCount: async () => …`; graphql-js's default resolver *calls* function-valued
  properties. So the `COUNT(*)` runs only when a client selects `totalCount`.

### The breaking change, and how a real API would roll it out

`posts: [Post!]!` became `posts(...): PostConnection!`. Every existing client selecting
`posts { id }` now gets a validation error. In a public API you'd never just change it (§8):

1. **Add** a new field next to the old one: `postsConnection(first, after, filter, orderBy): PostConnection!`.
2. **Deprecate** the old one: `posts(...): [Post!]! @deprecated(reason: "Use postsConnection (cursor pagination). Removed after 2027-06-01.")`.
   Sandbox and codegen now warn everyone who uses it; nothing breaks.
3. **Measure** who still calls `posts` (Apollo Studio field usage, or log `info.fieldName` +
   client name header) and help those clients move.
4. **Remove** it when usage is zero (or after the announced date). Optionally re-add `posts`
   later with the new type, as a second migration, if you want the short name back.

Here we own both client and server, and the step's point is the new shape, so we just changed it.

---

## 3. How the keyset condition works (with the tie-breaker)

```js
// services/postService.js
function keysetCondition({ column }, direction, { sortValue, id }) {
  const after = direction === 'DESC' ? lt : gt;
  return or(after(column, sortValue), and(eq(column, sortValue), after(posts.id, id)));
}
// + .orderBy(dir(column), dir(posts.id)).limit(first + 1)
```

For `orderBy LIKES DESC` after the bookmark `{ v: 4, id: 28 }`:

```sql
WHERE … AND (like_count < 4                  -- fewer likes: certainly after the bookmark
          OR (like_count = 4 AND id < 28))   -- same likes: the id decides (tie-breaker)
ORDER BY like_count DESC, id DESC            -- the SAME pair, the SAME direction
LIMIT 11                                     -- first + 1: the 11th row only says "there's more"
```

Picture the list sorted by `(like_count, id)`: `(4,29) (4,28) | (4,26) (4,25) … (3,x) …`.
The bookmark is a point *between* two entries, and the condition is "everything to the right
of that point". `ORDER BY` and `WHERE` must use the **same columns in the same direction**, or
"after" in one doesn't mean "after" in the other.

**Without the id:** page 1 ends at a post with 4 likes. `like_count < 4` would **skip** the
other 4-like posts; `like_count <= 4` would **repeat** them. With 23 of 26 posts at 4 likes,
almost every page boundary falls inside a tie.

**Verified:** a script paged through every combination of 6 sorts × 4 filters × 2 viewers
(anonymous, Rohan) with page sizes 2–5 and compared against the expected order: 48/48 OK, 0
duplicates, page totals = `totalCount`, ordered. In the browser, "Most liked" scrolled to the end
showed 26 cards, 26 unique, likes `4 4 4 … 4 3 3 2` (non-increasing across 3 requests).

### Row constructor vs expanded OR

MySQL also accepts `(like_count, id) < (4, 28)`. It means exactly the same (same rows,
checked), and it's shorter. But I measured it with 20 000 posts and the index
`(status, like_count, id)`, at a cursor deep in the list (row 15 000):

| Condition | EXPLAIN `type` | Rows read | Time |
|---|---|---|---|
| `(like_count, id) < (8, 7754)` | `ref` (index used only for `status`) | **15 012** | 14.7 ms |
| `like_count < 8 OR (like_count = 8 AND id < 7754)` | `range` (index used to SEEK to the cursor) | **11** | 0.03 ms |

MySQL 8.0's range optimizer turns the OR form into two index ranges and seeks; the row
comparison is only applied as a filter while walking the index from the top. That walk
gets slower the deeper you scroll, the same weakness as OFFSET. Also, the row form
only works when both columns go the same direction. So we write the OR form.

---

## 4. ORDER BY: a whitelist of column objects

```js
const SORT_COLUMNS = {
  CREATED_AT: { column: posts.createdAt, kind: 'date',   key: 'createdAt' },
  LIKES:      { column: posts.likeCount, kind: 'int',    key: 'likeCount' },
  TITLE:      { column: posts.title,     kind: 'string', key: 'title' },
};
const sort = SORT_COLUMNS[orderBy.field];               // enum value → Drizzle column object
query.orderBy(dir(sort.column), dir(posts.id));
```

Why so strict? **Values** go to MySQL as `?` placeholders, so user text can't change the query.
But `ORDER BY` names a **column**, an identifier, and identifiers can't be placeholders:
`ORDER BY ?` with `'title'` sorts by the constant string `'title'` (every row equal), not by the
column. So the only way to sort by a column the client picks is to put its name into the SQL
text, e.g. `sql.raw(args.sortBy)`, which is SQL injection:

```
sortBy = "(SELECT IF(SUBSTR(password_hash,1,1)='$', SLEEP(3), 0) FROM users LIMIT 1)"
```

A slow response would then leak password hashes one character at a time. With the enum,
GraphQL rejects anything but `CREATED_AT | LIKES | TITLE` before our code runs, and the map
turns those three into column objects. No user text ever reaches `ORDER BY`.
`kind` and `key` tell the cursor how to store and validate the sort value.

---

## 5. Building the query with `$dynamic()`

Drizzle normally lets you call each builder method once, in order (`.where()` once,
`.orderBy()` once), and TypeScript enforces it. `.$dynamic()` switches that off so small
helpers can each add their piece:

```js
let pageQuery = db.select().from(posts).$dynamic();
pageQuery = withWhere(pageQuery, cursor ? [...where, keysetCondition(sort, direction, cursor)] : where);
pageQuery = withSort(pageQuery);       // orderBy(dir(col), dir(id))
pageQuery = withPageSize(pageQuery);   // limit(first + 1)

const countQuery = withWhere(db.select({ n: count() }).from(posts).$dynamic(), where);  // same filter, no cursor/order/limit
```

The filter is an array; `and(...)` drops `undefined`, so a filter that wasn't sent disappears:

```js
[ visiblePosts(viewer),                              // step 6: drafts only for their author / admins
  status   ? eq(posts.status, status)       : undefined,
  authorId ? eq(posts.authorId, authorId)   : undefined,
  ftQuery  ? matchPosts(ftQuery)            : undefined,   // step 3's FULLTEXT MATCH … AGAINST
  tag      ? exists(db.select(…).from(postTags).where(and(eq(postTags.postId, posts.id), eq(postTags.tag, tag)))) : undefined ]
```

(Calling `.where()` twice on a dynamic query **replaces** the first one; it doesn't AND them.
That's why all conditions are collected first and passed once.)

**Tag via EXISTS, not JOIN.** `innerJoin(postTags)` returns one row **per matching tag row**.
With one tag that's harmless (the primary key `(post_id, tag)` allows one row), but the day
the filter becomes `tags: ["react", "css"]`, a post with both tags comes back **twice**: the
page has a duplicate and one post too few, and `COUNT(*)` is too high. A JOIN then needs
`DISTINCT`/`GROUP BY`. `EXISTS` asks "is there at least one?" and returns each post once.

### The final SQL for one request (`.toSQL()`)

Rohan, page 2 of `filter: { tag: "graphql", search: "schema", status: PUBLISHED }`,
`orderBy: LIKES DESC`, `first: 3`:

```sql
select `id`, `author_id`, `title`, `body`, `status`, `like_count`, `created_at`, `updated_at`
from `posts`
where ((`posts`.`status` = ? or `posts`.`author_id` = ?)              -- visiblePosts(Rohan)
  and `posts`.`status` = ?                                          -- filter.status
  and MATCH(`posts`.`title`, `posts`.`body`) AGAINST(? IN BOOLEAN MODE)   -- filter.search
  and exists (select `post_id` from `post_tags`
              where (`post_tags`.`post_id` = `posts`.`id` and `post_tags`.`tag` = ?))  -- filter.tag
  and (`posts`.`like_count` < ? or (`posts`.`like_count` = ? and `posts`.`id` < ?)))   -- after
order by `posts`.`like_count` desc, `posts`.`id` desc
limit ?
params: ["PUBLISHED",2,"PUBLISHED","+schema*","graphql",4,4,12,4]
```

`status = ?` appears twice (visibility + filter). Harmless: the same cheap check twice, and the
EXPLAIN in §7 still seeks on the `(status, …)` indexes.
`npm run db:explain-feed` prints this kind of SQL for the logged-out feed and EXPLAINs it.

---

## 6. Denormalized `likeCount`, with a custom backfill migration

**Why store a count?** To sort by likes without it, every page request needs

```sql
SELECT p.*, COUNT(l.user_id) AS n FROM posts p LEFT JOIN likes l ON l.post_id = p.id
WHERE p.status = 'PUBLISHED' GROUP BY p.id ORDER BY n DESC, p.id DESC LIMIT 11
```

That counts the likes of **every** published post, then sorts all of them, on every scroll.
No index can help: `n` doesn't exist until the query has counted. And the keyset condition
`n < 4` would need `HAVING` over the whole aggregate. A stored, indexed `like_count` turns it
into an index seek (§7). Cost: two copies of the truth that must agree. `likes` stays the
source of truth; `like_count` is a cache of it.

**Schema change → generate → custom migration → migrate:**

```js
// models/posts.js
likeCount: int({ unsigned: true }).notNull().default(0),
```

```
npm run db:generate                                    → drizzle/0002_posts_like_count.sql
    ALTER TABLE `posts` ADD `like_count` int unsigned DEFAULT 0 NOT NULL;
npx drizzle-kit generate --custom --name=backfill_like_count   → drizzle/0003_backfill_like_count.sql (empty)
npm run db:migrate
```

```sql
-- 0003_backfill_like_count.sql: one set-based statement, not a loop in JS
UPDATE `posts` AS p
JOIN (SELECT `post_id`, COUNT(*) AS n FROM `likes` GROUP BY `post_id`) AS l ON l.`post_id` = p.`id`
SET p.`like_count` = l.n;
```

Checked after migrating: `SUM(like_count) = 100 = COUNT(*) FROM likes`, 0 posts whose count
differs. Raw SQL doesn't run Drizzle's `$onUpdate`, so `updated_at` stays put. The seed
inserts likes directly, so it runs the same UPDATE afterwards.

**Keeping it in sync (`likeService.toggle`)**, in the same transaction as the like row:

```js
const [deleted] = await t.delete(likes).where(mine);
if (deleted.affectedRows === 1) return bumpLikeCount(t, postId, -1);   // a like really disappeared
try { await t.insert(likes).values({ userId, postId }); }
catch (e) { if (isDuplicateKey(e)) return; throw e; }                    // already liked: count unchanged
await bumpLikeCount(t, postId, +1);                                       // a like really appeared

// bumpLikeCount: UPDATE posts SET like_count = like_count + 1, updated_at = updated_at WHERE id = ?
```

- **Atomic in SQL, not read-modify-write in JS.** Measured: 20 concurrent "+1"s on one post.
  `SELECT like_count` → add 1 in JS → `SET like_count = 5`: **4 → 5** (19 of 20 lost; they all
  read 4). `SET like_count = like_count + 1`: **4 → 24**, none lost. MySQL evaluates the
  expression while holding the row lock, so concurrent increments queue up.
- **Only when a row really changed (`affectedRows`).** Step 4's insert used
  `ON DUPLICATE KEY UPDATE user_id = user_id` so a double click wasn't an error. I measured its
  `affectedRows` on a duplicate: **1**, the same as a real insert. mysql2 connects with the
  `FOUND_ROWS` flag, which reports "rows matched" instead of "rows changed" (`INSERT IGNORE`
  gave 0). Counting on it would add a like that never happened. So: plain INSERT, and a
  duplicate-key error means "already liked, change nothing". In MySQL a failed statement only
  undoes itself, not the transaction.
- **`updatedAt: sql\`${posts.updatedAt}\``** keeps `updated_at` as it is. Without it Drizzle's
  `$onUpdate` stamps `now()`, and a like looks like an edit.

Measured over HTTP as Meera on p7: `like_count 4 → 3 → 4`, real count always equal,
`updated_at` unchanged; then 10 parallel toggles: no errors, still equal. In the browser, liking
p26 on "Most liked": card 4 → 3, MySQL `{ like_count: 3, real_count: 3 }`.

`Post.likeCount` now just returns the column (default resolver). Step 5's `likeCountByPost`
DataLoader is gone: 0 queries instead of 1 per list.

---

## 7. Indexes and EXPLAIN

One index per sort the feed offers, shaped `(equality filter, sort column, id)`:

```js
index('posts_status_created_at_id_idx').on(t.status, t.createdAt, t.id),   // existed since step 3
index('posts_status_like_count_id_idx').on(t.status, t.likeCount, t.id),   // new
index('posts_status_title_id_idx').on(t.status, t.title, t.id),            // new
```

`status = 'PUBLISHED'` fixes the first column; inside it, entries are already in
`(sort column, id)` order. MySQL **seeks** to the cursor and reads 11 entries, forwards or
backwards. No sorting, no matter how deep you scroll. `npm run db:generate` →
`0004_feed_sort_indexes.sql` (two `CREATE INDEX`), `npm run db:migrate`.

**First surprise: on the seed data, every plan was a table scan,** even CREATED_AT, which
had its index since step 3: `type: ALL, key: null, rows: 30, Using filesort`. Reading 30
rows is cheaper than using an index, and the optimizer knows it. EXPLAIN on toy data says
nothing about production. So `npm run db:bulk-posts` adds 20 000 posts (and `-- --remove`
deletes exactly those again), then `npm run db:explain-feed` EXPLAINs **page 2** (with the
cursor) of the logged-out feed:

**Without a matching index** (LIKES before migration 0004; CREATED_AT with `--no-index`):

```
orderBy CREATED_AT DESC, IGNORE INDEX (posts_status_created_at_id_idx)
type: ALL   key: null   rows: 20022   Extra: Using where; Using filesort
-> Limit: 11 row(s)  (actual time=14.6..14.6 rows=11)
    -> Sort row IDs: posts.created_at DESC, posts.id DESC, limit input to 11 row(s) per chunk
        -> Filter: (status = 'PUBLISHED' and (created_at < … or (created_at = … and id < 19)))  (rows=18016)
            -> Table scan on posts  (actual time=0.018..9.38 rows=20030)

orderBy LIKES DESC, before 0004
type: ref   key: posts_status_created_at_id_idx   rows: 10011   Extra: Using index condition; Using where; Using filesort
-> Limit: 11 row(s)  (actual time=22.9..22.9 rows=11)
    -> Sort row IDs: posts.like_count DESC, posts.id DESC, limit input to 11 row(s) per chunk
        -> Filter: ((like_count < 49) or ((like_count = 49) and (id < 19386)))  (rows=18016)
            -> Index lookup on posts using posts_status_created_at_id_idx (status='PUBLISHED')  (rows=18026)
```

(For LIKES the only usable index was the CREATED_AT one, and only for `status = …`. It still
read all 18 026 published rows, then sorted them to keep 11.)

**With the indexes:**

```
orderBy LIKES DESC
type: range   key: posts_status_like_count_id_idx   rows: 10373   Extra: Using index condition; Backward index scan
-> Limit: 11 row(s)  (actual time=0.0118..0.031 rows=11)
    -> Index range scan on posts using posts_status_like_count_id_idx
       over (status = 'PUBLISHED' AND like_count < 49) OR (status = 'PUBLISHED' AND like_count = 49 AND id < 19386) (reverse)
       (actual time=0.0116..0.0303 rows=11)

orderBy TITLE ASC
type: range   key: posts_status_title_id_idx   Extra: Using index condition          ← forward scan
-> Index range scan … over (status = 'PUBLISHED' AND title = 'Caching notes #1007' AND 1038 < id)
                          OR (status = 'PUBLISHED' AND 'Caching notes #1007' < title)   (rows=11)

orderBy CREATED_AT DESC
type: range   key: posts_status_created_at_id_idx   Extra: Using index condition; Backward index scan   (rows=11, 0.035 ms)
```

| Sort | Without index | With index |
|---|---|---|
| CREATED_AT | `ALL` + filesort, 20 030 rows read, 14.6 ms | `range`, 11 rows, 0.04 ms |
| LIKES | `ref` + filesort, 18 026 rows read, 22.9 ms | `range`, 11 rows, 0.03 ms |
| TITLE | `ref` + filesort, 18 026 rows read, 26.3 ms | `range`, 11 rows, 0.03 ms |

How to read it: **`type`** ALL = every row, ref = all rows with one key value, range = a slice of
the index; **`Using filesort`** = a sort step after reading (the index didn't give the order);
**`Backward index scan`** = DESC read from the end of an ASC index (no sort step needed);
`rows` in EXPLAIN is an estimate, `rows=` in EXPLAIN ANALYZE is what really happened.

Not covered by an index: the logged-in feed without a status filter
(`status = 'PUBLISHED' OR author_id = ?` can't use the `status` prefix as one range), and
search + sort (FULLTEXT finds the matches, then a filesort, fine for a few hundred matches).
The React feed always sends `status: PUBLISHED`, so it stays on the indexed path.

---

## 8. Client: relayStylePagination + keyArgs (the bug I saw without `filter`)

```js
// services/apolloClient.js
typePolicies: {
  Query: { fields: { posts: relayStylePagination(['filter', 'orderBy']) } },
  User:  { fields: { posts: relayStylePagination() } },
}
```

`relayStylePagination` supplies a **merge** (a page fetched *with* `after` is appended after the
edge whose cursor equals `after`; a page *without* `after` replaces the list) and a **read**
(returns the merged edges, skipping evicted posts, plus `pageInfo` and `totalCount`).
**keyArgs** = the arguments that make a *different list*; the rest (`first`, `after`) are
pagination arguments merged *into* that list. Cache keys with the fix:

```
posts:{"filter":{"status":"PUBLISHED"},"orderBy":{"direction":"DESC","field":"CREATED_AT"}}
posts:{"filter":{"status":"PUBLISHED","tag":"react"},"orderBy":{"direction":"DESC","field":"CREATED_AT"}}
```

**The bug: `relayStylePagination(['orderBy'])`** (the dev panel's "keyArgs bug" switch). Only
ONE key exists for all filters: `posts:{"orderBy":{…}}`. Measured:

| Action | Shown | Requests |
|---|---|---|
| open `/` | "Latest posts, 10 of 26": p29, p28, p26… | `GetFeed` |
| choose #react | "Posts tagged #react, **10 of 26**": p29, p28, p26… (**not** react posts) | **none** |
| open `/?tag=react` fresh, then clear the tag | "Latest posts, **4 of 4**, You're all caught up": p24, p21, p13, p10 | **none** |
| open `/`, choose #css, scroll | "Posts tagged #css, **12 of 3**": p29 … p19 (unfiltered) + p17, p6 | `GetFeed{"tag":"css"}+after` |

Cache-first looked up "posts with this orderBy", found a list, and was happy, so no request
was sent. The filter change was silently ignored and the heading lied. Scrolling made it worse:
`fetchMore` sent the **css** filter with the **unfiltered** list's `endCursor` (p19), got the css
posts older than p19 (p17, p6; the third, p28, is newer, so it never appears), and the merge
appended them to the unfiltered list. `totalCount` came from the css page: "12 of 3".

**With `['filter', 'orderBy']`:** choosing #react → `GetFeed{"tag":"react"}`, "4 of 4"; back to
all → the 10 cached posts, **0 requests**; Back button → #react again, **0 requests**.

`User.posts` needs no keyArgs: its only arguments are `first`/`after`, and the list already
lives on its own object (`User:u2.posts`).

**Building variables consistently matters too.** `{ tag: null }` and `{}` are *different* cache
keys, so `services/feedParams.js` builds `filter` and `orderBy` the same way every time (empty
values left out, `orderBy` always complete), from the URL.

### The React side

- **`usePostFeed`** wraps `useQuery(GET_FEED, { notifyOnNetworkStatusChange: true })` and
  `fetchMore({ variables: { after: pageInfo.endCursor } })`. `networkStatus === NetworkStatus.fetchMore`
  shows "Loading more…" under the posts that are already there. A ref blocks a second
  `fetchMore` before React re-renders (the sentinel can fire twice).
- **`InfiniteScroll`** puts an invisible sentinel `<div>` after the last card. An
  `IntersectionObserver` (300px early) calls `loadMore`. After each page the observer is
  recreated; a new observer reports the current state once, so a still-visible sentinel loads
  the next page too. "Load more" button as fallback; "You're all caught up" when
  `hasNextPage` is false.
- **`FeedFilters`**: search (debounced 300 ms), tag select (from `Query.tags`), sort select
  (Newest, Oldest, Most liked, Title A–Z). Everything lives in the URL; the first keystroke of
  a search **pushes** a history entry, refining it **replaces** it (Back doesn't replay each word).

Measured in the browser:

```
open /          → GetTags, GetFeed{status:PUBLISHED}, GetMe        "Latest posts 10 of 26"
scroll ×6       → GetFeed …+after, GetFeed …+after                  26 cards, 26 unique, "You're all caught up", "26 of 26"
type "graphql"  → ONE GetFeed{search:"graphql"} for 7 keystrokes   URL ?search=graphql
Back            → URL "", input cleared, 0 requests
refresh on ?tag=react → the react list again (state from the URL)
```

---

## 9. Step 8's cache updates, for connections

| Mutation | Step 8 | Step 9 | Measured |
|---|---|---|---|
| create post | `refetchQueries: [{ query: GET_FEED, variables: { tag: null } }]` | `cache.modify` on **every** cached `posts(...)` variant + the author's `User.posts` | requests: `CreatePost` only. `/` → p45 on top, "11 of 27", 0 requests; `/?tag=react` → p45 on top, 0 requests; `/?sort=likes` → 1 `GetFeed` (dropped, see below); profile → p45 on top, "Your posts (12)", 0 requests |
| delete post | evict + gc | evict + gc **+ fix `totalCount`** in the lists that held it | requests: `DeletePost` only; gone from `/`, `#react`, profile; counts back to 26 / 4 / 11; `Post:p45` not in the cache |
| publish | evict `ROOT_QUERY.posts` | unchanged (every variant is dropped and refetches when shown) | |
| like | optimistic, automatic | unchanged (`likeCount` is a field of `Post:pX`) | |

For a new post, the modifier gets each variant's `storeFieldName`, parses its `filter`/`orderBy`
and decides:

```
draft in a status: PUBLISHED list, or another tag/author  → leave the list alone
newest first                                              → prepend the edge, totalCount + 1
oldest first                                              → append only if the end is loaded (else it arrives with the last page)
search, Most liked, Title A–Z                             → DELETE that entry: it refetches when shown
```

The new edge gets `cursor: ''`: the client can't compute the server's (opaque) cursor. That's
fine because a prepended edge is never the one we continue *after*: `pageInfo.endCursor` is
stored separately, and the read function skips empty cursors.

**Why refetchQueries is often the pragmatic choice:** this code duplicates the server's filter and
sort rules in the browser (status, tag match, author, position). If the two ever disagree,
the UI shows a post where the server wouldn't. A refetch of a connection also only refreshes its
**first** page (30 scrolled posts collapse to 10), and with many filtered lists you'd refetch only
the one you name. "Evict all `posts` lists and refetch what's on screen" costs a few requests
but has no duplicated rules. Here the rules are few and stable, so `cache.modify` wins: 0 requests.

---

## Other changes

- **`User.posts(first, after)`** is a connection (same `listConnection` with `authorId` fixed).
  Step 5's `postsByAuthor` DataLoader is gone: it loaded *all* posts of many authors at once,
  which doesn't combine with "10 per author, after this cursor". One query per profile is fine;
  `users { posts(first: 3) }` would be N+1 again. Batching that needs
  `ROW_NUMBER() OVER (PARTITION BY author_id ORDER BY …)` (MySQL 8 window functions).
- **`Query.tags`** for the tag select: distinct tags of posts the viewer may see (logged out,
  `realtime`, used only on a draft, isn't listed).
- **`adminUsers(page, pageSize): UserPage! @auth(requires: ADMIN)`**: `.limit().offset()` + a
  `count()`, `ORDER BY id` so the order is fully defined. `npm run test:auth`: 85 passed (5 new
  rows: anon → UNAUTHENTICATED, reader/author → FORBIDDEN, admin → ok).
- **FULLTEXT helpers** moved to `utils/fulltext.js` (shared by `search` and `filter.search`).
- Bug found while testing: `posts(filter: null)` crashed: a JS default parameter (`= {}`)
  only replaces `undefined`, and GraphQL passes an explicit `null`. Now `filter ?? {}`.

---

## Quiz

1. You're on page 2 of the feed with OFFSET pagination when two posts are **deleted** from page 1.
   What goes wrong on page 3, and why can't that happen with `after: endCursor`?
2. The feed is sorted by `LIKES DESC` and page 1 ends on a post with 4 likes and id 28.
   Write the WHERE condition for page 2. What happens with `like_count < 4` alone, and what with
   `like_count <= 4`?
3. A teammate wants `orderBy: String` so the client can sort by any column, implemented as
   `.orderBy(sql.raw(args.orderBy))`. Why can't they just use a `?` placeholder, what's the risk,
   and what does Inkwell do instead?
4. Why is `like_count` updated with `sql\`${posts.likeCount} + 1\`` inside the like's transaction,
   and only when `affectedRows` says a like row really changed? Give one concrete way each
   alternative (read-modify-write in JS; updating on every toggle) corrupts the number.
5. With `relayStylePagination(['orderBy'])` you open `/?tag=react` and then clear the tag. What do
   you see, how many requests are sent, and why? What does adding `'filter'` to keyArgs change in
   the cache?

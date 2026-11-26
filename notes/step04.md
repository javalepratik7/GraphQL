# Step 4: Mutations, input types, zod validation, Drizzle transactions, error codes

> Theory: GraphQL.md §5.2 (mutations), §4.6 (input types), §11.3–§11.6 (errors), §14.4
> (cache after mutations). Drizzle.md §6 (CRUD), §11 (transactions), §12 (upserts), §19
> (drizzle-zod), §20 (gotchas).
> Operations: [backend/docs/operations-step04.graphql](../backend/docs/operations-step04.graphql).

---

## In simple English

**Queries read, mutations write.** Technically both are just fields with resolvers. The
difference is a promise: a query must not change anything, while a mutation is *expected*
to. So clients may retry or cache queries freely, and GraphQL runs a document's top-level
mutations **one after another**, so "like, then unlike" happens in that order.

**Why inputs are separate types.** What you *send* is not what you *get back*. A new post
has no `id`, no `author` (that's you), no `commentCount`, and no `excerpt(length:)`. Output
types can also contain fields with arguments and cycles (`Post.author.posts…`), which make
no sense as input. So GraphQL has `input` types: plain bags of values, and nothing else.

**Why `String!` isn't enough validation.** `String!` only says "there is a string". `""`,
`"  "`, `"x"`, a 2 MB essay, and a tag like `"<script>"` are all valid `String!`s. The real
rules (3–120 characters, at most 5 tags, only `a–z 0–9 -`) are business rules. They're
checked in the services with **zod**, before anything touches the database.

**What a transaction is.** "Create a post" is really two writes: the post row, then its
tag rows. If the server crashed in between, you'd have a post without tags. A transaction
wraps several writes into **all or nothing**: either everything commits, or MySQL undoes
everything as if it never happened.

---

## Query vs mutation

| | Query | Mutation |
|---|---|---|
| Root type | `type Query` | `type Mutation` (declared empty in `base.js`, then `extend type Mutation` per feature) |
| Side effects | none (by contract) | expected |
| Top-level fields run | **in parallel** | **serially, in document order** (§5.2) |
| HTTP | POST (or GET for caching) | POST only |

Proof from the log (`LOG_RESOLVERS=true DB_LOG=true`):

```
── mutation LikeTwo                         ── query ReadTwo
→ Mutation.toggleLike [a]                   → Query.post [a]
[sql] begin                                 → Query.post [b]      ← b starts before a's SQL ran
[sql] delete from `likes` …                 [sql] select … where `posts`.`id` = ?  [31]
[sql] insert into `likes` … on duplicate…   [sql] select … where `posts`.`id` = ?  [1]
[sql] commit
→ Mutation.toggleLike [b]                   ← b starts only after a committed
[sql] begin
[sql] delete from `likes` …
[sql] commit
```

## Input vs output types

```graphql
input CreatePostInput {            type Post implements Node {
  title: String!                     id: ID!                     ← server decides
  body: String!                      title: String!
  tags: [String!] = []               tags: [String!]!
  status: PostStatus = DRAFT         status: PostStatus!
}                                    author: User!               ← you, from context
                                     excerpt(length: Int): String!  ← args: output only
                                     commentCount: Int!          ← computed
                                   }
```

- `UpdatePostInput` has **every field optional**, so `updatePost(id, input: { title: "…" })` is a
  partial update. The SQL proves only the sent column changes:
  `update posts set title = ?, updated_at = ? where id = ?`. No tag queries ran.
- **Absent ≠ null.** An absent field means "don't touch". `title: null` is rejected
  (`expected string, received null`) because the column is NOT NULL. In `updateProfile`,
  `bio: null` is *allowed* and means "clear it".
- **Why select fields back after a mutation:** the client cache (§14.4) stores objects by
  `__typename + id`. Returning `id title status tags createdAt` lets Apollo Client update
  every screen showing that post without a refetch. A *new* post still has to be added to
  lists by hand (step 7).

## The validation layers

| Layer | Checks | Example rejection | Code / HTTP | Resolver ran? |
|---|---|---|---|---|
| 1. GraphQL **parse/validate** | syntax, fields exist, argument types | `createPost(input: { titel: "x" })` | `GRAPHQL_VALIDATION_FAILED` / 400 | no |
| 2. GraphQL **variable coercion** | `$input` matches `CreatePostInput` | missing `title`; `tags: 5` | `BAD_USER_INPUT` / 400 | **no** (0 resolvers in the log) |
| 3. **zod** in services | business rules: lengths, tag format, max 5, at least one field | `title: "Hi"`, 6 tags | `BAD_USER_INPUT` + `fieldErrors` / 200 | yes, but **0 writes** |
| 4. **permissions** in services | who may do it | reader creates a post; Kavya edits Rohan's post | `FORBIDDEN` / 200 | yes |
| 5. **MySQL constraints** | NOT NULL, UNIQUE/PK, FOREIGN KEY, ENUM | comment on post 99999 (FK) | `NOT_FOUND` / `CONFLICT` via `dbErrors.js` | yes |

Gotcha found in layer 2: `tags: "x"` is **accepted**. GraphQL input coercion turns a single
value into a one-item list, so it became `["x"]`.

Layer 3 output:

```json
{ "errors": [{ "message": "Invalid input", "path": ["createPost"],
    "extensions": { "code": "BAD_USER_INPUT",
      "fieldErrors": { "title": ["Title must be at least 3 characters"], "tags": ["At most 5 tags"] } } }],
  "data": null }
```

zod also **cleans** the input: `.trim()`, and tags are `.toLowerCase()`d and de-duplicated, so
`["GraphQL", "mysql", "graphql"]` was stored as `["graphql", "mysql"]`.

### drizzle-zod vs our own schema (`npm run db:show-sql`)

```
createInsertSchema(posts) keys: id, authorId, title, body, status, createdAt, updatedAt
CreatePostSchema keys:          title, body, tags, status

Same GraphQL input {"title":"Hi","body":"x","tags":["GraphQL","graphql"]}
  drizzle-zod: rejected: authorId: expected number, received undefined
  ours:        rejected: title: Title must be at least 3 characters
```

`createInsertSchema` describes a **table row**:
- it wants `authorId`, which the client must never choose;
- it knows nothing about `tags`, which live in another table;
- its only rule for `title` is `varchar(120)`.

A GraphQL input is the shape the *client* sends, so we write that schema ourselves.
drizzle-zod is great when the API input *is* the row (simple admin CRUD).

## Drizzle transactions

```js
const id = await tx.transaction(async (t) => {
  const [{ id: postId }] = await t.insert(posts).values({...}).$returningId();
  await t.insert(postTags).values(tags.map((tag) => ({ postId, tag })));
  return postId;              // callback finished → COMMIT
});                           // callback threw     → ROLLBACK, error rethrown
```

- `tx.rollback()` also rolls back (it throws internally).
- **Use `t` inside, never `db`.** A query through `db` runs on another pooled connection,
  outside the transaction.
- **One connection per transaction.** `BEGIN … COMMIT` is state *of a connection*. The pool
  has 10, so Drizzle checks one out for the whole callback. Measured with `CONNECTION_ID()`:
  three parallel `db` queries got connections 77, 78, 79; three queries inside one
  transaction all got 79.
- **`tx = db` parameters:** every write service takes an optional last argument `tx = db`.
  Inside, `tx.transaction(...)` starts a real transaction when `tx` is `db`, or a
  **SAVEPOINT** when the caller already opened one. Services can be composed into one
  bigger all-or-nothing unit.

### My rollback demo

A temporary `throw` between the post INSERT and the tags INSERT:

```
BEFORE: posts 31 | max_id 31 | post_tags 63
mutation → {"errors":[{"message":"ROLLBACK DEMO: failing after inserting post 32, before its tags",
            "extensions":{"code":"INTERNAL_SERVER_ERROR"}}],"data":null}
[sql] begin
[sql] insert into `posts` (…) values (default, ?, ?, ?, ?, default, default)
[sql] rollback
AFTER:  posts 31 | max_id 31 | post_tags 63 | rows titled "Will be rolled back": 0
```

No orphan post. After removing the throw, the next post got id **p33, not p32**: AUTO_INCREMENT
values are never handed back, even on rollback. The same happened to comment `c81`, used up
by the failed `addComment` on a missing post. Ids are unique, not gapless, so never use
them as a count.

## Writes in Drizzle (the SQL it sends, from `.toSQL()`)

```sql
-- createPost
insert into `posts` (`id`, `author_id`, `title`, `body`, `status`, `created_at`, `updated_at`)
  values (default, ?, ?, ?, ?, default, default)
insert into `post_tags` (`post_id`, `tag`) values (?, ?), (?, ?)
-- updatePost with only { title }: undefined keys are skipped
update `posts` set `title` = ?, `updated_at` = ? where `posts`.`id` = ?
-- deletePost
delete from `posts` where `posts`.`id` = ?
-- toggleLike
delete from `likes` where (`likes`.`user_id` = ? and `likes`.`post_id` = ?)
insert into `likes` (`user_id`, `post_id`, `created_at`) values (?, ?, default)
  on duplicate key update `user_id` = `likes`.`user_id`
```

**`$returningId()`:** MySQL has no `INSERT … RETURNING`. Note that `$returningId()` adds
nothing to the SQL. The driver's result packet carries `insertId` (and `affectedRows`), and
Drizzle reads the id from there. To get the full row with DB defaults (`created_at`), we
**re-select by id** after every write.

**`affectedRows`:** `const [result] = await tx.delete(...)` (mysql2 returns `[ResultSetHeader, …]`).
- `deletePost` throws NOT_FOUND if it is 0.
- `toggleLike` uses it to decide: 1 means "it was liked, now unliked"; 0 means "insert".

**Likes are idempotent** thanks to `PRIMARY KEY (user_id, post_id)`. If two toggles race,
the second INSERT hits the key, and `ON DUPLICATE KEY UPDATE user_id = user_id` makes it a no-op.
That's preferred over `INSERT IGNORE` (shown by `db:show-sql`), which also swallows unrelated errors.

### Cascade delete

```
before deletePost(p31):  post 1 | comments 2 | likes 1 | tags 2
[sql] delete from `posts` where `posts`.`id` = ?        ← the only statement we sent
after:                   post 0 | comments 0 | likes 0 | tags 0
```

MySQL followed `ON DELETE CASCADE` on `comments.post_id`, `likes.post_id` and `post_tags.post_id`.

## MySQL error code mapping (`utils/dbErrors.js`)

| mysql2 `code` (number) | Meaning | GraphQL code | Seen when |
|---|---|---|---|
| `ER_DUP_ENTRY` (1062) | UNIQUE/PK already has this value | `CONFLICT` | (step 6: signup with a used email) |
| `ER_NO_REFERENCED_ROW_2` (1452) | FK points at a missing row | `NOT_FOUND` + table name from the message | `addComment` on `p99999` → "Post not found" |
| `ER_ROW_IS_REFERENCED_2` (1451) | delete blocked by RESTRICT FK | `CONFLICT` | deleting a user who has posts |
| anything else | a bug | rethrown → `INTERNAL_SERVER_ERROR` | the rollback demo |

Drizzle wraps driver errors, so the helper reads `err.cause?.code ?? err.code`.
`addComment` does **no** "does the post exist?" SELECT. It inserts and lets the FK decide:
one query instead of two, and no race between check and insert.

## Throw vs errors as data (§11.5)

| | Thrown (`createPost`) | As data (`updateProfile`) |
|---|---|---|
| Schema | `createPost(...): Post!` | `updateProfile(...): UpdateProfileResult!` = `User \| ValidationError` |
| Invalid input gives | `errors[0].extensions.fieldErrors`, `data: null` | `data.updateProfile.__typename = "ValidationError"`, `fieldErrors: [{ field, message }]` |
| Client sees the cases in the schema? | no (convention) | yes (typed, Sandbox shows them) |
| Not logged in | `UNAUTHENTICATED` in errors | still `UNAUTHENTICATED` in errors |

```json
{"data":{"updateProfile":{"__typename":"ValidationError","message":"Invalid input",
  "fieldErrors":[{"field":"name","message":"Name must be at least 2 characters"},
                 {"field":"avatarUrl","message":"Must be an http(s) URL"}]}}}
```

The service throws the same way for both. `utils/errorsAsData.js` converts **only**
`BAD_USER_INPUT` into a `ValidationError`.

**When to use which:** use errors-as-data for **expected outcomes the user can fix** (form
validation, "username taken"). Throw for everything the form can't fix: not logged in,
forbidden, not found, bugs. Many APIs mix both, as we now do.

## Permissions (until step 6 brings real auth)

`context.user` comes from the ⚠️ **temporary** header `x-dev-user-id: u2`
(`middleware/devUser.js`). The rules live in `services/permissions.js`:

| Action | Allowed | Otherwise |
|---|---|---|
| any mutation | logged in | `UNAUTHENTICATED` (unknown header id → HTTP 401) |
| create post | AUTHOR, ADMIN | `FORBIDDEN` "Readers cannot write posts" |
| update / publish / delete post | its author, ADMIN | `FORBIDDEN` |
| comment, like | anyone logged in | |
| delete comment | comment author, post author, ADMIN | `FORBIDDEN` |

## Commands

```bash
cd backend
npm i zod && npm i -D drizzle-zod
npm run db:show-sql                         # the SQL of every write + drizzle-zod comparison
LOG_RESOLVERS=true DB_LOG=true npm run dev  # watch serial mutations + transactions
curl -X POST http://localhost:4000/graphql -H "Content-Type: application/json" -H "x-dev-user-id: u2" \
  -d '{"query":"mutation($i: CreatePostInput!){ createPost(input: $i){ id tags } }","variables":{"i":{"title":"Hello","body":"x"}}}'
mysql -u inkwell -p inkwell -e "SELECT id, title, status FROM posts ORDER BY id DESC LIMIT 3"
```

---

## Quiz

1. Why can't `CreatePostInput` simply reuse the `Post` type, and what would break if
   `UpdatePostInput.title` were `String!`?
2. A client sends `{ "input": { "title": "Hello", "body": "x", "tags": 5 } }`. Which layer
   rejects it, what HTTP status comes back, and how many SQL statements ran?
3. Inside `db.transaction(async (tx) => …)` someone writes `await db.insert(postTags)…`
   instead of `tx.insert(...)`, and the callback throws afterwards. What is left in the
   database, and why?
4. After a rolled-back `createPost`, the next post gets id `p33` instead of `p32`. Is that a
   bug? What does it tell you about using ids as a count?
5. You add `createUser(input)` with a unique email. Which layer should report "email already
   taken": zod, a SELECT before the INSERT, or `ER_DUP_ENTRY`? Should it be thrown or
   returned as data, and why?

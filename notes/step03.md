# Step 3: MySQL with Drizzle ORM, migrations, services layer, seed script

> Theory: GraphQL.md §7.1, §7.5, §7.6 (thin resolvers), §9.1 (N+1), §17.1 (layered backend).
> Drizzle: Drizzle.md §3–§5 (setup, schema, connecting), §7 (filters), §10 (relations),
> §11 (transactions), §13 (`sql`), §17 (migrations), §20 (gotchas).

---

## In simple English

**GraphQL doesn't care where data comes from.** A resolver is "a function that returns a
value". In step 2 the value came from a JS array; now it comes from MySQL. The schema, the
queries and Sandbox didn't change at all. Only what happens *inside* the resolvers did.

**What an ORM like Drizzle adds over raw SQL.** You could write
`pool.query('SELECT * FROM posts WHERE status = ?', ['PUBLISHED'])` by hand. Drizzle adds:
- the tables described **once**, in JS (`models/`), so typos in column names fail early;
- a query builder that writes the SQL **and** the `?` placeholders for you;
- migrations generated from those table definitions;
- the camelCase ↔ snake_case mapping.

It stays very close to SQL, so you still know exactly what runs (and with `DB_LOG=true`,
you can see it).

**Why a services layer.** If resolvers talked to the database directly, the rules
("never return the password hash", "tags are lower-case", later "only the author may
edit") would be scattered over dozens of tiny functions. Services keep the **what**
(queries and rules) in one place. Resolvers only **translate** between GraphQL and services.
The same service can be reused by a REST route, a script or a test.

**Why GraphQL ids don't have to equal database ids.** The database numbers each table on
its own: there is a user 5 *and* a post 5. A GraphQL client sometimes only has an id
(`node(id: "...")`) and needs it to point at exactly one thing. So the **public** id is
`u5` / `p5`. The database keeps its plain numbers, and the resolvers convert at the border.

---

## The layers

```
HTTP POST /graphql
   │
   ▼
Express: cors → json → Apollo
   │
   ▼
context  { requestId, services }              ← built once per request (§7.5)
   │
   ▼
resolver  Post.author(post, args, { services })
   │        thin: translate ids, call ONE service function
   ▼
service   users.findById(post.authorId)       services/*.js: queries + business rules
   │
   ▼
Drizzle   db.select(publicUserColumns).from(users).where(eq(users.id, id))
   │        query builder + tables from models/ (this IS the data-access layer)
   ▼
mysql2 pool (10 connections, UTC) ──► MySQL 8  `select … from users where id = ?`
```

There is no extra "model function" layer between services and Drizzle: the table objects
in `models/` plus the query builder already are the data-access layer. Wrapping every query
in `UserModel.findById()` would just repeat it.

## Why resolvers stay thin (§7.6)

Every resolver is 1–3 lines:

```js
author: (post, _args, { services }) => services.users.findById(post.authorId),
post:   (_p, { id }, { services }) => services.posts.findById(fromGid(id, ID_PREFIX.Post)),
```

- **Testable:** services can be tested without GraphQL; resolvers are too simple to break.
- **One home per rule:** `publicUserColumns` lives in one service, not in 6 resolvers.
- **Swappable:** `context.services` can be replaced by fakes in tests (step 10).
- **Step 5 friendly:** DataLoader slots in *between* resolver and service; the resolvers
  barely change.

---

## Table design

```
users ──< posts ──< post_tags
  │         │
  │         ├──< comments >── users
  │         └──< likes    >── users
```

| Table | Index / key | Serves or protects |
|---|---|---|
| `users` | `PRIMARY(id)` | lookups by id (`Post.author`, `node(id: "u1")`) |
| | `UNIQUE(email)` | no two accounts per email; the login lookup in step 6 |
| `posts` | `PRIMARY(id)` | `post(id:)` |
| | `posts_author_id_idx(author_id)` | `User.posts`: `WHERE author_id = ?` (also backs the FK) |
| | `posts_status_created_at_id_idx(status, created_at, id)` | the feed: `WHERE status = 'PUBLISHED' ORDER BY created_at DESC, id DESC`, read in index order with no sort step; `id` breaks ties for cursor pagination later |
| | `posts_title_body_ft` FULLTEXT(title, body) | `search`: `MATCH … AGAINST` |
| | FK `author_id → users.id` (RESTRICT) | no post without a real author; can't delete a user who has posts |
| `post_tags` | `PRIMARY(post_id, tag)` | no duplicate tag per post; `Post.tags`: `WHERE post_id = ?` |
| | `post_tags_tag_idx(tag)` | `posts(tag:)`: `WHERE tag = ?` (InnoDB appends the PK, so it's really `(tag, post_id)`) |
| | FK `post_id → posts.id` CASCADE | deleting a post deletes its tags |
| `comments` | `comments_post_id_created_at_idx(post_id, created_at)` | `Post.comments` already in order; `commentCount` |
| | FK `post_id → posts.id` CASCADE | deleting a post deletes its comments |
| | FK `author_id → users.id` (RESTRICT) + auto index `comments_author_id_users_id_fk` | no comment by a missing user: step 2's "c1 → u999" experiment is now impossible |
| `likes` | `PRIMARY(user_id, post_id)` | one like per user per post (step 4's `toggleLike` relies on it) |
| | `likes_post_id_idx(post_id)` | `likeCount`: `WHERE post_id = ?` (the PK starts with `user_id`, so it can't help) |
| | FK `post_id` CASCADE, FK `user_id` (RESTRICT) | likes vanish with their post |

What `SHOW INDEX` revealed: MySQL needs an index on every FK column. For `posts.author_id`
our own index covers it, so the auto-created one was dropped. For `comments.author_id` we
declared none, so MySQL created `comments_author_id_users_id_fk` itself.

**Why a `post_tags` table instead of a `"graphql,node"` column?**
- "Posts tagged X" becomes an indexed lookup. With a string column it would be
  `LIKE '%graphql%'`, a full scan that also matches `graphql-tools`.
- The primary key stops duplicate tags.
- Renaming a tag is a plain `UPDATE`.

The MySQL 8 alternative is a `JSON` array column with a multi-valued index
(`MEMBER OF`). That's fine too, but less portable and harder to query from Drizzle.

**Column choices:**
- `INT UNSIGNED` ids, because FK types must match exactly (Drizzle.md §20, gotcha 3).
- `DATETIME(3)`: milliseconds, no 2038 limit, stored in UTC.
- `MEDIUMTEXT` body, because `TEXT` tops out at 64 KB.
- `ENUM` for role and status.

### The time zone trap

`timezone: 'Z'` on the pool only tells **mysql2** how to convert JS `Date` ↔ `DATETIME`.
But defaults like `CURRENT_TIMESTAMP(3)` are computed by **MySQL** in the *session* time
zone, which on this machine is Asia/Kolkata. Without a fix, rows created by defaults would
be 5h30 off from rows written by the app. `config/db.js` runs `SET time_zone = '+00:00'`
on every new pool connection. Proof: `@@session.time_zone` → `+00:00`, and
`utc_timestamp()` = 17:40 while the wall clock said 23:10 IST.

---

## `casing: 'snake_case'`

In JS we write `authorId`, `passwordHash`, `createdAt`. With `casing: 'snake_case'`,
Drizzle uses `author_id`, `password_hash`, `created_at` in SQL. The generated migration proves it:

```sql
CREATE TABLE `posts` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`author_id` int unsigned NOT NULL,
	...
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
```

It must be set in **both** places:
- `drizzle.config.js` (drizzle-kit) decides the column names written into **migrations**;
- `config/db.js` (runtime) decides the names used in **queries**.

If only one had it, the tables would have `author_id` while the queries asked for
`authorId` (or the other way round): "Unknown column".

## Relations vs foreign keys (Drizzle.md §10)

| | Foreign key `.references()` | Relation `relations()` |
|---|---|---|
| Lives in | MySQL (in the migration SQL) | JavaScript only |
| Does | rejects bad data, cascades deletes | lets `db.query.posts.findMany({ with: { author: true } })` nest data |
| Without it | orphans possible | no `with:` in the relational API |

`models/relations.js` creates nothing in MySQL. We don't even use `db.query` yet, but
DataLoader experiments in step 5 may.

---

## The migration workflow (Drizzle.md §17)

```
edit models/*.js  →  npm run db:generate  →  read the SQL  →  npm run db:migrate  →  commit drizzle/
```

- `drizzle/0000_init.sql`: 5 `CREATE TABLE`, then the FKs as `ALTER TABLE … ADD CONSTRAINT`
  (so table order doesn't matter), then `CREATE INDEX`. `ON DELETE no action` is MySQL's
  name for RESTRICT in InnoDB.
- `drizzle/0001_posts_fulltext.sql`: a **custom** migration (`--custom --name=posts_fulltext`),
  because drizzle-orm 0.45 can't declare FULLTEXT.
- `drizzle/meta/`: a JSON **snapshot** of the schema after each migration, plus `_journal.json`
  (the ordered list). The next `generate` diffs your schema against the latest snapshot,
  not against the live DB. Commit it.
- `__drizzle_migrations` (in MySQL): one row per applied file (hash + timestamp). That's how
  `migrate` knows what's already done. Running it twice: still 2 rows, nothing re-applied.

**Why `generate` + `migrate` instead of `push`?** `push` diffs straight against the live DB
and applies changes with no file. That's fast for prototyping, but there's no reviewable
SQL, no history and no way to replay it on another machine. It can also drop columns.

**Never edit an applied migration.** Its hash is already in `__drizzle_migrations` on every
machine that ran it. Editing it means those DBs never get your change while fresh DBs do.
Write a new migration instead. And MySQL DDL auto-commits (Drizzle.md §17.4), so keep
migrations small.

---

## Public ids vs database ids

```
MySQL row        { id: 12, authorId: 2, ... }
GraphQL output   { "id": "p12", "author": { "id": "u2" } }      toGid('p', 12)
GraphQL input    post(id: "p12")  →  fromGid("p12", 'p') → 12
```

| Input | Result |
|---|---|
| `post(id: "p12")` | the post |
| `post(id: "p99999")` | `null` (well-formed, just not found) |
| `post(id: "x9")` / `post(id: "u5")` | `BAD_USER_INPUT`: wrong prefix |
| `post(id: "p0")`, `"p01"`, `"p"` | `BAD_USER_INPUT`: malformed |
| `node(id: "u1")`, `"p2"`, `"c4"` | User / Post / Comment |

If we forgot the `id` resolver on `Post`, GraphQL would serialize the number `12` as the ID
`"12"`. No error, but a silent collision with user 12 and comment 12. This is Relay's
"global object id" idea; Relay usually base64-encodes `"Post:12"`. Clients must treat ids
as **opaque strings**.

---

## `sql` vs `sql.raw` (Drizzle.md §13)

The search condition:

```js
sql`MATCH(${posts.title}, ${posts.body}) AGAINST(${ftQuery} IN BOOLEAN MODE)`
```

became

```sql
where MATCH(`posts`.`title`, `posts`.`body`) AGAINST(? IN BOOLEAN MODE)  -- params: ["+graph*"]
```

Columns are inlined as quoted identifiers, and the **value** became a `?` placeholder. The
user's text never becomes part of the SQL. `sql.raw(ftQuery)` would paste it in verbatim,
and `'); DROP TABLE posts; --` would be SQL injection. Rule: `sql.raw` only for strings
**you** wrote.

**FULLTEXT vs LIKE:**

| | `LIKE '%term%'` (users, comments) | `MATCH … AGAINST` (posts) |
|---|---|---|
| Index | can't use one (leading `%`): full scan | FULLTEXT index |
| Matches | any substring | whole words (we add `*` for prefixes: `graph` finds "GraphQL") |
| Ranking | none | relevance score (we `ORDER BY` it) |
| Gotchas | escape `%` and `_` in input | words < 3 chars (`innodb_ft_min_token_size`) and stopwords are ignored |

Observed: `UI` finds no posts (too short for FULLTEXT, so we drop it from the boolean query);
`api` (3 letters) finds 5 posts.

---

## The N+1 count I observed (§9.1)

With `DB_LOG=true`:

```graphql
query NPlusOne { posts { title author { name } } }
```

**31 SQL statements: 1 × `select … from posts` + 30 × `select … from users where id = ?`.**
The 30 lookups hit only **3 distinct users**: user 1 twelve times, user 2 eleven times,
user 4 seven times. One per post, no reuse.

A richer query (26 published posts, with `tags author { name } commentCount likeCount`) cost
**105 statements = 1 + 4 × 26**. Each relation field adds one query per post. Step 5's
DataLoader should bring the first query down to **2** statements.

## Bug found on the way: Drizzle builders are lazy thenables

The first measurement showed `select … from posts` **twice**. A Drizzle query builder
isn't a Promise: it runs its SQL on **every** `.then()` call. Our services returned the builder
directly. Apollo's built-in cache-control plugin attaches a `.then()` to every resolver result,
and GraphQL attaches another, so the query ran twice. Fix: every service function is
`async`, which awaits the builder once and returns a real Promise. Rule in `services/index.js`.

## Seed

- **Phase 1:** a transaction deletes all rows, children first (likes → comments → post_tags → posts → users).
- **Phase 2:** `ALTER TABLE … AUTO_INCREMENT = 1`. This is DDL, which auto-commits, so it can't
  live inside a transaction. It keeps Asha = `u1` on every reseed.
- **Phase 3:** a transaction bulk-inserts. Inside it, use `tx`, not `db`.

**`$returningId()`:** MySQL has no `INSERT … RETURNING`. The driver only reports
`insertId` (the **first** new id) and `affectedRows`. `$returningId()` derives one id per row
from those, so a bulk insert of 30 posts gives `[{id:1}, …, {id:30}]`.

Other details:
- Each password is hashed with bcrypt (cost 10, own salt per user).
- The data comes from a seeded PRNG, so it's the same on every run.
- Every published post gets at least one comment.
- Likes are capped by `PRIMARY(user_id, post_id)`: 4 users × 26 published posts = 104
  possible pairs, and we use 100.

## Startup and health

- **Wrong password:** `✘ Cannot start: MySQL rejected the user/password in DATABASE_URL (127.0.0.1:3306/inkwell). Check backend/.env.`
- **MySQL not reachable:** `✘ Cannot start: Nothing is listening at 127.0.0.1:3399/inkwell. Is MySQL running?`
- **DB missing:** `✘ Cannot start: Database does not exist (...)`.

Drizzle wraps driver errors ("Failed query: SELECT 1"), so `explainDbError` reads
`err.cause.code`. `/health` returns `db: "up"`, or `503` with `db: "down"`.

## Version notes (installed vs Drizzle.md)

- `drizzle-orm@0.45.4` / `drizzle-kit@0.31.11` are the current **stable** releases (1.0 is a release candidate).
- **Relations:** 0.45 passes them inside `schema`; 1.0's separate `relations` option and `defineRelations()` don't exist yet.
- **`updated_at`:** `onUpdateNow()` exists only on `timestamp()`, so it uses `$onUpdate(() => new Date())`, which runs in JS (gotcha 15).
- **FULLTEXT:** can't be declared in the schema, so it lives in a custom migration.

## Commands I used

```bash
# MySQL (as admin, once): see README "MySQL setup"
cd backend
npm i drizzle-orm mysql2 bcryptjs && npm i -D drizzle-kit
npm run db:generate -- --name=init
npx drizzle-kit generate --custom --name=posts_fulltext
npm run db:migrate            # twice: second run is a no-op
npm run db:seed
npm run db:studio
mysql -u inkwell -p inkwell -e "SHOW TABLES"
DB_LOG=true npm run dev       # watch the SQL
```

---

## Quiz

1. You add a `readingMinutes` column to `models/posts.js` and run `npm run db:migrate`, but
   the column doesn't appear. What step did you skip, and which files should end up in git?
2. Why does `posts_status_created_at_id_idx` list `status` first and `id` last? What query
   would it **not** help with?
3. `relations.js` defines `postsRelations.author`. If you deleted the FK
   `posts_author_id_users_id_fk` from the migration but kept the relation, what would still
   work and what protection would be gone?
4. A client sends `post(id: "12")`. What comes back, and why is that better than looking up
   post 12?
5. `posts { title author { name } }` ran 31 SQL statements. How many would
   `posts { title author { name } likeCount }` run, and what will DataLoader change about that number?

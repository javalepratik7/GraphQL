# Step 5: DataLoader for all relations, N+1 measured and fixed

> Theory: GraphQL.md §9 (N+1 and DataLoader), §7.4 (resolver chain), §3 (request lifecycle,
> for the plugin hooks). Drizzle.md §10 (relational queries), §8 (GROUP BY).
> Operations: [backend/docs/operations-step05.graphql](../backend/docs/operations-step05.graphql).

---

## In simple English

**The waiter problem.** A table of 30 people orders. A bad waiter takes the first plate's
order, walks to the kitchen, waits, comes back, takes the second order, walks to the
kitchen again… 30 trips. That's what our resolvers did: `Post.author` for post 1 asked
MySQL for one user, then post 2 asked again, and so on, even when it was the same author.

A good waiter walks around the **whole table first**, writes every order on one note, and
goes to the kitchen **once**. If three people order the same dish, the note says
"3 × soup". The kitchen sends one tray, and the waiter hands each plate to the right person.

**DataLoader is that good waiter.** Each resolver still asks for just *its* item
(`loaders.userById.load(7)`), but nothing is sent yet. DataLoader waits until everybody
at this level has asked, then sends one query with all the ids
(`WHERE id IN (1, 2, 4)`). It also hands each resolver the right row, and remembers rows
it already fetched during this request.

The key word is *remembers during this request*. The note is thrown away when the table
leaves; the next table gets a fresh note. That's why loaders are created per request.

---

## Part A: measuring

### How a SQL statement finds "its" request: AsyncLocalStorage

```
HTTP request ──► requestStoreMiddleware: als.run({ requestId, dbQueries: 0 }, next)
                    │  everything started from here "carries" the store,
                    │  through every await, callback and promise
                    ▼
                 Apollo → resolver → loader batch → Drizzle → dbLogger.logQuery()
                                                               └─ getRequestStore().dbQueries++
```

The Drizzle logger is one object shared by the whole app, and has no `context`. Node's
`AsyncLocalStorage` tracks which asynchronous "chain" code belongs to. Each `await`
continuation remembers the store that was active when it was created. So
`getRequestStore()` inside the logger returns the store of the request that **caused**
that SQL, even with many requests running at the same time.

### The Apollo plugin (`utils/queryCountPlugin.js`)

| Hook | When it runs | What we do there |
|---|---|---|
| `requestDidStart` | once per request, before parsing | create a per-request closure; note the requested `operationName` |
| `didResolveOperation` | after parse + validate, once the operation is known | record the operation's name/type |
| `willSendResponse` | last, after every resolver and SQL statement finished | print `[a1b2c3d4] GetFeed → 7 SQL queries, 10.7 ms` |

The count includes the `devUser` lookup (1 query) when the `x-dev-user-id` header is sent.

### Before vs after (measured)

30 posts, 80 comments, 4 users. Median of 5 runs after 1 warm-up, `DB_LOG=false`, end-to-end
time measured inside the server.

| Query | Before: SQL | Before: time | After: SQL | After: time | What's left |
|---|---|---|---|---|---|
| Q1 `posts { title author { name } }` | **31** = 1 + 30 | 13.6 ms | **2** | 5.5 ms | posts, users |
| Q2 `GetFeed` (tags, author, comments → author, likeCount, commentCount) | **231** = 1 + 5×30 + 80 | 54.9 ms | **7** | 10.7 ms | posts, tags, users, comments, like counts, comment counts, users (level 2) |
| Q3 `users { posts { comments { author } } }` | **115** = 1 + 4 + 30 + 80 | 26.5 ms | **3** | 5.0 ms | users, posts by author, comments; comment authors came from the cache |

All three responses were **byte-for-byte identical** before and after. The step 2 read
operations (13 runs) and the step 4 mutation sequence (17 responses) were diffed against the
step 4 commit running in a git worktree: identical.

`GetFeed` with `DB_LOG=true`:

```
[sql] select … from `posts` order by …
[tagsByPost] batch of 30 keys
[userById] batch of 3 keys                   ← 30 posts, but only 3 distinct authors
[commentsByPost] batch of 30 keys
[likeCountByPost] batch of 30 keys
[commentCountByPost] batch of 30 keys
[sql] select … from `post_tags` where `post_id` in (?, … 30)
[sql] select … from `users` where `id` in (?, ?, ?)     -- [1, 2, 4]
[sql] select … from `comments` where `post_id` in (?, … 30)
[sql] select `post_id`, count(*) from `likes` where `post_id` in (…) group by `post_id`
[sql] select `post_id`, count(*) from `comments` where `post_id` in (…) group by `post_id`
[userById] batch of 1 keys                   ← level 2: comment authors; 1, 2, 4 already cached
[sql] select … from `users` where `id` in (?)           -- [3]
[6d405248] GetFeed → 7 SQL queries
```

That's the rule of thumb: **one query per loader per nesting level**, minus whatever the
per-request cache already holds.

---

## Part B: how DataLoader batches

### One event-loop tick

```
Query.posts resolved → [p30, p29, …, p1]
GraphQL now calls Post.author for every post, synchronously, one after another:

  ┌─ same tick ──────────────────────────────────────────────────────────────┐
  │ Post.author(p30) → userById.load(1)   → promise #1   (queued)            │
  │ Post.author(p29) → userById.load(2)   → promise #2   (queued)            │
  │ Post.author(p28) → userById.load(1)   → promise #1   (cache hit: same!)  │
  │ …                                                                        │
  │ Post.author(p1)  → userById.load(2)   → promise #2   (cache hit)         │
  └──────────────────────────────────────────────────────────────────────────┘
  end of tick (DataLoader scheduled its dispatch with process.nextTick/promise job)
      → batchFn([1, 2, 4])  →  SELECT … FROM users WHERE id IN (1, 2, 4)
      → rows re-ordered to [user1, user2, user4] → promises #1 #2 #3 resolve
      → every Post.author gets its user
```

### The two rules of a batch function

Given `keys = [k1, k2, k3]`, it must return:
1. an array of the **same length**: one entry per key (`null`, `[]` or `0` for "nothing");
2. in the **same order**: `result[i]` belongs to `keys[i]`.

`WHERE id IN (…)` breaks both. MySQL returns rows in any order and silently skips missing
ids. `helpers.js` fixes that:
- `oneByKey(keys, rows, keyOf)`: Map by id → `keys.map(k => map.get(k) ?? null)`;
- `manyByKey(keys, rows, keyOf)`: Map of arrays → `keys.map(k => map.get(k))`, `[]` if none.

### Loader kinds

| Kind | Loaders | Value per key | Missing → | SQL |
|---|---|---|---|---|
| one-to-one | `userById`, `postById` | a row | `null` | `WHERE id IN (…)` |
| one-to-many | `commentsByPost`, `postsByAuthor`, `tagsByPost` | an array of rows | `[]` | `WHERE post_id IN (…) ORDER BY post_id, …` |
| count | `likeCountByPost`, `commentCountByPost` | a number | `0` | `SELECT post_id, count(*) … GROUP BY post_id` (absent from a GROUP BY = 0) |
| per-viewer | `likedByViewer` | a boolean | `false` | `WHERE user_id = ? AND post_id IN (…)`; no SQL at all when logged out |

`Query.posts` and `Query.users` also **prime** `postById` / `userById` with the rows they
loaded (`primeAll`). That's why Q3 needed no extra query for comment authors: all 4 users
were already in the cache from the `users` list.

### The string vs number key bug

MySQL returns `id: 1` (a number). Ids can arrive as `"1"` (strings) from GraphQL `ID`
args, headers or URLs. A naive loader, run for real:

```
naive  load("1"), load("2") → [null, null]
  batch keys: ["1","2"]   rows from MySQL: [1, 2]     ← MySQL casts and FINDS them…
                                                         …but Map.get("1") ≠ Map.get(1)
naive  load(1), load("1")   → ["Asha Mehta", null]    ← two different cache entries
ours   load("1"), load(1)   → ["Asha Mehta", "Asha Mehta"]
```

The nasty part: the SQL works, so nothing looks wrong in the SQL log. Every item just
silently becomes `null` (or crashes a non-null field). `createLoader` normalizes keys
with `toKey` (Number + integer check) and uses `cacheKeyFn: toKey`, so `"1"` and `1` are one
key. Our resolvers pass DB ids from rows (`post.authorId`), which are already numbers.

---

## Why per request: the experiments

### Experiment 1: inside ONE request, a mutation changes cached data

`a: toggleLike(postId: "p1")  b: toggleLike(postId: "p1")` as u2, **without** clearing the cache:

```
{"a":{"likeCount":3,"likedByMe":false},"b":{"likeCount":3,"likedByMe":false}}
MySQL afterwards: likes_on_p1 = 4, liked_by_u2 = 1        ← b is wrong
log: after b's INSERT … commit, no batch ran: b's fields came from a's cache
```

Fix (`graphql/dataloaders/invalidate.js`, called by every mutation resolver):

| Mutation | Loader keys cleared / primed |
|---|---|
| `toggleLike` | clear `likeCountByPost(p)`, `likedByViewer(p)` |
| `addComment`, `deleteComment` | clear `commentsByPost(p)`, `commentCountByPost(p)` |
| `createPost` | prime `postById(new)`, clear `postsByAuthor(author)` |
| `updatePost`, `publishPost` | clear+prime `postById(p)`, clear `tagsByPost(p)`, `postsByAuthor(author)` |
| `deletePost` | clear every per-post loader for `p`; `postsByAuthor.clearAll()` |
| `updateProfile` | clear+prime `userById(me)` |

`prime(key, value)` does nothing if the key is already cached, hence `clear(key).prime(key, value)`.
After the fix: `{"a":{"likeCount":3,"likedByMe":false},"b":{"likeCount":4,"likedByMe":true}}`,
which matches MySQL.

### Experiment 2: loaders created once at module level (shared by all requests)

Temporarily `loaders: (globalThis.__SHARED_LOADERS__ ??= createLoaders(req.user))`, then reverted:

```
DB at start:  title "Why GraphQL?", likes 4, u2 liked, u3 liked
1. u2 reads p1     → likeCount 4, likedByMe true        4 SQL
2. u3 reads p1     → likeCount 4, likedByMe true        1 SQL (devUser only)
3. u3 toggles like → likeCount 4, likedByMe true        ← MySQL now: 3 likes, u3 = 0 (stale)
4. anonymous reads → likeCount 4, likedByMe true        0 SQL ← u2's answer leaked to a logged-out user
5. title changed directly in MySQL, u2 reads → old title, forever
```

Three failures:
- **Stale forever:** the cache never expires; the title and counts never refresh.
- **Leaks between users:** `likedByViewer` was built for the *first* request's user (u2), so
  everyone, even anonymous visitors, got u2's likes. With private data (drafts, emails)
  this is a security bug.
- **Unbounded memory:** every row ever loaded stays in the Map.

DataLoader is a **per-request batching + de-duplication** tool, not an application cache.
For cross-request caching use HTTP caching, Redis, or Apollo's cache control, each with
real expiry rules.

---

## Part C: Drizzle `with:` (eager loading) vs DataLoader

`npm run db:eager-feed` loads the same feed with the relational query API:

```js
db.query.posts.findMany({
  with: {
    author: { columns: { passwordHash: false } },   // ⚠️ `author: true` would select password_hash
    tags: { columns: { tag: true } },
    comments: { with: { author: { columns: { name: true } } } },
  },
});
```

Result: **1 SQL statement**. Drizzle (MySQL mode) nests everything with
`LEFT JOIN LATERAL (…json_arrayagg(json_array(…))…)` subqueries:

```sql
select `posts`.`id`, …, `posts_author`.`data` as `author`, `posts_tags`.`data` as `tags`,
       `posts_comments`.`data` as `comments`
from `posts` `posts`
left join lateral (select json_array(`posts_author`.`id`, `posts_author`.`name`, …) as `data`
                   from (select * from `users` `posts_author` where `posts_author`.`id` = `posts`.`author_id` limit ?) …) on true
left join lateral (select coalesce(json_arrayagg(json_array(`posts_tags`.`tag`)), json_array()) …) on true
left join lateral (select coalesce(json_arrayagg(json_array(`posts_comments`.`id`, …, `posts_comments_author`.`data`)), json_array())
                   from (select *, row_number() over (order by …) from `comments` … where `post_id` = `posts`.`id`) …
                   left join lateral (select json_array(`posts_comments_author`.`name`) …) on true) on true
order by `posts`.`created_at` desc, `posts`.`id` desc
```

Warm, it takes ~3.8 ms of pure SQL time. That's not comparable with GetFeed's 10.7 ms, which is
end to end (HTTP + GraphQL execution + 7 statements). It is still clearly the cheapest way
to get **this exact shape**.

**Why it doesn't fit a GraphQL resolver well:**
- `Query.posts` doesn't know what the client selected. `posts { title }` would still load
  every author, tag and comment (here 30 posts + 80 comments of JSON) and throw it away.
  The titles-only query took 0.5 ms.
- To do better you'd read `info` (the selection set) and translate it into `with: {…}`:
  "look-ahead". That's possible, but complex: fragments, aliases, `@include`, nested
  arguments, and it couples resolvers to the client's query.
- Nested resolvers (`Comment.author`) still exist and would need to detect the pre-loaded
  data versus a loader call.
- DataLoader adapts to **any** selection automatically: unselected fields simply never call `.load()`.

**When eager loading is the better choice:**
- a fixed, REST-like shape (a report, an export, a REST endpoint, a server-rendered page);
- a known hot path where you control the query (e.g. a persisted feed query), and one
  round trip beats 7;
- scripts and background jobs (`scripts/eager-feed.js`), where there's no GraphQL selection at all.

Many apps mix them: DataLoader by default, plus look-ahead or a dedicated resolver for one or
two hot paths, measured first.

---

## Commands

```bash
cd backend && npm i dataloader
DB_LOG=true npm run dev               # SQL + "[userById] batch of 3 keys" + per-operation count
npm run db:eager-feed                 # the single LATERAL JOIN statement
# Sandbox: paste docs/operations-step05.graphql, run GetFeed, read the backend log
```

---

## Quiz

1. `GetFeed` ran 7 statements, but there are 6 loaders on `Post` plus the posts query.
   Where does the 7th come from, and why does it have only 1 key?
2. A batch function returns `rows` straight from `WHERE id IN (…)`. Give two ways this
   breaks the batch contract, and what each does to the response.
3. `likedByViewer` is created with the current user. What exactly went wrong in the
   module-level experiment, and why is that worse than the stale like count?
4. In `a: toggleLike(p1) b: toggleLike(p1)`, why did `b` return `a`'s values before the
   fix, and why does `afterLikeToggled` use `clear` instead of `prime`?
5. Your product page always shows a post with its author, tags and the first 10 comments,
   via a REST endpoint. Would you use DataLoader or `db.query…with`? What about the GraphQL
   `post(id)` field?

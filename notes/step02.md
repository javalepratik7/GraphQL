# Step 2: The blog schema + resolvers over in-memory data

> Theory: §4 Schema & SDL, §5 Operations, §7 Resolvers & execution, §8 Schema design
> (in `~/Desktop/Code/functionality/GraphQL.md`).
> Operations to try: [backend/docs/operations-step02.graphql](../backend/docs/operations-step02.graphql).

---

## In simple English

**The schema is the menu.** It lists every dish (field) the restaurant serves, what each
dish is made of (its type), and which ones are guaranteed (`!`). A customer can only order
what's on the menu. Anything else is refused at the door (validation, step 1).

**Resolvers are the kitchen.** Each field has a cook: one small function that knows how to
make *that one field*. Many cooks need no instructions: if the ingredient is already on the
plate (`post.title`), the **default resolver** just hands it over.

**The resolver chain** is the order the kitchen works in. You can't plate the author's name
until you know which author, and you can't know the author until you have the post. So
GraphQL starts at the top (`Query.posts`). Whatever that returns becomes the **parent** of the
next level (`Post.author`), whose result becomes the parent of the next (`User.name`), and so
on down the tree. A cook only works if their dish was ordered: no `comments` in the query
means `Post.comments` never runs.

**Why fake data?** No database yet, so all attention goes to the type system and the chain.
The arrays in `models/memoryData.js` store relations as **ids** (`authorId`, `postId`), the
way a database does. Turning those ids into objects is exactly what the resolvers do.

---

## What changed

| File | Purpose |
|---|---|
| `graphql/typeDefs/base.js` | `scalar DateTime`, `enum Role`, `enum PostStatus`, `interface Node`, root `type Query { hello, node }` |
| `graphql/typeDefs/user.js` · `post.js` · `comment.js` · `search.js` | One feature each, adding root fields with `extend type Query` (§4.11) |
| `graphql/typeDefs/index.js` | Array of the SDL strings; `makeExecutableSchema` merges them |
| `graphql/scalars/dateTime.js` | The `DateTime` scalar implementation |
| `graphql/resolvers/*Resolvers.js` | One resolver map per feature, merged as an array in `index.js` |
| `models/memoryData.js` | 3 users, 6 posts, 10 comments, 8 likes (temporary, deleted in step 3) |
| `utils/resolverLogger.js` | Prints `→ Type.field [path]` per resolver when `LOG_RESOLVERS` is on |
| `utils/resolveTypeName.js` | Tells GraphQL whether a plain object is a User, Post or Comment |
| `server.js` | Builds the schema with `makeExecutableSchema` and passes `schema` to Apollo |
| `docs/operations-step02.graphql` | All the operations below, ready to paste into Sandbox |

Small removals: `serverTime` is gone (the step-2 base schema only has `hello`), and the
step-1 "four arguments" `console.log` in `hello` was replaced by the resolver logger.

Small additions beyond the brief:
- `node(id: ID!): Node`, so the `Node` interface is actually returned somewhere and
  `Node.__resolveType` runs.
- `posts(createdAfter: DateTime)`, so the scalar's `parseValue` and `parseLiteral`
  have something to do.

---

## Type system cheat sheet, with Inkwell's own types (§4)

| Kind | Inkwell example | Meaning |
|---|---|---|
| Object type | `type Post { title: String! ... }` | A thing with fields |
| Built-in scalars | `ID`, `String`, `Int`, `Boolean`, `Float` | Leaf values; `ID` is an opaque identifier sent as a string |
| Custom scalar | `scalar DateTime` | A leaf with our own (de)serialization rules |
| Enum | `enum Role { READER AUTHOR ADMIN }` | One of a fixed set of values; invalid ones are rejected in validation |
| Non-null | `title: String!` | Never null; a promise the server makes |
| List | `tags: [String!]!` | An array (see table below) |
| Field argument | `excerpt(length: Int = 120)` | Fields can take arguments, with defaults |
| Interface | `interface Node { id: ID! }`, `type Post implements Node` | Shared fields that several types promise to have |
| Union | `union SearchResult = User \| Post \| Comment` | "One of these types", with no shared fields |
| Root type | `type Query` + `extend type Query` | Entry points; feature files extend it |
| Directive | `username: String @deprecated(reason: "Use name")` | Metadata on the schema; Sandbox strikes it through |
| Description | `"""A blog post."""` | Docs that show up in Sandbox (via introspection, §4.12) |

## `[Post!]!` vs friends (§4.5)

| SDL | Can the list be null? | Can an item be null? | Inkwell uses it for |
|---|---|---|---|
| `[Post]` | yes | yes | (nothing; too loose) |
| `[Post]!` | no | yes | (nothing) |
| `[Post!]` | yes | no | (nothing) |
| `[Post!]!` | no (may be `[]`) | no | `posts`, `User.posts`, `Post.comments`, `tags` |

Meera (`u3`, a READER) has no posts, so `User.posts` returns `[]`, which is allowed. "No items"
is an empty list, not null.

Nullable on purpose: `user(id)`, `post(id)`, `node(id)` (not found → `null`), plus `bio` and
`avatarUrl` (optional data).

## Interface vs union in this project

| | `interface Node` | `union SearchResult` |
|---|---|---|
| Shared fields? | Yes, `id` | None |
| Querying | `node(id) { id }` works with **no** fragment | You **must** use `... on User { }` etc. |
| Members | Any type that writes `implements Node` | Exactly the listed types |
| Used by | `Query.node` | `Query.search` |
| Runtime question | `Node.__resolveType(obj)` | `SearchResult.__resolveType(obj)` |

Both need `__resolveType`, because the data is plain objects with no type tag. Ours checks the
shape: only users have `email`, only posts have `title`, only comments have `postId`.

## The custom scalar's three functions (§4.9)

| Function | Direction | Runs when | Our example |
|---|---|---|---|
| `serialize(value)` | server → client | A `DateTime` field appears in a **response** | `Date` object → `"2026-10-01T09:00:00.000Z"` |
| `parseValue(value)` | client → server | The value comes in a **variable** (`$after`) | `"2026-11-01T00:00:00Z"` → `Date` |
| `parseLiteral(ast)` | client → server | The value is **written inline** in the query text | `createdAfter: "2026-10-10T00:00:00Z"` → `Date` |

`parseLiteral` receives an AST node (`{ kind: 'StringValue', value: '…' }`), not a string, so
it checks `ast.kind` first. Bad input fails **before** any resolver runs:

```
$after = "not-a-date"
→ HTTP 400  Variable "$after" got invalid value "not-a-date"; DateTime must be an ISO-8601 string…
            extensions.code: BAD_USER_INPUT
```

---

## The resolver chain, live (§7.4)

Query (from Sandbox, `LOG_RESOLVERS=all`):

```graphql
query ChainDemo {
  posts(tag: "express") {
    title
    author { name }
    comments { body author { name } }
  }
}
```

Printed log (`→` = our resolver, `·` = default resolver):

```
── query ChainDemo  [request 75846b19]
→ Query.posts [posts]
  · Post.title [posts,0,title] (default)
  → Post.author [posts,0,author]
    · User.name [posts,0,author,name] (default)
  → Post.comments [posts,0,comments]
    · Comment.body [posts,0,comments,0,body] (default)
    → Comment.author [posts,0,comments,0,author]
      · User.name [posts,0,comments,0,author,name] (default)
    · Comment.body [posts,0,comments,1,body] (default)
    → Comment.author [posts,0,comments,1,author]
      · User.name [posts,0,comments,1,author,name] (default)
```

As a diagram (each arrow passes the result down as `parent`):

```
Query.posts(undefined, {tag:"express"})            → [ p4 ]
 └─ p4 ─┬─ Post.title(p4)        default           → "Express middleware order matters"
        ├─ Post.author(p4)                         → u1 (found via p4.authorId)
        │    └─ User.name(u1)    default           → "Asha Mehta"
        └─ Post.comments(p4)                       → [ c8, c9 ]
             ├─ c8 ─┬─ Comment.body   default      → "I lost an afternoon…"
             │      └─ Comment.author(c8)          → u2 ─ User.name → "Rohan Iyer"
             └─ c9 ─┬─ Comment.body   default      → "Same here…"
                    └─ Comment.author(c9)          → u3 ─ User.name → "Meera Shah"
```

What the log proves:
- **Depth-first walk.** Each level's return value is the next level's `parent`.
- **`info.path`** is the position in the *response*: `[posts, 0, comments, 1, author]` = "the
  author of comment #1 of post #0". With an alias, the path uses the alias (`published, 0, …`).
- **Only selected fields run.** `PostDetails` with `{ "withComments": false, "compact": true }`:

  ```
  → Query.post [post]
    → Post.likeCount [post,likeCount]
  ```

  `Post.excerpt` (skipped) and `Post.comments` (not included) never ran.
- **One `Comment.author` call per comment.** That's the N+1 seed that DataLoader fixes later (§9).

## Default resolvers (§7.3)

`Post` has **no `title` resolver** on purpose, and none for `id`, `body`, `tags`, `status`,
`createdAt`, `updatedAt`. GraphQL's default resolver returns `parent[fieldName]`, so
`Post.title(p4)` is just `p4.title`. We write resolvers only when the field:
- is computed (`excerpt`, `commentCount`, `likeCount`),
- needs a lookup (`author`, `comments`, `User.posts`), or
- has a different source (`username` → `name`).

`createdAt` uses the default resolver too: it returns the `Date` object, and **then** the
`DateTime` scalar's `serialize` turns it into a string.

---

## Null propagation (§4.5)

Experiment: temporarily change comment `c1` to `authorId: 'u999'` (no such user), then:

```graphql
query NullPropagation {
  post(id: "p1") { title comments { body author { name } } }
}
```

```json
{
  "errors": [{
    "message": "Cannot return null for non-nullable field Comment.author.",
    "path": ["post", "comments", 0, "author"],
    "extensions": { "code": "INTERNAL_SERVER_ERROR" }
  }],
  "data": { "post": null }
}
```

Why `post` became null, step by step:

```
Comment.author → null, but it's User!        can't be null → bubble up
comments[0]    → Comment! (item non-null)    can't be null → bubble up
comments       → [Comment!]! (non-null)      can't be null → bubble up
post           → Post (NULLABLE)             ✔ stops here: post = null
```

The nearest **nullable** ancestor absorbs the null. A single missing user hid the whole post,
including its perfectly fine `title`.

Worse: the same broken comment through `posts` (everything non-null up to the root):

```graphql
query NullViaPosts { hello posts(tag: "api") { title comments { body author { name } } } }
```

```json
{ "errors": [ { "message": "Cannot return null for non-nullable field Comment.author.", "path": ["posts",0,"comments",0,"author"] } ],
  "data": null }
```

`posts` is `[Post!]!`, so the null climbs all the way to the root and **`data` itself is
null**, wiping out the unrelated `hello` too. That's §4.5's rule of thumb in action: be careful
with `!` on relations. We keep `author: User!` because in a real DB every post/comment *must*
have an author (step 3 will enforce it), but now you know the price.

The experiment was reverted (`c1` points at `u3` again).

---

## Operations practiced (§5)

All in `backend/docs/operations-step02.graphql`:

| # | Operation | Concept |
|---|---|---|
| 1 | `NestedCycle` | posts → author → posts: cycles in the schema are fine, every query is finite |
| 2 | `PostsByFilter` | variables with defaults (`$status: PostStatus = PUBLISHED`, `$excerptLength: Int = 60`) |
| 3 | `PublishedAndDrafts` | aliases `published:` / `drafts:` on the same field |
| 4 | `FeedAndAuthor` | fragment `PostCard` reused for `latest` and `user.posts` |
| 5 | `PostDetails` | `@include(if: $withComments)`, `@skip(if: $compact)` |
| 6 | `Search` | union + inline fragments + `__typename` (User, Post, Comment mixed) |
| 7 | `AnyNode` | interface: `id` without a fragment; `"nope"` → `node: null` |
| 8 | `DeprecatedUsername` | `username` still works; Sandbox strikes it through and warns |
| 9 | `DatesInAndOut` | DateTime: `parseLiteral` (inline), `parseValue` (variable), `serialize` (output) |
| 10 | `NullPropagation` | see above |

## Commands

```bash
cd backend && npm install @graphql-tools/schema

# watch the chain: set in backend/.env, then type `rs` in the nodemon terminal
LOG_RESOLVERS=true     # our resolvers
LOG_RESOLVERS=all      # + default resolvers

# run one named operation from the file with curl (the file is sent as the query)
node -e '
const q=require("fs").readFileSync("backend/docs/operations-step02.graphql","utf8");
fetch("http://localhost:4000/graphql",{method:"POST",headers:{"content-type":"application/json"},
 body:JSON.stringify({query:q,operationName:"Search"})}).then(r=>r.json()).then(j=>console.log(JSON.stringify(j,null,2)))'
```

---

## Quiz

1. `Post.title` has no resolver in our code. Where does its value come from, and what would
   happen if the in-memory post stored it as `headline` instead?
2. In the `ChainDemo` log, why does `Comment.author` run twice, and what will that number
   become for a page with 20 posts × 10 comments each?
3. `search` returns `[SearchResult!]!` and `node` returns `Node`. Why can you select `id`
   directly on `node(...)` but not on `search(...)`, and what does `__resolveType` do for both?
4. A client sends `posts(createdAfter: $d)` with `{ "d": 1700000000 }`. Which DateTime function
   rejects it, what HTTP status comes back, and did `Query.posts` run?
5. If we changed `Comment.author` from `User!` to `User` (nullable), what would the
   `NullPropagation` response look like with the broken comment? Would that be better or
   worse for a blog UI, and why?

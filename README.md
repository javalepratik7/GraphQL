# Inkwell

A mini blog (users, posts, comments, likes) built step by step to learn GraphQL hands-on.

- **Backend:** Node.js + Express 5 + Apollo Server 5 (GraphQL API), MySQL 8 via Drizzle ORM
- **Frontend:** React + Vite + Apollo Client 4 + React Router
- **Theory:** section numbers like §7.2 refer to `~/Desktop/Code/functionality/GraphQL.md`;
  Drizzle sections refer to `~/Desktop/Code/functionality/Drizzle.md`
- **Step notes:** one file per step in [notes/](notes/)

## Progress

- [x] **Step 1:** Skeleton, health check, `hello` query ([notes/step01.md](notes/step01.md))
- [x] **Step 2:** Blog schema (types, enums, interface, union, DateTime scalar) + resolvers over in-memory data ([notes/step02.md](notes/step02.md))
- [x] **Step 3:** MySQL + Drizzle ORM, migrations, resolver → service → model layers, seed script ([notes/step03.md](notes/step03.md))
- [x] **Step 4:** Mutations, input types, zod validation, Drizzle transactions, error codes ([notes/step04.md](notes/step04.md))
- [x] **Step 5:** DataLoader for all relations, N+1 measured and fixed (GetFeed: 231 → 7 SQL queries) ([notes/step05.md](notes/step05.md))
- [x] **Step 6:** JWT auth in context, `@auth` directive, ownership + field-level rules, draft visibility ([notes/step06.md](notes/step06.md))
- [x] **Step 7:** React + Apollo Client 4, routing, auth context, feed/post/user/search pages ([notes/step07.md](notes/step07.md))
- [x] **Step 8:** UI mutations: automatic updates, refetchQueries, cache.modify, evict + gc, optimistic likes/comments, ErrorLink ([notes/step08.md](notes/step08.md))
- [x] **Step 9:** Relay cursor pagination (`PostConnection`), filter/sort with an ORDER BY whitelist, denormalized `likeCount`, one index per sort, infinite scroll + URL filters, offset-paginated admin list ([notes/step09.md](notes/step09.md))
- [ ] Step 10

## Authentication (JWT)

Mutations and private data need a token. Log in, then send it on every request as
`Authorization: Bearer <token>`. Without it you're a logged-out visitor: published
posts, comments and profiles still work, `me` is `null`.

**Get a token in Sandbox** (http://localhost:4000/graphql):

1. Run this mutation (the file [backend/docs/operations-step06.graphql](backend/docs/operations-step06.graphql) has it as **Login**):
   ```graphql
   mutation { login(email: "rohan@inkwell.dev", password: "password123") { token user { id role } } }
   ```
2. Copy the `token` from the response.
3. Open the **Headers** tab, add key `Authorization` with value `Bearer <token>`.
4. Every operation now runs as Rohan. Delete the header to be logged out again.

**With curl:**

```bash
TOKEN=$(curl -s -X POST http://localhost:4000/graphql -H "Content-Type: application/json" \
  -d '{"query":"mutation { login(email: \"rohan@inkwell.dev\", password: \"password123\") { token } }"}' \
  | node -pe 'JSON.parse(require("fs").readFileSync(0)).data.login.token')
curl -s -X POST http://localhost:4000/graphql -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" -d '{"query":"{ me { id name email role } }"}'
```

Who may do what is listed in [backend/docs/auth-tests.md](backend/docs/auth-tests.md); `npm run test:auth` checks it all.

## MySQL setup (once)

Inkwell uses the local MySQL 8 server (system service, not Docker) with its **own** user,
never root. Run this as an admin (`sudo mysql` or `mysql -u root -p`), choosing a password
that satisfies your server's `validate_password` policy (upper + lower case, a digit and a
symbol). Letters, digits, `_` and `-` keep it URL-safe:

```sql
CREATE DATABASE IF NOT EXISTS inkwell      CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE DATABASE IF NOT EXISTS inkwell_test CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER IF NOT EXISTS 'inkwell'@'localhost' IDENTIFIED BY '<your password>';
GRANT ALL PRIVILEGES ON inkwell.*      TO 'inkwell'@'localhost';
GRANT ALL PRIVILEGES ON inkwell_test.* TO 'inkwell'@'localhost';
FLUSH PRIVILEGES;
```

Then in `backend/.env`:

```env
DATABASE_URL=mysql://inkwell:<your password>@127.0.0.1:3306/inkwell
```

URL-encode `@ : / # ?` in the password (`@` → `%40`).

## How to run

You need Node.js 20+ and MySQL 8. Use two terminals.

```bash
# Terminal 1: backend (http://localhost:4000)
cd backend
cp .env.example .env      # first time only, then set DATABASE_URL and JWT_SECRET:
#   node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
npm install               # first time only
npm run db:migrate        # create/update the tables (safe to run again)
npm run db:seed           # wipe + insert dev test data
npm run dev               # nodemon restarts on file changes
```

```bash
# Terminal 2: frontend (http://localhost:5173)
cd frontend
cp .env.example .env      # first time only (VITE_GRAPHQL_URL=http://localhost:4000/graphql)
npm install               # first time only
npm run dev
```

You should see in terminal 1:

```
🐬 MySQL connected (Drizzle): 127.0.0.1:3306/inkwell
🚀 GraphQL ready at http://localhost:4000/graphql
❤️  Health at http://localhost:4000/health
```

Then open http://localhost:5173: the feed of published posts, 10 at a time (scroll for more),
with search, tag and sort controls whose state lives in the URL (`/?tag=react&sort=likes`).
Log in (top right) with a dev account below to see your drafts on your profile, write posts
(New post), comment and like. As Asha (ADMIN), **Users** opens `/admin/users`: numbered
(offset) pages, for comparison with the feed's cursors.
In development a box at the bottom left has two switches: **"Simulate failure"** makes every
mutation fail after 800 ms, to watch optimistic updates roll back; **"keyArgs bug"** makes the
feed's cache forget the filter (step 9), to see different tag lists overwrite each other. For the cache, install the
**Apollo Client DevTools** browser extension (Chrome/Firefox) and open its "Apollo" tab in DevTools.
Open http://localhost:4000/graphql in the browser for Apollo Sandbox.

### Database commands (in `backend/`)

A schema change is always: edit `models/*.js` → `npm run db:generate` (review the new SQL in
`drizzle/`, commit it) → `npm run db:migrate`. Data changes that drizzle-kit can't derive
(a backfill, a FULLTEXT index) go in a `--custom` migration. Step 9 added:
`0002_posts_like_count` (new column), `0003_backfill_like_count` (custom: fills it from `likes`),
`0004_feed_sort_indexes` (one index per feed sort).


| Command | What it does |
|---|---|
| `npm run db:generate` | After editing `models/*.js`: write a new SQL migration into `drizzle/` (review it, commit it) |
| `npm run db:generate -- --custom --name=x` | Empty migration for hand-written SQL (the FULLTEXT index, the `like_count` backfill) |
| `npm run db:migrate` | Apply pending migrations (`scripts/migrate.js`) |
| `npm run db:seed` | Wipe all tables and insert 4 users, 30 posts, 80 comments, 100 likes |
| `npm run db:studio` | Browse the data in Drizzle Studio (https://local.drizzle.studio) |
| `npm run db:show-sql` | Print the SQL Drizzle generates for our writes (`.toSQL()`), without running it |
| `npm run db:eager-feed` | The feed via Drizzle's relational API (`with:`): prints its single SQL statement |
| `npm run db:explain-feed` | The feed's page-2 SQL from `.toSQL()`, with `EXPLAIN` + `EXPLAIN ANALYZE` per sort (`-- --sort=LIKES`, `-- --no-index`) |
| `npm run db:bulk-posts` | DEV-ONLY: add 20 000 posts so EXPLAIN shows real plans; `-- --remove` deletes exactly those again |
| `npm run demo:offset` | Offset vs cursor while a post is published between page 1 and 2: the duplicate, and no duplicate |
| `npm run test:auth` | Logs in as every seed user and checks the auth matrix (server must be running on a seeded DB) |

### Dev test accounts (DEV-ONLY data from `npm run db:seed`)

All passwords are **`password123`**. Never use these anywhere real.

| Public id | Name | Email | Role |
|---|---|---|---|
| `u1` | Asha Mehta | asha@inkwell.dev | ADMIN |
| `u2` | Rohan Iyer | rohan@inkwell.dev | AUTHOR |
| `u3` | Meera Shah | meera@inkwell.dev | READER |
| `u4` | Kavya Nair | kavya@inkwell.dev | AUTHOR |

### Debug switches (`backend/.env`, restart with `rs`)

- `LOG_RESOLVERS=true` (or `all`): print every resolver as it runs.
- `DB_LOG=true`: print every SQL statement Drizzle sends, and every DataLoader batch (`[userById] batch of 3 keys`).
- Always on: one line per GraphQL operation with its cost, e.g. `[a1b2c3d4] GetFeed → 7 SQL queries, 10.7 ms`.

### Quick checks

```bash
curl http://localhost:4000/health          # {"status":"ok","db":"up",...}

curl -X POST http://localhost:4000/graphql \
  -H "Content-Type: application/json" \
  -d '{"query":"{ posts(first: 3, filter: { status: PUBLISHED }) { totalCount pageInfo { hasNextPage endCursor } edges { node { id title author { name } } } } }"}'

# a mutation as Rohan: get $TOKEN first (see "Authentication (JWT)" above)
curl -X POST http://localhost:4000/graphql \
  -H "Content-Type: application/json" -H "Authorization: Bearer $TOKEN" \
  -d '{"query":"mutation($i: CreatePostInput!){ createPost(input: $i){ id title status tags } }","variables":{"i":{"title":"Hello from curl","body":"First!","tags":["demo"]}}}'
```

Saved operations to paste into Sandbox:
- [backend/docs/operations-step02.graphql](backend/docs/operations-step02.graphql): nested queries, variables, aliases, fragments, directives, unions
- [backend/docs/operations-step04.graphql](backend/docs/operations-step04.graphql): mutations, validation errors, errors as data (needs a token)
- [backend/docs/operations-step05.graphql](backend/docs/operations-step05.graphql): the N+1 benchmark queries, `likedByMe`, loader cache after mutations
- [backend/docs/operations-step06.graphql](backend/docs/operations-step06.graphql): login, signup, `me`, roles, drafts everywhere, field-level email
- [backend/docs/operations-step09.graphql](backend/docs/operations-step09.graphql): connections, `after` cursors, filter/sort, the 50 cap, bad cursors, `adminUsers`

The step 2–6 files query `posts` in its old list shape (`posts(status:, tag:) { id }`); since
step 9 it is a connection: `posts(filter: { status: PUBLISHED }) { edges { node { id } } }`.

### Ports already in use?

The frontend uses `strictPort: true`, so it fails instead of silently moving to 5174 (which CORS would then block).
Vite 8 also refuses a second dev server for the same project; `--bypass-lock` allows it on another port.
To run on other ports, override the env vars (real environment variables win over `.env`):

```bash
cd backend  && PORT=4100 CORS_ORIGIN=http://localhost:5273 npm run dev
cd frontend && VITE_GRAPHQL_URL=http://localhost:4100/graphql npx vite --port 5273 --bypass-lock
```

## Project structure

```
GraphQL/
├── README.md                 this file
├── .gitignore
├── notes/                    my learning notes, one per step (step01.md, ...)
├── backend/
│   ├── server.js             entry point: DB ping, Express + Apollo Server, /health, /graphql, shutdown
│   ├── .env / .env.example   local settings (.env is git-ignored) / committed template
│   ├── drizzle.config.js     drizzle-kit CLI config (generate / migrate / studio)
│   ├── drizzle/              generated + custom SQL migrations and meta/ snapshots (committed)
│   ├── docs/                 saved operations to paste into Sandbox
│   ├── config/               env.js (checks .env), db.js (mysql2 pool + Drizzle + logger)
│   ├── graphql/
│   │   ├── typeDefs/         the schema (SDL), one file per feature: base, user, post, comment, search
│   │   ├── resolvers/        thin resolvers per feature: ids in/out + one service call
│   │   ├── scalars/          custom scalars (DateTime)
│   │   ├── dataloaders/      per-request DataLoaders (one SQL per relation per level) + invalidate.js
│   │   └── directives/       custom schema directives like @auth
│   ├── models/               Drizzle tables (users, posts + post_tags, comments, likes), relations, schema.js
│   ├── services/             queries, zod schemas, permissions, transactions; `services` goes into the context
│   ├── scripts/              migrate.js, seed.js, show-sql.js, eager-feed.js, feed-explain.js, bulk-posts.js, offsetDemo.js
│   ├── middleware/           auth.js: Bearer token → user (or null) for the context
│   └── utils/                ids, cursor (opaque base64url cursors), fulltext, errors, validation, requestStore, queryCountPlugin, loggers
└── frontend/                 React + Vite + Apollo Client 4
    ├── .env / .env.example   VITE_GRAPHQL_URL
    └── src/
        ├── main.jsx          ApolloProvider → AuthProvider → BrowserRouter
        ├── App.jsx           the routes (/, /posts/:id, /posts/:id/edit, /users/:id, /search, /login, /signup, /posts/new, /admin/users)
        ├── index.css         all styles (no UI library)
        ├── components/       Layout, PostCard, PostForm, FeedFilters, InfiniteScroll, CommentList/Form, LikeButton, Toast, DevPanel, …
        ├── context/          AuthContext: user, token, login/logout (resets the Apollo cache)
        ├── graphql/          fragments.js, queries.js, mutations.js, subscriptions.js (a later step)
        ├── hooks/            useAuth, useToast, usePostFeed (pagination), usePostMutations / useToggleLike, useCommentMutations
        ├── pages/            one component per route
        └── services/         apolloClient.js (links, cache, type policies incl. relayStylePagination), feedParams (URL ↔ variables), permissions, …
```

Empty folders contain a `.gitkeep` file so Git tracks them (Git does not store empty folders).

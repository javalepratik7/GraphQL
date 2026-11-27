# Auth test matrix (step 6)

Every cell is checked automatically by `npm run test:auth` (`scripts/authSmokeTest.js`).
It logs in as each seed user over HTTP and sends `Authorization: Bearer <token>`, exactly
what Sandbox's Headers tab sends. To try a cell by hand, see "In Sandbox" below.

**Columns** (seed users, password `password123`):

| Column | Who | Role |
|---|---|---|
| Logged out | no `Authorization` header | none |
| Reader | meera@inkwell.dev (`u3`) | READER |
| Author-owner | rohan@inkwell.dev (`u2`), owns `p1` (published) and `p8` (draft) | AUTHOR |
| Other author | kavya@inkwell.dev (`u4`) | AUTHOR |
| Admin | asha@inkwell.dev (`u1`) | ADMIN |

`ok` = succeeds. Error codes are `errors[0].extensions.code`, with `data` null for that field.

## Authentication

| Operation | Logged out | Reader | Author-owner | Other author | Admin |
|---|---|---|---|---|---|
| `me` | `null` (no error) | u3 | u2 | u4 | u1 |
| `login` wrong password / unknown email | same `UNAUTHENTICATED` "Invalid email or password" for both | | | | |
| expired / tampered / wrong-secret / garbage token | treated as logged out: `me: null`, public queries still work | | | | |
| `signup` new email | ok, role AUTHOR, own email visible | | | | |
| `signup` same email again (any case) | `CONFLICT` | | | | |
| `signup` bad input | `BAD_USER_INPUT` + `fieldErrors.name/email/password` | | | | |

## Reading: drafts and field-level rules

| Operation | Logged out | Reader | Author-owner | Other author | Admin |
|---|---|---|---|---|---|
| `post(id: "p8")` (Rohan's draft) | `null` | `null` | p8 | `null` | p8 |
| `node(id: "p8")` | `null` | `null` | p8 | `null` | p8 |
| `user(id: "u2") { posts }` contains p8 | no | no | yes | no | yes |
| `search(term: "dataloader")` contains p8 | no | no | yes | no | yes |
| `posts` contains drafts | none | none | own drafts only | none | all |
| `users { email }` | all `null` | only own | only own | only own | all |

## Writing: roles (`@auth`) and ownership (services)

| Operation | Logged out | Reader | Author-owner | Other author | Admin |
|---|---|---|---|---|---|
| `createPost` | `UNAUTHENTICATED` | `FORBIDDEN` | ok | ok | ok |
| `updatePost(p1)` (Rohan's, published) | `UNAUTHENTICATED` | `FORBIDDEN` (role) | ok | `FORBIDDEN` (ownership) | ok |
| `updatePost(p8)` (Rohan's draft) | `UNAUTHENTICATED` | `FORBIDDEN` | ok | `NOT_FOUND` (can't see it) | ok |
| `deletePost` (Rohan's published post) | `UNAUTHENTICATED` | `FORBIDDEN` | ok | `FORBIDDEN` | ok |
| `deletePost` (Rohan's draft) | `UNAUTHENTICATED` | `FORBIDDEN` | ok | `NOT_FOUND` | ok |
| `addComment(p1)` | `UNAUTHENTICATED` | ok | ok | ok | ok |
| `addComment(p8)` (draft) | `UNAUTHENTICATED` | `NOT_FOUND` | ok | `NOT_FOUND` | ok |
| `deleteComment` (Meera's comment on Rohan's post) | `UNAUTHENTICATED` | ok (comment author) | ok (post author) | `FORBIDDEN` | ok |
| `toggleLike(p1)` twice | `UNAUTHENTICATED` | like → unlike | like → unlike | like → unlike | like → unlike |
| `setUserRole(u3, AUTHOR)` | `UNAUTHENTICATED` | `FORBIDDEN` | `FORBIDDEN` | `FORBIDDEN` | ok |
| `setUserRole` on yourself | | | | | `FORBIDDEN` |
| after promotion: Meera's **old** token, `createPost` | | ok (role is re-read from the DB on every request) | | | |

Why `FORBIDDEN` for the reader on `updatePost`, but `NOT_FOUND` for the other author on a draft?
- The reader is stopped by `@auth(requires: AUTHOR)` **before** any row is loaded.
- The other author passes the role check, but the service loads the post through
  `visiblePosts(viewer)`, and someone else's draft doesn't exist for them. Answering
  `FORBIDDEN` would confirm that a draft with that id exists.

## Last run

```
$ npm run db:seed && npm run test:auth
…
80 passed, 0 failed
```

Run twice in a row: 80/80 both times. A fingerprint of the database (row counts, roles,
MD5 of all post contents and of all likes) was identical before and after: the test
cleans up everything it creates.

## In Sandbox

1. Paste `docs/operations-step06.graphql`, run **Login** with
   `{ "email": "rohan@inkwell.dev", "password": "password123" }`.
2. Copy `data.login.token`.
3. **Headers** tab → key `Authorization`, value `Bearer <token>`.
4. Run any row's operation. Switch users by logging in as someone else and replacing
   the header; remove it to be logged out.

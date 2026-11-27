# Step 6: JWT auth in context, @auth directive, ownership + field-level rules

> Theory: GraphQL.md §10 (authentication & authorization), §10.4 (schema directives),
> §10.5 (token storage), §8 (breaking changes).
> Operations: [backend/docs/operations-step06.graphql](../backend/docs/operations-step06.graphql).
> Test matrix: [backend/docs/auth-tests.md](../backend/docs/auth-tests.md) · `npm run test:auth` → 80 passed.

---

## In simple English

**Authentication (authN) is showing your ID at the door.** You log in once with email and
password. The server hands you a stamped badge (the token). On every visit you show the
badge, and the door checks the stamp is genuine and not expired. It doesn't decide what
you may do, only **who you are**. In Inkwell this happens in exactly one place: while
building the context, before any resolver runs.

**Authorization (authZ) is which rooms your badge opens.** Knowing you're Rohan isn't enough.
- Some rooms need a **role**: only authors may write posts, only admins may change roles.
- Some depend on the **thing** you touch: you may edit *your* post, not Kavya's.
- Some are about **parts** of a thing: anyone may see Kavya's profile, but only Kavya
  (and admins) may see her email.

Each kind of check lives where the information it needs is available.

**No badge isn't a crime.** Most of Inkwell is public. A visitor without a token, or with an
expired one, is just a logged-out visitor. They can still read published posts. Only the
rooms that need a badge say "please log in".

---

## Request → token → context → resolver

```
Client                        Server
──────                        ──────
login(email, password) ─────► authService.login: SELECT id, password_hash WHERE email = ?
                                bcrypt.compare(…)  (same error for unknown email / wrong password)
◄──────── { token, user } ──── jwt.sign({ sub: "2", role }, JWT_SECRET, { expiresIn: 7d })

stores the token

POST /graphql
Authorization: Bearer eyJ…  ─► requestStoreMiddleware → cors → json → Apollo
                                 │
                                 ▼ context({ req })                       middleware/auth.js
                                 │  jwt.verify(token, secret, { algorithms: [HS256], issuer })
                                 │    ✗ expired / bad signature / garbage → user = null (+ debug log)
                                 │  user = SELECT public columns FROM users WHERE id = Number(sub)
                                 │  → { user, loaders: createLoaders(user), services, requestId }
                                 ▼
                              @auth wrapper (directive)    "logged in? role high enough?"
                                 ▼
                              resolver (thin)              ids in/out, call one service
                                 ▼
                              service                      ownership with the loaded row,
                                 ▼                         visiblePosts(viewer) in every query
                              Drizzle → MySQL
                                 ▼
                              field resolvers              User.email: owner/admin only
```

Why reload the user on every request (one primary-key lookup, +1 in the SQL count)?
Because the token can be 7 days old. Measured: after `setUserRole(u3 → AUTHOR)`, Meera's
**old** token could create a post on the very next request. A deleted user's token stops
working immediately. The `role` claim in the token is informational only; MySQL is the
source of truth.

## The four authorization levels in Inkwell (§10.3)

| Level | Question | Inkwell example | Where it lives |
|---|---|---|---|
| **Operation** | Logged in at all? | `toggleLike`, `addComment` | `@auth` (default READER) → `requireAuth` |
| **Role** | High enough role? | `createPost` needs AUTHOR, `setUserRole` needs ADMIN | `@auth(requires: …)` → `requireRole`, ranks READER < AUTHOR < ADMIN |
| **Ownership / row** | Your row? | edit/publish/delete only your posts; delete a comment if you wrote it or own the post | **services** (`canEditPost`, `canDeleteComment` from `utils/authz.js`), needs the loaded row |
| **Field** | May you see this field? | `User.email` for the user themself and admins | the `User.email` field resolver (`canSeeEmail`) |
| (visibility, row-level for reads) | Does this row exist *for you*? | drafts | `visiblePosts(viewer)` in every query (below) |

### Directive vs service checks

```graphql
createPost(input: CreatePostInput!): Post! @auth(requires: AUTHOR)
```

- `authDirectiveTransformer` runs once at startup. `mapSchema` visits every field;
  `getDirective` finds `@auth`; the field's resolver is wrapped with `requireRole(context, requires)`.
- **The directive knows WHO** (context.user). It runs before the resolver, so a reader's
  `createPost` fails before any SQL. The rule is also visible in the schema and in Sandbox.
- **It can't know WHICH ROW.** "Only the author may edit post 12" needs post 12 loaded,
  so that's in `postService.update`.
- Services **also** call `requireRole`/`requireAuth` (defence in depth). A service called from
  a script, a test or a future REST route has no directive in front of it.

### `"5" !== 5`

The JWT `sub` claim is a **string** (`"2"`, as the JWT spec requires), GraphQL `ID`s are
strings, but MySQL rows have **numbers**. `post.authorId !== user.id` with one string side
says "not the owner" to the real owner, giving a puzzling FORBIDDEN. `utils/authz.js` compares with
`sameId(a, b) = Number(a) === Number(b)`. `middleware/auth.js` also converts `sub` to a
number once, so `context.user.id` is always the DB row's number.

## One shared rule for drafts: `visiblePosts(viewer)`

```js
export function visiblePosts(viewer) {
  if (isAdmin(viewer)) return undefined;                 // no filter (and() drops undefined)
  const published = eq(posts.status, 'PUBLISHED');
  return viewer ? or(published, eq(posts.authorId, viewer.id)) : published;
}
```

§10.3's warning: a post is reachable through **many paths**. Every one of them uses this condition:

| Path | Uses `visiblePosts` via |
|---|---|
| `posts(...)` | `postService.list(viewer, …)` |
| `post(id)`, `node(id: "p…")`, `Comment.post` | `postById` loader (built per request for the viewer) |
| `user { posts }` | `postsByAuthor` loader |
| `search` (posts) | `searchService.search(term, viewer)` |
| `search` (comments), `node(id: "c…")` | comments **joined to their post**: a comment on a hidden draft is hidden too |
| `updatePost`, `publishPost`, `deletePost`, `addComment`, `toggleLike`, `deleteComment` | `getVisibleOrThrow(id, viewer)` |

Checked by the smoke test for p8 (Rohan's draft) in all five read paths × five users: hidden
for logged out, reader and Kavya; visible for Rohan and Asha.

**Why `post(id: <someone's draft>)` returns `null`, not `NOT_FOUND`/`FORBIDDEN`:** `post` is a
nullable field and "no such post" is already `null`. Returning the same `null` for "exists but
not yours" means an outsider can't tell a draft exists. `FORBIDDEN` would confirm it.
Mutations on someone else's draft answer `NOT_FOUND` for the same reason. Kavya gets
`FORBIDDEN` only for Rohan's **published** posts, which she can see anyway.

## Field-level: `User.email`

```js
email: (user, _args, { user: viewer }) => (canSeeEmail(viewer, user) ? user.email : null),
```

- The row still contains the email. The resolver decides who **sees** it.
- The schema changed `email: String!` → `email: String`. That's a breaking change for clients
  that assumed a value (§8), acceptable here because nobody consumes the API yet.
- `login`/`signup` responses: that request has no token, so `context.user` is null.
  `authResolvers` switch the rest of the response to the new user (`context.user` + fresh
  loaders), so `login { user { email } }` shows your own email.

## Signup, login, tokens

- **Signup creates an AUTHOR.** Reading needs no account, so people sign up to write.
  Admins can demote spammers with `setUserRole`.
- **Duplicate email:** no SELECT first. The `UNIQUE(email)` index decides atomically →
  `ER_DUP_ENTRY` → `CONFLICT` via `utils/dbErrors.js`. Emails are lower-cased, so
  `ASHA@…` collides with `asha@…`.
- **Password rules:** at least 8 characters; at most **72 bytes**, because bcrypt silently ignores the rest.
- **Login gives the same error for an unknown email and a wrong password.** Different answers
  would let anyone check which emails have accounts. We also run `bcrypt.compare` against a
  dummy hash when the email is unknown, so timing doesn't give it away either. Measured
  (median of 9): wrong password 70.6 ms, unknown email 69.6 ms, correct 70.2 ms.
- **JWT_SECRET** is required and at least 32 characters (checked at startup). Generate one with
  `node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"`.
  `verify` pins `algorithms: ['HS256']` and `issuer`, so tokens with `alg: none` or another
  issuer are rejected.

### JWT structure: `header.payload.signature`

A real token from this step, decoded:

```
header   {"alg":"HS256","typ":"JWT"}
payload  {"sub":"2","role":"AUTHOR","iat":1795787697,"exp":1796392497,"iss":"inkwell-api"}
signature  HMAC-SHA256(base64url(header) + "." + base64url(payload), JWT_SECRET)   (43 chars)
```

- Each part is **base64url**: encoded, **not encrypted**. Anyone holding the token can read
  the payload, so never put secrets in it (no email, no password hash).
- The signature makes it **tamper-proof**. Change one character and `verify` fails ("invalid
  signature"). Without the secret nobody can make a valid one. The smoke test tries a
  tampered, an expired, a wrong-secret and a garbage token: all are treated as logged out.
- **Signed vs encrypted:** JWS (what we use) = readable + verifiable. JWE = encrypted, unreadable
  without a key. Rarely needed when the payload holds only an id and a role.

### Invalid token → `null` user, not an exception

If `context` threw on a bad token, one expired token in a browser would break **every**
request, including public pages. With `user = null` the request continues as logged out, and
only `@auth` fields and the services refuse, with a clear `UNAUTHENTICATED`. The server logs why:

```
[auth] token rejected: jwt expired → continuing as logged out
[auth] token rejected: invalid signature → continuing as logged out
```

### Logout with stateless JWTs

The server keeps **no session**: a token is valid until `exp` because the signature checks
out. "Log out" therefore means **the client deletes its token** (and clears its Apollo cache, §10.5).
There is nothing to do server-side, and a stolen token keeps working until it expires.

What the usual additions would bring (not built):
- **Refresh tokens:** a short-lived access token (e.g. 15 min) plus a long-lived refresh token stored
  server-side (a table) and sent in an httpOnly cookie. Logout deletes the refresh token, so a
  stolen access token dies within minutes.
- **A token denylist table** (`revoked_tokens(jti, expires_at)`): add a `jti` (token id) claim;
  logout inserts it; `getUserFromToken` checks the table. This gives instant revocation at the cost of
  one lookup per request, i.e. state again.
- Cheaper variant: a `token_version` column on users. Bump it on "log out everywhere" or a
  password change, put it in the token, and compare on every request (we already load the user).

## Token storage options (for step 7)

| Where | Risk | Notes |
|---|---|---|
| `localStorage` + `Authorization` header | Any XSS can read and steal it | simplest; fine for learning, if all rendered HTML is escaped (React does) |
| httpOnly cookie | JS can't read it; CSRF instead (mitigated by `SameSite=Lax/Strict` + Apollo's CSRF prevention) | needs the server to set/read cookies and CORS `credentials` |
| memory + refresh token in httpOnly cookie | the most moving parts | the usual production setup |

Step 7 will likely use `localStorage` + an Apollo Link that adds the header, and call
`client.clearStore()` on logout so the next user doesn't see cached private data.

## Changes beyond the brief

- `@auth` is also on `updatePost`, `publishPost`, `deletePost` (AUTHOR), `deleteComment`
  and `updateProfile` (any user), not only the four listed fields.
- Admins can't change their **own** role (the last admin could lock everyone out).
- `addComment` and `toggleLike` now check post visibility first. Step 4's "insert and let the
  FK fail" can't tell a hidden draft from a missing post. The FK stays as the backstop.
- `services/permissions.js` (step 4) was replaced by `utils/authz.js`; `middleware/devUser.js` was removed.
- Step 2–5 operations run logged out now show `email: null` and no drafts. That's
  intended: the same queries with Asha's token return what they used to.

## Commands

```bash
cd backend
npm i jsonwebtoken @graphql-tools/utils
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"   # → JWT_SECRET in .env
npm run db:seed && npm run dev
npm run test:auth            # in a second terminal → 80 passed, 0 failed
```

---

## Quiz

1. A request arrives with an expired token and asks for `posts { title }` and `me { name }`.
   What does the response contain, and why doesn't the server reject the whole request?
2. Kavya calls `updatePost(id: "p1")` and gets FORBIDDEN, but `updatePost(id: "p8")` gives
   NOT_FOUND. Both posts belong to Rohan. Why the difference, and which layer produces each?
3. Someone adds `Query.draftsOf(userId: ID!): [Post!]!` with its own Drizzle query. Which rule
   is easy to forget, and how does `visiblePosts(viewer)` make it hard to forget?
4. Decode the payload of your own token (base64url). What could an attacker learn from it,
   and what can't they do with that knowledge?
5. An admin demotes a spammer from AUTHOR to READER. The spammer's token says `role: AUTHOR`
   and is valid for 6 more days. Can they still create posts? Which line of code answers that?

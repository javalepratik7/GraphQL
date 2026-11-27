# Step 7: React + Apollo Client 4, routing, auth context, feed/post/user/search pages

> Theory: GraphQL.md §14 (Apollo Client: setup, hooks, normalized cache, type policies,
> fetch policies, links, DevTools), §10.5 (token storage, clearing the cache on logout).
> Versions: @apollo/client 4.3.8, react-router-dom 7.18.7, React 19, Vite 8.

---

## In simple English

**Apollo Client is a smart data layer between your React components and the server.** A
component says "I need the feed" (`useQuery(GET_FEED)`). Apollo sends the request, gives the
component `loading` → `data` (or `error`), and **remembers** the answer. Next time someone
needs the same data, Apollo can answer from memory without asking the server.

**A normalized cache is a filing cabinet with one folder per object.** The server answers in
nested trees: a list of posts, each containing its author. Apollo cuts the tree apart and
files every object **once**, in a folder labelled with its type and id: `Post:p29`, `User:u2`.
Where an object used to sit inside another, it leaves a note saying "see folder User:u2" (a
`__ref`). So Rohan's details exist once, however many posts, comments and pages mention him.
Update the folder, and every screen showing Rohan updates.

```
 server response (a tree)                    InMemoryCache (flat, one entry per object)
 ───────────────────────                     ──────────────────────────────────────────
 posts: [                                     ROOT_QUERY
   { id: "p29", title: "N+1 queries…",          posts({"status":"PUBLISHED","tag":null}):
     author: { id: "u2",                           [ {__ref:"Post:p29"}, {__ref:"Post:p28"}, … ]
               name: "Rohan Iyer" } },          post({"id":"p29"}): {__ref:"Post:p29"}    ← from GetPost
   { id: "p28", title: "Dark mode…",            me: {__ref:"User:u2"}                    ← from GetMe
     author: { id: "u4", … } },
   …                                          Post:p29 { title, excerpt, tags, likeCount…,
 ]                                                       author: {__ref:"User:u2"},
                                                         comments: [{__ref:"Comment:c26"}, {__ref:"Comment:c63"}] }
                                              Post:p28 { …, author: {__ref:"User:u4"} }
                                              User:u2  { id:"u2", name:"Rohan Iyer", avatarUrl:null, role:"AUTHOR" }
                                              Comment:c26 { body, author: {__ref:"User:u3"} }
```

These are real keys from my browser after opening the feed and then p29: 33 entries
(26 posts, 4 users, 2 comments). `"name":"Rohan Iyer"` appears **exactly once** in the whole
cache, although Rohan wrote 9 of the 26 posts on the feed.

---

## Architecture: links → cache → hooks

```
 Component                         Apollo Client                                     Server
 ─────────                         ─────────────                                     ──────
 useQuery(GET_POST, {id:"p29"}) ─► InMemoryCache: complete answer? ── yes ──► data (no request)
                                        │ no
                                        ▼
                                   link chain
                                   [SetContextLink] adds Authorization: Bearer <token from localStorage>
                                        ▼
                                   [HttpLink] POST /graphql { operationName: "GetPost", query, variables }  ──►
                                        ◄────────────────────────────── { data: { post: {…} } } ◄──────────
                                   normalize into the cache (Post:p29, User:u2, Comment:c26…)
                                        ▼
 re-render with data  ◄──────────── every useQuery watching those objects is notified
```

- **Links** are middleware, run in order, for every operation. `SetContextLink` is
  *non-terminating*: it reads the token **on each request** (so it's always current after
  login/logout) and passes the operation on. `HttpLink` is *terminating*: it sends the HTTP
  request. Step 9 adds a `split` that sends subscriptions to a WebSocket link.
- **The cache** (`InMemoryCache`) stores normalized objects and answers queries from them.
  Type policies customize how fields are read (our cache redirects below).
- **Hooks** (`useQuery` from `@apollo/client/react` in v4) connect components to both.

Apollo Client 4 changes from what older tutorials show:
- React APIs are imported from `@apollo/client/react`.
- `setContext` became `new SetContextLink((prevContext, operation) => …)`.
- Errors are `CombinedGraphQLErrors` (check with `CombinedGraphQLErrors.is(error)`) instead of `error.graphQLErrors`.
- `rxjs` is a peer dependency.

**Network tab:** a cold page load sends 2 requests (`GetFeed`, plus `GetMe` to restore the
session). Every in-app navigation after that sends exactly **one** `POST /graphql`, with its
`operationName` in the body: `GetPost`, `GetFeed`, `GetUser`, `Search`. Going **back** to a
page already seen sends **none**.

---

## Experiments (measured in headless Chrome over the DevTools protocol)

### 1. Normalization: `Post:p29` and `User:u2` stored once, referenced by `__ref`

After feed → post p29:

```
ROOT_QUERY.posts({"status":"PUBLISHED","tag":null})[0..1] = [{"__ref":"Post:p29"},{"__ref":"Post:p28"}]
Post:p29 = { id:"p29", title:"N+1 queries: spot them early", …, author:{"__ref":"User:u2"},
             body:"…", comments:[{"__ref":"Comment:c26"},{"__ref":"Comment:c63"}] }
User:u2  = { id:"u2", __typename:"User", name:"Rohan Iyer", avatarUrl:null, role:"AUTHOR" }
```

`Post:p29` was written by **two** queries: GetFeed (title, tags, counts…) and GetPost (body,
comments, updatedAt). Apollo **merged** them into one object.

### 2. Fetch policies (§14.7): feed → post → back to the feed, with 400 ms network latency

| `fetchPolicy` on GetFeed | Cards on screen 100 ms after "back" | Requests on "back" | Result written to cache? | Use it for |
|---|---|---|---|---|
| `cache-first` (default) | **26, instantly** | **0** | yes | most data |
| `cache-and-network` | 26 instantly (cached), then replaced by fresh data | 1 | yes | feeds that should be fast *and* fresh |
| `network-only` | 0, spinner | 1 | yes (others can reuse it) | must-be-fresh data; `GetMe` at startup |
| `no-cache` | 0, spinner | 1 | **no**: `ROOT_QUERY.posts` absent, only `Post:p29` (from GetPost) existed | one-off / sensitive data |

The first attempt measured at 15 ms without added latency and showed "instant" for every
policy: the local API answers in under 15 ms. Emulating 400 ms latency made the difference visible.
The feed stays `cache-first`. `GetMe` uses `network-only` + `nextFetchPolicy: 'cache-first'`:
the server must confirm a stored token once at startup, then later reads come from the cache.

### 3. Cache redirect for `Query.post` (§14.6)

`GetPost` asks for the field `post({"id":"p29"})`, which the cache has never seen, even though the
**object** `Post:p29` is already there from the feed. The type policy

```js
Query: { fields: { post: { read: (existing, { args, toReference }) =>
  existing ?? toReference({ __typename: 'Post', id: args.id }) } } }
```

points the field at that object. With `returnPartialData: true` on the post page, here is what
was on screen 100 ms after clicking a post (400 ms latency):

| | h1 | spinner |
|---|---|---|
| without the redirect | — | "Loading…" (whole page) |
| with the redirect | "N+1 queries: spot them early" (and the author, tags, counts) | "Loading comments…" |

This works because our ids are global (`p29`): `Query.post(id)` and the `Post` cache key use the same id.

### 4. Removing `id` from the PostCard fragment

```
cache keys: ["ROOT_QUERY","User:u2","User:u4","User:u1"]          ← no Post:* at all
ROOT_QUERY.posts[0] = {"__typename":"Post","title":"N+1 queries…", …}  ← a full inline copy, no __ref
first card link href: /posts/undefined
console: Each child in a list should have a unique "key" prop (×2)
click → GetPost {"id":"undefined"} → "Invalid id "undefined"" BAD_USER_INPUT
```

Without `id`, Apollo can't compute `Post:<id>`, so each post is stored **inside** the list
that fetched it. GetPost can't merge into it, the cache redirect has nothing to find, and a
future `toggleLike` result couldn't update it. Users still had `id` (UserSummary), so they
stayed normalized. Reverted: every fragment selects `id`.

---

## Fragment colocation

`fragments.js` defines what each component renders:

| Fragment | Rendered by | Spread in |
|---|---|---|
| `UserSummary` (id name avatarUrl role) | Avatar, author links, RoleBadge | PostCard, CommentFields, GetMe, GetUser, Search, Login/Signup |
| `PostCard` (id title excerpt tags status likeCount commentCount likedByMe createdAt author) | `<PostCard>` | GetFeed, GetPost, GetUser |
| `CommentFields` (id body createdAt author) | `<CommentList>` | GetPost |

When `<PostCard>` needs a new field, it's added to the fragment once and every query that
renders a card fetches it. The component and its data needs change together. Relay takes this
further: each component file declares its own fragment, and the compiler enforces it.

## Auth flow on the client

```
startup ─► AuthProvider: useQuery(GetMe, network-only)
              SetContextLink sends the stored token (if any)
              me = User → logged in      me = null → logged out; a stale token is deleted
login   ─► client.mutate(LOGIN) ─► save token ─► resetStore() (empty + refetch active queries)
              ─► GetMe(auth) ─► header "Rohan Iyer AUTHOR" ─► navigate back to where /login was entered from
logout  ─► remove token ─► resetStore() ─► mounted pages refetch as anonymous
```

- `ProtectedRoute` waits for `initializing` (don't bounce a logged-in user while GetMe is in
  flight), redirects to `/login` with `state.from`, and LoginPage navigates back after
  success. Measured: `/posts/new` logged out → `/login` ("Log in to continue to /posts/new.")
  → login → back on `/posts/new`.
- It's **UX only**. Anyone can bypass a React redirect; the server's `@auth` and services
  checks (step 6) are the real protection.
- The token is in `localStorage` (simple, survives reloads; readable by XSS, so we never
  inject raw HTML). Reload kept the session: `GetMe(auth)` → "Rohan Iyer AUTHOR".

### Why empty the cache on logout (and login), and why `resetStore`, not `clearStore`

The cache holds data **fetched as someone**. Measured, logged in as Rohan: the cache held his
email, the profile showed "Your posts (11, 2 drafts)", and 25 feed cards showed ♥ (likedByMe).
If the next person at this browser logged in, `cache-first` would show them Rohan's drafts and
hearts from memory.

My first version did what §10.5 suggests literally: `clearStore()`, then `writeQuery(me)`.
That **failed**. After login, the header kept saying "Log in" and ProtectedRoute bounced
straight back to /login, although the token was saved and `me` was in the cache. The reason:
`clearStore()` empties the cache **and detaches every mounted `useQuery` from it**. My
`writeQuery` reached the cache, but no hook was listening, and a mounted feed would keep
showing the old user's ♥ flags.

`resetStore()` = `clearStore()` + **refetch every active query** (with the new token), which
reconnects them. Measured after the switch:

| | Requests | Cache afterwards |
|---|---|---|
| login | `Login`, `GetMe(auth)` | 2 entries: `me → User:u2` (only data fetched as Rohan) |
| logout while on the feed | `GetFeed`, `GetMe` (no auth) | `me: null`, 26 posts, ♥ 25 → 0, **no emails** |

Use `clearStore()` when nothing is mounted that should show data (e.g. right before a full
page redirect); use `resetStore()` when the app keeps running as someone else.

---

## Pages

| Route | Query | Notes |
|---|---|---|
| `/` and `/?tag=x` | GetFeed | `useSearchParams`; tags link to `/?tag=…` |
| `/posts/:id` (`/posts/p29`) | GetPost | cache redirect + `returnPartialData`; `null` → "Post not found" (missing or someone else's draft) |
| `/users/:id` (`/users/u2`) | GetUser | your own profile: drafts + email (server-side rules from step 6) |
| `/search?q=…` | Search | union; each `__typename` its own card (blue person, orange post, green italic comment) |
| `/login`, `/signup` | Login / Signup mutations | errors show message + code; signup shows `fieldErrors` per field |
| `/posts/new` | — | `ProtectedRoute roles={['AUTHOR','ADMIN']}`; the editor is step 8 |
| anything else | — | NotFoundPage |

## Other fixes found while testing

- **"Log out" was invisible** (white text on a transparent ghost button): a `.nav .button`
  colour rule also hit `.button--ghost`.
- **The post meta line used the article's serif body style,** because it's also a `<p>` inside `.post`.
- **External avatars** (pravatar.cc) can fail to load, so `Avatar` falls back to initials on `onError`.
- **oxlint "fast refresh" warnings:** context objects and helpers moved out of component files
  (`authContext.js`, `describeError.js`); the exposed `token` is derived, not set in an effect.
- **Vite 8 refuses a second dev server for the same project:** `--bypass-lock` to test on another port.
- **Responsive:** no horizontal overflow at 390 px width.

## Commands

```bash
cd frontend
npm i @apollo/client graphql rxjs react-router-dom
cp .env.example .env
npm run dev                          # http://localhost:5173, backend on :4000
# Browser: install "Apollo Client DevTools", or in the console:
inkwellApollo.cache.extract()        # the normalized cache
```

---

## Quiz

1. You open `/posts/p29` directly (typing the URL, nothing cached yet). Does the cache redirect
   help? What do you see first, and how many requests are sent?
2. Kavya's name is shown on 7 feed cards and in 3 comments. A mutation in step 8 returns
   `{ __typename: "User", id: "u4", name: "Kavya N." }`. How many places on screen update, and
   why doesn't the feed need to be refetched?
3. Which fetch policy would you pick for (a) the feed, (b) `me` at startup, (c) a one-time
   "export my data" query, and why? Give the measured behaviour that supports each choice.
4. Why did `clearStore()` + `writeQuery(me)` leave the header saying "Log in", and what does
   `resetStore()` do differently?
5. You forget `id` in `UserSummary`. Name two things that would go wrong in the cache or the UI.

# Step 8: UI mutations with cache.modify, evict, optimistic likes/comments, error link

> Theory: GraphQL.md §14.4 (updating the cache after mutations), §14.5 (optimistic UI),
> §14.8 (links), §11.6–§11.7 (field errors on the client).
> Code: `frontend/src/hooks/usePostMutations.js`, `useCommentMutations.js`, `services/apolloClient.js`.
> Every number below was measured in headless Chrome over the DevTools protocol (Network
> requests by `operationName`, the cache via `inkwellApollo.cache.extract()`).

---

## In simple English

**The cache is a shared notebook.** Every page reads from the same notebook: one page per
object (`Post:p29`, `User:u2`) plus a few lists ("the feed is p30, p29, p28…").

- **Some changes the notebook fixes itself.** When the server answers "Post p29 now has
  the title X", Apollo finds page `Post:p29` and updates it. Every screen showing p29 (feed
  card, post page, profile) changes at once. You write no code.
- **Some changes you must write in by hand.** A **new** comment: the notebook stores it,
  but nobody wrote "it belongs to p29's comment list" or "p29 now has 3 comments". A **deleted**
  post: the notebook still has its page and the lists still mention it. A post that became
  **published**: the server decides what "the feed" contains, so the notebook can't guess it
  should be added there. For these you either write the change in yourself (`cache.modify`,
  `cache.evict`) or ask the server for a fresh copy of the list (`refetchQueries`).
- **Optimistic UI is "assume yes, undo if no."** When you click ♥, the answer is almost
  certainly "liked, count + 1". So Apollo writes that answer in pencil right away (0 ms) and
  sends the request. If the server agrees, the pencil is replaced by ink. If it fails, the
  pencil is erased and the heart jumps back.

---

## Which cache-update technique when (with Inkwell's examples)

| Situation | Technique | Inkwell example | Cost | Measured |
|---|---|---|---|---|
| An existing object's **fields** changed and the response has its `id` | **Automatic** (normalized merge) | Edit post (`UpdatePost` returns `id title body excerpt tags status updatedAt`) | 0 extra requests, 0 code | Title changed on the post page, feed card **and** profile card. Requests for the edit + visiting all 3 screens: `["UpdatePost"]` |
| An object changed **which lists it belongs to** (server-side filter) | **Automatic + evict the list field** | Publish (draft → published feed) | 1 request, later, only if the list is shown | without evict: back on the feed, **not there**, 0 requests (stale). With `cache.evict({ id: 'ROOT_QUERY', fieldName: 'posts' })`: back on the feed → `GetFeed` → **there** |
| A **new** object in a list you can't easily compute | **refetchQueries** | Create post | 1 extra request (the whole feed) | `['GetFeed']` (by name): `CreatePost` only, feed **stale** (not mounted!). `[{ query: GET_FEED, variables: { tag: null } }]`: `CreatePost` + `GetFeed`, then **0** requests and the post on top when you open the feed |
| A **new** object whose list you know exactly | **update + cache.modify** (+ `writeFragment`, dedupe by id) | Add comment → `Post.comments` + `commentCount` | 0 extra requests | Requests: `["AddComment"]`. Cache: `Post:p29.comments = [c26, c63, c81]`, `commentCount: 3` |
| You know the answer before the server | **optimisticResponse** | Like toggle; add comment (temp id) | 0 ms feedback | Heart flipped at 30 ms; comment visible greyed at 60 ms (`temp-1795789366755`), became `c81` |
| Something was **deleted** | **evict + gc** (+ fix counters) | Delete comment; delete post | 0 extra requests | Delete post: gone from feed **and** profile, `Post:p32` not in the cache, requests `["DeletePost"]` |

How to choose:
1. Does the response contain the changed object with `id`? → nothing to do.
2. Did list **membership** change? Deleted → **evict**. Added and you can compute where →
   **cache.modify**. Added and you can't (sorting, filters, pagination) → **refetchQueries**
   (now), or **evict the list field** (refetch later, only if shown).
3. Can you predict the server's answer? → add **optimisticResponse** for instant feedback.

### The `refetchQueries` surprise

```js
refetchQueries: ['GetFeed']                               // by NAME: only ACTIVE (mounted) queries
refetchQueries: [{ query: GET_FEED, variables: { tag: null } }]   // OBJECT: fetched even if unmounted
```

You create posts on `/posts/new`, where the feed isn't mounted. The name form therefore
refetched **nothing**, and the new post was missing from the feed until a reload. The object
form fetched `GetFeed` right away. With `awaitRefetchQueries: true` the mutation's promise
resolves only after that, so navigating to the feed shows the fresh list with 0 requests.
Trade-off: one extra request of the whole feed (26 posts) to add one post, but no code that
has to know the feed's sort order or filters. Tag feeds (`?tag=react`) aren't refetched and can
miss the post until reload.

`CREATE_POST` also selects `comments { ...CommentFields }` (an empty list). The post page
we redirect to then finds everything `GetPost` needs in the cache: **no `GetPost`** after creating.

---

## Optimistic flow

```
click ♥ ──► mutate({ optimisticResponse: { toggleLike: { __typename:"Post", id:"p29",
         │                                               likedByMe: true, likeCount: 5 } } })
         │
         ├─► OPTIMISTIC LAYER written on top of the cache ─► every Post:p29 view re-renders (0 ms)
         │
         └─► request in flight (link chain → server) …
                 │
                 ├─ success: optimistic layer REMOVED, real result written to the cache
                 │           (usually identical → no visible change)
                 │
                 └─ error:   optimistic layer REMOVED, nothing written
                             → the UI shows the cache as it was: automatic ROLLBACK
                             (+ ErrorLink toast; the mutate() promise rejects)
```

### Rollback demo (dev "Simulate failure" box)

The dev-only link before `HttpLink` makes every mutation wait 800 ms and then fail like a
dropped connection. First a normal click (400 ms latency): ♥ 4 → ♡ 3 at 30 ms, confirmed by
one `ToggleLike`. Then, with "Simulate failure" ticked, clicking the now-unliked post (♡ 3), sampled:

```
before:  ♡ 3 (not liked)
  30 ms: ♥ 4 (liked)               ← optimistic
 400 ms: ♥ 4
 700 ms: ♥ 4
 900 ms: ♡ 3 (not liked)           ← failed at 800 ms: optimistic layer discarded
1300 ms: ♡ 3
toast: "Can't reach the server: Failed to fetch (simulated failure)"
requests that reached the network: none
```
The rollback needs no code: the optimistic layer is simply thrown away. `LikeButton` only
catches the rejected promise, so it isn't reported as unhandled.

### `update` runs twice with an optimistic response

`addComment` has both `optimisticResponse` and `update` (which does `commentCount + 1` and
appends the ref). The update function runs:

1. **immediately** with the fake comment `temp-…`, writing into the **optimistic layer**;
2. **again** with the real comment `c81` when the server answers, but only **after** the
   optimistic layer is discarded, so it applies to the real cache.

So `+ 1` runs twice but only one survives. Measured: count 2 → **3** at 60 ms (optimistic) →
**3** after the response (not 4), and the cache had 0 `temp-` entries left. The **dedupe by
id** (`existingRefs.some(ref => readField('id', ref) === comment.id)`) protects against the
real comment already being in the list, e.g. pushed by a step 9 subscription before our own
response arrives.

A pending comment is rendered greyed ("sending…", no Delete button) because its id starts
with `temp-`. The textarea clears immediately and gets the text back if the mutation fails.

---

## evict + gc

```js
cache.evict({ id: cache.identify({ __typename: 'Comment', id }) });           // remove Comment:c81
cache.modify({ id: 'Post:p29', fields: { commentCount: (n = 1) => n - 1 } });  // numbers don't dangle
cache.gc();                                                                    // drop unreachable objects
```

- `evict` deletes the normalized object. Lists that pointed at it keep a **dangling**
  `{__ref: "Comment:c81"}`. Measured after deleting: `Post:p29.comments` still listed
  `["Comment:c26","Comment:c63","Comment:c81"]`, but the UI showed 2 comments: Apollo
  **filters dangling refs out when reading** lists.
- `gc()` deletes objects nothing can reach any more (e.g. a deleted post's comments). It
  doesn't rewrite the lists that hold dangling refs.
- **Counters must be fixed by hand.** `commentCount` is a plain number, not a ref.
- `evict` also works on a **field**: `cache.evict({ id: 'ROOT_QUERY', fieldName: 'posts' })`
  removes every cached `posts(...)` list (publish), and `cache.evict({ id: 'User:u2', fieldName:
  'posts' })` drops Rohan's profile list (create). It's invalidation: refetched the next time
  it's shown, only if it's shown.

### The wasted refetch after deleting a post

Deleting from the post page first sent `DeletePost` **and** `GetPost` for the deleted post.
The post page was still mounted when `evict` removed `Post:p33`, so its query saw missing
data and refetched it. `navigate('/')` before the mutation didn't help: React Router applies
navigation as a low-priority transition, and the local API answered first. A 300 ms pause
"fixed" it, which proved it was timing. The real fix is `setDeleting(true)` → `useQuery(GET_POST,
{ skip: deleting })` before calling the mutation. A state update in a click handler is
applied synchronously, so the query stops watching before the cache changes. After: 3/3 deletes sent only
`DeletePost`.

---

## Field errors in the form (Apollo Client 4)

```js
// error thrown by mutate() when the server rejects the input:
CombinedGraphQLErrors.is(error) === true
error.errors[0] = {
  message: "Invalid input",
  extensions: { code: "BAD_USER_INPUT",
                fieldErrors: { title: ["Title must be at least 3 characters"],
                               tags:  ["At most 5 tags"] } }
}
```

`describeError()` reads `fieldErrors`. `PostForm` puts each message under its input
(`aria-invalid`, red border) and shows "Please fix the highlighted fields". A network error is
**not** `CombinedGraphQLErrors` (no server answer), so it gets the generic error box instead.
Measured: title "Hi" + 6 tags → "Title must be at least 3 characters", "At most 5 tags".

## The ErrorLink and the order of links

```
ErrorLink → SetContextLink (token) → [dev: simulate failure] → HttpLink ──► server
   ▲ every result and error travels back through the links to its left
```

- **ErrorLink first** so it sees errors from **all** later links: real network failures in
  HttpLink and the simulated ones. A link only sees what comes back from links to its right.
- **SetContextLink** must come before HttpLink, which reads the headers when it sends.
- **The failure switch** sits right before HttpLink, so it behaves like the network failing.

What it does:

| Error | ErrorLink action | Measured |
|---|---|---|
| `CombinedGraphQLErrors` with `UNAUTHENTICATED`, not from Login/Signup | emit `unauthenticated` → AuthProvider logs out (resetStore), toast, navigate to `/login` with `from` | Token corrupted while on `/posts/p1`, clicked ♥: `ToggleLike` → `GetMe`, `GetPost` (resetStore refetch as anonymous) → at `/login`, "Log in to continue to /posts/p1.", toast "Your session has expired", token removed |
| other GraphQL errors (`BAD_USER_INPUT`, `FORBIDDEN`, `NOT_FOUND`) | nothing: the component that asked shows them | form field errors |
| network error (server down, CORS, 5xx, simulated) | emit `networkError` → toast | "Can't reach the server: …" |

Login/Signup are excluded: their `UNAUTHENTICATED` ("Invalid email or password") is a normal
form error, not an expired session. The link is plain module code outside React, so it talks
to React through `services/appEvents.js` (AuthProvider and ToastProvider register handlers).
The actual logout is deferred with `setTimeout(0)`, so `resetStore` doesn't abort the failing
operation while it's still being delivered.

## Buttons by permission (UX only)

`services/permissions.js` mirrors the server's rules to **hide** buttons:

| Viewer on Rohan's post p1 | Post buttons | Comment delete buttons |
|---|---|---|
| Rohan (owner) | Edit, Delete (+ Publish on drafts) | all (post author) |
| Kavya (other author) | none; `/posts/p1/edit` says "Only the author or an admin can edit this post." | 0 of 2 |
| Asha (admin) | Edit, Delete | 2 of 2 |
| Meera (reader, comment author) | none | only her own (1 of 2) |
| logged out | none; plain like count; "Log in to comment." | none |

The server remains the real protection. Hidden buttons stop nobody with curl, Sandbox or a
modified JS bundle. Every mutation is re-checked on the server with the user from the
verified JWT (`@auth` + services, step 6; `npm run test:auth` covers it).

## Other things fixed while testing

- **Typed text was bold:** inputs inherited the label's `font-weight: 600`.
- **One mutation hook per card:** `LikeButton` used `usePostMutations()`, which creates 5 mutation
  hooks per card (130 for the feed). It now uses a dedicated `useToggleLike()`.

---

## Quiz

1. You add `subtitle` to posts and the Edit form. What must the `UPDATE_POST` selection
   contain for the feed card to show the new subtitle without any extra code, and why?
2. Why did `refetchQueries: ['GetFeed']` send no request after creating a post, and what are
   two ways to make the feed correct?
3. In `addComment`, `commentCount + 1` runs twice when `optimisticResponse` is used. Why does the
   count end up +1 and not +2?
4. After `cache.evict` of `Comment:c81`, the cache still lists `Comment:c81` in `Post:p29.comments`.
   Why doesn't the UI show it, and what doesn't `gc()` fix?
5. A user's token expires while they are writing a comment. Trace what happens from clicking
   "Comment" to landing on `/login`: which link does what, and what does the user see?

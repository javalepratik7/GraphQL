# Step 1: Skeleton, health check, first `hello` query

> Theory references (§) point to `~/Desktop/Code/functionality/GraphQL.md`.

---

## In simple English

**What is a GraphQL server?**
It is a web server with **one door** (`/graphql`) and a **menu** (the schema). The client
writes down exactly what it wants from the menu (the query), hands it through the door,
and gets back a JSON answer with **exactly that shape**, nothing more, nothing less (§1, §2.1).

**What did I build?**

- A **backend** (Express + Apollo Server) with:
  - `GET /health`: a plain "I'm alive" check, so machines can ping the server.
  - `POST /graphql`: the GraphQL door, with a tiny menu: `hello` and `serverTime`.
- A **frontend** (React + Vite) that calls `/health` and shows "Backend status: ok",
  which proves the two apps can talk to each other.
- The folders that later steps will fill in (models, services, dataloaders, ...).

**Why so much setup for "hello"?** Because every later step plugs into this skeleton:
the schema grows in `typeDefs/`, logic goes in `resolvers/` and `services/`, and per-request
things (the logged-in user, DataLoaders) go into `context`.

---

## Files and why they live where they do

| File | What it does |
|---|---|
| `backend/server.js` | Entry point. Creates Express + an `http` server, starts Apollo, mounts `/health` and `/graphql`, and handles shutdown. |
| `backend/config/env.js` | Loads `.env` once, checks required vars, exports a **frozen** `env` object. Config lives in `config/` so nothing else reads `process.env` directly. |
| `backend/.env` / `.env.example` | Local values (git-ignored) / committed template showing which vars exist. |
| `backend/graphql/typeDefs/index.js` | The schema in SDL (§4). Answers "what *can* be asked?" |
| `backend/graphql/resolvers/index.js` | Functions that produce each field's value (§7). Answers "how is it answered?" |
| `frontend/src/App.jsx` | Placeholder page that fetches `/health` (cross-origin, so CORS applies). |
| `frontend/vite.config.js` | Pins the dev server to port 5173 with `strictPort: true`. |
| empty folders + `.gitkeep` | Git does not store empty folders, so `.gitkeep` keeps them in the repo. |

---

## The request lifecycle with `{ hello }` (§3)

Request:

```bash
curl -X POST http://localhost:4000/graphql \
  -H "Content-Type: application/json" \
  -d '{"query":"{ hello }"}'
```

0. **Express middleware** runs first: `cors()` adds the `Access-Control-Allow-Origin`
   header, then `express.json()` turns the body into `req.body = { query: "{ hello }" }`.
1. **Parse:** the string `"{ hello }"` becomes an AST (a tree): one operation (query),
   with one field `hello`. If the text isn't valid GraphQL, we stop here with
   `GRAPHQL_PARSE_FAILED`.
2. **Validate:** the AST is checked against the schema. Does `Query` have a field `hello`?
   Yes. Do the argument types match? There are none, so the default `name = "world"` will
   apply. A wrong field stops here with `GRAPHQL_VALIDATION_FAILED`.
3. **Context:** our `context` function runs **once for this request** and returns
   `{ requestId: "<uuid>" }` (§7.5).
4. **Execute:** Apollo walks the selection set and calls `resolvers.Query.hello(parent, args, context, info)`,
   which returns `"Hello, world!"`.
5. **Respond:** the result is put into the response shape (§6.2) and sent:
   `{"data":{"hello":"Hello, world!"}}` with HTTP 200.

### The four resolver arguments I saw (§7.2)

```
[resolver Query.hello] {
  parent: undefined,               // Query is the root: no parent field ran before it
  args: { name: 'world' },         // default from the schema already applied
  contextKeys: [ 'requestId' ],    // what server.js's context function returned
  fieldName: 'hello'               // info: metadata about the field being resolved
}
```

With the variable `{"n":"Pratik"}`, `args` became `{ name: 'Pratik' }`. The resolver never
sees `$n`. Apollo substitutes variables before calling it (§5.5).

---

## Errors: parse vs validation (§3, §6.3, §11.1)

| Query sent | Phase that fails | `extensions.code` | HTTP |
|---|---|---|---|
| `{ helo }` | 2. Validate | `GRAPHQL_VALIDATION_FAILED` | 400 |
| `{ hello ` | 1. Parse | `GRAPHQL_PARSE_FAILED` | 400 |
| `{ hello }` | none | | 200 |

- **Parse error** = bad *grammar*. The text isn't even valid GraphQL (missing `}`), so there's
  no tree to check. Message: `Syntax Error: Expected Name, found <EOF>.`
- **Validation error** = good grammar, wrong *meaning*. It's well-formed, but the schema has no
  `helo` field. Message: `Cannot query field "helo" on type "Query". Did you mean "hello"?`

Both fail **before any resolver runs**, so there is no `data` key at all, and Apollo returns 400.
Errors *inside* resolvers (later steps) return **200** with `data` + `errors` (partial success),
so always read `errors[].extensions.code` and don't rely on the status (§6.3).

The `stacktrace` in `extensions` only appears because `NODE_ENV=development`; Apollo hides it
in production (§11.4).

---

## REST `/health` vs the GraphQL endpoint (§2.7, §17.4, §17.5)

| | `GET /health` | `POST /graphql` |
|---|---|---|
| Who calls it | load balancers, Docker/K8s, uptime monitors | our apps |
| What it needs | nothing; any tool can send a GET | a query document in a JSON body |
| How success is signalled | HTTP status (200 = alive) | the `errors` array (status may be 200 even on failure) |
| Goes through Apollo? | no, so it's cheap and works even if the schema is broken | yes |

GraphQL is for the app's **data graph**. Infrastructure checks stay simple REST.

---

## CORS in one paragraph

A browser page may only read responses from its **own origin** (scheme + host + port).
`http://localhost:5173` (Vite) and `http://localhost:4000` (API) differ by port, so they are
different origins. When React fetches `/health`, the browser sends the request, then checks
the response for `Access-Control-Allow-Origin`. Our backend sends
`Access-Control-Allow-Origin: http://localhost:5173` (from `cors({ origin: env.CORS_ORIGIN })`),
the browser sees a match, and it hands the data to JavaScript. With a mismatch, JS just gets
`TypeError: Failed to fetch` and the real reason is in the browser console. CORS is enforced
**by the browser only**: `curl` ignores it, which is why curl works even when the page fails.
That's also why `strictPort: true` matters: if Vite drifted to 5174, CORS would block it.

---

## Apollo Sandbox (§16.2)

Open http://localhost:4000/graphql in a browser (a GET with `Accept: text/html` gets
the Sandbox page instead of a GraphQL response).

- **Left sidebar, "Schema" icon** (the document/book icon): the schema docs. Click `Query` to
  see `hello(name: String = "world"): String!` and the descriptions from the SDL strings.
  This works through **introspection** (§4.12).
- **Explorer** (the default view): the middle panel is the **Operation** editor with
  autocomplete. The left "Documentation" panel lets you click `+` next to a field to add it.
  The right panel shows the **Response**.
- **Variables:** the tab under the Operation editor. Put `{ "n": "Pratik" }` there and run
  `query($n: String){ hello(name: $n) }`.
- **Headers:** the tab next to Variables. Empty for now; in the auth step we'll add
  `Authorization: Bearer <token>` here.
- The connection URL at the top must say `http://localhost:4000/graphql`.

---

## Things that surprised me

- **Ports already in use:** another project was on 4000/5173. The server now prints a clear
  `Port 4000 is already in use` error. Override with
  `PORT=4100 CORS_ORIGIN=http://localhost:5273 npm run dev`; real env vars beat `.env`.
- **Apollo's own signal handlers:** Apollo Server stops itself on SIGINT/SIGTERM by default
  (`stopOnTerminationSignals`), which cut my `shutdown()` short. Setting it to `false` lets
  my handler run fully and print `Server stopped. Bye 👋`.

---

## Technical summary

- `http.createServer(app)` + `ApolloServerPluginDrainHttpServer` let `server.stop()` wait for
  in-flight requests. Keeping the raw `httpServer` also lets us attach WebSockets in the
  subscriptions step (§13).
- `await server.start()` must happen before `expressMiddleware(server, ...)` handles requests.
- Middleware order on `/graphql`: `cors` → `express.json()` → `expressMiddleware`.
- `context` is a function, so a **fresh** object is built per request. Never put per-user
  state in module-level variables (§7.5).
- `env` is `Object.freeze`d, so code can't accidentally change config at runtime.
- Apollo Server 5 + Express 5 use the separate package `@as-integrations/express5` for
  `expressMiddleware`.

## Commands I used

```bash
# setup
cd backend && npm install @apollo/server @as-integrations/express5 express graphql cors dotenv
npm install -D nodemon
npm create vite@latest frontend -- --template react

# run
cd backend && npm run dev
cd frontend && npm run dev

# test
curl http://localhost:4000/health
curl -X POST http://localhost:4000/graphql -H "Content-Type: application/json" \
  -d '{"query":"{ hello }"}'
curl -X POST http://localhost:4000/graphql -H "Content-Type: application/json" \
  -d '{"query":"query($n: String){ hello(name: $n) }","variables":{"n":"Pratik"}}'
curl -i -X POST http://localhost:4000/graphql -H "Content-Type: application/json" \
  -d '{"query":"{ helo }"}'          # validation error, 400
curl -i -X POST http://localhost:4000/graphql -H "Content-Type: application/json" \
  -d '{"query":"{ hello "}'          # parse error, 400
```

---

## Quiz

1. In the `hello` resolver, why is `parent` `undefined`, and when would it *not* be?
2. `{ helo }` and `{ hello ` both return HTTP 400. Which phase rejected each one, and why
   does neither response contain a `data` key?
3. Why is the `context` a *function* that runs on every request instead of a single object
   created once when the server starts?
4. My curl call to `/health` works, but the React page shows "Failed to fetch". Name two
   possible causes and how you'd tell them apart.

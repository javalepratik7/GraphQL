# Inkwell

A mini blog (users, posts, comments, likes) built step by step to learn GraphQL hands-on.

- **Backend:** Node.js + Express 5 + Apollo Server 5 (GraphQL API)
- **Frontend:** React + Vite (Apollo Client arrives in step 7)
- **Theory:** section numbers like §7.2 refer to `~/Desktop/Code/functionality/GraphQL.md`
- **Step notes:** one file per step in [notes/](notes/)

## Progress

- [x] **Step 1:** Skeleton, health check, `hello` query ([notes/step01.md](notes/step01.md))
- [x] **Step 2:** Blog schema (types, enums, interface, union, DateTime scalar) + resolvers over in-memory data ([notes/step02.md](notes/step02.md))
- [ ] Step 3
- [ ] Step 4
- [ ] Step 5
- [ ] Step 6
- [ ] Step 7
- [ ] Step 8
- [ ] Step 9
- [ ] Step 10

## How to run

You need Node.js 20+. Use two terminals.

```bash
# Terminal 1: backend (http://localhost:4000)
cd backend
cp .env.example .env      # first time only
npm install               # first time only
npm run dev               # nodemon restarts on file changes
```

```bash
# Terminal 2: frontend (http://localhost:5173)
cd frontend
npm install               # first time only
npm run dev
```

You should see in terminal 1:

```
🚀 GraphQL ready at http://localhost:4000/graphql
❤️  Health at http://localhost:4000/health
```

Set `LOG_RESOLVERS=true` (or `all`) in `backend/.env` to print every resolver as it runs.
`.env` changes need a restart: type `rs` + Enter in the nodemon terminal.

Then open http://localhost:5173 and you should see **"Backend status: ok"**.
Open http://localhost:4000/graphql in the browser for Apollo Sandbox.

### Quick checks

```bash
curl http://localhost:4000/health

curl -X POST http://localhost:4000/graphql \
  -H "Content-Type: application/json" \
  -d '{"query":"{ hello }"}'

curl -X POST http://localhost:4000/graphql \
  -H "Content-Type: application/json" \
  -d '{"query":"query($n: String){ hello(name: $n) }","variables":{"n":"Pratik"}}'
```

Step 2 operations (nested queries, variables, aliases, fragments, directives, unions...)
are in [backend/docs/operations-step02.graphql](backend/docs/operations-step02.graphql): paste the file into Sandbox.

### Ports already in use?

The frontend uses `strictPort: true`, so it fails instead of silently moving to 5174 (which CORS would then block).
To run on other ports, override the env vars (real environment variables win over `.env`):

```bash
cd backend  && PORT=4100 CORS_ORIGIN=http://localhost:5273 npm run dev
cd frontend && VITE_API_URL=http://localhost:4100 npx vite --port 5273
```

## Project structure

```
GraphQL/
├── README.md                 this file
├── .gitignore
├── notes/                    my learning notes, one per step (step01.md, ...)
├── backend/
│   ├── server.js             entry point: Express + Apollo Server, /health, /graphql, shutdown
│   ├── .env / .env.example   local settings (.env is git-ignored) / committed template
│   ├── docs/                 saved operations to paste into Sandbox (operations-step02.graphql)
│   ├── config/               configuration: env.js loads and checks .env
│   ├── graphql/
│   │   ├── typeDefs/         the schema (SDL), one file per feature: base, user, post, comment, search
│   │   ├── resolvers/        one resolver map per feature, merged in index.js
│   │   ├── scalars/          custom scalars (DateTime)
│   │   ├── dataloaders/      batching/caching to fix N+1 queries (step: DataLoader)
│   │   └── directives/       custom schema directives like @auth
│   ├── models/               database models; step 2: memoryData.js (fake in-memory data, removed in step 3)
│   ├── services/             business logic; resolvers stay thin and call these
│   ├── middleware/           Express middleware (auth token parsing, rate limits, ...)
│   └── utils/                shared helpers: resolverLogger.js, resolveTypeName.js, ...
└── frontend/                 React app scaffolded with Vite
    └── src/
        ├── App.jsx           step 1: a status page that calls the backend's /health
        ├── components/       reusable UI pieces (PostCard, CommentList, ...)
        ├── context/          React context providers (auth/current user)
        ├── graphql/          query/mutation documents (gql`...`)
        ├── hooks/            custom hooks wrapping Apollo's useQuery/useMutation
        ├── pages/            one component per route/screen
        └── services/         non-GraphQL helpers (token storage, Apollo Client setup)
```

Empty folders contain a `.gitkeep` file so Git tracks them (Git does not store empty folders).

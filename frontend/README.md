# Inkwell frontend

React + Vite + Apollo Client 4 + React Router. See the [root README](../README.md) for how to run it,
and [notes/step07.md](../notes/step07.md) for how the Apollo cache works.

```bash
cp .env.example .env   # VITE_GRAPHQL_URL=http://localhost:4000/graphql
npm install
npm run dev            # http://localhost:5173 (the backend must be running)
```

Install the **Apollo Client DevTools** browser extension to inspect the cache.
In development the client is also on `window.inkwellApollo` (try `inkwellApollo.cache.extract()`).

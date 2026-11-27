// utils/requestStore.js
// A tiny per-request "backpack" that any code can read without passing it around:
//   { requestId, dbQueries: 0 }
//
// Why we need it: the Drizzle logger (config/db.js) sees every SQL statement, but it
// is ONE object shared by the whole app. It has no `context` argument, so it can't
// tell which GraphQL request a statement belongs to, and many requests run at once.
//
// How AsyncLocalStorage (Node built-in) solves it: als.run(store, fn) runs fn, and
// Node remembers that store for everything fn STARTS: callbacks, timers, promises,
// and every `await` continuation, however deep. Each request is started in its own
// run(), so inside it getRequestStore() returns that request's store even after
// a hundred awaits, while a parallel request sees its own.
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';

const als = new AsyncLocalStorage();

/** The current request's store, or undefined outside a request (scripts, startup). */
export function getRequestStore() {
  return als.getStore();
}

/** Express middleware: everything after it (Apollo, resolvers, SQL) runs "inside" this request. */
export function requestStoreMiddleware(_req, _res, next) {
  als.run({ requestId: randomUUID(), dbQueries: 0, startedAt: performance.now() }, next);
}

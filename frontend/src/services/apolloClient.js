// src/services/apolloClient.js
// The ONE ApolloClient for the app (GraphQL.md §14.1). Three parts:
//
//   useQuery(GET_FEED) ──► link chain ──────────────────────────────► server
//                          [SetContextLink: add token] → [HttpLink: POST /graphql]
//                                                                         │
//   component re-renders ◄── InMemoryCache (normalized: Post:p1, User:u2…) ◄┘
//
// LINKS are middleware for every operation. The request travels left → right and
// the result (or error) travels back right → left:
//
//   ErrorLink → SetContextLink → [dev: simulate failure] → HttpLink ──► server
//      ▲ sees every result/error coming back from ALL links to its right
//
//   ErrorLink       first, so it observes errors from everything after it, including
//                   network failures in HttpLink and the dev failure switch.
//   SetContextLink  non-terminating: adds the Authorization header, passes it on.
//   simulateFailure dev-only, just before HttpLink: fails mutations on demand.
//   HttpLink        terminating: actually sends POST /graphql.
// A later step adds a split before HttpLink: subscriptions go to a WebSocket link.
import { ApolloClient, ApolloLink, CombinedGraphQLErrors, HttpLink, InMemoryCache } from '@apollo/client';
import { SetContextLink } from '@apollo/client/link/context';
import { ErrorLink } from '@apollo/client/link/error';
import { getMainDefinition, relayStylePagination } from '@apollo/client/utilities';
import { mergeMap, throwError, timer } from 'rxjs';
import { getToken } from './tokenStorage.js';
import { emitAppEvent } from './appEvents.js';
import { isFailureSimulated, isKeyArgsBugOn } from './devFlags.js';

const httpLink = new HttpLink({
  uri: import.meta.env.VITE_GRAPHQL_URL ?? 'http://localhost:4000/graphql',
});

// Runs before EVERY request, so it always reads the CURRENT token (after login,
// after logout) instead of a value captured once at startup.
const authLink = new SetContextLink((prevContext) => {
  const token = getToken();
  if (!token) return {}; // logged out: send no Authorization header at all
  return { headers: { ...prevContext.headers, authorization: `Bearer ${token}` } };
});

// Login/signup failures are UNAUTHENTICATED too ("Invalid email or password"), but
// they must NOT trigger "your session expired": the form shows them.
const AUTH_OPERATIONS = new Set(['Login', 'Signup']);

const errorLink = new ErrorLink(({ error, operation }) => {
  if (CombinedGraphQLErrors.is(error)) {
    // The server answered, with errors[]. Only one kind is handled globally: the
    // token stopped being valid (expired, user deleted). Everything else
    // (BAD_USER_INPUT, FORBIDDEN, NOT_FOUND) is shown by the component that asked.
    const expired = error.errors.some((e) => e.extensions?.code === 'UNAUTHENTICATED');
    if (expired && !AUTH_OPERATIONS.has(operation.operationName)) {
      emitAppEvent('unauthenticated', { operationName: operation.operationName });
    }
    return;
  }
  // No usable answer at all: server down, CORS, 5xx, or the dev failure switch.
  emitAppEvent('networkError', error);
  // Returning nothing passes the error on to useQuery/useMutation (and, for an
  // optimistic mutation, triggers the rollback).
});

const isMutation = (operation) => getMainDefinition(operation.query).operation === 'mutation';

// DEV ONLY: when the "Simulate failure" box is ticked, every mutation (except
// login/signup) waits 800 ms, so you can SEE the optimistic UI, then fails like a
// dropped connection. Nothing reaches the server.
const simulateFailureLink = new ApolloLink((operation, forward) => {
  if (!isFailureSimulated() || !isMutation(operation) || AUTH_OPERATIONS.has(operation.operationName)) {
    return forward(operation);
  }
  return timer(800).pipe(mergeMap(() => throwError(() => new TypeError('Failed to fetch (simulated failure)'))));
});

// ── PAGINATION (step 9, GraphQL.md §12.5 + §14.6) ─────────────────────────────────
// relayStylePagination(keyArgs) is a ready-made field policy for Relay connections:
//   merge: a page fetched WITH `after` is APPENDED to the edges already cached;
//          a page WITHOUT `after` (a first page) REPLACES them.
//   read:  returns the merged edges (skipping evicted posts) + pageInfo + totalCount.
//
// keyArgs = which arguments make a DIFFERENT LIST. Every other argument (first,
// after) is a pagination argument: its results are merged INTO the same list.
//   ['filter', 'orderBy']  posts:{"filter":{"status":"PUBLISHED","tag":"react"},"orderBy":{…}}
//                          one cached list per filter + sort combination: switching
//                          tags and back is instant, from the cache.
//   ['orderBy'] (the bug)  filter is NOT part of the key, so #react and "all posts"
//                          share one list: the #react first page REPLACES the cached
//                          feed, and going back to "all" shows react posts with NO
//                          request (cache-first found "its" list). Scrolling then
//                          appends unfiltered pages after react ones. Toggle it in the
//                          dev panel; notes/step09.md has the measurements.
// User.posts: relayStylePagination() with no keyArgs: one list per User object
// (User:u2.posts), since first/after are its only arguments.
const postsKeyArgs = isKeyArgsBugOn() ? ['orderBy'] : ['filter', 'orderBy'];

export const cache = new InMemoryCache({
  typePolicies: {
    User: {
      fields: {
        posts: relayStylePagination(),
      },
    },
    Query: {
      fields: {
        posts: relayStylePagination(postsKeyArgs),
        // adminUsers: NO policy on purpose. Default keyArgs = all arguments, so
        // adminUsers({"page":1,"pageSize":3}) and ({"page":2,…}) are separate
        // entries: numbered pages replace each other on screen, they don't append.
        // CACHE REDIRECTS (§14.6). GetPost asks for Query.post(id: "p12"). The cache
        // has never seen that FIELD, but it may already hold the OBJECT Post:p12
        // (from the feed). This read function points the field at that object, so
        // the post page can render title/author instantly (with returnPartialData)
        // while the missing fields (body, comments) load.
        post: {
          read: (existing, { args, toReference }) =>
            existing ?? toReference({ __typename: 'Post', id: args.id }),
        },
        user: {
          read: (existing, { args, toReference }) =>
            existing ?? toReference({ __typename: 'User', id: args.id }),
        },
      },
    },
  },
});

export const client = new ApolloClient({
  link: ApolloLink.from([errorLink, authLink, ...(import.meta.env.DEV ? [simulateFailureLink] : []), httpLink]),
  cache,
  // Lets the "Apollo Client DevTools" browser extension inspect this client
  // (cache, active queries). It is on by default in development; explicit here.
  devtools: { enabled: import.meta.env.DEV, name: 'Inkwell' },
});

// Dev-only handle for the browser console:  inkwellApollo.cache.extract()
if (import.meta.env.DEV) window.inkwellApollo = client;

// src/services/apolloClient.js
// The ONE ApolloClient for the app (GraphQL.md §14.1). Three parts:
//
//   useQuery(GET_FEED) ──► link chain ──────────────────────────────► server
//                          [SetContextLink: add token] → [HttpLink: POST /graphql]
//                                                                         │
//   component re-renders ◄── InMemoryCache (normalized: Post:p1, User:u2…) ◄┘
//
// LINKS are middleware for every operation, run left to right. SetContextLink is
// non-terminating: it only adds the Authorization header to the operation's context
// and passes it on. HttpLink is the terminating link: it actually sends the POST
// request. Step 9 will add a split here: subscriptions go to a WebSocket link.
import { ApolloClient, ApolloLink, HttpLink, InMemoryCache } from '@apollo/client';
import { SetContextLink } from '@apollo/client/link/context';
import { getToken } from './tokenStorage.js';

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

export const cache = new InMemoryCache({
  typePolicies: {
    Query: {
      fields: {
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
  link: ApolloLink.from([authLink, httpLink]),
  cache,
  // Lets the "Apollo Client DevTools" browser extension inspect this client
  // (cache, active queries). It is on by default in development; explicit here.
  devtools: { enabled: import.meta.env.DEV, name: 'Inkwell' },
});

// Dev-only handle for the browser console:  inkwellApollo.cache.extract()
if (import.meta.env.DEV) window.inkwellApollo = client;

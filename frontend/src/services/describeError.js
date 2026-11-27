// src/services/describeError.js
// Apollo Client 4 errors (GraphQL.md §11.7):
//   CombinedGraphQLErrors  the server answered with errors[] → message + extensions.code
//   anything else          network trouble (server down, CORS, 5xx) → error.message only
import { CombinedGraphQLErrors } from '@apollo/client';

export function describeError(error) {
  if (CombinedGraphQLErrors.is(error)) {
    const first = error.errors[0];
    return {
      message: first?.message ?? error.message,
      code: first?.extensions?.code,
      fieldErrors: first?.extensions?.fieldErrors ?? {},
    };
  }
  return { message: error?.message ?? String(error), code: 'NETWORK_ERROR', fieldErrors: {} };
}

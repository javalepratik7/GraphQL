// utils/errors.js
// One place that creates every "expected" error, so codes and shapes stay consistent
// (GraphQL.md §11.3). Clients branch on extensions.code, never on the message text.
//
//   BAD_USER_INPUT    the input is wrong (extensions.fieldErrors says where)
//   NOT_FOUND         the thing doesn't exist
//   UNAUTHENTICATED   we don't know who you are
//   FORBIDDEN         we know who you are, but you may not do this
//   CONFLICT          the request clashes with the current state (duplicate, still in use)
import { GraphQLError } from 'graphql';

const make = (code) => (message, extensions = {}) =>
  new GraphQLError(message, { extensions: { code, ...extensions } });

/** badInput('Invalid input', { title: ['Too short'] }) */
export const badInput = (message, fieldErrors) =>
  make('BAD_USER_INPUT')(message, fieldErrors ? { fieldErrors } : {});

/** notFound('Post') → "Post not found" */
export const notFound = (what) => make('NOT_FOUND')(`${what} not found`);

export const forbidden = (message = 'You are not allowed to do this') => make('FORBIDDEN')(message);

export const unauthenticated = (
  message = 'You must be logged in (send the header Authorization: Bearer <token>)'
) => make('UNAUTHENTICATED')(message);

export const conflict = (message) => make('CONFLICT')(message);

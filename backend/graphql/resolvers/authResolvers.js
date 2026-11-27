// graphql/resolvers/authResolvers.js
// signup / login: thin like every resolver. Hashing, validation, token signing and
// the "same error for unknown email and wrong password" rule live in authService.
import { createLoaders } from '../dataloaders/index.js';

/**
 * The login request itself carries no token, so context.user is null. But the
 * client usually selects data about the user it just became:
 *   login(...) { token user { email posts { title status } } }
 * Without this, email would be hidden (field-level rule) and own drafts filtered out.
 * So from here on, THIS response is resolved as the freshly authenticated user:
 * swap context.user and build new loaders for them (mutation fields run serially,
 * so nothing else in the request is mid-flight with the old context).
 */
function actAs(context, payload) {
  context.user = payload.user;
  context.loaders = createLoaders(payload.user);
  return payload;
}

export const authResolvers = {
  Mutation: {
    signup: async (_p, { input }, context) => actAs(context, await context.services.auth.signup(input)),
    login: async (_p, { email, password }, context) =>
      actAs(context, await context.services.auth.login(email, password)),
  },
};

// graphql/resolvers/userResolvers.js
// Thin resolvers: translate GraphQL ↔ services, nothing more. Each one turns
// public ids into DB ids (fromGid) or back (toGid) and calls one service.
import { toGid, fromGid, ID_PREFIX } from '../../utils/ids.js';
import { asValidationResult } from '../../utils/errorsAsData.js';
import { canSeeEmail } from '../../utils/authz.js';
import { primeAll } from '../dataloaders/index.js';
import * as invalidate from '../dataloaders/invalidate.js';

export const userResolvers = {
  Mutation: {
    // "Errors as data": the service throws BAD_USER_INPUT like every other service;
    // asValidationResult turns ONLY that error into a ValidationError object.
    // UNAUTHENTICATED and real bugs still go to errors[].
    updateProfile: (_p, { input }, { services, user, loaders }) =>
      asValidationResult(async () => {
        const updated = await services.users.updateProfile(user, input);
        invalidate.afterUserUpdated(loaders, updated);
        return updated;
      }),
    setUserRole: async (_p, { userId, role }, { services, user, loaders }) => {
      const updated = await services.users.setRole(user, fromGid(userId, ID_PREFIX.User, 'userId'), role);
      invalidate.afterUserUpdated(loaders, updated);
      return updated;
    },
  },

  UpdateProfileResult: {
    __resolveType: (result) => (result.fieldErrors ? 'ValidationError' : 'User'),
  },

  Query: {
    // context.user was loaded from the token in middleware/auth.js. No token → null
    // (a valid answer, not an error: "nobody is logged in").
    me: (_parent, _args, { user }) => user,
    users: async (_parent, _args, { services, loaders }) =>
      primeAll(loaders.userById, await services.users.list()),
    user: (_parent, { id }, { loaders }) => loaders.userById.load(fromGid(id, ID_PREFIX.User)),
  },

  User: {
    // The row has id: 5 (a number); the public id is "u5".
    id: (user) => toGid(ID_PREFIX.User, user.id),
    // FIELD-LEVEL authorization: the row always has the email; this resolver decides
    // who may SEE it. Everyone else gets null. (Inside this resolver `user` is the
    // parent row, `viewer` is the logged-in user from context.)
    email: (user, _args, { user: viewer }) => (canSeeEmail(viewer, user) ? user.email : null),
    posts: (user, _args, { loaders }) => loaders.postsByAuthor.load(user.id),
    username: (user) => user.name,
    // name, email, role, bio, avatarUrl, createdAt: default resolvers (row[fieldName]).
  },
};

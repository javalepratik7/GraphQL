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
    // Offset pagination: numbered pages for the admin table (step 9).
    adminUsers: async (_parent, { page, pageSize }, { services, loaders, user }) => {
      const result = await services.users.listPage(user, { page, pageSize });
      primeAll(loaders.userById, result.items);
      return result;
    },
    user: (_parent, { id }, { loaders }) => loaders.userById.load(fromGid(id, ID_PREFIX.User)),
  },

  User: {
    // The row has id: 5 (a number); the public id is "u5".
    id: (user) => toGid(ID_PREFIX.User, user.id),
    // FIELD-LEVEL authorization: the row always has the email; this resolver decides
    // who may SEE it. Everyone else gets null. (Inside this resolver `user` is the
    // parent row, `viewer` is the logged-in user from context.)
    email: (user, _args, { user: viewer }) => (canSeeEmail(viewer, user) ? user.email : null),
    // A connection, like Query.posts, with the author fixed. One query per user (+ a
    // COUNT if totalCount is selected). Fine for a profile page; for a LIST of users
    // with their posts (users { posts(first: 3) }) this is N+1 again, and batching
    // "first 3 posts per author" needs ROW_NUMBER() OVER (PARTITION BY author_id …).
    posts: (user, { first, after }, { services, user: viewer }) =>
      services.posts.listConnection({ viewer, first, after, filter: { authorId: user.id } }),
    username: (user) => user.name,
    // name, email, role, bio, avatarUrl, createdAt: default resolvers (row[fieldName]).
  },
};

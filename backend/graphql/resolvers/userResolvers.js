// graphql/resolvers/userResolvers.js
// Thin resolvers: translate GraphQL ↔ services, nothing more. Each one turns
// public ids into DB ids (fromGid) or back (toGid) and calls one service.
import { toGid, fromGid, ID_PREFIX } from '../../utils/ids.js';
import { asValidationResult } from '../../utils/errorsAsData.js';

export const userResolvers = {
  Mutation: {
    // "Errors as data": the service throws BAD_USER_INPUT like every other service;
    // asValidationResult turns ONLY that error into a ValidationError object.
    // UNAUTHENTICATED and real bugs still go to errors[].
    updateProfile: (_p, { input }, { services, user }) =>
      asValidationResult(() => services.users.updateProfile(user, input)),
  },

  UpdateProfileResult: {
    __resolveType: (result) => (result.fieldErrors ? 'ValidationError' : 'User'),
  },

  Query: {
    users: (_parent, _args, { services }) => services.users.list(),
    user: (_parent, { id }, { services }) => services.users.findById(fromGid(id, ID_PREFIX.User)),
  },

  User: {
    // The row has id: 5 (a number); the public id is "u5".
    id: (user) => toGid(ID_PREFIX.User, user.id),
    // TODO step 5: N+1 (one query per user in a list)
    posts: (user, _args, { services }) => services.posts.listByAuthor(user.id),
    username: (user) => user.name,
    // name, email, role, bio, avatarUrl, createdAt: default resolvers (row[fieldName]).
  },
};

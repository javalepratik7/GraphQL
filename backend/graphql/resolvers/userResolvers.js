// graphql/resolvers/userResolvers.js
// Thin resolvers: translate GraphQL ↔ services, nothing more. Each one turns
// public ids into DB ids (fromGid) or back (toGid) and calls one service.
import { toGid, fromGid, ID_PREFIX } from '../../utils/ids.js';

export const userResolvers = {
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

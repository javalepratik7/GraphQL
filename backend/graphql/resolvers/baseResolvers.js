// graphql/resolvers/baseResolvers.js
// Resolvers for the root fields declared in typeDefs/base.js, plus the Node interface.
import { users, posts, comments } from '../../models/memoryData.js';
import { resolveTypeName } from '../../utils/resolveTypeName.js';

export const baseResolvers = {
  Query: {
    hello: (_parent, { name }) => `Hello, ${name}!`,

    // Ids are unique across ALL types (u1, p1, c1), so we can search every collection.
    node: (_parent, { id }) =>
      users.find((u) => u.id === id) ??
      posts.find((p) => p.id === id) ??
      comments.find((c) => c.id === id) ??
      null,
  },

  // Query.node returns the INTERFACE Node; GraphQL calls this to learn the concrete type.
  Node: {
    __resolveType: resolveTypeName,
  },
};

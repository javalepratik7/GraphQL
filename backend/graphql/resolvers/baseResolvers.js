// graphql/resolvers/baseResolvers.js
// Resolvers for the root fields declared in typeDefs/base.js, plus the Node interface.
import { parseGid, ID_PREFIX } from '../../utils/ids.js';
import { resolveTypeName } from '../../utils/resolveTypeName.js';

// Which service finds which prefix: "u5" → users.findById(5).
const findByPrefix = {
  [ID_PREFIX.User]: (services, dbId) => services.users.findById(dbId),
  [ID_PREFIX.Post]: (services, dbId) => services.posts.findById(dbId),
  [ID_PREFIX.Comment]: (services, dbId) => services.comments.findById(dbId),
};

export const baseResolvers = {
  Query: {
    hello: (_parent, { name }) => `Hello, ${name}!`,

    // The prefix says which table to look in. A well-formed id with an unknown
    // prefix ("z5") or a missing row → null, the same as "not found".
    node: (_parent, { id }, { services }) => {
      const { prefix, dbId } = parseGid(id);
      return findByPrefix[prefix]?.(services, dbId) ?? null;
    },
  },

  Node: {
    __resolveType: resolveTypeName,
  },
};

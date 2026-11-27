// graphql/resolvers/baseResolvers.js
// Resolvers for the root fields declared in typeDefs/base.js, plus the Node interface.
import { parseGid, ID_PREFIX } from '../../utils/ids.js';
import { resolveTypeName } from '../../utils/resolveTypeName.js';

// Which loader/service finds which prefix: "u5" → userById.load(5).
// (Comments have no by-id loader: nothing loads many comments by id.)
const findByPrefix = {
  [ID_PREFIX.User]: ({ loaders }, dbId) => loaders.userById.load(dbId),
  [ID_PREFIX.Post]: ({ loaders }, dbId) => loaders.postById.load(dbId),
  [ID_PREFIX.Comment]: ({ services, user }, dbId) => services.comments.findById(dbId, user),
};

export const baseResolvers = {
  Query: {
    hello: (_parent, { name }) => `Hello, ${name}!`,

    // The prefix says which table to look in. A well-formed id with an unknown
    // prefix ("z5") or a missing row → null, the same as "not found".
    node: (_parent, { id }, context) => {
      const { prefix, dbId } = parseGid(id);
      return findByPrefix[prefix]?.(context, dbId) ?? null;
    },
  },

  Node: {
    __resolveType: resolveTypeName,
  },
};

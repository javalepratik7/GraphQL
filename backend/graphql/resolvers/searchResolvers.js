// graphql/resolvers/searchResolvers.js
import { resolveTypeName } from '../../utils/resolveTypeName.js';

export const searchResolvers = {
  Query: {
    search: (_parent, { term }, { services }) => services.search.search(term),
  },

  // The service returns a mixed list of plain rows; this tells GraphQL which is which.
  SearchResult: {
    __resolveType: resolveTypeName,
  },
};

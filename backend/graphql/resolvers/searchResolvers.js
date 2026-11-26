// graphql/resolvers/searchResolvers.js
import { GraphQLError } from 'graphql';
import { users, posts, comments } from '../../models/memoryData.js';
import { resolveTypeName } from '../../utils/resolveTypeName.js';

const includesTerm = (text, term) => text?.toLowerCase().includes(term) ?? false;

export const searchResolvers = {
  Query: {
    search: (_parent, args) => {
      const term = args.term.trim().toLowerCase();
      if (term.length < 2) {
        throw new GraphQLError('search(term:) needs at least 2 characters', {
          extensions: { code: 'BAD_USER_INPUT' },
        });
      }

      // One mixed array of plain objects. GraphQL does not know yet which is which...
      return [
        ...users.filter((u) => includesTerm(u.name, term) || includesTerm(u.bio, term)),
        ...posts.filter(
          (p) => includesTerm(p.title, term) || includesTerm(p.body, term) || p.tags.includes(term)
        ),
        ...comments.filter((c) => includesTerm(c.body, term)),
      ];
    },
  },

  // ...so for each item it calls this to learn the concrete type, which decides
  // which inline fragment (... on Post) applies and what __typename returns.
  SearchResult: {
    __resolveType: resolveTypeName,
  },
};

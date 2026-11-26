// graphql/resolvers/commentResolvers.js
import { users, posts } from '../../models/memoryData.js';

export const commentResolvers = {
  Comment: {
    // id → object lookups. Each runs once PER COMMENT: 10 comments = 10 lookups.
    // That's the N+1 pattern DataLoader fixes in a later step (§9).
    author: (comment) => users.find((u) => u.id === comment.authorId),
    post: (comment) => posts.find((p) => p.id === comment.postId),
  },
};

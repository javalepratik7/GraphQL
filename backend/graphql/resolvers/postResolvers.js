// graphql/resolvers/postResolvers.js
import { GraphQLError } from 'graphql';
import { users, posts, comments, likes } from '../../models/memoryData.js';

export const postResolvers = {
  Query: {
    // Every argument is optional. When a client leaves one out, it is simply
    // missing from `args`, so each filter only applies if it was given.
    // `createdAfter` is already a Date here: the DateTime scalar parsed it.
    posts: (_parent, { status, tag, createdAfter }) =>
      posts
        .filter((p) => !status || p.status === status)
        .filter((p) => !tag || p.tags.includes(tag.toLowerCase()))
        .filter((p) => !createdAfter || p.createdAt > createdAfter)
        .sort((a, b) => b.createdAt - a.createdAt),

    post: (_parent, { id }) => posts.find((p) => p.id === id) ?? null,
  },

  Post: {
    // NOTE: there is deliberately NO `title` resolver (and none for id, body,
    // tags, status, createdAt, updatedAt). GraphQL's default resolver returns
    // post.title for us (§7.3). Set LOG_RESOLVERS=all to watch it run.

    // Field WITH an argument: args here are the field's own args, { length: 120 }.
    excerpt: (post, { length }) => {
      if (length < 1) {
        throw new GraphQLError('excerpt(length:) must be at least 1', {
          extensions: { code: 'BAD_USER_INPUT' },
        });
      }
      if (post.body.length <= length) return post.body;
      return post.body.slice(0, length).trimEnd() + '…';
    },

    // The data stores `authorId`; the schema promises an `author` object.
    // If no user matches, this returns undefined → null for a non-null field
    // → null propagation (see notes/step02.md).
    author: (post) => users.find((u) => u.id === post.authorId),

    comments: (post) =>
      comments.filter((c) => c.postId === post.id).sort((a, b) => a.createdAt - b.createdAt),

    commentCount: (post) => comments.filter((c) => c.postId === post.id).length,

    likeCount: (post) => likes.filter((l) => l.postId === post.id).length,
  },
};

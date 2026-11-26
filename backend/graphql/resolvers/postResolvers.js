// graphql/resolvers/postResolvers.js
import { GraphQLError } from 'graphql';
import { toGid, fromGid, ID_PREFIX } from '../../utils/ids.js';

export const postResolvers = {
  Query: {
    // { status, tag, createdAfter } go straight to the service; missing ones are undefined.
    posts: (_parent, args, { services }) => services.posts.list(args),
    post: (_parent, { id }, { services }) => services.posts.findById(fromGid(id, ID_PREFIX.Post)),
  },

  // Every mutation: decode public ids (fromGid), pass context.user (TEMP: from the
  // x-dev-user-id header until step 6), call ONE service function. Permissions,
  // validation and transactions all live in the service.
  Mutation: {
    createPost: (_p, { input }, { services, user }) => services.posts.create(user, input),
    updatePost: (_p, { id, input }, { services, user }) =>
      services.posts.update(user, fromGid(id, ID_PREFIX.Post), input),
    publishPost: (_p, { id }, { services, user }) =>
      services.posts.publish(user, fromGid(id, ID_PREFIX.Post)),
    deletePost: async (_p, { id }, { services, user }) => {
      const result = await services.posts.remove(user, fromGid(id, ID_PREFIX.Post));
      return { ...result, id: toGid(ID_PREFIX.Post, result.id) };
    },
    toggleLike: (_p, { postId }, { services, user }) =>
      services.likes.toggle(user, fromGid(postId, ID_PREFIX.Post, 'postId')),
  },

  Post: {
    id: (post) => toGid(ID_PREFIX.Post, post.id),

    // Still deliberately NO `title` resolver: the row has `title`, so the default
    // resolver returns it (§7.3). Same for body, status, createdAt, updatedAt.

    // Pure computation on the parent: no database involved.
    excerpt: (post, { length }) => {
      if (length < 1) {
        throw new GraphQLError('excerpt(length:) must be at least 1', {
          extensions: { code: 'BAD_USER_INPUT' },
        });
      }
      return post.body.length <= length ? post.body : post.body.slice(0, length).trimEnd() + '…';
    },

    // TODO step 5: N+1. Each of these runs one SQL query PER POST in a list:
    // 30 posts × author = 30 "select … from users where id = ?".
    author: (post, _args, { services }) => services.users.findById(post.authorId),
    tags: (post, _args, { services }) => services.posts.tagsForPost(post.id),
    comments: (post, _args, { services }) => services.comments.listByPost(post.id),
    commentCount: (post, _args, { services }) => services.comments.countByPost(post.id),
    likeCount: (post, _args, { services }) => services.likes.countByPost(post.id),
  },
};

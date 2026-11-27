// graphql/resolvers/postResolvers.js
import { GraphQLError } from 'graphql';
import { toGid, fromGid, ID_PREFIX } from '../../utils/ids.js';
import { primeAll } from '../dataloaders/index.js';
import * as invalidate from '../dataloaders/invalidate.js';

/** PostFilter with its public authorId ("u2") turned into a DB id (2). */
const decodeFilter = (filter) =>
  filter?.authorId != null
    ? { ...filter, authorId: fromGid(filter.authorId, ID_PREFIX.User, 'filter.authorId') }
    : filter;

export const postResolvers = {
  Query: {
    // One page of posts (services/postService.js listConnection). The filter's
    // authorId is a public id ("u2") and is decoded here, like every id argument.
    // Priming postById: a later Comment.post / node(id) for one of these needs no SQL.
    posts: async (_parent, { first, after, filter, orderBy }, { services, loaders, user }) => {
      const connection = await services.posts.listConnection({
        viewer: user,
        first,
        after,
        filter: decodeFilter(filter),
        orderBy,
      });
      primeAll(loaders.postById, connection.edges.map((e) => e.node));
      return connection;
    },
    tags: (_parent, _args, { services, user }) => services.posts.listTags(user),
    post: (_parent, { id }, { loaders }) => loaders.postById.load(fromGid(id, ID_PREFIX.Post)),
  },

  // Every mutation: decode public ids (fromGid), pass context.user (from the JWT,
  // middleware/auth.js), call ONE service function. @auth in the schema already
  // checked "logged in + role"; ownership, validation and transactions live in the service. Then tell this request's
  // loaders what changed (dataloaders/invalidate.js), so the fields selected on the
  // result, and any later mutation in the same document, don't read a stale cache.
  Mutation: {
    createPost: async (_p, { input }, { services, user, loaders }) => {
      const post = await services.posts.create(user, input);
      invalidate.afterPostCreated(loaders, post);
      return post;
    },
    updatePost: async (_p, { id, input }, { services, user, loaders }) => {
      const post = await services.posts.update(user, fromGid(id, ID_PREFIX.Post), input);
      invalidate.afterPostUpdated(loaders, post);
      return post;
    },
    publishPost: async (_p, { id }, { services, user, loaders }) => {
      const post = await services.posts.publish(user, fromGid(id, ID_PREFIX.Post));
      invalidate.afterPostUpdated(loaders, post);
      return post;
    },
    deletePost: async (_p, { id }, { services, user, loaders }) => {
      const result = await services.posts.remove(user, fromGid(id, ID_PREFIX.Post));
      invalidate.afterPostDeleted(loaders, result.id);
      return { ...result, id: toGid(ID_PREFIX.Post, result.id) };
    },
    toggleLike: async (_p, { postId }, { services, user, loaders }) => {
      const post = await services.likes.toggle(user, fromGid(postId, ID_PREFIX.Post, 'postId'));
      invalidate.afterLikeToggled(loaders, post); // new row (like_count); likedByMe is stale
      return post;
    },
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

    // DataLoader: each call only REGISTERS a key. All Post.author calls made while
    // resolving one list are sent as ONE "where id in (…)" query (§9.3).
    // Keys are DB ids (numbers) straight from the row: no string/number mismatch.
    author: (post, _args, { loaders }) => loaders.userById.load(post.authorId),
    tags: (post, _args, { loaders }) => loaders.tagsByPost.load(post.id),
    comments: (post, _args, { loaders }) => loaders.commentsByPost.load(post.id),
    commentCount: (post, _args, { loaders }) => loaders.commentCountByPost.load(post.id),
    // No resolver needed any more: likeCount is a column of the row (step 9), so the
    // default resolver returns post.likeCount. (Step 5 used a COUNT loader here.)
    likedByMe: (post, _args, { loaders }) => loaders.likedByViewer.load(post.id),
  },
};

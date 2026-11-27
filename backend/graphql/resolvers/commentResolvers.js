// graphql/resolvers/commentResolvers.js
import { toGid, fromGid, ID_PREFIX } from '../../utils/ids.js';
import * as invalidate from '../dataloaders/invalidate.js';

export const commentResolvers = {
  Mutation: {
    // input.postId is a public id ("p12"); the service wants the DB id (12).
    addComment: async (_p, { input }, { services, user, loaders }) => {
      const postId = fromGid(input.postId, ID_PREFIX.Post, 'postId');
      const comment = await services.comments.add(user, { ...input, postId });
      invalidate.afterCommentsChanged(loaders, comment.postId); // Post.comments / commentCount
      return comment;
    },
    deleteComment: async (_p, { id }, { services, user, loaders }) => {
      const result = await services.comments.remove(user, fromGid(id, ID_PREFIX.Comment));
      invalidate.afterCommentsChanged(loaders, result.postId);
      return { id: toGid(ID_PREFIX.Comment, result.id), success: result.success };
    },
  },

  Comment: {
    id: (comment) => toGid(ID_PREFIX.Comment, comment.id),
    author: (comment, _args, { loaders }) => loaders.userById.load(comment.authorId),
    post: (comment, _args, { loaders }) => loaders.postById.load(comment.postId),
  },
};

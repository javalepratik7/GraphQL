// graphql/resolvers/commentResolvers.js
import { toGid, fromGid, ID_PREFIX } from '../../utils/ids.js';

export const commentResolvers = {
  Mutation: {
    // input.postId is a public id ("p12"); the service wants the DB id (12).
    addComment: (_p, { input }, { services, user }) =>
      services.comments.add(user, { ...input, postId: fromGid(input.postId, ID_PREFIX.Post, 'postId') }),
    deleteComment: async (_p, { id }, { services, user }) => {
      const result = await services.comments.remove(user, fromGid(id, ID_PREFIX.Comment));
      return { ...result, id: toGid(ID_PREFIX.Comment, result.id) };
    },
  },

  Comment: {
    id: (comment) => toGid(ID_PREFIX.Comment, comment.id),
    // TODO step 5: N+1 (one query per comment)
    author: (comment, _args, { services }) => services.users.findById(comment.authorId),
    post: (comment, _args, { services }) => services.posts.findById(comment.postId),
  },
};

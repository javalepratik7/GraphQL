// graphql/resolvers/commentResolvers.js
import { toGid, ID_PREFIX } from '../../utils/ids.js';

export const commentResolvers = {
  Comment: {
    id: (comment) => toGid(ID_PREFIX.Comment, comment.id),
    // TODO step 5: N+1 (one query per comment)
    author: (comment, _args, { services }) => services.users.findById(comment.authorId),
    post: (comment, _args, { services }) => services.posts.findById(comment.postId),
  },
};

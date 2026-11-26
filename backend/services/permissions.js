// services/permissions.js
// Who may do what. Business rules, so they live in the services layer, not in
// resolvers. Step 6 keeps these functions; only where `user` comes from changes
// (a JWT instead of the temporary x-dev-user-id header).
import { forbidden, unauthenticated } from '../utils/errors.js';

/** Any logged-in user (readers can comment and like). */
export function requireUser(user) {
  if (!user) throw unauthenticated();
  return user;
}

/** Writing posts: AUTHOR or ADMIN. */
export function requireAuthor(user) {
  requireUser(user);
  if (user.role === 'READER') throw forbidden('Readers cannot write posts');
  return user;
}

/** Editing/deleting a post: its author, or an ADMIN. */
export function assertCanEditPost(user, post) {
  requireUser(user);
  if (post.authorId !== user.id && user.role !== 'ADMIN') {
    throw forbidden('Only the author or an admin can change this post');
  }
}

/** Deleting a comment: its author, the post's author, or an ADMIN. */
export function assertCanDeleteComment(user, comment, post) {
  requireUser(user);
  const allowed =
    comment.authorId === user.id || post.authorId === user.id || user.role === 'ADMIN';
  if (!allowed) throw forbidden('Only the comment author, the post author or an admin can delete this');
}

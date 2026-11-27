// utils/authz.js
// Authorization helpers: "is this user ALLOWED to do this?" (GraphQL.md §10.3).
// Authentication (who are you?) already happened in middleware/auth.js; here
// `user` is either a users row (without passwordHash) or null.
//
//   requireAuth / requireRole   throw UNAUTHENTICATED / FORBIDDEN    (operation + role level)
//   canEditPost / canDeleteComment / canSeeEmail   return true/false   (row + field level)
//
// IDs ARE COMPARED AS NUMBERS ON BOTH SIDES. A JWT's `sub` claim is a string ("5"),
// GraphQL ID arguments are strings, but MySQL rows have numbers (5). In JavaScript
// "5" !== 5, so a check like `post.authorId !== user.id` with one string side would
// say "not the owner" to the real owner (a confusing FORBIDDEN), and the reverse
// mistake, `==` or String() on only one side, hides bugs. sameId() normalizes both.
import { forbidden, unauthenticated } from './errors.js';

/** READER < AUTHOR < ADMIN: a higher role can do everything a lower one can. */
export const ROLE_RANK = Object.freeze({ READER: 1, AUTHOR: 2, ADMIN: 3 });

export const sameId = (a, b) => a != null && b != null && Number(a) === Number(b);

export const isAdmin = (user) => user?.role === 'ADMIN';

export function hasRole(user, role) {
  return Boolean(user) && ROLE_RANK[user.role] >= ROLE_RANK[role];
}

/** Logged in, or UNAUTHENTICATED. Accepts the GraphQL context (or anything with .user). */
export function requireAuth(ctx) {
  if (!ctx?.user) throw unauthenticated();
  return ctx.user;
}

/** At least `role`, or FORBIDDEN (UNAUTHENTICATED if not logged in at all). */
export function requireRole(ctx, role) {
  const user = requireAuth(ctx);
  if (!hasRole(user, role)) throw forbidden(`Requires role ${role} (you are ${user.role})`);
  return user;
}

/** Ownership (row level): the post's author, or an admin. */
export function canEditPost(user, post) {
  return Boolean(user) && (sameId(post.authorId, user.id) || isAdmin(user));
}

/** A comment can be deleted by its author, the post's author, or an admin. */
export function canDeleteComment(user, comment, post) {
  return (
    Boolean(user) &&
    (sameId(comment.authorId, user.id) || sameId(post.authorId, user.id) || isAdmin(user))
  );
}

/** Field level: an email is visible to its owner and to admins only. */
export function canSeeEmail(viewer, user) {
  return Boolean(viewer) && (sameId(viewer.id, user.id) || isAdmin(viewer));
}

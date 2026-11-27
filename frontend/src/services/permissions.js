// src/services/permissions.js
// The SAME rules as the server's utils/authz.js, but only to decide which BUTTONS to
// show. Hiding a button is UX, not security: anyone can call the API directly (curl,
// Sandbox, a modified bundle). The server re-checks every mutation with the user from
// the verified JWT (step 6), and that check is the one that counts.
// Ids here are public strings ("u2"), so plain === is safe on both sides.
const isAdmin = (user) => user?.role === 'ADMIN';

export const canWritePosts = (user) => Boolean(user) && user.role !== 'READER';

export const canEditPost = (user, post) =>
  Boolean(user && post?.author) && (post.author.id === user.id || isAdmin(user));

export const canDeleteComment = (user, comment, post) =>
  Boolean(user) && (comment.author.id === user.id || post?.author?.id === user.id || isAdmin(user));

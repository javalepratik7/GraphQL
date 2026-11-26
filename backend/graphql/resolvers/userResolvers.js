// graphql/resolvers/userResolvers.js
import { users, posts } from '../../models/memoryData.js';

const newestFirst = (a, b) => b.createdAt - a.createdAt;

export const userResolvers = {
  Query: {
    users: () => users,
    // Return null (not undefined, not an error) when missing: User is nullable here.
    user: (_parent, { id }) => users.find((u) => u.id === id) ?? null,
  },

  User: {
    // `user` (the parent) is the object returned one level up, e.g. by Query.user.
    // We store only ids, so this resolver turns "who wrote what" into objects.
    posts: (user) => posts.filter((p) => p.authorId === user.id).sort(newestFirst),

    // Deprecated field: still works, but Sandbox shows it struck through.
    username: (user) => user.name,

    // id, name, email, role, bio, avatarUrl, createdAt: NO resolvers needed.
    // The default resolver returns user[fieldName] (§7.3).
  },
};

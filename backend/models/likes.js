// models/likes.js
import { mysqlTable, index, primaryKey } from 'drizzle-orm/mysql-core';
import { fkInt, createdAt } from './columns.js';
import { users } from './users.js';
import { posts } from './posts.js';

// A like is a (user, post) pair: a join table with no id of its own.
export const likes = mysqlTable(
  'likes',
  {
    userId: fkInt().references(() => users.id),
    postId: fkInt().references(() => posts.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [
    // PK (user_id, post_id): a user can like a post at most once, enforced by
    // MySQL (likePost in step 4 relies on it). It also answers "did user X like post Y?".
    primaryKey({ columns: [t.userId, t.postId] }),
    // Post.likeCount: WHERE post_id = ?. The PK starts with user_id, so it can't
    // help here; this index can (and it backs the post_id FK).
    index('likes_post_id_idx').on(t.postId),
  ]
);

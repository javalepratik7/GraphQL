// models/comments.js
import { mysqlTable, text, index } from 'drizzle-orm/mysql-core';
import { id, fkInt, createdAt } from './columns.js';
import { users } from './users.js';
import { posts } from './posts.js';

export const comments = mysqlTable(
  'comments',
  {
    id: id(),
    // Deleting a post deletes its comments.
    postId: fkInt().references(() => posts.id, { onDelete: 'cascade' }),
    // A comment must have a real author (RESTRICT): no more orphaned comments.
    // MySQL adds an index on author_id automatically, because every FK needs one.
    authorId: fkInt().references(() => users.id),
    body: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    // Post.comments: WHERE post_id = ? ORDER BY created_at, already in order.
    // Also serves countByPost (WHERE post_id = ?) and the post_id FK.
    index('comments_post_id_created_at_idx').on(t.postId, t.createdAt),
  ]
);

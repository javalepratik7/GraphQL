// models/posts.js
import {
  mysqlTable, mysqlEnum, varchar, mediumtext, index, primaryKey,
} from 'drizzle-orm/mysql-core';
import { id, fkInt, timestamps } from './columns.js';
import { users } from './users.js';

export const posts = mysqlTable(
  'posts',
  {
    id: id(),
    // FK → users.id: a post can't point at a user that doesn't exist, and a user
    // with posts can't be deleted (default ON DELETE RESTRICT; we never hard-delete
    // users). This is what step 2's "c1 → u999" experiment can no longer do.
    authorId: fkInt().references(() => users.id),
    title: varchar({ length: 120 }).notNull(),
    body: mediumtext().notNull(), // up to 16 MB; TEXT (64 KB) is tight for long posts
    status: mysqlEnum(['DRAFT', 'PUBLISHED']).notNull().default('DRAFT'),
    ...timestamps(),
  },
  (t) => [
    // User.posts: WHERE author_id = ?
    index('posts_author_id_idx').on(t.authorId),
    // The feed: WHERE status = 'PUBLISHED' ORDER BY created_at DESC, id DESC.
    // MySQL can read this index backwards and stop after N rows, with no sort step.
    // `id` breaks ties between equal timestamps, which cursor pagination will need.
    index('posts_status_created_at_id_idx').on(t.status, t.createdAt, t.id),
    // FULLTEXT(title, body) for search lives in a custom migration: drizzle-orm 0.45's
    // MySQL schema builder can't declare FULLTEXT indexes (drizzle/0001_posts_fulltext.sql).
  ]
);

// Tags get their own table (one row per post+tag) instead of a "graphql,node"
// string column, so that "posts tagged X" is an indexed lookup instead of a
// LIKE '%graphql%' scan that also matches "graphql-tools", and a tag can't be
// stored twice on one post. (A JSON array column + a multi-valued index is the
// MySQL 8 alternative; a separate table is simpler and portable.)
export const postTags = mysqlTable(
  'post_tags',
  {
    // ON DELETE CASCADE: tags mean nothing without their post.
    postId: fkInt().references(() => posts.id, { onDelete: 'cascade' }),
    tag: varchar({ length: 20 }).notNull(),
  },
  (t) => [
    // PK (post_id, tag): no duplicate tag per post, and Post.tags reads
    // WHERE post_id = ? straight from the primary key.
    primaryKey({ columns: [t.postId, t.tag] }),
    // posts(tag:): WHERE tag = ?. InnoDB secondary indexes carry the PK columns,
    // so this index effectively holds (tag, post_id): it answers "which posts?" alone.
    index('post_tags_tag_idx').on(t.tag),
  ]
);

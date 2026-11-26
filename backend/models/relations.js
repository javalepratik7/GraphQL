// models/relations.js
// Drizzle relations (Drizzle.md §10): a JS-only description of how tables connect,
// used by the relational query API (db.query.posts.findMany({ with: { author: true } })).
// They create NOTHING in MySQL: the foreign keys come from .references() in the
// table files. You usually want both: FKs protect the data, relations make nested
// reads convenient.
//
// API note: this is the relations() API of drizzle-orm 0.45 (current stable), as in
// Drizzle.md. The 1.0 release candidate replaces it with defineRelations().
import { relations } from 'drizzle-orm';
import { users } from './users.js';
import { posts, postTags } from './posts.js';
import { comments } from './comments.js';
import { likes } from './likes.js';

export const usersRelations = relations(users, ({ many }) => ({
  posts: many(posts),
  comments: many(comments),
  likes: many(likes),
}));

export const postsRelations = relations(posts, ({ one, many }) => ({
  // `one` on the side that holds the FK needs fields + references.
  author: one(users, { fields: [posts.authorId], references: [users.id] }),
  tags: many(postTags),
  comments: many(comments),
  likes: many(likes),
}));

export const postTagsRelations = relations(postTags, ({ one }) => ({
  post: one(posts, { fields: [postTags.postId], references: [posts.id] }),
}));

export const commentsRelations = relations(comments, ({ one }) => ({
  author: one(users, { fields: [comments.authorId], references: [users.id] }),
  post: one(posts, { fields: [comments.postId], references: [posts.id] }),
}));

export const likesRelations = relations(likes, ({ one }) => ({
  user: one(users, { fields: [likes.userId], references: [users.id] }),
  post: one(posts, { fields: [likes.postId], references: [posts.id] }),
}));

// scripts/show-sql.js  (npm run db:show-sql)
// Prints the SQL Drizzle generates for our write statements WITHOUT running them
// (.toSQL() only builds the query), then shows drizzle-zod's auto-generated schema
// next to our hand-written one. A learning aid; it changes nothing in the database.
import { and, eq, sql } from 'drizzle-orm';
import { createInsertSchema } from 'drizzle-zod';
import { db, closeDB } from '../config/db.js';
import { posts, postTags, likes } from '../models/schema.js';
import { CreatePostSchema } from '../services/postService.js';

const show = (label, query) => {
  const { sql: text, params } = query.toSQL();
  console.log(`\n${label}\n  ${text}\n  params: ${JSON.stringify(params)}`);
};

console.log('=== What Drizzle sends (from .toSQL()) ===');
show(
  'createPost: insert the post ($returningId adds nothing to the SQL; the id comes from the driver)',
  db.insert(posts).values({ authorId: 2, title: 'Hello', body: 'World', status: 'DRAFT' })
);
show(
  'createPost: insert its tags (one multi-row INSERT)',
  db.insert(postTags).values([{ postId: 31, tag: 'graphql' }, { postId: 31, tag: 'mysql' }])
);
show(
  'updatePost with only { title }: undefined keys are left out of SET',
  db.update(posts).set({ title: 'New title', body: undefined, updatedAt: new Date(0) }).where(eq(posts.id, 31))
);
show('deletePost (comments, likes, tags: ON DELETE CASCADE in MySQL)', db.delete(posts).where(eq(posts.id, 31)));
show(
  'toggleLike, step 1: try to remove the like',
  db.delete(likes).where(and(eq(likes.userId, 2), eq(likes.postId, 31)))
);
show(
  'toggleLike, step 2: insert, a duplicate is a no-op (Drizzle.md §12)',
  db.insert(likes).values({ userId: 2, postId: 31 }).onDuplicateKeyUpdate({ set: { userId: sql`${likes.userId}` } })
);
show('…or INSERT IGNORE (also hides unrelated errors)', db.insert(likes).ignore().values({ userId: 2, postId: 31 }));

console.log('\n=== drizzle-zod vs our own schema ===');
const generated = createInsertSchema(posts);
console.log('createInsertSchema(posts) keys:', Object.keys(generated.shape).join(', '));
console.log('CreatePostSchema keys:         ', Object.keys(CreatePostSchema.shape).join(', '));

const input = { title: 'Hi', body: 'x', tags: ['GraphQL', 'graphql'] }; // a GraphQL input
const a = generated.safeParse(input);
const b = CreatePostSchema.safeParse(input);
console.log('\nSame GraphQL input', JSON.stringify(input));
console.log(
  '  drizzle-zod:',
  a.success ? `accepted → ${JSON.stringify(a.data)}` : `rejected: ${a.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`
);
console.log(
  '  ours:       ',
  b.success ? `accepted → ${JSON.stringify(b.data)}` : `rejected: ${b.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`
);

await closeDB();

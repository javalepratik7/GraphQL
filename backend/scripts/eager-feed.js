// scripts/eager-feed.js  (npm run db:eager-feed)
// The GetFeed data loaded EAGERLY with Drizzle's relational query API (Drizzle.md §10),
// to compare with the DataLoader version. Prints the generated SQL and the statement count.
import { db, dbLogger, closeDB } from '../config/db.js';

// Our central logger sees every statement (that's why it's central): count + print.
let statements = 0;
dbLogger.logQuery = (query, params) => {
  statements += 1;
  console.log(`\n[sql #${statements}] ${query}\n  params: ${JSON.stringify(params)}`);
};

const started = performance.now();
const feed = await db.query.posts.findMany({
  orderBy: (posts, { desc }) => [desc(posts.createdAt), desc(posts.id)],
  with: {
    // ⚠️ `author: true` would also select password_hash: pick columns explicitly.
    author: { columns: { passwordHash: false } },
    tags: { columns: { tag: true } },
    comments: {
      orderBy: (comments, { asc }) => [asc(comments.createdAt), asc(comments.id)],
      with: { author: { columns: { name: true } } },
    },
  },
});
const ms = (performance.now() - started).toFixed(1);

console.log(`\n${feed.length} posts, ${feed.reduce((n, p) => n + p.comments.length, 0)} comments`);
console.log(
  `first post: ${JSON.stringify({ title: feed[0].title, author: feed[0].author.name, tags: feed[0].tags.map((t) => t.tag), comments: feed[0].comments.length })}`
);
console.log(`→ ${statements} SQL statement(s), ${ms} ms`);
await closeDB();

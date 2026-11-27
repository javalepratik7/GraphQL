// scripts/seed.js  (npm run db:seed)
// Wipes Inkwell's tables and fills them with realistic DEV-ONLY test data.
// Every account's password is "password123". Never run this against production.
//
// Phases:
//   1. transaction: delete all rows, children before parents (FK-safe order)
//   2. reset AUTO_INCREMENT so ids start at 1 again (u1 is always Asha). That's DDL,
//      which auto-commits in MySQL (Drizzle.md §17.4), so it can't sit inside a transaction
//   3. transaction: bulk-insert everything; any error rolls the inserts back
import bcrypt from 'bcryptjs';
import { sql } from 'drizzle-orm';
import { db, closeDB, describeDB } from '../config/db.js';
import { users, posts, postTags, comments, likes } from '../models/schema.js';

// ---- Deterministic randomness: same data every run ----------------------------
function mulberry32(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(2026);
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = Date.now();
const ago = (ms) => new Date(NOW - ms);
const minDate = (a, b) => (a < b ? a : b);

// ---- Users: step 2's people keep their ids (Asha u1, Rohan u2, Meera u3) --------
const PEOPLE = [
  { name: 'Asha Mehta', email: 'asha@inkwell.dev', role: 'ADMIN', bio: 'Runs Inkwell. Writes about Node.js and the backend.', avatarUrl: 'https://i.pravatar.cc/150?u=asha' },
  { name: 'Rohan Iyer', email: 'rohan@inkwell.dev', role: 'AUTHOR', bio: 'Writes about GraphQL and API design.', avatarUrl: null },
  { name: 'Meera Shah', email: 'meera@inkwell.dev', role: 'READER', bio: null, avatarUrl: null },
  { name: 'Kavya Nair', email: 'kavya@inkwell.dev', role: 'AUTHOR', bio: 'Frontend developer: React, CSS and accessibility.', avatarUrl: 'https://i.pravatar.cc/150?u=kavya' },
];
const [ASHA, ROHAN, , KAVYA] = [0, 1, 2, 3]; // indexes into PEOPLE

// ---- Posts, oldest first (so ids grow with time, like real data) --------------
// [title, author, tags, status]
const POSTS = [
  ['Why GraphQL?', ROHAN, ['graphql', 'api'], 'PUBLISHED'],
  ['Designing a schema that lasts', ROHAN, ['graphql', 'design'], 'PUBLISHED'],
  ['Resolvers, explained like a kitchen', ASHA, ['graphql', 'node'], 'PUBLISHED'],
  ['Express middleware order matters', ASHA, ['node', 'express'], 'PUBLISHED'],
  ['Getting started with MySQL 8', ASHA, ['mysql', 'database'], 'PUBLISHED'],
  ['Flexbox vs Grid: when to use which', KAVYA, ['css', 'frontend'], 'PUBLISHED'],
  ['Variables, aliases and fragments in GraphQL', ROHAN, ['graphql'], 'PUBLISHED'],
  ['Draft: DataLoader deep dive', ROHAN, ['graphql', 'performance'], 'DRAFT'],
  ['Drizzle ORM for SQL lovers', ASHA, ['drizzle', 'mysql', 'node'], 'PUBLISHED'],
  ['React state without the drama', KAVYA, ['react', 'frontend'], 'PUBLISHED'],
  ['Indexes: the cheapest speed-up you will ever buy', ASHA, ['mysql', 'performance'], 'PUBLISHED'],
  ['Nullability in GraphQL schemas', ROHAN, ['graphql', 'design'], 'PUBLISHED'],
  ['Accessible forms in React', KAVYA, ['react', 'accessibility'], 'PUBLISHED'],
  ['Hashing passwords with bcrypt', ASHA, ['security', 'node'], 'PUBLISHED'],
  ['Interfaces vs unions in GraphQL', ROHAN, ['graphql', 'design'], 'PUBLISHED'],
  ['Draft: Migrations without fear', ASHA, ['drizzle', 'mysql'], 'DRAFT'],
  ['CSS custom properties for theming', KAVYA, ['css', 'design'], 'PUBLISHED'],
  ['Pagination: offset or cursor?', ROHAN, ['graphql', 'api', 'performance'], 'PUBLISHED'],
  ['Error handling across the stack', ASHA, ['node', 'api'], 'PUBLISHED'],
  ['Testing GraphQL resolvers', ROHAN, ['graphql', 'testing'], 'PUBLISHED'],
  ['useEffect pitfalls and how to fix them', KAVYA, ['react'], 'PUBLISHED'],
  ['Full-text search in MySQL', ASHA, ['mysql', 'search'], 'PUBLISHED'],
  ['CORS explained once and for all', ASHA, ['security', 'api'], 'PUBLISHED'],
  ['Apollo Client cache basics', KAVYA, ['graphql', 'react'], 'PUBLISHED'],
  ['Rate limiting a public API', ROHAN, ['security', 'api'], 'PUBLISHED'],
  ['Writing a seed script you can trust', ASHA, ['node', 'testing'], 'PUBLISHED'],
  ['Draft: Subscriptions over WebSockets', ROHAN, ['graphql', 'realtime'], 'DRAFT'],
  ['Dark mode done right', KAVYA, ['css', 'frontend'], 'PUBLISHED'],
  ['N+1 queries: spot them early', ROHAN, ['graphql', 'performance', 'mysql'], 'PUBLISHED'],
  ['Draft: Roles and permissions in a blog', ASHA, ['security', 'design'], 'DRAFT'],
];

// Sentences per tag; each body is built from its tags so full-text search finds
// GraphQL posts when you search "graphql", MySQL posts for "mysql", and so on.
const SENTENCES = {
  graphql: ['GraphQL lets the client ask for exactly the fields it needs.', 'The schema is a contract between the frontend and the backend.', 'Every field in a GraphQL query is backed by a resolver function.'],
  api: ['A good API is boring in the best way: predictable and well documented.', 'Think about the clients first and the endpoints second.'],
  design: ['Naming is the hardest and most important part of the design.', 'Small, consistent decisions add up to a design people enjoy using.'],
  node: ['Node.js runs JavaScript on the server with a single event loop.', 'Async functions keep the event loop free while waiting for I/O.'],
  express: ['Express handles requests through a chain of middleware functions.', 'Each middleware either responds or calls next().'],
  mysql: ['MySQL stores rows in InnoDB tables organised by primary key.', 'The query planner decides which index to use; EXPLAIN shows you its choice.'],
  database: ['A database is only as good as its constraints.', 'Foreign keys stop orphaned rows before they happen.'],
  drizzle: ['Drizzle ORM keeps you close to SQL while adding type safety.', 'Migrations are generated from the schema and committed to git.'],
  css: ['Modern CSS solves layout problems that used to need JavaScript.', 'Custom properties make theming a matter of changing a few variables.'],
  frontend: ['The frontend is where users feel every millisecond.', 'Good defaults matter more than clever tricks.'],
  react: ['React re-renders a component when its state or props change.', 'Hooks let function components hold state and run effects.'],
  accessibility: ['Accessible forms need labels, focus states and clear error messages.', 'Keyboard users should never get trapped.'],
  security: ['Security is a habit, not a feature you add at the end.', 'Never trust input from the client, even from your own frontend.'],
  performance: ['Measure first; the slow part is rarely where you expect it.', 'Batching many small queries into one big one is often the biggest win.'],
  testing: ['Tests are the safety net that lets you refactor without fear.', 'Test behaviour, not implementation details.'],
  search: ['A full-text index matches words, not substrings.', 'Relevance ranking puts the best matches first.'],
  realtime: ['Subscriptions push updates to the client over a WebSocket.', 'Realtime features need a plan for reconnecting.'],
};

const COMMENTS = [
  'Great write-up, thanks!', 'This finally made it click for me.', 'Could you add a code example?',
  'I ran into exactly this last week.', 'Bookmarked for later.', 'What about error handling here?',
  'Clear and to the point.', 'Does this work with MySQL 5.7 too?', 'Sharing this with my team.',
  'I disagree a little: it depends on the use case.', 'The diagram helped a lot.',
  'Would love a follow-up post on this.', 'How does this compare to REST?', 'Nice, short and practical.',
  'I made this mistake in production once. Never again.', 'Is there a repo with the full example?',
  'The part about indexes was gold.', 'Thanks for explaining the why, not just the how.',
  'Tried it, works perfectly.', 'This deserves more likes.',
];

function bodyFor(title, tags) {
  const parts = [`${title.replace(/^Draft: /, '')}: here's what I learned.`];
  for (const tag of tags) parts.push(...shuffle(SENTENCES[tag]).slice(0, 2));
  parts.push('Questions and corrections are welcome in the comments.');
  return parts.join(' ');
}

// ---- Build all rows in memory first -------------------------------------------
async function buildUsers() {
  // bcrypt with cost 10: each hash has its own salt, so equal passwords still give
  // different hashes. The plain text is never stored.
  const hashes = await Promise.all(PEOPLE.map(() => bcrypt.hash('password123', 10)));
  return PEOPLE.map((p, i) => ({
    ...p,
    passwordHash: hashes[i],
    createdAt: ago((75 - i * 3) * DAY),
    updatedAt: ago((75 - i * 3) * DAY),
  }));
}

function buildPosts(userIds) {
  // Spread over the last 60 days: post 0 is ~60 days old, post 29 a few hours old.
  return POSTS.map(([title, authorIdx, tags, status], i) => {
    const createdAt = ago((60 - i * 2) * DAY + Math.floor(rand() * 20) * HOUR);
    const edited = rand() < 0.3;
    const updatedAt = edited ? minDate(new Date(+createdAt + rand() * 3 * DAY), ago(HOUR)) : createdAt;
    return { authorId: userIds[authorIdx], title, body: bodyFor(title, tags), status, createdAt, updatedAt };
  });
}

// ---- Run ------------------------------------------------------------------------
try {
  console.log(`Seeding ${describeDB()} ...`);
  const userRows = await buildUsers();

  // Phase 1: wipe, children first. Deleting users before posts would violate
  // posts.author_id → users.id. (Cascades would handle some tables, but being
  // explicit is clearer and works for RESTRICT foreign keys too.)
  await db.transaction(async (tx) => {
    await tx.delete(likes);
    await tx.delete(comments);
    await tx.delete(postTags);
    await tx.delete(posts);
    await tx.delete(users);
  });

  // Phase 2: ids start at 1 again. sql`${users}` inlines the quoted table name.
  for (const table of [users, posts, comments]) {
    await db.execute(sql`ALTER TABLE ${table} AUTO_INCREMENT = 1`);
  }

  // Phase 3: insert everything in one transaction. Inside the callback, use `tx`,
  // not `db`, or those statements would run outside the transaction (gotcha 14).
  const counts = await db.transaction(async (tx) => {
    // MySQL has no INSERT … RETURNING. $returningId() asks the driver for the first
    // insertId of the bulk insert and the row count, and derives one id per row.
    const userIds = (await tx.insert(users).values(userRows).$returningId()).map((r) => r.id);

    const postRows = buildPosts(userIds);
    const postIds = (await tx.insert(posts).values(postRows).$returningId()).map((r) => r.id);
    const savedPosts = postRows.map((p, i) => ({ ...p, id: postIds[i] }));

    const tagRows = POSTS.flatMap(([, , tags], i) => tags.map((tag) => ({ postId: postIds[i], tag })));
    await tx.insert(postTags).values(tagRows);

    // Comments and likes only on PUBLISHED posts, by any user.
    const published = savedPosts.filter((p) => p.status === 'PUBLISHED');

    // Every published post gets at least one comment (so demos on p1 aren't empty);
    // the rest are spread randomly.
    const commentRows = Array.from({ length: 80 }, (_, i) => {
      const post = i < published.length ? published[i] : pick(published);
      const createdAt = minDate(new Date(+post.createdAt + (1 + rand() * 6 * 24) * HOUR), ago(5 * 60_000));
      return { postId: post.id, authorId: pick(userIds), body: pick(COMMENTS), createdAt };
    });
    await tx.insert(comments).values(commentRows);

    // Every possible (user, published post) pair, shuffled; keep 100. The primary
    // key (user_id, post_id) allows at most users × posts likes: 4 × 26 = 104 here.
    const pairs = shuffle(published.flatMap((p) => userIds.map((u) => ({ userId: u, post: p }))));
    const likeRows = pairs.slice(0, 100).map(({ userId, post }) => ({
      userId,
      postId: post.id,
      createdAt: minDate(new Date(+post.createdAt + rand() * 4 * DAY), ago(60_000)),
    }));
    await tx.insert(likes).values(likeRows);

    // posts.like_count is a denormalized copy of the likes (step 9). The seed inserts
    // likes directly, not through likeService.toggle, so it recomputes the counts
    // with the same statement as migration 0003_backfill_like_count.
    await tx.execute(sql`
      UPDATE ${posts} AS p
      JOIN (SELECT ${likes.postId}, COUNT(*) AS n FROM ${likes} GROUP BY ${likes.postId}) AS l
        ON l.post_id = p.id
      SET p.like_count = l.n`);

    return {
      users: userIds.length,
      posts: postIds.length,
      published: published.length,
      tags: tagRows.length,
      comments: commentRows.length,
      likes: likeRows.length,
    };
  });

  console.log(
    `✔ Seeded ${counts.users} users, ${counts.posts} posts, ${counts.comments} comments, ${counts.likes} likes`
  );
  console.log(
    `  (${counts.published} published / ${counts.posts - counts.published} drafts, ${counts.tags} post tags)`
  );
  console.log('  Dev accounts (password "password123"):');
  for (const p of PEOPLE) console.log(`    ${p.role.padEnd(6)} ${p.email}`);
} catch (err) {
  console.error('✘ Seed failed:', err.message);
  process.exitCode = 1;
} finally {
  await closeDB();
}

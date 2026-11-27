// scripts/offsetDemo.js  (npm run demo:offset)
// Why feeds use cursors: the SAME scenario with both kinds of pagination.
//
//   1. load page 1 (5 posts)
//   2. someone publishes a new post
//   3. load page 2
//
// OFFSET says "skip 5 rows". The new post pushed everything down by one, so row 5 of
// before is row 6 now, and page 2 starts with a post you have already seen.
// A CURSOR says "continue after THIS post". Where that post sits in the list doesn't
// matter, so page 2 starts at the right place.
//
// The demo posts are deleted again at the end, even if something fails.
import { desc, eq, inArray, sql } from 'drizzle-orm';
import { db, closeDB, describeDB } from '../config/db.js';
import { posts, users } from '../models/schema.js';
import * as postService from '../services/postService.js';

const PAGE = 5;
const published = eq(posts.status, 'PUBLISHED');
const created = [];

const offsetPage = (page) =>
  db
    .select({ id: posts.id, title: posts.title })
    .from(posts)
    .where(published)
    .orderBy(desc(posts.createdAt), desc(posts.id))
    .limit(PAGE)
    .offset((page - 1) * PAGE);

const cursorPage = async (after) => {
  const c = await postService.listConnection({ viewer: null, first: PAGE, after, filter: { status: 'PUBLISHED' } });
  return { rows: c.edges.map((e) => ({ id: e.node.id, title: e.node.title })), endCursor: c.pageInfo.endCursor };
};

async function publishNewPost(label) {
  const [rohan] = await db.select().from(users).where(eq(users.email, 'rohan@inkwell.dev'));
  const post = await postService.create(rohan, { title: `New post (${label})`, body: 'Published while you were reading page 1.', status: 'PUBLISHED' });
  created.push(post.id);
  console.log(`   ✎ meanwhile, "${post.title}" (p${post.id}) is published\n`);
}

async function removeDemoPosts() {
  if (!created.length) return;
  await db.delete(posts).where(inArray(posts.id, created));
  console.log(`   (deleted the demo post${created.length > 1 ? 's' : ''} ${created.map((id) => `p${id}`).join(', ')})\n`);
  created.length = 0;
  // Next post id = MAX(id) + 1 again, so demo runs don't burn ids (InnoDB clamps the value).
  await db.execute(sql`ALTER TABLE ${posts} AUTO_INCREMENT = 1`);
}

function show(title, rows, seen = new Set()) {
  console.log(`   ${title}`);
  for (const r of rows) console.log(`     p${String(r.id).padEnd(4)} ${r.title}${seen.has(r.id) ? '   ← DUPLICATE (already on page 1)' : ''}`);
  console.log();
}

try {
  console.log(`Database: ${describeDB()}, ${PAGE} posts per page\n`);

  console.log('── OFFSET: LIMIT 5 OFFSET (page - 1) * 5 ─────────────────────────────');
  const o1 = await offsetPage(1);
  show('page 1 (OFFSET 0)', o1);
  await publishNewPost('offset demo');
  const o2 = await offsetPage(2);
  const seenOffset = new Set(o1.map((r) => r.id));
  show('page 2 (OFFSET 5)', o2, seenOffset);
  const dupes = o2.filter((r) => seenOffset.has(r.id)).length;
  await removeDemoPosts(); // start the cursor half from the same list

  console.log('── CURSOR: posts(first: 5, after: endCursor) ───────────────────────────');
  const c1 = await cursorPage(null);
  show('page 1 (no cursor)', c1.rows);
  console.log(`   endCursor = ${c1.endCursor}`);
  console.log(`             = ${Buffer.from(c1.endCursor, 'base64url').toString()}\n`);
  await publishNewPost('cursor demo');
  const c2 = await cursorPage(c1.endCursor);
  const seenCursor = new Set(c1.rows.map((r) => r.id));
  show('page 2 (after endCursor)', c2.rows, seenCursor);
  const cursorDupes = c2.rows.filter((r) => seenCursor.has(r.id)).length;

  console.log(`Result: OFFSET showed ${dupes} duplicate(s); CURSOR showed ${cursorDupes}.`);
  console.log('(The new posts are newer than page 1, so a feed shows them on refresh or at the top, not mid-scroll.)');
} catch (err) {
  console.error('✘', err.message);
  process.exitCode = 1;
} finally {
  await removeDemoPosts();
  await closeDB();
}

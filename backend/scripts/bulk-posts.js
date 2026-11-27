// scripts/bulk-posts.js  (npm run db:bulk-posts [-- 20000])   remove: npm run db:bulk-posts -- --remove
// DEV-ONLY: adds N published posts so EXPLAIN shows what a REAL feed would do.
//
// On the seed's 30 rows MySQL ignores every index and scans the table: reading 30
// rows is cheaper than walking an index. That tells you nothing about production.
// With ~20 000 rows the optimizer's choice (and the cost of a missing index) shows.
//
// like_count gets random values WITHOUT matching likes rows (the denormalized
// counter is deliberately fake here). Remove them with --remove when done; only the
// bulk rows are deleted (matched by their body), your other data stays.
import { like } from 'drizzle-orm';
import { db, closeDB, describeDB } from '../config/db.js';
import { posts } from '../models/schema.js';

const REMOVE = process.argv.includes('--remove');
const N = Number(process.argv.slice(2).find((a) => /^\d+$/.test(a)) ?? 20_000);
const MARK = 'Bulk post %'; // every bulk body starts with "Bulk post <i> for EXPLAIN …"
const BATCH = 1_000;
const DAY = 86_400_000;
const WORDS = ['GraphQL', 'MySQL', 'React', 'Node', 'Drizzle', 'Indexes', 'Cursors', 'Caching', 'Testing', 'Design'];

try {
  if (REMOVE) {
    const [result] = await db.delete(posts).where(like(posts.body, MARK));
    await db.execute('ALTER TABLE posts AUTO_INCREMENT = 1'); // back to MAX(id) + 1
    await db.execute('ANALYZE TABLE posts');
    console.log(`✔ Removed ${result.affectedRows} bulk posts from ${describeDB()}`);
  } else {
    await addBulkPosts();
  }
} catch (err) {
  console.error('✘', err.message);
  process.exitCode = 1;
} finally {
  await closeDB();
}

async function addBulkPosts() {
  console.log(`Adding ${N} bulk posts to ${describeDB()} ...`);
  for (let start = 0; start < N; start += BATCH) {
    const rows = Array.from({ length: Math.min(BATCH, N - start) }, (_, j) => {
      const i = start + j;
      const createdAt = new Date(Date.now() - 365 * DAY - Math.floor(Math.random() * 365 * DAY));
      return {
        authorId: i % 2 ? 2 : 4, // the two AUTHORs, Rohan (u2) and Kavya (u4)
        title: `${WORDS[i % WORDS.length]} notes #${i}`,
        body: `Bulk post ${i} for EXPLAIN experiments.`,
        status: i % 10 === 0 ? 'DRAFT' : 'PUBLISHED',
        likeCount: Math.floor(Math.random() * 50),
        createdAt,
        updatedAt: createdAt,
      };
    });
    await db.insert(posts).values(rows);
  }
  await db.execute('ANALYZE TABLE posts'); // refresh index statistics for the optimizer
  console.log('✔ Done. `npm run db:explain-feed` now shows real plans; `-- --remove` deletes them again.');
}

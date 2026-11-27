// scripts/feed-explain.js  (npm run db:explain-feed [-- --sort=LIKES] [-- --no-index])
// Builds the feed's page query exactly like Query.posts does (postService
// .buildConnectionQuery), prints its SQL from .toSQL(), then asks MySQL how it runs it:
//   EXPLAIN          the PLAN: which index (key), access type, "Using filesort"?
//   EXPLAIN ANALYZE  RUNS the query and reports real rows read and time per step
//
// It explains PAGE 2 (with an `after` cursor), the query infinite scroll sends on
// every scroll, so the keyset condition is included. Changes nothing in the DB.
//
//   --sort=CREATED_AT|LIKES|TITLE   default: all three
//   --no-index                      adds IGNORE INDEX for the feed indexes, to compare
import { db, pool, closeDB } from '../config/db.js';
import { buildConnectionQuery, listConnection } from '../services/postService.js';

const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}`))?.split('=')[1] ?? process.argv.includes(`--${name}`);
const sorts = typeof arg('sort') === 'string' ? [arg('sort')] : ['CREATED_AT', 'LIKES', 'TITLE'];
const noIndex = arg('no-index') === true;
const FEED_INDEXES = ['posts_status_created_at_id_idx', 'posts_status_like_count_id_idx', 'posts_status_title_id_idx'];

// What the React feed sends for a logged-out visitor: published posts, 10 per page.
const DIRECTION = { CREATED_AT: 'DESC', LIKES: 'DESC', TITLE: 'ASC' };
const filter = { status: 'PUBLISHED' };

try {
  const [existing] = await pool.query("SELECT DISTINCT index_name FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = 'posts'");
  const present = new Set(existing.map((r) => r.INDEX_NAME ?? r.index_name));
  const ignorable = FEED_INDEXES.filter((name) => present.has(name));
  console.log(`indexes on posts: ${[...present].join(', ')}`);

  for (const field of sorts) {
    const orderBy = { field, direction: DIRECTION[field] };
    // Page 1 for real, to get a genuine endCursor for page 2.
    const page1 = await listConnection({ viewer: null, first: 10, filter, orderBy });
    const after = page1.pageInfo.endCursor;
    const { pageQuery } = buildConnectionQuery({ viewer: null, first: 10, after, filter, orderBy });

    let { sql: text, params } = pageQuery.toSQL();
    if (noIndex && ignorable.length) text = text.replace('from `posts`', `from \`posts\` IGNORE INDEX (${ignorable.join(', ')})`);

    console.log(`\n=== orderBy ${field} ${orderBy.direction}, page 2 ${noIndex ? '(feed indexes IGNORED)' : ''} ===`);
    console.log(text);
    console.log('params:', JSON.stringify(params));

    const [plan] = await pool.query(`EXPLAIN ${text}`, params);
    console.table(plan.map(({ table, type, possible_keys, key, rows, filtered, Extra }) => ({ table, type, possible_keys, key, rows, filtered, Extra })));

    const [analyze] = await pool.query(`EXPLAIN ANALYZE ${text}`, params);
    console.log(Object.values(analyze[0])[0]);
  }
} catch (err) {
  console.error('✘', err.message);
  process.exitCode = 1;
} finally {
  await closeDB();
}

void db; // (db is imported so the pool's UTC session setup runs, config/db.js)

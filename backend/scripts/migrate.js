// scripts/migrate.js  (npm run db:migrate)
// Applies every migration in ./drizzle that isn't applied yet, in order, then exits.
// Drizzle records each applied file (by hash and timestamp) in the table
// `__drizzle_migrations`, so running this again is a no-op (Drizzle.md §17.3).
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/mysql2/migrator';
import { db, closeDB, describeDB } from '../config/db.js';

const migrationsFolder = fileURLToPath(new URL('../drizzle', import.meta.url));

try {
  console.log(`Applying migrations to ${describeDB()} ...`);
  await migrate(db, { migrationsFolder });
  console.log('✔ Migrations up to date');
} catch (err) {
  console.error('✘ Migration failed:', err.message);
  // MySQL DDL auto-commits: statements before the failing one stay applied
  // (Drizzle.md §17.4). Fix the DB by hand before re-running.
  process.exitCode = 1;
} finally {
  await closeDB();
}

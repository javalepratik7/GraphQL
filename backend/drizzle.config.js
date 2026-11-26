// drizzle.config.js
// Config for the drizzle-kit CLI (generate / migrate / studio), Drizzle.md §3.
// The app itself never reads this file; it uses config/db.js.
import { defineConfig } from 'drizzle-kit';
import { env } from './config/env.js';

export default defineConfig({
  dialect: 'mysql',
  schema: './models/schema.js', // drizzle-kit diffs these table definitions...
  out: './drizzle', //               ...and writes migration SQL + snapshots here
  dbCredentials: { url: env.DATABASE_URL },
  // MUST match `casing` in config/db.js. Here it decides the column names written
  // into migrations (author_id); there it decides the names used in queries.
  // If they differed, queries would ask for `authorId` columns that don't exist.
  casing: 'snake_case',
  verbose: true,
  strict: true, // ask before destructive changes
});

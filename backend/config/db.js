// config/db.js
// One MySQL connection POOL for the whole app, wrapped by Drizzle (Drizzle.md §5).
// A pool keeps up to 10 open connections and lends one to each query, so
// concurrent GraphQL requests don't wait for each other or reconnect every time.
import mysql from 'mysql2/promise';
import { drizzle } from 'drizzle-orm/mysql2';
import { sql } from 'drizzle-orm';

import { env } from './env.js';
import * as schema from '../models/schema.js';
import { DbLogger } from '../utils/dbLogger.js';

export const pool = mysql.createPool({
  uri: env.DATABASE_URL,
  connectionLimit: 10,
  // How mysql2 converts JS Date <-> DATETIME: treat DB values as UTC.
  timezone: 'Z',
});

// timezone: 'Z' only affects mysql2's own conversion. MySQL functions such as
// CURRENT_TIMESTAMP (our column defaults) use the SESSION time zone, which defaults
// to the OS zone (Asia/Kolkata here). Force every pooled connection to UTC so
// defaults and app-written dates agree (Drizzle.md §20, gotcha 9).
pool.pool.on('connection', (connection) => {
  connection.query("SET time_zone = '+00:00'");
});

export const dbLogger = new DbLogger({ enabled: env.DB_LOG });

// drizzle-orm 0.45 (current stable): relations are passed INSIDE `schema`
// (models/schema.js exports both tables and relations). The 1.0 release
// candidate adds a separate `relations` option built with defineRelations().
export const db = drizzle(pool, {
  schema,
  mode: 'default', // required for MySQL when `schema` is given (Drizzle.md §20, gotcha 2)
  casing: 'snake_case', // authorId in JS ↔ author_id in MySQL; must match drizzle.config.js
  logger: dbLogger,
});

/** Throws if MySQL is unreachable or rejects our credentials. */
export async function pingDB() {
  await db.execute(sql`SELECT 1`);
}

/** Closes every pooled connection; the process can then exit cleanly. */
export async function closeDB() {
  await pool.end();
}

/** Turns mysql2 connection errors into one human sentence (no stack trace). */
export function explainDbError(error) {
  // Drizzle wraps driver errors ("Failed query: SELECT 1") and keeps the original
  // mysql2 error, which has the useful `code`, in `cause`.
  const err = error.cause ?? error;
  const where = describeDB();
  switch (err.code) {
    case 'ER_ACCESS_DENIED_ERROR':
      return `MySQL rejected the user/password in DATABASE_URL (${where}). Check backend/.env.`;
    case 'ER_BAD_DB_ERROR':
      return `Database does not exist (${where}). Run the setup SQL from the README.`;
    case 'ER_DBACCESS_DENIED_ERROR':
      return `The MySQL user has no privileges on this database (${where}). Check the GRANT.`;
    case 'ECONNREFUSED':
      return `Nothing is listening at ${where}. Is MySQL running? (systemctl status mysql)`;
    case 'ENOTFOUND':
      return `Unknown MySQL host in DATABASE_URL (${where}).`;
    default:
      return `MySQL error ${err.code ?? ''} at ${where}: ${err.message}`;
  }
}

/** "127.0.0.1:3306/inkwell", for logs (never print the password). */
export function describeDB() {
  const url = new URL(env.DATABASE_URL);
  return `${url.hostname}:${url.port || 3306}${url.pathname}`;
}

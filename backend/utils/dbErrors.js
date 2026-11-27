// utils/dbErrors.js
// The database is the LAST line of validation (UNIQUE, FOREIGN KEY, NOT NULL, ENUM).
// When it rejects a write, mysql2 gives an error with a `code`. This turns the
// expected ones into GraphQL errors with proper codes; anything else is a real bug
// and is rethrown untouched (→ INTERNAL_SERVER_ERROR, masked in step 10).
import { conflict, notFound } from './errors.js';

// Which GraphQL type a referenced table holds, for "Post not found"-style messages.
const TABLE_TO_TYPE = { users: 'User', posts: 'Post', comments: 'Comment' };

// messages.conflict lets a caller say WHAT already exists, e.g. for signup:
//   withDbErrors(() => tx.insert(users)…, { conflict: 'An account with this email already exists' })
export function translateDbError(error, messages = {}) {
  // Drizzle wraps driver errors in DrizzleQueryError ("Failed query: …") and keeps
  // the mysql2 error, which has the code, in `cause`.
  const err = error?.cause ?? error;

  switch (err?.code) {
    // 1062: a UNIQUE index or PRIMARY KEY already has this value.
    case 'ER_DUP_ENTRY':
      return conflict(messages.conflict ?? 'This already exists');

    // 1452: insert/update points a foreign key at a row that doesn't exist,
    // e.g. addComment on post 99999. The message names the referenced table:
    // "... FOREIGN KEY (`post_id`) REFERENCES `posts` (`id`) ..."
    case 'ER_NO_REFERENCED_ROW_2': {
      const table = /REFERENCES `(\w+)`/.exec(err.sqlMessage ?? '')?.[1];
      return notFound(TABLE_TO_TYPE[table] ?? 'Referenced row');
    }

    // 1451: delete/update of a row other rows still point at (ON DELETE RESTRICT),
    // e.g. deleting a user who still has posts.
    case 'ER_ROW_IS_REFERENCED_2':
      return conflict('This is still in use by other records');

    default:
      return error; // unexpected: keep the original
  }
}

/** Runs fn and translates known MySQL errors: await withDbErrors(() => tx.insert(...)) */
export async function withDbErrors(fn, messages) {
  try {
    return await fn();
  } catch (error) {
    throw translateDbError(error, messages);
  }
}

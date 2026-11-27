// utils/cursor.js
// Opaque cursors for Relay-style pagination (GraphQL.md §12.2–§12.3).
//
// A cursor is a BOOKMARK: "the last item you saw had sortValue X and id Y".
// The next page is "everything that sorts after (X, Y)", so the cursor must carry
// the value of the column we sort by AND the id that breaks ties between equal values.
//
//   { field: 'LIKES', direction: 'DESC', sortValue: 4, id: 29 }
//     → JSON → base64url → "eyJmIjoiTElLRVMiLCJkIjoiREVTQyIsInYiOjQsImlkIjoyOX0"
//
// base64url (not plain base64): no + / = characters, so the cursor is safe in a URL.
// It is NOT encryption: anyone can decode it. It only tells clients "don't build
// or parse this yourself", which leaves us free to change the format later.
//
// The cursor also records which sort it belongs to. A LIKES cursor (sortValue 4)
// sent with orderBy CREATED_AT would otherwise compare created_at < 4 and return
// nonsense without any error. With the sort recorded, that's a clear BAD_USER_INPUT.
import { badInput } from './errors.js';

const fail = (message = 'Invalid cursor') => badInput(message, { after: [message] });

/** Dates travel as ISO strings (JSON has no Date type); everything else as-is. */
export function encodeCursor({ field, direction, sortValue, id }) {
  const v = sortValue instanceof Date ? sortValue.toISOString() : sortValue;
  return Buffer.from(JSON.stringify({ f: field, d: direction, v, id })).toString('base64url');
}

/**
 * Decodes and VALIDATES a cursor from the client. It is user input like any other:
 * anything malformed → BAD_USER_INPUT, never a 500 or a broken SQL query.
 * `kind` says what type the sort value must have: 'date' | 'int' | 'string'.
 */
export function decodeCursor(cursor, { field, direction, kind }) {
  let data;
  try {
    data = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
  } catch {
    throw fail();
  }
  if (!data || typeof data !== 'object' || !Number.isSafeInteger(data.id) || data.id < 1) throw fail();
  if (data.f !== field || data.d !== direction) {
    throw fail(`This cursor belongs to orderBy ${data.f} ${data.d}, not ${field} ${direction}; start again without "after"`);
  }

  let sortValue = data.v;
  if (kind === 'date') {
    sortValue = typeof data.v === 'string' ? new Date(data.v) : null;
    if (!sortValue || Number.isNaN(sortValue.getTime())) throw fail();
  } else if (kind === 'int' && !Number.isSafeInteger(sortValue)) {
    throw fail();
  } else if (kind === 'string' && typeof sortValue !== 'string') {
    throw fail();
  }
  return { sortValue, id: data.id };
}

// graphql/dataloaders/helpers.js
// Shared plumbing for every loader (GraphQL.md §9.3–§9.5).
//
// THE TWO RULES of a batch function. Given keys [k1, k2, k3] it must resolve to:
//   1. an array of the SAME LENGTH as keys (one result per key, null/[]/0 if missing),
//   2. in the SAME ORDER as keys (result[i] belongs to keys[i]).
// SQL `WHERE id IN (…)` breaks both: it returns rows in any order and simply skips
// ids that don't exist. oneByKey / manyByKey below re-shape rows to follow the rules.
import DataLoader from 'dataloader';
import { env } from '../../config/env.js';

/**
 * Keys are always numbers here. MySQL returns ids as numbers (row.id === 12), but
 * ids can arrive as strings ("12" from a GraphQL ID arg, a header, a URL). A Map is
 * strict: map.get("12") does NOT find the entry stored under 12. Every lookup would
 * miss and every item would silently get null. So we normalize once, here.
 */
export function toKey(key) {
  const n = Number(key);
  if (!Number.isSafeInteger(n)) throw new TypeError(`DataLoader key must be an integer id, got ${JSON.stringify(key)}`);
  return n;
}

/**
 * new DataLoader with: number keys (cacheKeyFn makes "12" and 12 share one cache
 * entry), and a log line per batch when DB_LOG=true: "[userById] batch of 3 keys".
 */
export function createLoader(name, batchFn) {
  return new DataLoader(
    async (keys) => {
      const ids = keys.map(toKey);
      if (env.DB_LOG) console.log(`\x1b[35m[${name}]\x1b[0m batch of ${ids.length} keys`);
      return batchFn(ids);
    },
    { cacheKeyFn: toKey, name }
  );
}

/** One-to-one: one row (or null) per key, in key order. */
export function oneByKey(keys, rows, keyOf) {
  const byKey = new Map(rows.map((row) => [keyOf(row), row]));
  return keys.map((key) => byKey.get(key) ?? null);
}

/** One-to-many: an array (maybe empty) per key, in key order. Rows keep their SQL order. */
export function manyByKey(keys, rows, keyOf) {
  const byKey = new Map(keys.map((key) => [key, []]));
  for (const row of rows) byKey.get(keyOf(row))?.push(row);
  return keys.map((key) => byKey.get(key));
}

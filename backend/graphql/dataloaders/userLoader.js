// graphql/dataloaders/userLoader.js
// userById: one-to-one. Used by Post.author, Comment.author, Query.user, node(id: "u…").
import { inArray } from 'drizzle-orm';
import { db } from '../../config/db.js';
import { users } from '../../models/schema.js';
import { publicUserColumns } from '../../services/userService.js';
import { createLoader, oneByKey } from './helpers.js';

export const createUserByIdLoader = () =>
  createLoader('userById', async (ids) => {
    // ONE query for all keys collected in this tick. ids are unique: DataLoader's
    // cache already dropped duplicates (30 posts by 3 authors → 3 keys).
    const rows = await db.select(publicUserColumns).from(users).where(inArray(users.id, ids));
    // Rule 1 + 2: same length, same order; a missing user → null.
    return oneByKey(ids, rows, (user) => user.id);
  });

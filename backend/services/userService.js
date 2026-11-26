// services/userService.js
// Read functions for users. Services hold the queries (and, from step 4, the
// business rules). Drizzle IS the data-access layer, so there's no extra "model
// function" wrapper: the tables in models/ plus the query builder are enough.
import { asc, eq } from 'drizzle-orm';
import { db } from '../config/db.js';
import { users } from '../models/schema.js';

// Every column EXCEPT passwordHash. Reused by every read so the hash can never
// leak into a GraphQL response by accident (select() with no argument = all columns).
export const publicUserColumns = {
  id: users.id,
  name: users.name,
  email: users.email,
  role: users.role,
  bio: users.bio,
  avatarUrl: users.avatarUrl,
  createdAt: users.createdAt,
  updatedAt: users.updatedAt,
};

export async function findById(id) {
  const [user] = await db.select(publicUserColumns).from(users).where(eq(users.id, id));
  return user ?? null; // select() always returns an array (Drizzle.md §20, gotcha 11)
}

export async function list() {
  return db.select(publicUserColumns).from(users).orderBy(asc(users.id));
}

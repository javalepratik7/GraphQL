// services/userService.js
// Read functions for users. Services hold the queries (and, from step 4, the
// business rules). Drizzle IS the data-access layer, so there's no extra "model
// function" wrapper: the tables in models/ plus the query builder are enough.
import { z } from 'zod';
import { asc, eq } from 'drizzle-orm';
import { db } from '../config/db.js';
import { users } from '../models/schema.js';
import { validate } from '../utils/validate.js';
import { requireUser } from './permissions.js';

// bio and avatarUrl are nullable columns, so here an explicit null is allowed and
// means "clear it". (Compare UpdatePostSchema, where null is rejected.)
export const UpdateProfileSchema = z
  .object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
    bio: z.string().trim().max(500, 'Bio is at most 500 characters').nullable(),
    avatarUrl: z.url({ protocol: /^https?$/, error: 'Must be an http(s) URL' }).max(500).nullable(),
  })
  .partial()
  .refine((input) => Object.keys(input).length > 0, 'Send at least one field to update');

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

export async function findById(id, tx = db) {
  const [user] = await tx.select(publicUserColumns).from(users).where(eq(users.id, id));
  return user ?? null; // select() always returns an array (Drizzle.md §20, gotcha 11)
}

export async function list() {
  return db.select(publicUserColumns).from(users).orderBy(asc(users.id));
}

/** The logged-in user edits their own profile. Throws BAD_USER_INPUT on invalid input. */
export async function updateProfile(user, input, tx = db) {
  requireUser(user);
  const data = validate(UpdateProfileSchema, input);
  await tx
    .update(users)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(users.id, user.id));
  return findById(user.id, tx);
}

// services/userService.js
// Read functions for users. Services hold the queries (and, from step 4, the
// business rules). Drizzle IS the data-access layer, so there's no extra "model
// function" wrapper: the tables in models/ plus the query builder are enough.
import { z } from 'zod';
import { asc, count, eq } from 'drizzle-orm';
import { db } from '../config/db.js';
import { users } from '../models/schema.js';
import { validate } from '../utils/validate.js';
import { badInput, forbidden, notFound } from '../utils/errors.js';
import { requireAuth, requireRole, sameId } from '../utils/authz.js';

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
// authService.login is the ONE query that reads password_hash. email IS selected,
// but the User.email resolver hides it from anyone but its owner and admins.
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

/**
 * OFFSET pagination (step 9), for the admin users table: "page 3 of 7".
 *   SELECT … ORDER BY id LIMIT 20 OFFSET 40   +   SELECT count(*) FROM users
 * Simple and allows jumping to any page, but MySQL still reads and throws away the
 * 40 skipped rows, and an insert/delete while browsing shifts every later page
 * (scripts/offsetDemo.js shows the duplicate). Fine for a small admin table.
 * ORDER BY id (unique) so the order is fully defined: without it, MySQL may return
 * rows in a different order per query and pages could overlap even without inserts.
 */
export async function listPage(admin, { page = 1, pageSize = 20 } = {}) {
  requireRole({ user: admin }, 'ADMIN');
  if (!Number.isInteger(page) || page < 1) throw badInput('page must be 1 or more', { page: ['page must be 1 or more'] });
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
    throw badInput('pageSize must be 1–100', { pageSize: ['pageSize must be 1–100'] });
  }
  const [items, [{ total }]] = await Promise.all([
    db
      .select(publicUserColumns)
      .from(users)
      .orderBy(asc(users.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db.select({ total: count() }).from(users),
  ]);
  return { items, total, page, pageSize };
}

/** The logged-in user edits their own profile. Throws BAD_USER_INPUT on invalid input. */
export async function updateProfile(user, input, tx = db) {
  requireAuth({ user });
  const data = validate(UpdateProfileSchema, input);
  await tx
    .update(users)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(users.id, user.id));
  return findById(user.id, tx);
}

export const SetRoleSchema = z.enum(['READER', 'AUTHOR', 'ADMIN']);

/**
 * ADMIN only (also @auth(requires: ADMIN) on the mutation). An admin can't change
 * their OWN role: the last admin could otherwise lock everyone out.
 * The new role takes effect on the user's NEXT request, without a new token:
 * middleware/auth.js reloads the user row (and its role) on every request.
 */
export async function setRole(admin, userId, role, tx = db) {
  requireRole({ user: admin }, 'ADMIN');
  const newRole = validate(SetRoleSchema, role);
  if (sameId(admin.id, userId)) throw forbidden('You cannot change your own role');

  const [result] = await tx
    .update(users)
    .set({ role: newRole, updatedAt: new Date() })
    .where(eq(users.id, userId));
  if (result.affectedRows === 0) throw notFound('User');
  return findById(userId, tx);
}

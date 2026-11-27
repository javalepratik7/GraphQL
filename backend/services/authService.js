// services/authService.js
// Signup and login are just mutations (GraphQL.md §10.2). Both return
// { token, user }: the client stores the token and sends it back on every request as
//   Authorization: Bearer <token>
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { eq } from 'drizzle-orm';
import { db } from '../config/db.js';
import { env } from '../config/env.js';
import { users } from '../models/schema.js';
import { validate } from '../utils/validate.js';
import { unauthenticated } from '../utils/errors.js';
import { withDbErrors } from '../utils/dbErrors.js';
import { findById } from './userService.js';

const BCRYPT_COST = 10; // 2^10 rounds ≈ 50–100 ms per hash: slow for attackers, fine for one login
export const JWT_ISSUER = 'inkwell-api';
export const JWT_ALGORITHM = 'HS256';

export const SignupSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  // Lower-cased so "Asha@Inkwell.dev" and "asha@inkwell.dev" are one account.
  email: z.string().trim().toLowerCase().pipe(z.email('Not a valid email address')).pipe(z.string().max(255)),
  // bcrypt only uses the first 72 BYTES of a password; anything after is ignored.
  // Cap it so "a very long passphrase…" can't silently lose its tail.
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .refine((p) => Buffer.byteLength(p, 'utf8') <= 72, 'Password is at most 72 bytes'),
});

/**
 * The token's payload:
 *   sub   "subject": WHO this token is about. The JWT standard says it's a STRING,
 *         so the numeric DB id 5 becomes "5" (we convert back with Number on verify).
 *   role  informational only: on every request middleware/auth.js reloads the user
 *         from MySQL, so a role change (setUserRole) applies at once, and the DB, not
 *         the 7-day-old token, is the source of truth.
 * Plus iat (issued at), exp (expires), iss (issuer), added by jsonwebtoken.
 * The payload is SIGNED, not ENCRYPTED: anyone can base64-decode and read it.
 * Never put secrets (password hash, email…) in it.
 */
export function signToken(user) {
  return jwt.sign({ sub: String(user.id), role: user.role }, env.JWT_SECRET, {
    algorithm: JWT_ALGORITHM,
    expiresIn: env.JWT_EXPIRES_IN,
    issuer: JWT_ISSUER,
  });
}

/**
 * New accounts are AUTHORs: Inkwell is a place to WRITE. Reading needs no account
 * at all, so someone who signs up almost always wants to post. Giving them AUTHOR
 * avoids a "request author access" step; an admin can still demote spammers to
 * READER with setUserRole. (It's also the users.role column's default.)
 */
export async function signup(input, tx = db) {
  const data = validate(SignupSchema, input);
  const passwordHash = await bcrypt.hash(data.password, BCRYPT_COST);

  // No "is this email taken?" SELECT first: the UNIQUE index on users.email decides,
  // atomically (two simultaneous signups can't both pass a SELECT check).
  // ER_DUP_ENTRY → CONFLICT via utils/dbErrors.js.
  const [{ id }] = await withDbErrors(
    () =>
      tx
        .insert(users)
        .values({ name: data.name, email: data.email, passwordHash, role: 'AUTHOR' })
        .$returningId(),
    { conflict: 'An account with this email already exists' }
  );

  const user = await findById(id, tx);
  return { token: signToken(user), user };
}

// A real bcrypt hash of a random string, used when the email doesn't exist (below).
const DUMMY_HASH = bcrypt.hashSync(`no-such-user-${Math.random()}`, BCRYPT_COST);

/**
 * The ONE query in the app that selects password_hash.
 *
 * Unknown email and wrong password get the SAME error, message and code. Different
 * answers ("no such email" vs "wrong password") would let anyone test which emails
 * have accounts (account enumeration), then target those. For the same reason we
 * run bcrypt.compare even when the email is unknown: otherwise "unknown email"
 * answers in 2 ms and "wrong password" in ~70 ms, and the timing gives it away.
 */
export async function login(email, password) {
  const normalized = String(email).trim().toLowerCase();
  const [row] = await db
    .select({ id: users.id, passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.email, normalized));

  const ok = await bcrypt.compare(String(password), row?.passwordHash ?? DUMMY_HASH);
  if (!row || !ok) throw unauthenticated('Invalid email or password');

  const user = await findById(row.id); // public columns only, no hash
  return { token: signToken(user), user };
}

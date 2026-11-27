// middleware/auth.js
// AUTHENTICATION: turn "Authorization: Bearer <token>" into a user row, once per
// request, while building the GraphQL context (GraphQL.md §10.1).
//
// A missing, malformed, expired or forged token gives user = null. It does NOT
// throw. Most of Inkwell is public: logged-out visitors read posts, comments and
// profiles. If an expired token in someone's browser made every request fail, the
// public pages would break too. With user = null the request simply continues as a
// logged-out one, and only fields that NEED a user (@auth, services) refuse it, with
// a clear UNAUTHENTICATED error that tells the client to log in again.
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { findById } from '../services/userService.js';
import { JWT_ALGORITHM, JWT_ISSUER } from '../services/authService.js';

const debug = (reason) => {
  if (env.AUTH_DEBUG) console.log(`\x1b[90m[auth] token rejected: ${reason} → continuing as logged out\x1b[0m`);
};

/** A verified token → the CURRENT user row (public columns), or null. */
export async function getUserFromToken(token) {
  let payload;
  try {
    // verify() checks the signature, exp, iss and the algorithm. Pinning
    // algorithms prevents "alg confusion" tricks (e.g. a token claiming alg: none).
    payload = jwt.verify(token, env.JWT_SECRET, { algorithms: [JWT_ALGORITHM], issuer: JWT_ISSUER });
  } catch (err) {
    debug(err.message); // "jwt expired", "invalid signature", "jwt malformed", …
    return null;
  }

  // sub is a string ("5") per the JWT spec; our ids are numbers.
  const id = Number(payload.sub);
  if (!Number.isSafeInteger(id) || id < 1) {
    debug(`bad sub claim ${JSON.stringify(payload.sub)}`);
    return null;
  }

  // Reload the user on EVERY request instead of trusting the token's role claim:
  // a deleted user or a changed role takes effect immediately. (One indexed
  // primary-key lookup; it shows up as +1 in the per-request SQL count.)
  const user = await findById(id);
  if (!user) debug(`user ${id} no longer exists`);
  return user;
}

/** Reads the Authorization header. No header → null, silently (a normal visitor). */
export async function getUserFromRequest(req) {
  const header = req.get('authorization');
  if (!header) return null;

  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  if (!match) {
    debug('Authorization header is not "Bearer <token>"');
    return null;
  }
  return getUserFromToken(match[1]);
}

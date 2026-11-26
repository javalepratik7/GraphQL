// middleware/devUser.js
// ⚠️ TEMP until step 6 (JWT auth). DO NOT SHIP THIS.
//
// Mutations need to know WHO is acting. Until we have real login, the client says who
// it is with a header:   x-dev-user-id: u2
// Anyone can send any id, so this is only for local learning. Step 6 replaces it
// with a verified JWT; the services keep receiving `user` exactly the same way.
//
// Sets req.user to the user row (without passwordHash), or null if no header was sent.
// A malformed or unknown id is rejected right away with 401, so a typo in the header
// doesn't silently turn into "not logged in".
import { parseGid, ID_PREFIX } from '../utils/ids.js';
import { findById } from '../services/userService.js';

const HEADER = 'x-dev-user-id';

export async function devUser(req, res, next) {
  const raw = req.get(HEADER);
  req.user = null;
  if (!raw) return next();

  try {
    const { prefix, dbId } = parseGid(raw.trim());
    req.user = prefix === ID_PREFIX.User ? await findById(dbId) : null;
  } catch {
    req.user = null;
  }

  if (!req.user) {
    // Same shape as a GraphQL error response, so clients handle it uniformly.
    return res.status(401).json({
      errors: [
        {
          message: `${HEADER}: "${raw}" is not an existing user id (try u1…u4)`,
          extensions: { code: 'UNAUTHENTICATED' },
        },
      ],
    });
  }
  next();
}

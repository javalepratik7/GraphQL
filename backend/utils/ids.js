// utils/ids.js
// Public GraphQL ids vs database ids.
//
// MySQL AUTO_INCREMENT counts per table, so user 5, post 5 and comment 5 all exist.
// A bare "5" can't say WHICH object it is, but Query.node(id) must find any object
// by id alone. So the PUBLIC id carries a type prefix:  User 5 → "u5", Post 12 → "p12".
// Resolvers add the prefix on the way out and strip it on the way in.
//
// This is the idea behind Relay "global object ids" (usually base64("Post:12")).
// Clients must treat ids as opaque strings: never parse them or do maths on them,
// so the server is free to change the format later.
import { badInput } from './errors.js';

export const ID_PREFIX = Object.freeze({ User: 'u', Post: 'p', Comment: 'c' });

const GID_PATTERN = /^([a-z])([1-9]\d{0,9})$/; // prefix + positive int, no leading 0

/** toGid('p', 12) → "p12" */
export function toGid(prefix, dbId) {
  return `${prefix}${dbId}`;
}

/** "p12" → { prefix: 'p', dbId: 12 }; throws BAD_USER_INPUT if malformed. */
export function parseGid(gid, field = 'id') {
  const match = GID_PATTERN.exec(gid);
  const dbId = match ? Number(match[2]) : NaN;
  if (!match || dbId > 4294967295 /* INT UNSIGNED max */) {
    const message = `Invalid id "${gid}"`;
    throw badInput(message, { [field]: [message] });
  }
  return { prefix: match[1], dbId };
}

/**
 * fromGid("p12", 'p') → 12; throws BAD_USER_INPUT on a wrong prefix ("u12") or junk ("x9").
 * `field` names the argument in fieldErrors, e.g. fromGid(input.postId, 'p', 'postId').
 */
export function fromGid(gid, expectedPrefix, field = 'id') {
  const { prefix, dbId } = parseGid(gid, field);
  if (prefix !== expectedPrefix) {
    const message = `Invalid id "${gid}": expected an id starting with "${expectedPrefix}"`;
    throw badInput(message, { [field]: [message] });
  }
  return dbId;
}

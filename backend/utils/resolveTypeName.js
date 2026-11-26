// utils/resolveTypeName.js
// For an abstract type (an interface like Node or a union like SearchResult) the schema
// only says "this is ONE of several types". At runtime GraphQL asks __resolveType:
// "which concrete type is this object?", so it knows which fields and fragments apply.
//
// Our in-memory objects are plain JS objects with no type tag, so we look at their
// shape: only users have `email`, only posts have `title`, only comments have `postId`.
// (In step 3, Mongoose models will tell us directly.)
export function resolveTypeName(obj) {
  if ('email' in obj) return 'User';
  if ('title' in obj) return 'Post';
  if ('postId' in obj) return 'Comment';
  return null; // GraphQL turns this into a clear "could not resolve type" error
}

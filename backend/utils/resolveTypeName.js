// utils/resolveTypeName.js
// For an abstract type (an interface like Node or a union like SearchResult) the schema
// only says "this is ONE of several types". At runtime GraphQL asks __resolveType:
// "which concrete type is this object?", so it knows which fields and fragments apply.
//
// Our database rows are plain objects with no type tag, so we look at their shape:
// only user rows have `email`, only post rows have `title`, and only comment rows
// have `postId` (posts don't; likes never reach GraphQL as objects).
export function resolveTypeName(row) {
  if ('email' in row) return 'User';
  if ('title' in row) return 'Post';
  if ('postId' in row) return 'Comment';
  return null; // GraphQL turns this into a clear "could not resolve type" error
}

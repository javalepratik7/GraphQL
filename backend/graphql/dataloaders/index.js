// graphql/dataloaders/index.js
// createLoaders(user) builds a FRESH set of loaders. server.js calls it once per
// request (in `context`), never at module level:
//  - the cache lives only as long as one request, so the next request sees new data;
//  - likedByViewer answers for THIS request's user only;
//  - postById hides drafts this user may not see (visiblePosts);
//  (User.posts is a paginated connection since step 9: one query per user, no loader.)
//  - concurrent requests never share cached rows.
import { createUserByIdLoader } from './userLoader.js';
import { createPostByIdLoader } from './postLoader.js';
import { createCommentsByPostLoader } from './commentsByPostLoader.js';
import { createTagsByPostLoader } from './tagsByPostLoader.js';
import { createCommentCountByPostLoader } from './countLoaders.js';
import { createLikedByViewerLoader } from './likedByViewerLoader.js';

export function createLoaders(user) {
  return {
    // one-to-one
    userById: createUserByIdLoader(),
    postById: createPostByIdLoader(user),
    // one-to-many
    commentsByPost: createCommentsByPostLoader(),
    tagsByPost: createTagsByPostLoader(),
    // counts
    commentCountByPost: createCommentCountByPostLoader(),
    // depends on the viewer
    likedByViewer: createLikedByViewerLoader(user),
  };
}

/** Put rows we already have into a loader's cache, so later .load(id) needs no SQL. */
export function primeAll(loader, rows) {
  for (const row of rows) loader.prime(row.id, row);
  return rows;
}

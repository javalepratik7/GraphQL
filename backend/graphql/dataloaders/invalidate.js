// graphql/dataloaders/invalidate.js
// After a mutation changes data, the loaders of THIS request may already hold the old
// value (another field, or an earlier mutation in the same document, loaded it).
// DataLoader never re-checks the database for a key it has cached, so we must:
//   loader.clear(key)          forget it → the next .load(key) runs SQL again
//   loader.prime(key, value)   store the value we already have → no SQL at all
// prime() does nothing if the key is cached, hence clear(key).prime(key, value).
//
// Measured without this (step 5 notes): `a: toggleLike(p1) b: toggleLike(p1)` gave b
// a's likeCount and likedByMe, though MySQL had already changed.
//
// Loaders are per request, so this only matters within one request. The next request
// starts with empty caches anyway.

const refresh = (loader, key, value) => loader.clear(key).prime(key, value);

/** createPost: cache the new row; the author's post list changed. */
export function afterPostCreated(loaders, post) {
  refresh(loaders.postById, post.id, post);
  loaders.postsByAuthor.clear(post.authorId);
}

/** updatePost / publishPost: new row (title, status, updatedAt); tags may have changed. */
export function afterPostUpdated(loaders, post) {
  refresh(loaders.postById, post.id, post);
  loaders.tagsByPost.clear(post.id);
  loaders.postsByAuthor.clear(post.authorId); // the list holds the old row too
}

/** deletePost: everything about the post is gone (ON DELETE CASCADE). */
export function afterPostDeleted(loaders, postId) {
  for (const name of ['postById', 'tagsByPost', 'commentsByPost', 'likeCountByPost', 'commentCountByPost', 'likedByViewer']) {
    loaders[name].clear(postId);
  }
  loaders.postsByAuthor.clearAll(); // we no longer know the author id cheaply
}

/** toggleLike: the count and "did I like it" changed for this post. */
export function afterLikeToggled(loaders, postId) {
  loaders.likeCountByPost.clear(postId);
  loaders.likedByViewer.clear(postId);
}

/** addComment / deleteComment: the post's comment list and count changed. */
export function afterCommentsChanged(loaders, postId) {
  loaders.commentsByPost.clear(postId);
  loaders.commentCountByPost.clear(postId);
}

/** updateProfile: new user row. */
export function afterUserUpdated(loaders, user) {
  refresh(loaders.userById, user.id, user);
}

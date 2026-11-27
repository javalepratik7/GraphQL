// src/hooks/usePostMutations.js
// Every post mutation, each keeping the cache correct with a DIFFERENT technique
// (GraphQL.md §14.4–14.5), so pages stay simple:
//   const { createPost, updatePost, publishPost, deletePost } = usePostMutations();
//   const toggleLike = useToggleLike();   (separate: every PostCard has a like button)
import { useCallback } from 'react';
import { useMutation } from '@apollo/client/react';
import { CREATE_POST, DELETE_POST, PUBLISH_POST, TOGGLE_LIKE, UPDATE_POST } from '../graphql/mutations.js';
import { GET_FEED } from '../graphql/queries.js';
import { useAuth } from './useAuth.js';

export function usePostMutations() {
  const { user } = useAuth();

  // ── TECHNIQUE 1: automatic normalized update ────────────────────────────────
  // The response is { __typename: "Post", id: "p29", title, body, excerpt, tags… }.
  // Apollo merges it into the cached Post:p29, and EVERY query showing that post
  // (feed card, post page, profile) re-renders. No update function, no refetch.
  const [updateMutation] = useMutation(UPDATE_POST);

  // ── TECHNIQUE 1 again, and its limit ─────────────────────────────────────────
  // Post:pX.status becomes PUBLISHED automatically, but the FEED LIST
  // (ROOT_QUERY.posts({"status":"PUBLISHED",…})) is a list of refs Apollo doesn't
  // know it should add to: "published posts" is a server-side filter. So the post is
  // missing from the cached feed. Fix: evict that list field, and the feed refetches
  // the next time it is shown (cache-first finds nothing). No request right now.
  const [publishMutation] = useMutation(PUBLISH_POST, {
    update(cache) {
      cache.evict({ id: 'ROOT_QUERY', fieldName: 'posts' }); // every posts(...) variant
      cache.gc();
    },
  });

  // ── TECHNIQUE 2: refetchQueries ─────────────────────────────────────────────
  // Creating adds an object to lists the cache can't guess. Simplest fix: ask the
  // server for the feed again. Costs ONE extra request (the whole feed), always correct.
  //   refetchQueries: ['GetFeed']  refetches only ACTIVE (mounted) GetFeed queries.
  //                                On /posts/new the feed isn't mounted → NO request,
  //                                and the feed kept showing the old list (measured,
  //                                notes/step08.md).
  //   [{ query, variables }]       FETCHES that query even if nothing shows it: the
  //                                cached main feed is fresh when you go back to it.
  //                                (Tag feeds, e.g. ?tag=react, aren't refetched; they
  //                                are cache-first and may lack the post until reload.)
  // The new post's author profile list (User:uX.posts) is evicted instead of
  // refetched: it reloads only if someone opens that profile.
  const [createMutation] = useMutation(CREATE_POST, {
    refetchQueries: [{ query: GET_FEED, variables: { tag: null } }],
    awaitRefetchQueries: true, // the mutation promise resolves after the refetch: no flash of the old feed
    update(cache, { data }) {
      const post = data?.createPost;
      if (post) cache.evict({ id: cache.identify(post.author), fieldName: 'posts' });
    },
  });

  // ── TECHNIQUE 4: evict + gc ─────────────────────────────────────────────────
  // Deleting must remove the post from EVERY list (feed, tag feeds, profile, search).
  // cache.evict removes Post:pX itself; list fields that pointed at it now hold a
  // dangling {__ref: "Post:pX"}, which Apollo filters out when reading lists. gc()
  // then deletes objects nothing points to any more (its comments, if cached).
  const [deleteMutation] = useMutation(DELETE_POST, {
    update(cache, { data }) {
      const id = data?.deletePost?.id;
      if (!id) return;
      cache.evict({ id: cache.identify({ __typename: 'Post', id }) });
      cache.gc();
    },
  });

  const createPost = useCallback(
    async (input) => (await createMutation({ variables: { input } })).data.createPost,
    [createMutation]
  );
  const updatePost = useCallback(
    async (id, input) => (await updateMutation({ variables: { id, input } })).data.updatePost,
    [updateMutation]
  );
  const publishPost = useCallback(
    async (id) => (await publishMutation({ variables: { id } })).data.publishPost,
    [publishMutation]
  );
  const deletePost = useCallback(
    async (id) => (await deleteMutation({ variables: { id } })).data.deletePost,
    [deleteMutation]
  );

  return { user, createPost, updatePost, publishPost, deletePost };
}

// ── TECHNIQUE 5: optimistic response ──────────────────────────────────────────
// We KNOW what the server will answer (likedByMe flips, count ±1), so that answer is
// written into an OPTIMISTIC cache layer immediately: 0 ms feedback. When the real
// response arrives it replaces the layer; on error the layer is discarded and the UI
// rolls back by itself. No update function: the response has the post's id, so the
// optimistic AND the real result both update Post:pX automatically.
export function useToggleLike() {
  const [likeMutation] = useMutation(TOGGLE_LIKE);
  return useCallback(
    (post) =>
      likeMutation({
        variables: { postId: post.id },
        optimisticResponse: {
          toggleLike: {
            __typename: 'Post',
            id: post.id,
            likedByMe: !post.likedByMe,
            likeCount: post.likeCount + (post.likedByMe ? -1 : 1),
          },
        },
      }),
    [likeMutation]
  );
}

// src/hooks/usePostMutations.js
// Every post mutation, each keeping the cache correct with a DIFFERENT technique
// (GraphQL.md §14.4–14.5), so pages stay simple:
//   const { createPost, updatePost, publishPost, deletePost } = usePostMutations();
//   const toggleLike = useToggleLike();   (separate: every PostCard has a like button)
import { useCallback } from 'react';
import { gql } from '@apollo/client';
import { useMutation } from '@apollo/client/react';
import { CREATE_POST, DELETE_POST, PUBLISH_POST, TOGGLE_LIKE, UPDATE_POST } from '../graphql/mutations.js';
import { useAuth } from './useAuth.js';

// ── Step 9: the lists are now CONNECTIONS ───────────────────────────────────────────
// Cached as ROOT_QUERY.posts:{"filter":{…},"orderBy":{…}} = { edges: [{ cursor,
// node: {__ref:"Post:p29"} }], pageInfo, totalCount }, one entry per filter + sort
// (keyArgs), plus User:uX.posts for profiles. A new post must go into exactly the
// lists it belongs to, at the right place.

/** The arguments a cached posts(...) entry was stored under, from its store key. */
function argsOf(storeFieldName) {
  const json = storeFieldName.slice(storeFieldName.indexOf(':') + 1);
  try {
    return json.startsWith('{') ? JSON.parse(json) : {};
  } catch {
    return {};
  }
}

/**
 * Where does a NEW post go in a cached list with these arguments?
 *   'skip'     it can't match the filter (a draft in a PUBLISHED feed, another tag…)
 *   'prepend'  newest-first: it is the newest post, so it goes on top
 *   'append'   oldest-first: it is the newest, so it is LAST (only if the end is loaded)
 *   'refetch'  only the server can tell (full-text match, position among likes/titles)
 */
function placeNewPost({ filter = {}, orderBy = {} }, post) {
  if (filter.status && filter.status !== post.status) return 'skip';
  if (filter.tag && !post.tags.includes(filter.tag.toLowerCase())) return 'skip';
  if (filter.authorId && filter.authorId !== post.author.id) return 'skip';
  if (filter.search) return 'refetch';
  const field = orderBy.field ?? 'CREATED_AT';
  const direction = orderBy.direction ?? 'DESC';
  if (field === 'CREATED_AT') return direction === 'DESC' ? 'prepend' : 'append';
  return 'refetch';
}

/** A connection with the new post's edge added, or `existing` if nothing changes. */
function withNewEdge(existing, place, ref, readField) {
  if (!existing?.edges || existing.edges.some((edge) => readField('id', edge.node) === readField('id', ref))) {
    return existing;
  }
  // The client can't compute the server's cursor (opaque!). An empty cursor is fine:
  // this edge is never the end of a page we continue from (pageInfo.endCursor is
  // stored separately), and relayStylePagination's read skips empty cursors.
  const edge = { __typename: 'PostEdge', cursor: '', node: ref };
  const totalCount = (existing.totalCount ?? 0) + 1;
  if (place === 'prepend') return { ...existing, edges: [edge, ...existing.edges], totalCount };
  // Oldest first: the new post is the LAST one. If more pages are still to come, it
  // will arrive with the last page anyway; only the count changes now.
  if (existing.pageInfo?.hasNextPage) return { ...existing, totalCount };
  return { ...existing, edges: [...existing.edges, edge], totalCount };
}

const POST_AUTHOR = gql`
  fragment PostAuthor on Post {
    author {
      id
    }
  }
`;

export function usePostMutations() {
  const { user } = useAuth();

  // ── TECHNIQUE 1: automatic normalized update ────────────────────────────────
  // The response is { __typename: "Post", id: "p29", title, body, excerpt, tags… }.
  // Apollo merges it into the cached Post:p29, and EVERY query showing that post
  // (feed card, post page, profile) re-renders. No update function, no refetch.
  const [updateMutation] = useMutation(UPDATE_POST);

  // ── TECHNIQUE 1 again, and its limit ─────────────────────────────────────────
  // Post:pX.status becomes PUBLISHED automatically, but the FEED LIST
  // (ROOT_QUERY.posts:{"filter":{"status":"PUBLISHED"},…}) is a list Apollo doesn't
  // know it should add to: "published posts" is a server-side filter. So the post is
  // missing from the cached feed. Fix: evict that list field, and the feed refetches
  // the next time it is shown (cache-first finds nothing). No request right now.
  const [publishMutation] = useMutation(PUBLISH_POST, {
    update(cache) {
      cache.evict({ id: 'ROOT_QUERY', fieldName: 'posts' }); // every posts(...) variant
      cache.gc();
    },
  });

  // ── TECHNIQUE 3 (step 9): cache.modify on every cached connection ────────────
  // Step 8 used refetchQueries: [{ query: GET_FEED, variables: { tag: null } }]. With
  // connections that gets expensive and incomplete: there's one cached list per
  // filter + sort, refetching one only refreshes its FIRST page (the 30 posts you
  // scrolled through are replaced by 10), and every other cached list stays stale.
  //
  // Instead we walk EVERY cached posts(...) entry. cache.modify calls the `posts`
  // modifier once per stored variant, with its storeFieldName (which encodes the
  // filter and orderBy). For each: skip it, put the post on top / at the end, or
  // return DELETE to drop that entry (it refetches when shown) when only the server
  // knows where the post belongs (search match, rank among likes or titles).
  // Cost: 0 extra requests now, 1 later per DELETEd list, only if you open it.
  //
  // When would refetchQueries still be the pragmatic choice? When the lists' rules are
  // complex or change often: this code duplicates the server's filter + sort logic,
  // and if the two ever disagree the UI shows a post where the server wouldn't. With
  // many filtered lists, "evict them all and refetch what's on screen" trades a few
  // requests for zero duplicated rules.
  const [createMutation] = useMutation(CREATE_POST, {
    update(cache, { data }) {
      const post = data?.createPost;
      if (!post) return;
      const ref = cache.identify(post);
      cache.modify({
        id: 'ROOT_QUERY',
        fields: {
          posts(existing, { storeFieldName, readField, toReference, DELETE }) {
            const place = placeNewPost(argsOf(storeFieldName), post);
            if (place === 'skip') return existing;
            if (place === 'refetch') return DELETE;
            return withNewEdge(existing, place, toReference(ref), readField);
          },
        },
      });
      // The author's profile list: newest first, drafts included (only the author and
      // admins see that list with drafts, and the author is who just created it).
      cache.modify({
        id: cache.identify(post.author),
        fields: {
          posts: (existing, { readField, toReference }) => withNewEdge(existing, 'prepend', toReference(ref), readField),
        },
      });
    },
  });

  // ── TECHNIQUE 4: evict + gc ─────────────────────────────────────────────────
  // Deleting must remove the post from EVERY list (feed, tag feeds, profile, search).
  // cache.evict removes Post:pX itself; list fields that pointed at it now hold a
  // dangling {__ref: "Post:pX"}, which Apollo filters out when reading lists. gc()
  // then deletes objects nothing points to any more (its comments, if cached).
  // Step 9: relayStylePagination's read skips edges whose node was evicted (canRead),
  // so evict + gc still removes the post from every connection. Only totalCount is a
  // plain number ("10 of 26") that can't know: fix it in the lists that held the post.
  const [deleteMutation] = useMutation(DELETE_POST, {
    update(cache, { data }) {
      const id = data?.deletePost?.id;
      if (!id) return;
      const postId = cache.identify({ __typename: 'Post', id });
      // Read the author BEFORE evicting the post (null if the post wasn't cached).
      const author = cache.readFragment({ id: postId, fragment: POST_AUTHOR })?.author;
      const authorId = author && cache.identify(author);
      const dropEdge = (existing, { readField }) => {
        if (!existing?.edges?.some((edge) => readField('id', edge.node) === id)) return existing;
        return {
          ...existing,
          edges: existing.edges.filter((edge) => readField('id', edge.node) !== id),
          totalCount: Math.max(0, (existing.totalCount ?? 1) - 1),
        };
      };
      cache.modify({ id: 'ROOT_QUERY', fields: { posts: dropEdge } });
      if (authorId) cache.modify({ id: authorId, fields: { posts: dropEdge } });
      cache.evict({ id: postId });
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

// src/hooks/useCommentMutations.js
//   const { addComment, deleteComment } = useCommentMutations(postId);
import { useCallback } from 'react';
import { useMutation } from '@apollo/client/react';
import { ADD_COMMENT, DELETE_COMMENT } from '../graphql/mutations.js';
import { COMMENT_FIELDS } from '../graphql/fragments.js';
import { useAuth } from './useAuth.js';

export function useCommentMutations(postId) {
  const { user } = useAuth();
  const postCacheId = `Post:${postId}`; // same as cache.identify({ __typename: 'Post', id: postId })

  // ── TECHNIQUE 3: update + cache.modify (+ writeFragment, dedupe by id) ──────
  // The response is just the new Comment. Apollo stores Comment:cX, but doesn't know
  // it belongs in Post:pX.comments, or that commentCount grew. We say so ourselves:
  // precise, and no extra request.
  // ── + TECHNIQUE 5: optimisticResponse ──────────────────────────────────────
  // With an optimistic response, update() runs TWICE:
  //   1. at once, with the fake comment (id "temp-…") → written to the OPTIMISTIC layer
  //   2. when the server answers, with the real comment → the optimistic layer is
  //      thrown away FIRST, then update() runs on the real cache.
  // So commentCount + 1 is applied twice but only one survives, and the temp comment
  // vanishes as the real one appears. The dedupe check stops a double entry if the
  // comment is already in the list (a refetch or, in a later step, a subscription got there first).
  const [addMutation] = useMutation(ADD_COMMENT, {
    update(cache, { data }) {
      const comment = data?.addComment;
      if (!comment) return;
      cache.modify({
        id: postCacheId,
        fields: {
          // Only called if Post.comments is cached (i.e. the post page loaded it).
          comments(existingRefs = [], { readField }) {
            if (existingRefs.some((ref) => readField('id', ref) === comment.id)) return existingRefs;
            // writeFragment stores the Comment object and returns its reference.
            const newRef = cache.writeFragment({ data: comment, fragment: COMMENT_FIELDS, fragmentName: 'CommentFields' });
            return [...existingRefs, newRef];
          },
          commentCount: (count = 0) => count + 1,
        },
      });
    },
  });

  const addComment = useCallback(
    (body) =>
      addMutation({
        variables: { input: { postId, body } },
        optimisticResponse: {
          addComment: {
            __typename: 'Comment',
            id: `temp-${Date.now()}`, // replaced by the real id ("c81") when the server answers
            body: body.trim(),
            createdAt: new Date().toISOString(),
            author: {
              __typename: 'User',
              id: user.id,
              name: user.name,
              avatarUrl: user.avatarUrl,
              role: user.role,
            },
          },
        },
      }),
    [addMutation, postId, user]
  );

  // ── TECHNIQUE 4: evict + gc, then fix the count by hand ────────────────────
  // evict removes Comment:cX everywhere (the post's list now holds a dangling ref,
  // filtered out on read). The count is a plain number on Post:pX: no ref to
  // dangle, so it must be corrected explicitly.
  const [deleteMutation] = useMutation(DELETE_COMMENT, {
    update(cache, { data }) {
      const id = data?.deleteComment?.id;
      if (!id) return;
      cache.evict({ id: cache.identify({ __typename: 'Comment', id }) });
      cache.modify({ id: postCacheId, fields: { commentCount: (count = 1) => Math.max(0, count - 1) } });
      cache.gc();
    },
  });

  const deleteComment = useCallback((id) => deleteMutation({ variables: { id } }), [deleteMutation]);

  return { addComment, deleteComment };
}

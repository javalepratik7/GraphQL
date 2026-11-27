// src/graphql/mutations.js
// Authentication (step 7) and writing data from the UI (step 8).
import { gql } from '@apollo/client';
import { USER_SUMMARY, POST_CARD, COMMENT_FIELDS } from './fragments.js';

export const LOGIN = gql`
  mutation Login($email: String!, $password: String!) {
    login(email: $email, password: $password) {
      token
      user {
        ...UserSummary
        email
      }
    }
  }
  ${USER_SUMMARY}
`;

export const SIGNUP = gql`
  mutation Signup($input: SignupInput!) {
    signup(input: $input) {
      token
      user {
        ...UserSummary
        email
      }
    }
  }
  ${USER_SUMMARY}
`;

// ---- Step 8: writing from the UI ---------------------------------------------------
// Each mutation selects back exactly what the CACHE needs to stay correct:
//   - `id` (+ __typename, added automatically) so Apollo can find the cached object;
//   - every field the mutation CHANGED, so screens showing it update by themselves;
//   - for creates, the full fragment the new object is rendered with.
// Which extra cache work each one needs is in src/hooks/usePostMutations.js.

/**
 * Create: everything GetPost selects (PostCard + body + updatedAt + comments, an empty
 * list), so the new post's page renders straight from the cache after the redirect,
 * with no GetPost request.
 */
export const CREATE_POST = gql`
  mutation CreatePost($input: CreatePostInput!) {
    createPost(input: $input) {
      ...PostCard
      body
      updatedAt
      comments {
        ...CommentFields
      }
    }
  }
  ${POST_CARD}
  ${COMMENT_FIELDS}
`;

/** Edit: id + every field an edit can change (excerpt is derived from body). */
export const UPDATE_POST = gql`
  mutation UpdatePost($id: ID!, $input: UpdatePostInput!) {
    updatePost(id: $id, input: $input) {
      id
      title
      body
      excerpt
      tags
      status
      updatedAt
    }
  }
`;

export const PUBLISH_POST = gql`
  mutation PublishPost($id: ID!) {
    publishPost(id: $id) {
      id
      status
      updatedAt
    }
  }
`;

/** Delete: the id of what's gone; the object itself no longer exists to select. */
export const DELETE_POST = gql`
  mutation DeletePost($id: ID!) {
    deletePost(id: $id) {
      id
      success
    }
  }
`;

/**
 * Deliberately NOT selecting post { commentCount comments }: that would fix the
 * cache automatically. Step 8 practises updating the post's list + count BY HAND
 * with cache.modify (useCommentMutations.js), which costs no extra fields or requests.
 */
export const ADD_COMMENT = gql`
  mutation AddComment($input: AddCommentInput!) {
    addComment(input: $input) {
      ...CommentFields
    }
  }
  ${COMMENT_FIELDS}
`;

export const DELETE_COMMENT = gql`
  mutation DeleteComment($id: ID!) {
    deleteComment(id: $id) {
      id
      success
    }
  }
`;

/** The two fields a like changes. Also the shape of the optimistic response. */
export const TOGGLE_LIKE = gql`
  mutation ToggleLike($postId: ID!) {
    toggleLike(postId: $postId) {
      id
      likeCount
      likedByMe
    }
  }
`;

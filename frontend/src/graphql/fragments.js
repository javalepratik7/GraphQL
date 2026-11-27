// src/graphql/fragments.js
// Fragments = reusable selection sets. Each one describes what ONE component needs:
//   UserSummary → avatars, author names, role badges
//   PostCard    → <PostCard>
//   CommentFields → <CommentList>
// Queries spread them (...PostCard), so when a component needs one more field you
// add it here once, and every query that renders that component asks for it.
//
// Every fragment selects `id`: the cache stores objects under __typename:id
// ("Post:p12"). Without id an object can't be normalized (see notes/step07.md).
import { gql } from '@apollo/client';

export const USER_SUMMARY = gql`
  fragment UserSummary on User {
    id
    name
    avatarUrl
    role
  }
`;

export const POST_CARD = gql`
  fragment PostCard on Post {
    id
    title
    excerpt
    tags
    status
    likeCount
    commentCount
    likedByMe
    createdAt
    author {
      ...UserSummary
    }
  }
  ${USER_SUMMARY}
`;

export const COMMENT_FIELDS = gql`
  fragment CommentFields on Comment {
    id
    body
    createdAt
    author {
      ...UserSummary
    }
  }
  ${USER_SUMMARY}
`;

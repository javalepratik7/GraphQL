// src/graphql/queries.js
// Every operation is NAMED (GetFeed, GetPost…): the name shows up in the Network
// tab (operationName), in the backend log ("GetFeed → 7 SQL queries") and in
// Apollo DevTools, and refetchQueries: ['GetFeed'] can target it in step 8.
import { gql } from '@apollo/client';
import { USER_SUMMARY, POST_CARD, COMMENT_FIELDS } from './fragments.js';

/** The home page: published posts, newest first, optionally one tag. */
export const GET_FEED = gql`
  query GetFeed($tag: String) {
    posts(status: PUBLISHED, tag: $tag) {
      ...PostCard
    }
  }
  ${POST_CARD}
`;

/** One post with its full body and comments. null = missing OR someone else's draft. */
export const GET_POST = gql`
  query GetPost($id: ID!) {
    post(id: $id) {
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

/** Who am I? null when logged out or the token is invalid/expired. */
export const GET_ME = gql`
  query GetMe {
    me {
      ...UserSummary
      email
    }
  }
  ${USER_SUMMARY}
`;

/** A profile. posts includes drafts only when it's your own profile (or you're admin). */
export const GET_USER = gql`
  query GetUser($id: ID!) {
    user(id: $id) {
      ...UserSummary
      bio
      email
      createdAt
      posts {
        ...PostCard
      }
    }
  }
  ${USER_SUMMARY}
  ${POST_CARD}
`;

/**
 * SearchResult is a UNION: no shared fields, so each type gets an inline fragment,
 * and __typename tells the UI which card to draw. (Apollo adds __typename to every
 * selection set automatically; we select it explicitly here because we read it.)
 */
export const SEARCH = gql`
  query Search($term: String!) {
    search(term: $term) {
      __typename
      ... on User {
        ...UserSummary
        bio
      }
      ... on Post {
        id
        title
        excerpt
        status
        author {
          ...UserSummary
        }
      }
      ... on Comment {
        id
        body
        author {
          ...UserSummary
        }
        post {
          id
          title
        }
      }
    }
  }
  ${USER_SUMMARY}
`;

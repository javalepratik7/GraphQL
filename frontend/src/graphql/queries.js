// src/graphql/queries.js
// Every operation is NAMED (GetFeed, GetPost…): the name shows up in the Network
// tab (operationName), in the backend log ("GetFeed → 7 SQL queries") and in
// Apollo DevTools, and refetchQueries: ['GetFeed'] can target it in step 8.
import { gql } from '@apollo/client';
import { USER_SUMMARY, POST_CARD, COMMENT_FIELDS } from './fragments.js';

/**
 * The feed: ONE PAGE of a Relay connection (step 9). The first request has no $after;
 * fetchMore asks for the next page with $after = pageInfo.endCursor, and the
 * relayStylePagination policy (services/apolloClient.js) appends its edges to the
 * same cached list. $filter / $orderBy pick WHICH list (each combination is cached
 * separately: keyArgs). Built from the URL by services/feedParams.js.
 */
export const GET_FEED = gql`
  query GetFeed($first: Int, $after: String, $filter: PostFilter, $orderBy: PostOrder) {
    posts(first: $first, after: $after, filter: $filter, orderBy: $orderBy) {
      edges {
        cursor
        node {
          ...PostCard
        }
      }
      pageInfo {
        hasNextPage
        endCursor
      }
      totalCount
    }
  }
  ${POST_CARD}
`;

/** Tags for the feed's tag select (only tags of posts you may see). */
export const GET_TAGS = gql`
  query GetTags {
    tags
  }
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

/**
 * A profile + one page of their posts (drafts only on your own profile, or as admin).
 * User.posts is a connection too: fetchMore({ variables: { after } }) loads more and
 * relayStylePagination() on User.posts appends them.
 */
export const GET_USER = gql`
  query GetUser($id: ID!, $first: Int, $after: String) {
    user(id: $id) {
      ...UserSummary
      bio
      email
      createdAt
      posts(first: $first, after: $after) {
        edges {
          cursor
          node {
            ...PostCard
          }
        }
        pageInfo {
          hasNextPage
          endCursor
        }
        totalCount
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

/**
 * ADMIN only. OFFSET pagination, for comparison: numbered pages. Every (page, pageSize)
 * is a separate cache entry (no type policy: all arguments are key arguments), which is
 * exactly what numbered pages want: page 2 replaces page 1 on screen, it doesn't append.
 */
export const ADMIN_USERS = gql`
  query AdminUsers($page: Int, $pageSize: Int) {
    adminUsers(page: $page, pageSize: $pageSize) {
      items {
        ...UserSummary
        email
        createdAt
      }
      total
      page
      pageSize
    }
  }
  ${USER_SUMMARY}
`;

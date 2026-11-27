// src/graphql/mutations.js
// Step 7 only needs to authenticate. Writing data (createPost, addComment,
// toggleLike…) from the UI comes in step 8.
import { gql } from '@apollo/client';
import { USER_SUMMARY } from './fragments.js';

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

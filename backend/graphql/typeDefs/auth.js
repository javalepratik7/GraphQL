// graphql/typeDefs/auth.js
export const authTypeDefs = `#graphql
  "Data for a new account. New accounts get the AUTHOR role."
  input SignupInput {
    name: String!
    "Stored lower-cased. Must be unique."
    email: String!
    "8–72 characters (bcrypt ignores anything after 72 bytes)."
    password: String!
  }

  """
  Returned by signup and login. Send the token on every request as
  the HTTP header  Authorization: Bearer <token>
  """
  type AuthPayload {
    "A signed JWT. Not encrypted: don't put it anywhere public."
    token: String!
    user: User!
  }

  extend type Query {
    "The logged-in user, or null when the request has no valid token (not an error)."
    me: User
  }

  extend type Mutation {
    "Create an account (role AUTHOR) and log in. Email taken → CONFLICT."
    signup(input: SignupInput!): AuthPayload!

    "Log in. Wrong email OR wrong password → the same UNAUTHENTICATED error."
    login(email: String!, password: String!): AuthPayload!
  }
`;

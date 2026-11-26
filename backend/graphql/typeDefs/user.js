// graphql/typeDefs/user.js
export const userTypeDefs = `#graphql
  "A person who reads, writes or moderates on Inkwell."
  type User implements Node {
    id: ID!

    "Display name shown on posts and comments."
    name: String!

    "Login email. (Will be visible only to the user themself once auth exists.)"
    email: String!

    role: Role!

    "Short self-description. Null if the user hasn't written one."
    bio: String

    "URL of the profile picture. Null means: show a default avatar."
    avatarUrl: String

    "Every post this user wrote, newest first. An empty list if they wrote none."
    posts: [Post!]!

    createdAt: DateTime!

    "Old field kept so existing clients don't break (§8: add, deprecate, then remove)."
    username: String @deprecated(reason: "Use name")
  }

  extend type Query {
    "All users."
    users: [User!]!

    "One user by id, or null if there is no such user."
    user(id: ID!): User
  }
`;

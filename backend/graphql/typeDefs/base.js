// graphql/typeDefs/base.js
// Shared building blocks every feature file uses, plus the ROOT Query type.
// Feature files add their own root fields with `extend type Query` and
// `extend type Mutation` (§4.11).

export const baseTypeDefs = `#graphql
  """
  A date and time in ISO-8601 format, always in UTC.
  Example: "2026-11-26T10:00:00.000Z"
  """
  scalar DateTime

  "What a user is allowed to do on Inkwell."
  enum Role {
    "Can read posts and write comments."
    READER
    "Can also write and publish posts."
    AUTHOR
    "Can do everything, including moderating other people's content."
    ADMIN
  }

  "Whether a post is visible to readers."
  enum PostStatus {
    "Work in progress; only the author should see it (enforced in the auth step)."
    DRAFT
    "Visible to everyone."
    PUBLISHED
  }

  """
  Anything with a globally unique id. Inkwell ids carry a type prefix
  (u1, p1, c1), so an id alone is enough to find the object.
  """
  interface Node {
    id: ID!
  }

  "The entry point for every read operation."
  type Query {
    "Says hello. If you don't pass a name, the default \\"world\\" is used."
    hello(name: String = "world"): String!

    "Fetch any object by its id, whatever its type. Returns null if nothing matches."
    node(id: ID!): Node
  }

  """
  The entry point for every write. Fields are declared in the feature files with
  \`extend type Mutation\`. Top-level mutation fields run one after another, in
  order (§5.2), unlike query fields.

  Most mutations need a logged-in user: send \`Authorization: Bearer <token>\`
  (get a token from \`login\` or \`signup\`). Fields marked @auth say which role.
  """
  type Mutation

  "Result of a delete mutation."
  type DeletePayload {
    "The id of the deleted object (it no longer exists; use it to evict it from a client cache)."
    id: ID!
    success: Boolean!
  }
`;

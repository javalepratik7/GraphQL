// graphql/typeDefs/base.js
// Shared building blocks every feature file uses, plus the ROOT Query type.
// Feature files add their own root fields with `extend type Query` (§4.11).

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
`;

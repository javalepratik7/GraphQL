// graphql/typeDefs/search.js
export const searchTypeDefs = `#graphql
  """
  One search hit. It can be a User, a Post or a Comment: use inline fragments
  (... on Post { title }) to pick fields, and __typename to tell them apart.
  """
  union SearchResult = User | Post | Comment

  extend type Query {
    """
    Case-insensitive search across user names and bios, post titles, bodies and tags,
    and comment bodies. The term must have at least 2 characters.
    """
    search(term: String!): [SearchResult!]!
  }
`;

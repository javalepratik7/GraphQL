// graphql/typeDefs/search.js
export const searchTypeDefs = `#graphql
  """
  One search hit. It can be a User, a Post or a Comment: use inline fragments
  (... on Post { title }) to pick fields, and __typename to tell them apart.
  """
  union SearchResult = User | Post | Comment

  extend type Query {
    """
    Case-insensitive search across user names and bios, comment bodies (substring
    match), and post titles and bodies (full-text: whole words of 3+ letters, prefix
    match, best matches first). The term must have at least 2 characters.
    At most 20 results per type.
    """
    search(term: String!): [SearchResult!]!
  }
`;

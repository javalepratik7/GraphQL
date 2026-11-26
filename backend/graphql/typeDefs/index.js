// graphql/typeDefs/index.js
// The schema: the "menu" of everything a client is allowed to ask for.
// Written in SDL (Schema Definition Language), GraphQL.md §4.
// The #graphql comment is only a hint so editors syntax-highlight the string.

export const typeDefs = `#graphql
  type Query {
    "Says hello. If you don't pass a name, the default \\"world\\" is used."
    hello(name: String = "world"): String!

    "The server's current time as an ISO-8601 string."
    serverTime: String!
  }
`;

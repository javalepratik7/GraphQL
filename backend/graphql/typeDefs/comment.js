// graphql/typeDefs/comment.js
// No root queries for comments: you reach them through Post.comments (or search/node).
export const commentTypeDefs = `#graphql
  "A reader's reply to a post."
  type Comment implements Node {
    id: ID!

    body: String!

    "Who wrote the comment."
    author: User!

    "The post this comment belongs to."
    post: Post!

    createdAt: DateTime!
  }
`;

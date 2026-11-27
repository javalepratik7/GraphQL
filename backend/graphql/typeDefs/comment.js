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

  "A new comment. The author is the current user; body is 1–1000 characters."
  input AddCommentInput {
    postId: ID!
    body: String!
  }

  extend type Mutation {
    "Comment on a post as the current user (any role)."
    addComment(input: AddCommentInput!): Comment! @auth

    "Delete a comment (its author, the post's author, or an ADMIN)."
    deleteComment(id: ID!): DeletePayload! @auth
  }
`;

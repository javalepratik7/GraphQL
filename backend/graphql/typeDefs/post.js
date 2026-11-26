// graphql/typeDefs/post.js
export const postTypeDefs = `#graphql
  "A blog post."
  type Post implements Node {
    id: ID!

    title: String!

    "The full text of the post."
    body: String!

    "The beginning of the body, cut to at most \`length\` characters (plus an ellipsis)."
    excerpt(length: Int = 120): String!

    "Lower-case topic tags, e.g. [\\"graphql\\", \\"node\\"]. Empty list if untagged."
    tags: [String!]!

    status: PostStatus!

    "Who wrote the post."
    author: User!

    "Comments on this post, oldest first."
    comments: [Comment!]!

    "Number of comments. Cheaper than fetching comments just to count them."
    commentCount: Int!

    "Number of users who liked this post."
    likeCount: Int!

    createdAt: DateTime!

    "When the post was last edited. Equals createdAt if never edited."
    updatedAt: DateTime!
  }

  extend type Query {
    """
    Posts, newest first. Every argument is an optional filter; pass none to get all posts.
    """
    posts(
      "Only posts with this status."
      status: PostStatus
      "Only posts that have this tag."
      tag: String
      "Only posts created strictly after this moment."
      createdAfter: DateTime
    ): [Post!]!

    "One post by id, or null if there is no such post."
    post(id: ID!): Post
  }
`;

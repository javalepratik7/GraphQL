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

    "True if the current user liked this post. Always false when not logged in."
    likedByMe: Boolean!

    createdAt: DateTime!

    "When the post was last edited. Equals createdAt if never edited."
    updatedAt: DateTime!
  }

  extend type Query {
    """
    Posts, newest first. Every argument is an optional filter; pass none to get all posts.
    Drafts are included only for their author (and for admins).
    """
    posts(
      "Only posts with this status."
      status: PostStatus
      "Only posts that have this tag."
      tag: String
      "Only posts created strictly after this moment."
      createdAfter: DateTime
    ): [Post!]!

    "One post by id, or null if there is no such post OR it is a draft you may not see."
    post(id: ID!): Post
  }

  """
  Fields for a new post. INPUT types are separate from output types: no id, no author,
  no counts (the server decides those), and no fields with arguments.
  Server-side rules: title 3–120 chars, body 1–10 000, at most 5 tags of a–z 0–9 -.
  """
  input CreatePostInput {
    title: String!
    body: String!
    "Lower-cased and de-duplicated by the server."
    tags: [String!] = []
    status: PostStatus = DRAFT
  }

  """
  Partial update: send only what changes. A missing field is left untouched;
  sending tags replaces ALL tags (send [] to remove them).
  """
  input UpdatePostInput {
    title: String
    body: String
    tags: [String!]
    status: PostStatus
  }

  extend type Mutation {
    "Create a post as the current user (AUTHOR or ADMIN)."
    createPost(input: CreatePostInput!): Post! @auth(requires: AUTHOR)

    "Change some fields of a post (its author or an ADMIN)."
    updatePost(id: ID!, input: UpdatePostInput!): Post! @auth(requires: AUTHOR)

    "Set status to PUBLISHED. Publishing an already published post is a no-op."
    publishPost(id: ID!): Post! @auth(requires: AUTHOR)

    "Delete a post. Its comments, likes and tags are deleted with it."
    deletePost(id: ID!): DeletePayload! @auth(requires: AUTHOR)

    "Like the post, or unlike it if the current user already liked it. Returns the post with the new likeCount."
    toggleLike(postId: ID!): Post! @auth
  }
`;

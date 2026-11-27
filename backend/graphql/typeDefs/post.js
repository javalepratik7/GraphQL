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

  # ---- Pagination, filtering, sorting (step 9, GraphQL.md §12) ---------------------

  "Where a page sits in the whole list (Relay Connections spec)."
  type PageInfo {
    "False on the last page: stop asking."
    hasNextPage: Boolean!
    "True when this page was requested with a cursor (forward-only pagination)."
    hasPreviousPage: Boolean!
    "Cursor of the first edge on this page; null when the page is empty."
    startCursor: String
    "Cursor of the last edge: pass it as after: to get the next page."
    endCursor: String
  }

  "One post in a connection, with its own bookmark."
  type PostEdge {
    node: Post!
    "Opaque bookmark AFTER this post. Never build or parse it; just send it back as after:."
    cursor: String!
  }

  "One page of posts, cursor-paginated."
  type PostConnection {
    edges: [PostEdge!]!
    pageInfo: PageInfo!
    "How many posts match the filter in total (all pages). Costs one COUNT query, only when selected."
    totalCount: Int!
  }

  "Every field is optional; the ones given are combined with AND."
  input PostFilter {
    "Full-text search on title and body (words of 3+ letters, prefix match)."
    search: String
    "Only posts with this tag (case-insensitive)."
    tag: String
    "Only posts by this user."
    authorId: ID
    "Only posts with this status. Drafts still appear only for their author and admins."
    status: PostStatus
  }

  "Columns the feed can be sorted by. An enum, so ORDER BY can only ever use these."
  enum PostOrderField {
    CREATED_AT
    LIKES
    TITLE
  }

  enum SortOrder {
    ASC
    DESC
  }

  input PostOrder {
    field: PostOrderField! = CREATED_AT
    direction: SortOrder! = DESC
  }

  extend type Query {
    """
    Posts, one page at a time (Relay cursor pagination). Newest first by default.
    first: page size, 10 by default, at most 50 (larger values are clamped).
    after: the endCursor of the previous page. A cursor only works with the same orderBy.
    Drafts are included only for their author (and for admins).

    BREAKING CHANGE in step 9: this field used to return [Post!]! with
    status/tag/createdAfter arguments. A public API would add a new field
    (postsConnection) next to it and @deprecate the old one; see notes/step09.md.
    """
    posts(first: Int = 10, after: String, filter: PostFilter, orderBy: PostOrder): PostConnection!

    "Every tag used on a post you may see, A–Z."
    tags: [String!]!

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

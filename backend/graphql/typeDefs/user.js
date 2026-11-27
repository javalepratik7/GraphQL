// graphql/typeDefs/user.js
export const userTypeDefs = `#graphql
  "A person who reads, writes or moderates on Inkwell."
  type User implements Node {
    id: ID!

    "Display name shown on posts and comments."
    name: String!

    """
    Login email. Field-level rule: only the user themself and admins see it; for
    everyone else it is null. (Was String! before step 6. Making a field nullable
    is a breaking change for clients that assumed a value, see §8.)
    """
    email: String

    role: Role!

    "Short self-description. Null if the user hasn't written one."
    bio: String

    "URL of the profile picture. Null means: show a default avatar."
    avatarUrl: String

    "Every post this user wrote that you may see (drafts only for the author and admins), newest first."
    posts: [Post!]!

    createdAt: DateTime!

    "Old field kept so existing clients don't break (§8: add, deprecate, then remove)."
    username: String @deprecated(reason: "Use name")
  }

  extend type Query {
    "All users."
    users: [User!]!

    "One user by id, or null if there is no such user."
    user(id: ID!): User
  }

  # ---- "Errors as data" example (§11.5) -----------------------------------------
  # The other mutations THROW on invalid input (errors[] + data: null). updateProfile
  # instead RETURNS validation problems as a normal, typed result, so the client
  # gets them in data and Sandbox documents every possible outcome.

  "Profile fields to change. Send null for bio or avatarUrl to clear them."
  input UpdateProfileInput {
    name: String
    bio: String
    avatarUrl: String
  }

  "One problem with one input field."
  type FieldError {
    "Input field name, e.g. \\"name\\"."
    field: String!
    message: String!
  }

  "The input was rejected. Nothing was saved."
  type ValidationError {
    message: String!
    fieldErrors: [FieldError!]!
  }

  "Either the updated User, or a ValidationError explaining what to fix."
  union UpdateProfileResult = User | ValidationError

  extend type Mutation {
    """
    Edit the current user's own profile. Invalid input comes back as a
    ValidationError in data (not in errors). Not being logged in is still a
    thrown UNAUTHENTICATED error: that's not something the form can fix.
    """
    updateProfile(input: UpdateProfileInput!): UpdateProfileResult! @auth

    """
    ADMIN only: promote or demote a user. Admins can't change their own role.
    Takes effect on that user's next request (no new token needed).
    """
    setUserRole(userId: ID!, role: Role!): User! @auth(requires: ADMIN)
  }
`;

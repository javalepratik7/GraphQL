// models/memoryData.js
// TEMPORARY fake database for step 2. Deleted in step 3 when MongoDB arrives.
//
// Shaped like database rows on purpose:
//  - relations are stored as ids (authorId, postId), NOT as nested objects;
//    the resolvers turn ids into objects (that's the resolver chain).
//  - dates are Date objects, like a DB driver returns; the DateTime scalar
//    turns them into strings on the way out.
//  - ids carry a type prefix (u, p, c), which lets Query.node find any object.

const d = (iso) => new Date(iso);

export const users = [
  {
    id: 'u1',
    name: 'Asha Mehta',
    email: 'asha@inkwell.dev',
    role: 'ADMIN',
    bio: 'Runs Inkwell. Writes about Node.js and the backend.',
    avatarUrl: 'https://i.pravatar.cc/150?u=u1',
    createdAt: d('2026-09-01T08:00:00Z'),
  },
  {
    id: 'u2',
    name: 'Rohan Iyer',
    email: 'rohan@inkwell.dev',
    role: 'AUTHOR',
    bio: 'Writes about GraphQL and API design.',
    avatarUrl: null,
    createdAt: d('2026-09-05T10:30:00Z'),
  },
  {
    id: 'u3',
    name: 'Meera Shah',
    email: 'meera@inkwell.dev',
    role: 'READER',
    bio: null, // nullable field: User.bio is `String`, so null is fine
    avatarUrl: null,
    createdAt: d('2026-09-20T18:45:00Z'),
  },
];

export const posts = [
  {
    id: 'p1',
    title: 'Why GraphQL?',
    body:
      'REST gave us one endpoint per resource and a lot of over-fetching. GraphQL flips it: ' +
      'the client describes the shape it needs and the server returns exactly that shape. ' +
      'In this post we look at when that trade-off is worth it and when it is not.',
    tags: ['graphql', 'api'],
    status: 'PUBLISHED',
    authorId: 'u2',
    createdAt: d('2026-10-01T09:00:00Z'),
    updatedAt: d('2026-10-02T12:00:00Z'),
  },
  {
    id: 'p2',
    title: 'Designing a schema that lasts',
    body:
      'Design the schema around what screens need, not around database tables. Prefer ' +
      'nullable relations, verbs for mutations, and never remove a field without deprecating it first.',
    tags: ['graphql', 'design'],
    status: 'PUBLISHED',
    authorId: 'u2',
    createdAt: d('2026-10-08T09:00:00Z'),
    updatedAt: d('2026-10-08T09:00:00Z'),
  },
  {
    id: 'p3',
    title: 'Resolvers, explained like a kitchen',
    body:
      'The schema is the menu and resolvers are the cooks. Each cook prepares exactly one ' +
      'dish (field), and a dish can only be started once the dish it sits on is ready.',
    tags: ['graphql', 'node'],
    status: 'PUBLISHED',
    authorId: 'u1',
    createdAt: d('2026-10-15T14:30:00Z'),
    updatedAt: d('2026-10-16T08:10:00Z'),
  },
  {
    id: 'p4',
    title: 'Express middleware order matters',
    body: 'cors, then json, then your handler. Get the order wrong and requests fail in confusing ways.',
    tags: ['node', 'express'],
    status: 'PUBLISHED',
    authorId: 'u1',
    createdAt: d('2026-10-22T11:00:00Z'),
    updatedAt: d('2026-10-22T11:00:00Z'),
  },
  {
    id: 'p5',
    title: 'Draft: DataLoader deep dive',
    body: 'Batching and per-request caching, and why a JOIN is not always the answer to N+1.',
    tags: ['graphql', 'performance'],
    status: 'DRAFT',
    authorId: 'u2',
    createdAt: d('2026-11-02T16:00:00Z'),
    updatedAt: d('2026-11-20T16:00:00Z'),
  },
  {
    id: 'p6',
    title: 'Draft: React meets Apollo Client',
    body: 'useQuery, the normalized cache, and how a mutation can update the screen without a refetch.',
    tags: ['react'],
    status: 'DRAFT',
    authorId: 'u1',
    createdAt: d('2026-11-10T10:00:00Z'),
    updatedAt: d('2026-11-10T10:00:00Z'),
  },
];

export const comments = [
  { id: 'c1', body: 'Finally a clear explanation of over-fetching!', authorId: 'u3', postId: 'p1', createdAt: d('2026-10-01T12:00:00Z') },
  { id: 'c2', body: 'Would love a follow-up on GraphQL caching.', authorId: 'u1', postId: 'p1', createdAt: d('2026-10-01T15:20:00Z') },
  { id: 'c3', body: 'Good point about when NOT to use it.', authorId: 'u3', postId: 'p1', createdAt: d('2026-10-03T09:10:00Z') },
  { id: 'c4', body: 'The deprecation advice saved us a breaking change.', authorId: 'u1', postId: 'p2', createdAt: d('2026-10-09T10:00:00Z') },
  { id: 'c5', body: 'Nullable relations: never thought about that.', authorId: 'u3', postId: 'p2', createdAt: d('2026-10-09T18:30:00Z') },
  { id: 'c6', body: 'The kitchen analogy finally made resolvers click.', authorId: 'u3', postId: 'p3', createdAt: d('2026-10-15T20:00:00Z') },
  { id: 'c7', body: 'Does the order of sibling resolvers matter?', authorId: 'u2', postId: 'p3', createdAt: d('2026-10-16T07:45:00Z') },
  { id: 'c8', body: 'I lost an afternoon to exactly this bug.', authorId: 'u2', postId: 'p4', createdAt: d('2026-10-22T13:00:00Z') },
  { id: 'c9', body: 'Same here, json() before cors() broke preflight for me.', authorId: 'u3', postId: 'p4', createdAt: d('2026-10-23T08:30:00Z') },
  { id: 'c10', body: 'Bookmarking this for my graphql workshop.', authorId: 'u3', postId: 'p3', createdAt: d('2026-10-24T17:00:00Z') },
];

// A like is just a (user, post) pair, like a join table in SQL.
export const likes = [
  { userId: 'u1', postId: 'p1' },
  { userId: 'u3', postId: 'p1' },
  { userId: 'u1', postId: 'p2' },
  { userId: 'u3', postId: 'p2' },
  { userId: 'u2', postId: 'p3' },
  { userId: 'u3', postId: 'p3' },
  { userId: 'u3', postId: 'p4' },
  { userId: 'u2', postId: 'p4' },
];

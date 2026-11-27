// graphql/resolvers/index.js
// One resolver map per feature. makeExecutableSchema accepts an array and deep-merges
// them, so several files can each contribute fields to `Query` without overwriting.
import { scalarResolvers } from './scalarResolvers.js';
import { baseResolvers } from './baseResolvers.js';
import { userResolvers } from './userResolvers.js';
import { postResolvers } from './postResolvers.js';
import { commentResolvers } from './commentResolvers.js';
import { searchResolvers } from './searchResolvers.js';
import { authResolvers } from './authResolvers.js';

export const resolvers = [
  scalarResolvers,
  baseResolvers,
  userResolvers,
  postResolvers,
  commentResolvers,
  searchResolvers,
  authResolvers,
];

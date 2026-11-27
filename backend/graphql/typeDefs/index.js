// graphql/typeDefs/index.js
// Collects every feature's SDL. makeExecutableSchema accepts an array and merges
// the pieces, including all the `extend type Query` blocks, into one schema.
// base must come first: it defines `type Query`, which the others extend.
import { baseTypeDefs } from './base.js';
import { userTypeDefs } from './user.js';
import { postTypeDefs } from './post.js';
import { commentTypeDefs } from './comment.js';
import { searchTypeDefs } from './search.js';
import { authTypeDefs } from './auth.js';
import { authDirectiveTypeDefs } from '../directives/authDirective.js';

export const typeDefs = [
  authDirectiveTypeDefs, // directive @auth(requires: Role = READER)
  baseTypeDefs,
  userTypeDefs,
  postTypeDefs,
  commentTypeDefs,
  searchTypeDefs,
  authTypeDefs,
];

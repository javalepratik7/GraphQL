// services/index.js
// The `services` object that goes into the GraphQL context (server.js).
// Resolvers call context.services.posts.list(...) instead of importing modules:
// one place to swap in fakes for tests (step 10) or add per-request state later.
//
// RULE: every service function is `async`. A Drizzle query builder is a lazy
// "thenable" that runs its SQL again on EVERY .then() call. Apollo's built-in
// cache-control plugin attaches its own .then() to resolver results, so returning
// a raw builder ran each query twice. An async function awaits the builder once
// and hands back a real Promise.
import * as users from './userService.js';
import * as posts from './postService.js';
import * as comments from './commentService.js';
import * as likes from './likeService.js';
import * as search from './searchService.js';
import * as auth from './authService.js';

export const services = Object.freeze({ users, posts, comments, likes, search, auth });

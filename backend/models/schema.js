// models/schema.js
// The single entry point for the schema:
//  - drizzle-kit reads it (drizzle.config.js) to generate migrations from the tables;
//  - config/db.js passes it to drizzle() so db.query.* knows tables AND relations.
export * from './users.js';
export * from './posts.js';
export * from './comments.js';
export * from './likes.js';
export * from './relations.js';

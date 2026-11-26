// models/users.js
import { mysqlTable, mysqlEnum, varchar, text } from 'drizzle-orm/mysql-core';
import { id, timestamps } from './columns.js';

export const users = mysqlTable('users', {
  id: id(),
  name: varchar({ length: 80 }).notNull(),
  // UNIQUE: protects against two accounts with one email, and is the index the
  // login query (WHERE email = ?) will use in the auth step. With the default
  // case-insensitive collation, "A@x.dev" and "a@x.dev" count as duplicates.
  email: varchar({ length: 255 }).notNull().unique(),
  // bcrypt hash (60 chars today; 255 leaves room for another algorithm later).
  // Never selected in normal reads: see publicUserColumns in services/userService.js.
  passwordHash: varchar({ length: 255 }).notNull(),
  role: mysqlEnum(['READER', 'AUTHOR', 'ADMIN']).notNull().default('AUTHOR'),
  bio: text(), // nullable
  avatarUrl: varchar({ length: 500 }), // nullable
  ...timestamps(),
});

// models/columns.js
// Reusable column groups (Drizzle.md §4.4). With casing: 'snake_case' we don't
// pass column names: createdAt becomes `created_at` automatically.
import { sql } from 'drizzle-orm';
import { datetime, int } from 'drizzle-orm/mysql-core';

// All ids are INT UNSIGNED. A foreign key column must have EXACTLY the same type
// as the column it points to (Drizzle.md §20, gotcha 3), so FKs use this too.
export const id = () => int({ unsigned: true }).autoincrement().primaryKey();
export const fkInt = () => int({ unsigned: true }).notNull();

// DATETIME(3): millisecond precision (JS Dates have ms), no 2038 limit (unlike
// TIMESTAMP). The default is computed by MySQL: CURRENT_TIMESTAMP(3), in UTC because
// config/db.js sets each session's time_zone to +00:00.
export const createdAt = () =>
  datetime({ fsp: 3 }).notNull().default(sql`CURRENT_TIMESTAMP(3)`);

// updated_at is refreshed on every Drizzle update() by $onUpdate (runs in JS).
// Why not MySQL's ON UPDATE CURRENT_TIMESTAMP via .onUpdateNow()? In drizzle-orm
// 0.45 that method exists only on timestamp(), not datetime(). Trade-off: a raw SQL
// UPDATE won't touch updated_at (Drizzle.md §20, gotcha 15). All our writes go
// through Drizzle services, so that's acceptable.
export const updatedAt = () =>
  datetime({ fsp: 3 })
    .notNull()
    .default(sql`CURRENT_TIMESTAMP(3)`)
    .$onUpdate(() => new Date());

export const timestamps = () => ({ createdAt: createdAt(), updatedAt: updatedAt() });

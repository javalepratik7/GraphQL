-- Custom SQL migration file, put your code below! --
-- FULLTEXT index for Query.search on posts (Drizzle.md §17.1: generate --custom).
-- drizzle-orm 0.45's MySQL schema builder has no way to declare FULLTEXT, so this
-- index exists only in this migration, not in models/posts.js. drizzle-kit's
-- snapshot doesn't know about it either, so future `generate` runs will leave it alone.
--
-- Serves: WHERE MATCH(title, body) AGAINST(? IN BOOLEAN MODE)
-- The MATCH() column list must be exactly the columns of a FULLTEXT index.
ALTER TABLE `posts` ADD FULLTEXT INDEX `posts_title_body_ft` (`title`, `body`);

-- Custom SQL migration file, put your code below! --
-- DATA migration (step 9): fill the new posts.like_count column from the likes table.
-- 0002 added the column with DEFAULT 0, so every existing post starts at 0; this sets
-- the real numbers once. From now on likeService.toggle keeps it in sync.
--
-- One set-based statement instead of a loop in JS:
--   the derived table counts likes per post ONCE (GROUP BY post_id, using
--   likes_post_id_idx), then the JOIN updates every post that has likes.
-- Posts without likes don't appear in the derived table and keep their 0.
-- Raw SQL, so Drizzle's $onUpdate doesn't run: updated_at is left alone (a like is
-- not an edit).
UPDATE `posts` AS p
JOIN (
  SELECT `post_id`, COUNT(*) AS n
  FROM `likes`
  GROUP BY `post_id`
) AS l ON l.`post_id` = p.`id`
SET p.`like_count` = l.n;

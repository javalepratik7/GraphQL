CREATE INDEX `posts_status_like_count_id_idx` ON `posts` (`status`,`like_count`,`id`);--> statement-breakpoint
CREATE INDEX `posts_status_title_id_idx` ON `posts` (`status`,`title`,`id`);
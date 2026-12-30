ALTER TABLE `book_submissions` ADD `mobileFingerprint` varchar(64);--> statement-breakpoint
ALTER TABLE `membership_requests` ADD `mobileFingerprint` varchar(64);--> statement-breakpoint
ALTER TABLE `orders` ADD `mobileFingerprint` varchar(64);--> statement-breakpoint
ALTER TABLE `orders` ADD `holdExpiresAt` timestamp;--> statement-breakpoint
CREATE INDEX `book_submissions_mobile_created_idx` ON `book_submissions` (`mobileFingerprint`,`createdAt`);--> statement-breakpoint
CREATE INDEX `membership_requests_mobile_created_idx` ON `membership_requests` (`mobileFingerprint`,`createdAt`);--> statement-breakpoint
CREATE INDEX `orders_mobile_created_idx` ON `orders` (`mobileFingerprint`,`createdAt`);--> statement-breakpoint
CREATE INDEX `orders_reservation_idx` ON `orders` (`status`,`holdExpiresAt`);
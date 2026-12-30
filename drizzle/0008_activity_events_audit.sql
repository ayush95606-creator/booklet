CREATE TABLE `activity_events` (
	`id` int AUTO_INCREMENT NOT NULL,
	`actorType` varchar(16) NOT NULL,
	`customerAccountId` int,
	`ownerUserId` int,
	`action` varchar(64) NOT NULL,
	`entityType` varchar(32) NOT NULL,
	`entityId` int,
	`metadata` json,
	`occurredAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `activity_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `activity_events` ADD CONSTRAINT `activity_events_customerAccountId_customer_accounts_id_fk` FOREIGN KEY (`customerAccountId`) REFERENCES `customer_accounts`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `activity_events` ADD CONSTRAINT `activity_events_ownerUserId_users_id_fk` FOREIGN KEY (`ownerUserId`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `activity_events_occurred_at_idx` ON `activity_events` (`occurredAt`);--> statement-breakpoint
CREATE INDEX `activity_events_customer_idx` ON `activity_events` (`customerAccountId`,`occurredAt`);--> statement-breakpoint
CREATE INDEX `activity_events_owner_idx` ON `activity_events` (`ownerUserId`,`occurredAt`);

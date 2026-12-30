CREATE TABLE `customer_accounts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`mobile` varchar(10) NOT NULL,
	`displayName` varchar(120) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	`lastSignedIn` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `customer_accounts_id` PRIMARY KEY(`id`),
	CONSTRAINT `customer_accounts_mobile_unique` UNIQUE(`mobile`)
);
--> statement-breakpoint
CREATE TABLE `customer_otp_challenges` (
	`mobileFingerprint` varchar(64) NOT NULL,
	`expiresAt` timestamp NOT NULL,
	`lastSentAt` timestamp NOT NULL DEFAULT (now()),
	`verifiedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `customer_otp_challenges_mobileFingerprint` PRIMARY KEY(`mobileFingerprint`)
);
--> statement-breakpoint
CREATE TABLE `customer_sessions` (
	`tokenHash` varchar(64) NOT NULL,
	`customerAccountId` int NOT NULL,
	`expiresAt` timestamp NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `customer_sessions_tokenHash` PRIMARY KEY(`tokenHash`)
);
--> statement-breakpoint
ALTER TABLE `book_submissions` ADD `customerAccountId` int;--> statement-breakpoint
ALTER TABLE `orders` ADD `customerAccountId` int;--> statement-breakpoint
ALTER TABLE `customer_sessions` ADD CONSTRAINT `customer_sessions_customerAccountId_customer_accounts_id_fk` FOREIGN KEY (`customerAccountId`) REFERENCES `customer_accounts`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `customer_sessions_account_idx` ON `customer_sessions` (`customerAccountId`);--> statement-breakpoint
CREATE INDEX `customer_sessions_expiry_idx` ON `customer_sessions` (`expiresAt`);--> statement-breakpoint
ALTER TABLE `book_submissions` ADD CONSTRAINT `book_submissions_customerAccountId_customer_accounts_id_fk` FOREIGN KEY (`customerAccountId`) REFERENCES `customer_accounts`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `orders` ADD CONSTRAINT `orders_customerAccountId_customer_accounts_id_fk` FOREIGN KEY (`customerAccountId`) REFERENCES `customer_accounts`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `book_submissions_customer_account_idx` ON `book_submissions` (`customerAccountId`);--> statement-breakpoint
CREATE INDEX `orders_customer_account_idx` ON `orders` (`customerAccountId`);
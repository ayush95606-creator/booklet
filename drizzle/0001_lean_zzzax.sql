CREATE TABLE `book_submissions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`sellerName` varchar(120) NOT NULL,
	`classLevel` varchar(80) NOT NULL,
	`sellerClass` varchar(80) NOT NULL,
	`mobile` varchar(24) NOT NULL,
	`expectedPrice` int NOT NULL,
	`title` varchar(180) NOT NULL,
	`author` varchar(140) NOT NULL DEFAULT '',
	`category` varchar(80) NOT NULL,
	`condition` varchar(40) NOT NULL,
	`description` text,
	`photoUrls` json NOT NULL,
	`status` enum('pending','negotiating','approved','rejected') NOT NULL DEFAULT 'pending',
	`negotiatedPrice` int,
	`staffNote` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `book_submissions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `books` (
	`id` int AUTO_INCREMENT NOT NULL,
	`submissionId` int NOT NULL,
	`title` varchar(180) NOT NULL,
	`author` varchar(140) NOT NULL DEFAULT '',
	`category` varchar(80) NOT NULL,
	`classLevel` varchar(80) NOT NULL,
	`condition` varchar(40) NOT NULL,
	`description` text,
	`photoUrls` json NOT NULL,
	`sellerName` varchar(120) NOT NULL,
	`price` int NOT NULL,
	`sellerCertified` boolean NOT NULL DEFAULT false,
	`isPriority` boolean NOT NULL DEFAULT false,
	`availability` enum('available','reserved','sold') NOT NULL DEFAULT 'available',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `books_id` PRIMARY KEY(`id`),
	CONSTRAINT `books_submissionId_unique` UNIQUE(`submissionId`)
);
--> statement-breakpoint
CREATE TABLE `membership_requests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`memberType` enum('buyer','seller') NOT NULL,
	`name` varchar(120) NOT NULL,
	`mobile` varchar(24) NOT NULL,
	`status` enum('interested','contacted','active','closed') NOT NULL DEFAULT 'interested',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `membership_requests_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `orders` (
	`id` int AUTO_INCREMENT NOT NULL,
	`bookId` int NOT NULL,
	`bookTitle` varchar(180) NOT NULL,
	`bookPrice` int NOT NULL,
	`platformFee` int NOT NULL DEFAULT 15,
	`deliveryFee` int NOT NULL DEFAULT 20,
	`total` int NOT NULL,
	`buyerName` varchar(120) NOT NULL,
	`mobile` varchar(24) NOT NULL,
	`address` text NOT NULL,
	`city` varchar(120) NOT NULL,
	`pincode` varchar(16) NOT NULL,
	`paymentMethod` enum('online','cod') NOT NULL,
	`paymentStatus` enum('pending','cod_due','paid') NOT NULL DEFAULT 'pending',
	`status` enum('received','confirmed','fulfilled','cancelled') NOT NULL DEFAULT 'received',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `orders_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`key` varchar(64) NOT NULL,
	`value` text NOT NULL,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `settings_key` PRIMARY KEY(`key`)
);
--> statement-breakpoint
CREATE INDEX `book_submissions_status_idx` ON `book_submissions` (`status`);--> statement-breakpoint
CREATE INDEX `books_availability_idx` ON `books` (`availability`);--> statement-breakpoint
CREATE INDEX `orders_created_idx` ON `orders` (`createdAt`);
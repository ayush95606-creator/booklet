ALTER TABLE `customer_accounts` MODIFY COLUMN `mobile` varchar(10) NULL;
--> statement-breakpoint
ALTER TABLE `customer_accounts` ADD `email` varchar(320);
--> statement-breakpoint
ALTER TABLE `customer_accounts` ADD CONSTRAINT `customer_accounts_email_unique` UNIQUE(`email`);

ALTER TABLE `orders` MODIFY COLUMN `deliveryFee` int NOT NULL DEFAULT 10;--> statement-breakpoint
ALTER TABLE `orders` MODIFY COLUMN `pincode` varchar(6) NOT NULL;--> statement-breakpoint
ALTER TABLE `book_submissions` ADD `pickupPincode` varchar(6);--> statement-breakpoint
ALTER TABLE `books` ADD `pickupPincode` varchar(6);--> statement-breakpoint
ALTER TABLE `orders` ADD `deliveryDistanceKm` int;
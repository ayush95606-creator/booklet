CREATE TABLE `mobile_rate_limits` (
	`scope` varchar(32) NOT NULL,
	`mobileFingerprint` varchar(64) NOT NULL,
	`attempts` json NOT NULL,
	`lastSeenAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `mobile_rate_limits_scope_mobileFingerprint_pk` PRIMARY KEY(`scope`,`mobileFingerprint`)
);
--> statement-breakpoint
CREATE INDEX `mobile_rate_limits_last_seen_idx` ON `mobile_rate_limits` (`lastSeenAt`);
-- Rename legacy dividends table; dividend reporting reads from transactions only.
ALTER TABLE "dividends" RENAME TO "dividends_legacy";--> statement-breakpoint
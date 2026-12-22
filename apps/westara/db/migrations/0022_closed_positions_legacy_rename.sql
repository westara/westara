-- Rename legacy closed_positions table; closed rounds derive from logbook at read time.
ALTER TABLE "closed_positions" RENAME TO "closed_positions_legacy";--> statement-breakpoint
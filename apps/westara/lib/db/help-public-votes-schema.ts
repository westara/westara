import {
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/**
 * Yes/no on the public help pages. Not a captain account.
 * Owner/service connection only — revoked from captain_app, FORCE RLS, no policies.
 * `voter_hash` is a hash of the IP so one browser counts once per article.
 */
export const helpPublicVotes = pgTable(
  "help_public_votes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    itemId: text("item_id").notNull(),
    value: text("value").notNull(),
    voterHash: text("voter_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("help_public_votes_voter_item_uidx").on(t.voterHash, t.itemId),
    index("help_public_votes_item_value_idx").on(t.itemId, t.value),
  ],
);

import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  index,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import { users } from "./auth-schema";

/**
 * Passkeys for captain sign-in. Service connection only, no RLS (same access
 * model as `users` and `captain_totp`). Public keys and labels, no secret.
 */
export const captainPasskeys = pgTable(
  "captain_passkeys",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Base64url, as the browser reports it. */
    credentialId: text("credential_id")
      .notNull()
      .unique("captain_passkeys_credential_id_unique"),
    /** COSE public key, base64url. */
    publicKey: text("public_key").notNull(),
    /** Synced passkeys always report 0. */
    counter: bigint("counter", { mode: "number" }).notNull().default(0),
    transports: text("transports").array().notNull().default(sql`'{}'::text[]`),
    name: text("name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  },
  (t) => [
    index("captain_passkeys_user_id_idx").on(t.userId),
    check(
      "captain_passkeys_name_check",
      sql`char_length(${t.name}) BETWEEN 1 AND 60`,
    ),
    check("captain_passkeys_counter_check", sql`${t.counter} >= 0`),
  ],
);

import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { users } from "./auth-schema";

/**
 * Captain TOTP — service/owner connection only (same access model as `users`).
 * Not `staff_mfa`. No RLS.
 */
export const captainTotp = pgTable("captain_totp", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  secretEnc: text("secret_enc").notNull(),
  enabledAt: timestamp("enabled_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/** One-time recovery codes (bcrypt hashes). GitHub-style: consume ≠ disable TOTP. */
export const captainTotpRecoveryCodes = pgTable(
  "captain_totp_recovery_codes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    codeHash: text("code_hash").notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("captain_totp_recovery_codes_user_id_idx").on(t.userId)],
);

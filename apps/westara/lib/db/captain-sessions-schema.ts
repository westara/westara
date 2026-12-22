import { sql } from "drizzle-orm";
import {
  char,
  check,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { users } from "./auth-schema";
import { userOwnedPolicies } from "./rls";

/**
 * Per-device sign-in rows. No IP, no IP hash, no raw User-Agent.
 * `device_label` is the parsed browser + OS label only.
 */
export const captainSessions = pgTable(
  "captain_sessions",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    /**
     * While this is in the future, the kept device's previous token_version
     * is still accepted. Set only by revoke-others. Not a device identifier.
     */
    reissueUntil: timestamp("reissue_until", { withTimezone: true }),
    deviceLabel: varchar("device_label", { length: 80 }).notNull(),
    country: char("country", { length: 2 }),
    city: varchar("city", { length: 80 }),
  },
  (t) => [
    index("captain_sessions_user_id_idx").on(t.userId),
    index("captain_sessions_user_device_country_idx").on(
      t.userId,
      t.deviceLabel,
      t.country,
    ),
    index("captain_sessions_last_seen_at_idx").on(t.lastSeenAt),
    index("captain_sessions_revoked_at_idx").on(t.revokedAt),
    ...userOwnedPolicies(t.userId),
  ],
).enableRLS();

/** Proof that a "Neue Anmeldung" mail was sent. No device, place, or IP. */
export const captainSecurityMailSends = pgTable(
  "captain_security_mail_sends",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("captain_security_mail_sends_sent_at_idx").on(t.sentAt),
    index("captain_security_mail_sends_user_id_idx").on(t.userId),
    check(
      "captain_security_mail_sends_kind_chk",
      sql`${t.kind} = 'new_sign_in'`,
    ),
    ...userOwnedPolicies(t.userId),
  ],
).enableRLS();

/**
 * Single-use step-up links. The raw token is only in the email URL.
 * `token_hash` is SHA-256. Force RLS; the owner pool writes these.
 */
export const captainSessionStepupTokens = pgTable(
  "captain_session_stepup_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    sid: uuid("sid")
      .notNull()
      .references(() => captainSessions.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("captain_session_stepup_tokens_hash_idx").on(t.tokenHash),
    index("captain_session_stepup_tokens_expires_at_idx").on(t.expiresAt),
    ...userOwnedPolicies(t.userId),
  ],
).enableRLS();

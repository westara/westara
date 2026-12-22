import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

import { profiles } from "./auth-schema";
import {
  householdMembershipPolicies,
  householdOwnerPolicies,
  userOwnedPolicies,
} from "./rls";

export const households = pgTable(
  "households",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    /** Wrapped household book DEK (`wrap:book:v1:`). KEK is BOOK_SECRETS_KEY. */
    bookDekWrapped: text("book_dek_wrapped"),
    /**
     * GDPR Art. 21 objection: skip automatic xAI calls for this household.
     * Ask Westara and Erklären stay available.
     */
    aiAutoDisabled: boolean("ai_auto_disabled").notNull().default(false),
    aiAutoDisabledAt: timestamp("ai_auto_disabled_at", { withTimezone: true }),
    aiAutoDisabledBy: uuid("ai_auto_disabled_by").references(
      () => profiles.id,
      {
        onDelete: "set null",
      },
    ),
    aiAutoDisabledReason: text("ai_auto_disabled_reason"),
    /**
     * Dedicated demo tenant. Set only by the demo seed at insert.
     * Real households stay false. Ops reset refuses a false flag.
     */
    isDemo: boolean("is_demo").notNull().default(false),
    demoResetAt: timestamp("demo_reset_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [...householdMembershipPolicies(t.id, t.ownerId)],
).enableRLS();

export const householdMembers = pgTable(
  "household_members",
  {
    householdId: uuid("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    role: text("role").notNull().default("viewer"),
    joinedAt: timestamp("joined_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.householdId, t.userId] }),
    ...userOwnedPolicies(t.userId),
  ],
).enableRLS();

/**
 * Closed household membership windows. Live members stay on household_members.
 * Leave, remove, and end-sharing copy the window here before the live row goes,
 * so a Family AI-pool charge keeps the household it was billed to.
 */
export const householdMembershipHistory = pgTable(
  "household_membership_history",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: uuid("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull(),
    leftAt: timestamp("left_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    unique("household_membership_history_stint").on(
      t.householdId,
      t.userId,
      t.joinedAt,
    ),
    index("household_membership_history_household_user_idx").on(
      t.householdId,
      t.userId,
    ),
    check(
      "household_membership_history_left_after_join",
      sql`${t.leftAt} >= ${t.joinedAt}`,
    ),
    ...userOwnedPolicies(t.userId),
  ],
).enableRLS();

export const householdInvites = pgTable(
  "household_invites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: uuid("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    role: text("role").notNull().default("member"),
    tokenHash: text("token_hash").notNull(),
    invitedBy: uuid("invited_by")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [...householdOwnerPolicies(t.householdId)],
).enableRLS();

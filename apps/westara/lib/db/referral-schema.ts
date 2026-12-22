import {
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { households } from "./domain-schema";

/** One share code per household. Service writes. captain_app has no grant. */
export const referralCodes = pgTable(
  "referral_codes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: uuid("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    disabledAt: timestamp("disabled_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("referral_codes_household_uidx").on(t.householdId),
    uniqueIndex("referral_codes_code_uidx").on(t.code),
  ],
);

/** Signup link. The referrer API returns a count, never this row. */
export const referralAttributions = pgTable(
  "referral_attributions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    codeId: uuid("code_id")
      .notNull()
      .references(() => referralCodes.id, { onDelete: "cascade" }),
    referrerHouseholdId: uuid("referrer_household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    referredHouseholdId: uuid("referred_household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    signedUpAt: timestamp("signed_up_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    /** First paid SaaS invoice. Null until that payment, or when the window closed. */
    referredPaidAt: timestamp("referred_paid_at", { withTimezone: true }),
    /** Set when the first payment missed the 90-day window. No month is granted. */
    rewardSkippedAt: timestamp("reward_skipped_at", { withTimezone: true }),
    referrerGrantedAt: timestamp("referrer_granted_at", { withTimezone: true }),
    referredGrantedAt: timestamp("referred_granted_at", { withTimezone: true }),
    /**
     * Stripe customer-balance credit for the referrer's month already landed.
     * Stays set when the ledger write fails so a retry cannot credit twice.
     */
    referrerStripeCreditedAt: timestamp("referrer_stripe_credited_at", {
      withTimezone: true,
    }),
    /**
     * Stripe customer-balance credit for the referred household's month
     * already landed. Stays set when the ledger write fails.
     */
    referredStripeCreditedAt: timestamp("referred_stripe_credited_at", {
      withTimezone: true,
    }),
    /**
     * Claim that this side uniquely owns the ledger increment and later
     * Stripe credit. Set before `grantReferralRewardMonth`. Cleared only
     * when the ledger refuses the month (cap), so a later year can retry.
     */
    referrerLedgerReservedAt: timestamp("referrer_ledger_reserved_at", {
      withTimezone: true,
    }),
    referredLedgerReservedAt: timestamp("referred_ledger_reserved_at", {
      withTimezone: true,
    }),
    /**
     * Ledger month was reserved and a Stripe credit is about to be (or was)
     * attempted. Used to reconcile a lost Stripe response after ~20 hours.
     */
    referrerStripeIntentAt: timestamp("referrer_stripe_intent_at", {
      withTimezone: true,
    }),
    referredStripeIntentAt: timestamp("referred_stripe_intent_at", {
      withTimezone: true,
    }),
  },
  (t) => [
    uniqueIndex("referral_attributions_referred_uidx").on(
      t.referredHouseholdId,
    ),
    index("referral_attributions_referrer_idx").on(t.referrerHouseholdId),
  ],
);

/**
 * OAuth hop for the invitation code. Keyed by a hash of the existing CSRF
 * token. No household, email, or address.
 */
export const referralOauthPending = pgTable(
  "referral_oauth_pending",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    code: text("code").notNull(),
    csrfHash: text("csrf_hash"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("referral_oauth_pending_csrf_idx").on(t.csrfHash)],
);

/**
 * Referral reward ledger: how many free months a household was credited per
 * calendar year. The captain-facing copy promises "Bis zu 12 Monate pro
 * Kalenderjahr"; this table is the counter behind that promise, so a credit
 * above the cap can be refused instead of being a promise the code cannot
 * hold. One row per household and year.
 */
export const referralRewardMonths = pgTable(
  "referral_reward_months",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: uuid("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    /** Calendar year the months were granted in (UTC). */
    calendarYear: integer("calendar_year").notNull(),
    monthsGranted: integer("months_granted").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("referral_reward_months_household_year_uidx").on(
      t.householdId,
      t.calendarYear,
    ),
  ],
);

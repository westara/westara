import {
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/** Immutable billing snapshots — service DB only (no RLS). */
export const householdBillingArchive = pgTable(
  "household_billing_archive",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: uuid("household_id").notNull(),
    ownerId: uuid("owner_id").notNull(),
    ownerEmail: text("owner_email"),
    householdName: text("household_name").notNull(),
    householdCreatedAt: timestamp("household_created_at", {
      withTimezone: true,
    }),
    archivedAt: timestamp("archived_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    archiveReason: text("archive_reason").notNull(),
    planId: text("plan_id").notNull(),
    billingMode: text("billing_mode").notNull(),
    stripeCustomerId: text("stripe_customer_id"),
    stripeSubscriptionId: text("stripe_subscription_id"),
    stripeCustomerIdSandbox: text("stripe_customer_id_sandbox"),
    stripeSubscriptionIdSandbox: text("stripe_subscription_id_sandbox"),
    subscriptionStatus: text("subscription_status"),
    currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }),
    paymentMethod: text("payment_method"),
    btcpayInvoiceId: text("btcpay_invoice_id"),
    supporterTier: text("supporter_tier").notNull(),
    supporterSince: timestamp("supporter_since", { withTimezone: true }),
    compedUntil: timestamp("comped_until", { withTimezone: true }),
    compedNote: text("comped_note"),
    signupTrialUsedAt: timestamp("signup_trial_used_at", {
      withTimezone: true,
    }),
    /** Copied from household_billing.first_paid_at. Null when that week is unknown. */
    firstPaidAt: timestamp("first_paid_at", { withTimezone: true }),
    billingUpdatedAt: timestamp("billing_updated_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("household_billing_archive_household_reason_uidx").on(
      t.householdId,
      t.archiveReason,
    ),
  ],
);

/** Immutable donation/payment events — service DB only (no RLS). */
export const billingDonationEventsArchive = pgTable(
  "billing_donation_events_archive",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sourceEventId: uuid("source_event_id").notNull(),
    householdId: uuid("household_id").notNull(),
    ownerId: uuid("owner_id").notNull(),
    householdName: text("household_name").notNull(),
    userId: uuid("user_id").notNull(),
    kind: text("kind").notNull(),
    stripeCheckoutSessionId: text("stripe_checkout_session_id"),
    stripePaymentIntentId: text("stripe_payment_intent_id"),
    stripeSubscriptionId: text("stripe_subscription_id"),
    amountCents: integer("amount_cents"),
    currency: text("currency"),
    status: text("status").notNull(),
    eventCreatedAt: timestamp("event_created_at", {
      withTimezone: true,
    }).notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    archivedAt: timestamp("archived_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    archiveReason: text("archive_reason").notNull(),
  },
  (t) => [
    uniqueIndex("billing_donation_events_archive_source_event_uidx").on(
      t.sourceEventId,
    ),
  ],
);

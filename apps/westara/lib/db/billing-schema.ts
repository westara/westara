import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { users } from "./auth-schema";
import { households } from "./domain-schema";
import { householdOwnerPolicies, householdOwnerReadPolicies } from "./rls";

export const billingDonationEvents = pgTable(
  "billing_donation_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: uuid("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "restrict" }),
    userId: uuid("user_id").notNull(),
    kind: text("kind").notNull(),
    stripeCheckoutSessionId: text("stripe_checkout_session_id"),
    stripePaymentIntentId: text("stripe_payment_intent_id"),
    stripeSubscriptionId: text("stripe_subscription_id"),
    amountCents: integer("amount_cents"),
    currency: text("currency"),
    status: text("status").notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (t) => [...householdOwnerPolicies(t.householdId)],
).enableRLS();

/**
 * Webhook idempotency — service DB only (no RLS).
 * `household_id` is set when the event metadata names a household, so Ops
 * can read that household's Stripe steps. Older rows stay null.
 */
export const billingStripeEvents = pgTable(
  "billing_stripe_events",
  {
    id: text("id").primaryKey(),
    type: text("type").notNull(),
    processedAt: timestamp("processed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    /** `processing` while a worker handles the event; `done` once acked. */
    status: text("status").notNull().default("done"),
    claimedAt: timestamp("claimed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    householdId: uuid("household_id"),
  },
  (t) => [index("billing_stripe_events_household_id_idx").on(t.householdId)],
);

/**
 * BTCPay invoice payment attempts — Domain SoT link for subscription activation.
 * Service writes; owners may select via RLS for status UI.
 */
export const billingBtcpayInvoices = pgTable(
  "billing_btcpay_invoices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: uuid("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "restrict" }),
    userId: uuid("user_id").notNull(),
    planId: text("plan_id").notNull(),
    kind: text("kind").notNull().default("checkout"),
    btcpayInvoiceId: text("btcpay_invoice_id").notNull(),
    amountCents: integer("amount_cents").notNull(),
    currency: text("currency").notNull().default("EUR"),
    status: text("status").notNull().default("pending"),
    checkoutUrl: text("checkout_url"),
    periodDays: integer("period_days").notNull().default(30),
    periodStart: timestamp("period_start", { withTimezone: true }),
    periodEnd: timestamp("period_end", { withTimezone: true }),
    metadata: jsonb("metadata"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    settledAt: timestamp("settled_at", { withTimezone: true }),
  },
  (t) => [
    ...householdOwnerPolicies(t.householdId),
    // One open attempt per household + plan + kind (checkout/renewal/plan_change).
    uniqueIndex("billing_btcpay_invoices_open_household_plan_kind_uidx")
      .on(t.householdId, t.planId, t.kind)
      .where(sql`${t.status} IN ('pending', 'processing')`),
  ],
).enableRLS();

/** BTCPay webhook idempotency — service DB only (no RLS). */
export const billingBtcpayEvents = pgTable("billing_btcpay_events", {
  id: text("id").primaryKey(),
  type: text("type").notNull(),
  invoiceId: text("invoice_id"),
  processedAt: timestamp("processed_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/**
 * Invoices and credit notes. One number sequence for Stripe and BTCPay.
 * Service writes. Owners may read. Household delete keeps the row.
 */
export const billingTaxDocuments = pgTable(
  "billing_tax_documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: uuid("household_id").references(() => households.id, {
      onDelete: "set null",
    }),
    kind: text("kind").notNull(),
    seq: bigint("seq", { mode: "number" }).notNull(),
    number: text("number").notNull(),
    rail: text("rail").notNull(),
    sourceId: text("source_id").notNull(),
    currency: text("currency").notNull().default("eur"),
    netCents: integer("net_cents").notNull(),
    vatCents: integer("vat_cents").notNull(),
    grossCents: integer("gross_cents").notNull(),
    vatRateBps: integer("vat_rate_bps").notNull(),
    periodStart: timestamp("period_start", { withTimezone: true }),
    periodEnd: timestamp("period_end", { withTimezone: true }),
    evidenceAKind: text("evidence_a_kind"),
    evidenceACountry: text("evidence_a_country"),
    evidenceBKind: text("evidence_b_kind"),
    evidenceBCountry: text("evidence_b_country"),
    relatedDocumentId: uuid("related_document_id"),
    stripeCreditNoteId: text("stripe_credit_note_id"),
    issuedAt: timestamp("issued_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    ...householdOwnerReadPolicies(t.householdId),
    uniqueIndex("billing_tax_documents_seq_uidx").on(t.seq),
    uniqueIndex("billing_tax_documents_number_uidx").on(t.number),
    uniqueIndex("billing_tax_documents_source_uidx").on(
      t.rail,
      t.kind,
      t.sourceId,
    ),
    index("billing_tax_documents_household_id_idx").on(t.householdId),
  ],
).enableRLS();

/**
 * SaaS commercial offers — plan presentation + Stripe price wiring.
 * Service / owner connection only (no RLS). Managed from Captain Ops.
 */
export const billingOffers = pgTable("billing_offers", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  planId: text("plan_id").notNull(),
  interval: text("interval").notNull().default("both"),
  stripePriceIdMonthly: text("stripe_price_id_monthly"),
  stripePriceIdYearly: text("stripe_price_id_yearly"),
  displayPriceEn: text("display_price_en"),
  displayPriceDe: text("display_price_de"),
  benefitLineEn: text("benefit_line_en"),
  benefitLineDe: text("benefit_line_de"),
  ctaLabelEn: text("cta_label_en"),
  ctaLabelDe: text("cta_label_de"),
  badge: text("badge"),
  trialDaysOverride: integer("trial_days_override"),
  visibility: text("visibility").notNull().default("public"),
  status: text("status").notNull().default("draft"),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  publishedBy: uuid("published_by").references(() => users.id, {
    onDelete: "set null",
  }),
});

/**
 * Time-boxed marketing campaigns wrapping offers + surfaces + tracking.
 * Service / owner connection only (no RLS). Managed from Captain Ops.
 */
export const billingCampaigns = pgTable("billing_campaigns", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  hypothesis: text("hypothesis"),
  startsAt: timestamp("starts_at", { withTimezone: true }),
  endsAt: timestamp("ends_at", { withTimezone: true }),
  offerIds: jsonb("offer_ids").$type<string[]>().notNull().default([]),
  surfaces: jsonb("surfaces").$type<string[]>().notNull().default([]),
  audience: text("audience").notNull().default("all"),
  utmCampaign: text("utm_campaign"),
  promoCode: text("promo_code"),
  stripeCouponId: text("stripe_coupon_id"),
  successMetric: text("success_metric"),
  status: text("status").notNull().default("draft"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  publishedBy: uuid("published_by").references(() => users.id, {
    onDelete: "set null",
  }),
});

/**
 * §312k cancellation declaration. Owner/service connection only.
 * FORCE RLS, no policies, revoked from captain_app — same posture as contact.
 */
export const contractCancellations = pgTable("contract_cancellations", {
  id: uuid("id").primaryKey().defaultRandom(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  locale: text("locale").notNull(),
  kind: text("kind").notNull(),
  reason: text("reason"),
  accountName: text("account_name").notNull(),
  accountEmail: text("account_email").notNull(),
  confirmationEmail: text("confirmation_email").notNull(),
  planChoice: text("plan_choice").notNull(),
  timing: text("timing").notNull(),
  requestedEndOn: date("requested_end_on"),
  householdId: uuid("household_id").references(() => households.id, {
    onDelete: "set null",
  }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  stripeSubscriptionId: text("stripe_subscription_id"),
  contractEndAt: timestamp("contract_end_at", { withTimezone: true }),
  endDateKnown: boolean("end_date_known").notNull().default(false),
  status: text("status").notNull(),
  confirmationSentAt: timestamp("confirmation_sent_at", { withTimezone: true }),
  ipHash: text("ip_hash"),
});

/**
 * Single-use confirm link for a §312k declaration.
 * Service connection only. FORCE RLS, no policies, revoked from captain_app.
 * The hash is the only secret stored. No caller-supplied address.
 */
export const cancellationConfirmTokens = pgTable(
  "cancellation_confirm_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    cancellationId: uuid("cancellation_id")
      .notNull()
      .references(() => contractCancellations.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("cancellation_confirm_tokens_hash_uidx").on(table.tokenHash),
    index("cancellation_confirm_tokens_cancellation_idx").on(
      table.cancellationId,
    ),
  ],
);

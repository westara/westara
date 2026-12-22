import {
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import { households } from "./domain-schema";
import { householdOwnerPolicies } from "./rls";

export const householdBilling = pgTable(
  "household_billing",
  {
    householdId: uuid("household_id")
      .primaryKey()
      .references(() => households.id, { onDelete: "restrict" }),
    planId: text("plan_id").notNull().default("sovereign_full"),
    billingMode: text("billing_mode").notNull().default("none"),
    stripeCustomerId: text("stripe_customer_id"),
    stripeSubscriptionId: text("stripe_subscription_id"),
    /** Sandbox-mode customer. Never read while the account mode is live. */
    stripeCustomerIdSandbox: text("stripe_customer_id_sandbox"),
    /** Sandbox-mode subscription. Never read while the account mode is live. */
    stripeSubscriptionIdSandbox: text("stripe_subscription_id_sandbox"),
    subscriptionStatus: text("subscription_status"),
    currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }),
    /** Last successful rail: stripe | btcpay */
    paymentMethod: text("payment_method"),
    /** Last open or settled BTCPay invoice id (denorm for lookup). */
    btcpayInvoiceId: text("btcpay_invoice_id"),
    supporterTier: text("supporter_tier").notNull().default("none"),
    supporterSince: timestamp("supporter_since", { withTimezone: true }),
    compedUntil: timestamp("comped_until", { withTimezone: true }),
    compedNote: text("comped_note"),
    /** Set when the household received the product Solo signup trial. */
    signupTrialUsedAt: timestamp("signup_trial_used_at", {
      withTimezone: true,
    }),
    /**
     * First successful SaaS card payment. Written once, while null, from
     * the subscription's first paid invoice. Later invoices do not move it.
     * Null means the paid week is unknown.
     */
    firstPaidAt: timestamp("first_paid_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [...householdOwnerPolicies(t.householdId)],
).enableRLS();

export const householdEntitlementOverrides = pgTable(
  "household_entitlement_overrides",
  {
    householdId: uuid("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    entitlementKey: text("entitlement_key").notNull(),
    value: jsonb("value").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.householdId, t.entitlementKey] }),
    ...householdOwnerPolicies(t.householdId),
  ],
).enableRLS();

import "server-only";

import { createHash } from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";

import { getStripeClient, stripeIdMode } from "@/lib/billing/stripe-client";
import {
  resolveStripeAccountMode,
  type StripeAccountMode,
} from "@/lib/billing/stripe-mode";
import {
  isSandboxCheckoutEmailAllowed,
  stripeCustomerIdField,
} from "@/lib/billing/stripe-mode-ids";
import { section19InvoiceNote } from "@/lib/billing/tax-document-shared";
import { withServiceDb } from "@/lib/db";
import { householdBilling } from "@/lib/db/entitlements-schema";

/**
 * Put the §19 UStG sentence on future invoices for this customer.
 * Checkout cannot set an invoice footer on `subscription_data`, so the
 * customer footer is what the first invoice copies.
 */
export async function stampSection19InvoiceFooter(
  customerId: string,
  locale: string | null | undefined,
): Promise<void> {
  await resolveStripeAccountMode();
  await getStripeClient().customers.update(customerId, {
    invoice_settings: { footer: section19InvoiceNote(locale) },
  });
}

/** Window in which a repeated identical Stripe create collapses to one object. */
export const STRIPE_IDEMPOTENCY_BUCKET_MS = 5 * 60 * 1000;

function idempotencyBucket(now: Date): number {
  return Math.floor(now.getTime() / STRIPE_IDEMPOTENCY_BUCKET_MS);
}

/**
 * Stripe rejects a reused key with different params, so the key also carries a
 * digest of the request body: identical double-submits dedupe, edits do not error.
 */
export function buildStripeIdempotencyKey(
  scope: string,
  parts: ReadonlyArray<string>,
  params: unknown,
  now: Date = new Date(),
): string {
  const digest = createHash("sha256")
    .update(JSON.stringify(params))
    .digest("hex")
    .slice(0, 16);
  return [scope, ...parts, String(idempotencyBucket(now)), digest].join(":");
}

/**
 * Returns the household's Stripe customer, creating and persisting it first
 * when none is stored. Serialized per household so concurrent first checkouts
 * share one customer.
 */
export async function ensureStripeCustomerForHousehold(input: {
  householdId: string;
  userId: string;
  email: string | null;
}): Promise<string> {
  await resolveStripeAccountMode();
  const mode = stripeIdMode();
  if (mode === "sandbox" && !isSandboxCheckoutEmailAllowed(input.email)) {
    throw new Error("SANDBOX_CHECKOUT_NOT_ALLOWED");
  }
  const customerField = stripeCustomerIdField(mode);
  return withServiceDb(async (db) =>
    db.transaction(async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext(${`stripe-customer:${input.householdId}`}))`,
      );

      const [row] = await tx
        .select({
          stripeCustomerId: householdBilling.stripeCustomerId,
          stripeCustomerIdSandbox: householdBilling.stripeCustomerIdSandbox,
        })
        .from(householdBilling)
        .where(eq(householdBilling.householdId, input.householdId))
        .limit(1);
      const existing = row?.[customerField]?.trim();
      if (existing) return existing;

      const params = {
        ...(input.email ? { email: input.email } : {}),
        metadata: {
          deployment: "saas",
          household_id: input.householdId,
          user_id: input.userId,
        },
      };
      const customer = await getStripeClient().customers.create(params, {
        idempotencyKey: buildStripeIdempotencyKey(
          "saas-customer",
          [input.householdId],
          params,
        ),
      });

      await tx
        .update(householdBilling)
        .set({ [customerField]: customer.id, updatedAt: new Date() })
        .where(
          and(
            eq(householdBilling.householdId, input.householdId),
            isNull(householdBilling[customerField]),
          ),
        );
      return customer.id;
    }),
  );
}

/** Persist a customer id the subscription still owns after the stored id was stale. */
export async function rememberStripeCustomerId(input: {
  householdId: string;
  mode: StripeAccountMode;
  customerId: string;
}): Promise<void> {
  const customerId = input.customerId.trim();
  if (!customerId) return;
  const field = stripeCustomerIdField(input.mode);
  await withServiceDb(async (db) =>
    db
      .update(householdBilling)
      .set({ [field]: customerId, updatedAt: new Date() })
      .where(eq(householdBilling.householdId, input.householdId)),
  );
}

import "server-only";

import { eq } from "drizzle-orm";

import { getStripeClient } from "@/lib/billing/stripe-client";
import { withConsistentStripeAccountMode } from "@/lib/billing/stripe-mode";
import { stripeIdForMode } from "@/lib/billing/stripe-mode-ids";
import { withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { households } from "@/lib/db/domain-schema";
import { householdBilling } from "@/lib/db/entitlements-schema";
import { logger } from "@/lib/logger";

/** Nobody waits for this, and nothing repeats it later. */
const PATIENT = { maxNetworkRetries: 4 };

const plain = (email: string | null) => email?.trim().toLowerCase();

/** Stripe's own words can hold the address, so only its codes are logged. */
function stripeErrorCodes(error: unknown) {
  const { type, code } = (error ?? {}) as { type?: unknown; code?: unknown };
  return {
    type: typeof type === "string" ? type : "unknown",
    code: typeof code === "string" ? code : null,
  };
}

/**
 * After a confirmed email change. Invoices go to the address stored at Stripe,
 * which is set once, when the customer is created. Only the previous sign-in
 * email is replaced: any other address was chosen in Stripe's portal and stays.
 */
export async function moveStripeCustomerEmail(input: {
  userId: string;
  previousEmail: string;
}): Promise<void> {
  const owned = await withServiceDb((db) =>
    db
      .select({
        householdId: households.id,
        email: users.email,
        stripeCustomerId: householdBilling.stripeCustomerId,
        stripeCustomerIdSandbox: householdBilling.stripeCustomerIdSandbox,
      })
      .from(households)
      .innerJoin(
        householdBilling,
        eq(householdBilling.householdId, households.id),
      )
      .innerJoin(users, eq(users.id, households.ownerId))
      .where(eq(households.ownerId, input.userId)),
  );
  const paying = owned.filter(
    (row) => row.stripeCustomerId || row.stripeCustomerIdSandbox,
  );
  if (paying.length === 0) return;

  await withConsistentStripeAccountMode(async (mode) => {
    const { customers } = getStripeClient();
    for (const row of paying) {
      const customerId = stripeIdForMode(row, mode, "customer");
      if (!customerId) continue;
      const { householdId, email } = row;
      try {
        const customer = await customers.retrieve(customerId, {}, PATIENT);
        if (customer.deleted) continue;
        if (plain(customer.email) !== plain(input.previousEmail)) continue;
        await customers.update(customerId, { email }, PATIENT);
        logger.info("billing.stripe_customer.email_moved", { householdId });
      } catch (error) {
        logger.error("billing.stripe_customer.email_move_failed", {
          householdId,
          ...stripeErrorCodes(error),
        });
      }
    }
  });
}

/**
 * A confirmed new sign-in email reaches the owner's Stripe customer. Real
 * tables, Stripe is a stub. Skips when DATABASE_URL is unset. Synthetic people.
 */
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { moveStripeCustomerEmail } from "@/lib/billing/stripe-customer-email";
import { withServiceDb } from "@/lib/db";
import { profiles, users } from "@/lib/db/auth-schema";
import { households } from "@/lib/db/domain-schema";
import { householdBilling } from "@/lib/db/entitlements-schema";
import { logger } from "@/lib/logger";

const stripe = vi.hoisted(() => ({
  mode: "live" as "live" | "sandbox",
  modeReads: 0,
  customers: new Map<string, { email: string | null; deleted?: boolean }>(),
  failing: new Set<string>(),
}));
vi.mock("@/lib/billing/stripe-mode", () => ({
  withConsistentStripeAccountMode: async (
    fn: (mode: string) => Promise<unknown>,
  ) => {
    stripe.modeReads += 1;
    return fn(stripe.mode);
  },
}));
vi.mock("@/lib/billing/stripe-client", () => ({
  getStripeClient: () => ({
    customers: {
      retrieve: async (id: string) => {
        const customer = stripe.customers.get(id);
        if (stripe.failing.has(id) || !customer) {
          throw Object.assign(new Error(`Invalid email address: ${OLD_HINT}`), {
            type: "StripeInvalidRequestError",
            code: "email_invalid",
          });
        }
        return { id, ...customer };
      },
      update: async (id: string, input: { email: string }) => {
        stripe.customers.set(id, { email: input.email });
      },
    },
  }),
}));

const OLD_HINT = "someone@example.com";
const hasDb = Boolean(process.env.DATABASE_URL?.trim());

describe.skipIf(!hasDb)("the Stripe customer after an email change", () => {
  const people: string[] = [];
  const homes: string[] = [];
  let previousEmail = "";
  let newEmail = "";
  let userId = "";

  async function person(email: string) {
    const id = await withServiceDb(async (db) => {
      const [row] = await db
        .insert(users)
        .values({ email, emailVerified: new Date() })
        .returning({ id: users.id });
      if (!row) throw new Error("expected a row");
      await db
        .insert(profiles)
        .values({ id: row.id, displayName: "Vitest" })
        .onConflictDoNothing();
      return row.id;
    });
    people.push(id);
    return id;
  }

  async function household(
    ownerId: string,
    ids: { live?: string; sandbox?: string } = {},
  ) {
    await withServiceDb(async (db) => {
      const [row] = await db
        .insert(households)
        .values({ name: "Vitest", ownerId })
        .returning({ id: households.id });
      if (!row) throw new Error("expected a row");
      homes.push(row.id);
      await db.insert(householdBilling).values({
        householdId: row.id,
        planId: "saas_pro",
        stripeCustomerId: ids.live ?? null,
        stripeCustomerIdSandbox: ids.sandbox ?? null,
      });
    });
  }

  const move = () => moveStripeCustomerEmail({ userId, previousEmail });
  const at = (id: string) => stripe.customers.get(id)?.email;

  beforeEach(async () => {
    previousEmail = `vitest-old-${randomUUID()}@example.com`;
    newEmail = `vitest-new-${randomUUID()}@example.com`;
    userId = await person(newEmail);
    Object.assign(stripe, { mode: "live", modeReads: 0 });
    stripe.customers.clear();
    stripe.failing.clear();
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    await withServiceDb(async (db) => {
      for (const id of homes.splice(0)) {
        await db
          .delete(householdBilling)
          .where(eq(householdBilling.householdId, id));
        await db.delete(households).where(eq(households.id, id));
      }
      await db.delete(users).where(inArray(users.id, people.splice(0)));
    });
  });

  it("gets the new address in place of the old one", async () => {
    stripe.customers.set("cus_a", { email: previousEmail.toUpperCase() });
    await household(userId, { live: "cus_a" });
    await move();
    expect(at("cus_a")).toBe(newEmail);
  });

  it("keeps a billing address somebody chose at Stripe", async () => {
    stripe.customers.set("cus_a", { email: "books@example.org" });
    await household(userId, { live: "cus_a" });
    await move();
    expect(at("cus_a")).toBe("books@example.org");
  });

  it("leaves a household alone that belongs to somebody else", async () => {
    const other = await person(`vitest-${randomUUID()}@example.com`);
    stripe.customers.set("cus_other", { email: previousEmail });
    await household(other, { live: "cus_other" });
    await move();
    expect(at("cus_other")).toBe(previousEmail);
  });

  it("does not ask for Stripe when nobody ever paid", async () => {
    await household(userId);
    await move();
    expect(stripe.modeReads).toBe(0);
  });

  it("uses only the customer of the mode that is on", async () => {
    stripe.customers.set("cus_live", { email: previousEmail });
    stripe.customers.set("cus_test", { email: previousEmail });
    await household(userId, { live: "cus_live", sandbox: "cus_test" });
    stripe.mode = "sandbox";
    await move();
    expect(at("cus_test")).toBe(newEmail);
    expect(at("cus_live")).toBe(previousEmail);
  });

  it("goes on after an error and logs no address", async () => {
    const error = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    stripe.failing.add("cus_a");
    stripe.customers.set("cus_b", { email: previousEmail });
    await household(userId, { live: "cus_a" });
    await household(userId, { live: "cus_b" });
    await move();
    expect(at("cus_b")).toBe(newEmail);
    expect(error).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(error.mock.calls)).toContain("email_invalid");
    expect(JSON.stringify(error.mock.calls)).not.toContain("@");
  });

  it("skips a customer that was deleted at Stripe", async () => {
    stripe.customers.set("cus_a", { email: previousEmail, deleted: true });
    await household(userId, { live: "cus_a" });
    await move();
    expect(at("cus_a")).toBe(previousEmail);
  });
});

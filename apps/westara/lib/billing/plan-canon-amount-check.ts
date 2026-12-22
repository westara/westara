import "server-only";

import { marketingPaidPlanAmounts } from "@captain/marketing-shared/plans-content-shared";

import { stripeUnitAmountMismatchesCanon } from "@/lib/billing/in-app-plan-amounts-shared";
import { getStripeClient } from "@/lib/billing/stripe-client";
import { logger } from "@/lib/logger";

/** Per-retrieve bound for this read-only check. Not the Stripe client default. */
export const STRIPE_CANON_PRICE_RETRIEVE_TIMEOUT_MS = 1500;

const SUCCESS_TTL_MS = 60 * 60 * 1000;
const ERROR_TTL_MS = 5 * 60 * 1000;

type CachedStripeAmount = {
  unitAmount: number | null;
  currency: string | null;
};

type StripePriceCacheEntry =
  | { kind: "ok"; expiresAt: number; amount: CachedStripeAmount }
  | { kind: "error"; expiresAt: number };

const stripePriceAmountCache = new Map<string, StripePriceCacheEntry>();
const stripePriceAmountInflight = new Map<
  string,
  Promise<CachedStripeAmount | null>
>();

let readClock: () => number = () => Date.now();

export function setStripePriceAmountCacheClockForTests(
  clock: (() => number) | null,
): void {
  readClock = clock ?? (() => Date.now());
}

export function resetStripePriceAmountCacheForTests(): void {
  stripePriceAmountCache.clear();
  stripePriceAmountInflight.clear();
  readClock = () => Date.now();
}

function readFreshCache(priceId: string): StripePriceCacheEntry | null {
  const entry = stripePriceAmountCache.get(priceId);
  if (!entry) return null;
  if (entry.expiresAt <= readClock()) {
    stripePriceAmountCache.delete(priceId);
    return null;
  }
  return entry;
}

/**
 * Read one price. Success is cached for an hour, a failed read for five
 * minutes. This path only retrieves; it never creates or updates a price.
 */
async function retrieveStripePriceAmount(
  priceId: string,
): Promise<CachedStripeAmount | null> {
  const cached = readFreshCache(priceId);
  if (cached?.kind === "ok") return cached.amount;
  if (cached?.kind === "error") return null;

  const pending = stripePriceAmountInflight.get(priceId);
  if (pending) return pending;

  const request = loadStripePriceAmount(priceId);
  stripePriceAmountInflight.set(priceId, request);
  try {
    return await request;
  } finally {
    if (stripePriceAmountInflight.get(priceId) === request) {
      stripePriceAmountInflight.delete(priceId);
    }
  }
}

async function loadStripePriceAmount(
  priceId: string,
): Promise<CachedStripeAmount | null> {
  try {
    const client = getStripeClient();
    const price = await client.prices.retrieve(priceId, undefined, {
      timeout: STRIPE_CANON_PRICE_RETRIEVE_TIMEOUT_MS,
      maxNetworkRetries: 0,
    });
    const amount: CachedStripeAmount = {
      unitAmount: price.unit_amount,
      currency: price.currency,
    };
    stripePriceAmountCache.set(priceId, {
      kind: "ok",
      expiresAt: readClock() + SUCCESS_TTL_MS,
      amount,
    });
    return amount;
  } catch {
    stripePriceAmountCache.set(priceId, {
      kind: "error",
      expiresAt: readClock() + ERROR_TTL_MS,
    });
    return null;
  }
}

export async function warnIfStripePricesDivergeFromCanon(
  prices: readonly {
    planId: string;
    interval: "month" | "year";
    priceId: string | null | undefined;
  }[],
): Promise<void> {
  const rows = prices.flatMap((row) => {
    const priceId = row.priceId?.trim() ?? "";
    if (!priceId) return [];
    const canon = marketingPaidPlanAmounts(row.planId);
    if (!canon) return [];
    const canonAmountMinor =
      row.interval === "year" ? canon.yearlyMinor : canon.monthlyMinor;
    return [
      {
        planId: row.planId,
        interval: row.interval,
        priceId,
        canonAmountMinor,
        canonCurrency: canon.currency,
      },
    ];
  });

  await Promise.allSettled(
    rows.map(async (row) => {
      const live = await retrieveStripePriceAmount(row.priceId);
      if (!live || live.unitAmount == null) return;
      if (
        !stripeUnitAmountMismatchesCanon({
          stripeAmountMinor: live.unitAmount,
          stripeCurrency: live.currency,
          canonAmountMinor: row.canonAmountMinor,
          canonCurrency: row.canonCurrency,
        })
      ) {
        return;
      }
      logger.warn("billing.plans.canon_amount_mismatch", {
        planId: row.planId,
        interval: row.interval,
        stripeAmountMinor: live.unitAmount,
        stripeCurrency: live.currency,
        canonAmountMinor: row.canonAmountMinor,
        canonCurrency: row.canonCurrency,
      });
    }),
  );
}

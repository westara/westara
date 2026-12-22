import "server-only";

import Stripe from "stripe";

import {
  getStripeMode,
  readStripeAccountMode,
  runWithPinnedStripeAccountMode,
  type StripeAccountMode,
  StripeModeConfigError,
} from "@/lib/billing/stripe-mode";
import { stripeSecretKeyClass } from "@/lib/ops/stripe-links-shared";

const STRIPE_API_VERSION = "2026-12-16.endive" as const;

type CachedClient = { secretKey: string; client: Stripe };

const clients = new Map<StripeAccountMode, CachedClient>();

/** Webhook handling for the mode that signed the event, not the Ops selection. */
export function runWithStripeAccountMode<T>(
  mode: StripeAccountMode,
  fn: () => Promise<T>,
): Promise<T> {
  return runWithPinnedStripeAccountMode(mode, fn);
}

function clientFor(mode: StripeAccountMode): Stripe {
  const { secretKey } = getStripeMode(mode);
  const keyClass = stripeSecretKeyClass(secretKey);
  const expected = mode === "sandbox" ? "test" : "live";
  if (keyClass !== expected) {
    throw new StripeModeConfigError(mode, ["secretKey"]);
  }
  const cached = clients.get(mode);
  if (cached && cached.secretKey === secretKey) return cached.client;
  const client = new Stripe(secretKey, {
    apiVersion: STRIPE_API_VERSION,
    typescript: true,
  });
  clients.set(mode, { secretKey, client });
  return client;
}

/**
 * Event mode when a webhook set one, otherwise the loaded Ops mode.
 * Throws when neither is available — never assumes live.
 */
export function stripeIdMode(): StripeAccountMode {
  return readStripeAccountMode();
}

export function getStripeClient(): Stripe {
  return clientFor(stripeIdMode());
}

export function isStripeSignatureVerificationError(error: unknown): boolean {
  return error instanceof Stripe.errors.StripeSignatureVerificationError;
}

/** Test helper — reset singleton between Vitest cases. */
export function resetStripeClientForTests(): void {
  clients.clear();
}

/**
 * Guards for the unauthenticated aggregator POST callback.
 *
 * `sig` is an HMAC over the connection id, stamped on the callback URL we hand
 * to the vendor. A failure status may only revoke a consent that is still
 * waiting for its callback, and only with a valid `sig` or the owner's session.
 *
 * Pure — pass `authSecret()` at call sites.
 */

import { createHmac, timingSafeEqual } from "node:crypto";

import type { AggregationVendorCallbackOutcome } from "@/lib/captain/account-aggregation/account-aggregation-schemas-shared";

const PURPOSE = "bank_ais_callback";

export const BANK_AIS_CALLBACK_SIGNATURE_PARAM = "sig";

export function signBankAisCallbackConnection(
  connectionId: string,
  secret: string,
): string {
  return createHmac("sha256", secret)
    .update(`${PURPOSE}:${connectionId}`)
    .digest("base64url");
}

export function verifyBankAisCallbackSignature(
  connectionId: string,
  signature: string | null | undefined,
  secret: string,
): boolean {
  const provided = signature?.trim();
  if (!provided) return false;
  const expected = Buffer.from(
    signBankAisCallbackConnection(connectionId, secret),
    "utf8",
  );
  const actual = Buffer.from(provided, "utf8");
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

export function withBankAisCallbackSignature(
  redirectUrl: string,
  connectionId: string,
  secret: string,
): string {
  const url = new URL(redirectUrl);
  url.searchParams.set(
    BANK_AIS_CALLBACK_SIGNATURE_PARAM,
    signBankAisCallbackConnection(connectionId, secret),
  );
  return url.toString();
}

export type BankAisVendorCallbackAction = "noop" | "fail" | "complete";

export function resolveBankAisVendorCallbackAction(input: {
  outcome: AggregationVendorCallbackOutcome;
  needsCallbackComplete: boolean;
  failureAuthorized: boolean;
}): BankAisVendorCallbackAction {
  if (input.outcome === "ignore" || !input.needsCallbackComplete) return "noop";
  if (input.outcome === "failed") {
    return input.failureAuthorized ? "fail" : "noop";
  }
  return "complete";
}

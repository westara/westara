import "server-only";

import { resolveUsdEurRateForMark } from "@/lib/captain/fx/fx-service";
import {
  decideSharedPriceWrite,
  type SharedPriceReferenceRow,
} from "@/lib/captain/pricing/shared-price-guard-shared";
import { fetchXbtReferenceSnapshot } from "@/lib/captain/pricing/xbt-live-client";
import {
  XBT_LIVE_SOURCE,
  xbtPriceIsMislabeledBitcoin,
} from "@/lib/captain/pricing/xbt-live-shared";
import { logger } from "@/lib/logger";

/** Save-time xbt.live fetch. The price cron keeps its own longer client timeout. */
export const XBT_ON_ADD_TIMEOUT_MS = 4_000;

export type XbtLiveMarkResult =
  | {
      status: "write";
      priceEur: number;
      referenceDate: string;
      usdEur: number;
    }
  | { status: "missing_reference" }
  | { status: "missing_fx" }
  | {
      status: "rejected";
      priceEur: number;
      reason: "invalid" | "implausible_jump";
      previousPrice: number | null;
    };

/**
 * xbt.live daily reference in EUR. Same USD→EUR rate and shared-row
 * plausibility guard as the price cron. Never calls another vendor.
 * Null-shaped misses do not throw.
 */
export async function fetchGuardedXbtLiveEurMark(input: {
  existing: SharedPriceReferenceRow | null;
}): Promise<XbtLiveMarkResult> {
  let reference: Awaited<
    ReturnType<typeof fetchXbtReferenceSnapshot>
  >["reference"];
  let skipReason: "http_status" | "parse" | "not_found" | null = "parse";
  try {
    const snapshot = await fetchXbtReferenceSnapshot();
    reference = snapshot.reference;
    skipReason = snapshot.skipReason;
  } catch (error) {
    logger.warn("pricing.xbt_live.mark_skipped", {
      reason: "http_status",
      error: error instanceof Error ? error.message : String(error),
    });
    return { status: "missing_reference" };
  }
  if (!reference) {
    logger.warn("pricing.xbt_live.mark_skipped", {
      reason: skipReason ?? "parse",
    });
    return { status: "missing_reference" };
  }
  let usdEur: number | null;
  try {
    usdEur = await resolveUsdEurRateForMark();
  } catch (error) {
    logger.warn("pricing.xbt_live.mark_skipped", {
      reason: "fx",
      error: error instanceof Error ? error.message : String(error),
    });
    return { status: "missing_fx" };
  }
  if (usdEur == null) {
    logger.warn("pricing.xbt_live.mark_skipped", { reason: "fx" });
    return { status: "missing_fx" };
  }
  const priceEur = reference.priceUsd * usdEur;
  const decision = decideSharedPriceWrite({
    nextPrice: priceEur,
    changePct: null,
    existing: input.existing,
    expectedSource: XBT_LIVE_SOURCE,
  });
  const mislabeledBitcoin =
    decision.action === "reject" &&
    decision.reason === "implausible_jump" &&
    decision.previousPrice != null &&
    xbtPriceIsMislabeledBitcoin(decision.previousPrice, priceEur);
  if (decision.action !== "write" && !mislabeledBitcoin) {
    logger.warn("pricing.xbt_live.mark_skipped", { reason: "rejected" });
    return {
      status: "rejected",
      priceEur,
      reason: decision.reason,
      previousPrice: decision.previousPrice,
    };
  }
  return {
    status: "write",
    priceEur,
    referenceDate: reference.date,
    usdEur,
  };
}

/** Resolves null when `work` is still pending after `ms`. Does not throw. */
export function withXbtOnAddDeadline<T>(
  work: Promise<T>,
  ms: number = XBT_ON_ADD_TIMEOUT_MS,
): Promise<T | null> {
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      logger.warn("pricing.xbt_live.mark_skipped", { reason: "timeout" });
      resolve(null);
    }, ms);
    work.then(
      (value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        logger.warn("pricing.xbt_live.mark_skipped", {
          reason: "http_status",
          error: error instanceof Error ? error.message : String(error),
        });
        resolve(null);
      },
    );
  });
}

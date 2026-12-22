/**
 * Client-safe Logo.dev ops posture.
 * Counts and a configured flag only — no secret, no payee, no image bytes.
 */

import type { LogoDevUsageToday } from "@/lib/captain/merchants/merchant-logo-budget-shared";
import type { OpsHealthStatus } from "@/lib/ops/platform-health-shared";

export type MerchantLogoOpsReport = {
  generatedAt: string;
  status: OpsHealthStatus;
  detail: string;
  secretConfigured: boolean;
  /** Transaction beta key. Bank lines stay on the category icon without it. */
  transactionConfigured: boolean;
  /** False when the cache table could not be read. Counts are then zero. */
  cacheAvailable: boolean;
  readyCount: number;
  missingCount: number;
  otherCount: number;
  lastFetchedAt: string | null;
  /**
   * Cleaned names still open in the pin queue.
   * Null when that table could not be read. Zero is a quiet queue.
   * This does not change `status`.
   */
  openCount: number | null;
  /** Today's Logo.dev spend per kind (UTC day). Empty when unread. */
  usage?: LogoDevUsageToday[];
};

export function deriveMerchantLogoOpsReport(input: {
  generatedAt: string;
  secretConfigured: boolean;
  transactionConfigured: boolean;
  cacheAvailable: boolean;
  readyCount: number;
  missingCount: number;
  otherCount: number;
  lastFetchedAt: string | null;
  /** Null when the queue could not be read. */
  openCount?: number | null;
  usage?: LogoDevUsageToday[];
}): MerchantLogoOpsReport {
  const counts = `${input.readyCount} ready · ${input.missingCount} missing`;
  let status: OpsHealthStatus = "ok";
  let detail: string;

  if (!input.secretConfigured && !input.cacheAvailable) {
    status = "warn";
    detail = "Secret unset · cache unread";
  } else if (!input.secretConfigured) {
    status = "warn";
    detail = "Secret unset — bookings keep the category icon";
  } else if (!input.cacheAvailable) {
    status = "warn";
    detail = "Secret set · cache unread";
  } else if (!input.transactionConfigured) {
    status = "warn";
    detail =
      "Image secret set · Transaction key unset — a card slip keeps the category icon";
  } else if (input.otherCount > 0) {
    status = "warn";
    detail = `Secret set · ${counts} · ${input.otherCount} other`;
  } else if (input.readyCount === 0 && input.missingCount === 0) {
    detail =
      "Secret set · cache empty — bookings keep the category icon until a domain is fetched";
  } else {
    detail = `Secret set · ${counts}`;
  }

  return {
    generatedAt: input.generatedAt,
    status,
    detail,
    secretConfigured: input.secretConfigured,
    transactionConfigured: input.transactionConfigured,
    cacheAvailable: input.cacheAvailable,
    readyCount: input.readyCount,
    missingCount: input.missingCount,
    otherCount: input.otherCount,
    lastFetchedAt: input.cacheAvailable ? input.lastFetchedAt : null,
    openCount: input.openCount ?? null,
    usage: input.usage ?? [],
  };
}

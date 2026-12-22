import "server-only";

/**
 * Structured BTC watch-only logs — always include feature + optional runId.
 * Grep: `btc_watch.` on Vercel / log drains.
 */

import { logger } from "@/lib/logger";

export type BtcWatchLogFields = {
  runId?: string;
  connectionId?: string;
  accountId?: string;
  userId?: string;
  phase?: string;
  [key: string]: unknown;
};

function base(fields: BtcWatchLogFields): Record<string, unknown> {
  const out: Record<string, unknown> = { feature: "btc_watch" };
  if (fields.runId) {
    out.runId = fields.runId;
    out.runIdShort = String(fields.runId).replace(/-/g, "").slice(0, 12);
  }
  if (fields.connectionId) {
    out.connectionId = String(fields.connectionId).slice(0, 8);
  }
  if (fields.accountId) {
    out.accountId = String(fields.accountId).slice(0, 8);
  }
  // Never log full userId — short prefix only for correlation
  if (fields.userId) {
    out.userId = String(fields.userId).slice(0, 8);
  }
  for (const [k, v] of Object.entries(fields)) {
    if (
      k === "runId" ||
      k === "connectionId" ||
      k === "accountId" ||
      k === "userId"
    ) {
      continue;
    }
    out[k] = v;
  }
  return out;
}

export function btcWatchLogInfo(
  event: string,
  fields: BtcWatchLogFields = {},
): void {
  logger.info(
    event.startsWith("btc_watch.") ? event : `btc_watch.${event}`,
    base(fields),
  );
}

export function btcWatchLogWarn(
  event: string,
  fields: BtcWatchLogFields = {},
): void {
  logger.warn(
    event.startsWith("btc_watch.") ? event : `btc_watch.${event}`,
    base(fields),
  );
}

export function btcWatchLogError(
  event: string,
  fields: BtcWatchLogFields = {},
): void {
  logger.error(
    event.startsWith("btc_watch.") ? event : `btc_watch.${event}`,
    base(fields),
  );
}

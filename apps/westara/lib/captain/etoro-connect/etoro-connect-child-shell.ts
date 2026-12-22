import "server-only";

import { and, eq } from "drizzle-orm";
import type { EtoroHttpError } from "@/lib/captain/etoro-connect/etoro-client";
import {
  type EtoroCashSkipReason,
  etoroCashSkipFromHttpStatus,
} from "@/lib/captain/etoro-connect/etoro-connect-cash-shared";
import { etoroConnectCashAccounts } from "@/lib/db/domain-schema";
import { isPostgresUniqueViolation } from "@/lib/db/postgres-error-shared";
import type { CaptainDb } from "@/lib/db/with-user";
import { logger } from "@/lib/logger";

export type EtoroCashSyncResult = {
  updated: number;
  created: number;
  skipReason: EtoroCashSkipReason | null;
  /** Investment symbols booked by this step that holdings do not show yet. */
  openedSymbols?: string[];
};

export function emptyCashResult(
  skipReason: EtoroCashSkipReason,
): EtoroCashSyncResult {
  return { updated: 0, created: 0, skipReason };
}

export function skipReasonFromUnknown(err: unknown): EtoroCashSkipReason {
  const status = (err as EtoroHttpError | undefined)?.status;
  if (typeof status === "number") return etoroCashSkipFromHttpStatus(status);
  return "error";
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function isSkippableCashHttp(err: unknown): boolean {
  const status = (err as EtoroHttpError | undefined)?.status;
  return status === 401 || status === 403 || status === 404;
}

export async function insertChildVendorMap(
  db: CaptainDb,
  input: {
    userId: string;
    connectionId: string;
    accountId: string;
    vendorAccountId: string;
    currency: string;
  },
): Promise<string | null> {
  try {
    await db.insert(etoroConnectCashAccounts).values({
      userId: input.userId,
      connectionId: input.connectionId,
      accountId: input.accountId,
      vendorAccountId: input.vendorAccountId,
      currency: input.currency,
    });
    return input.accountId;
  } catch (err) {
    if (!isPostgresUniqueViolation(err)) throw err;
    const [existingMap] = await db
      .select({
        accountId: etoroConnectCashAccounts.accountId,
      })
      .from(etoroConnectCashAccounts)
      .where(
        and(
          eq(etoroConnectCashAccounts.connectionId, input.connectionId),
          eq(etoroConnectCashAccounts.vendorAccountId, input.vendorAccountId),
          eq(etoroConnectCashAccounts.userId, input.userId),
        ),
      )
      .limit(1);
    return existingMap?.accountId ?? null;
  }
}

export async function fetchJsonOrSkip(
  label: string,
  run: () => Promise<unknown>,
): Promise<
  { ok: true; payload: unknown } | { ok: false; skip: EtoroCashSkipReason }
> {
  try {
    return { ok: true, payload: await run() };
  } catch (err) {
    const code = err instanceof Error ? err.message : "";
    if (isSkippableCashHttp(err) || code.startsWith("ETORO_HTTP_")) {
      const skip = skipReasonFromUnknown(err);
      logger.info("etoro_connect.cash_skipped", {
        code,
        skipReason: skip,
        label,
      });
      return { ok: false, skip };
    }
    throw err;
  }
}

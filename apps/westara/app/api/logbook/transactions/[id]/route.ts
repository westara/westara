import { NextResponse } from "next/server";
import { z } from "zod";

import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { mapLogbookTransactionUpdateError } from "@/lib/captain/logbook/logbook-api-errors";
import {
  deleteLogbookTransaction,
  updateLogbookTransaction,
} from "@/lib/captain/reports/logbook-transactions";
import { assertSymbolQuotaForSymbols } from "@/lib/entitlements/symbol-quota";
import {
  HOUSEHOLD_PERSON_QUERY,
  parseHouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import {
  assertCanWriteCaptainData,
  mapHouseholdWriteError,
} from "@/lib/household/write-access";

export const maxDuration = 60;

const transactionTypeSchema = z.enum([
  "buy",
  "sell",
  "dividend",
  "transfer_in",
  "transfer_out",
  "stock_split",
  "fee",
  "opening_balance",
]);

const bodySchema = z
  .object({
    accountId: z.string().uuid().optional(),
    symbol: z.string().trim().min(1).max(32).optional(),
    name: z.string().trim().max(128).nullable().optional(),
    transactionType: transactionTypeSchema.optional(),
    transactionDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
      .optional(),
    quantity: z
      .number()
      .refine((value) => Number.isFinite(value) && Math.abs(value) > 0, {
        message: "Quantity must be greater than zero.",
      })
      .optional(),
    price: z.number().nonnegative().nullable().optional(),
    amountEur: z.number().optional(),
    currency: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{3}$/)
      .optional(),
    fxRate: z.number().positive().nullable().optional(),
    fee: z.number().nonnegative().nullable().optional(),
    tax: z.number().nonnegative().nullable().optional(),
    exchange: z.string().trim().max(64).nullable().optional(),
    notes: z.string().max(500).nullable().optional(),
    instrument: z
      .object({
        assetClass: z.enum([
          "bitcoin",
          "us_equity",
          "eu_equity",
          "etf",
          "cash",
          "other",
        ]),
        pricingTicker: z.string().trim().min(1).max(48),
        isin: z.string().trim().max(12).nullable().optional(),
        wkn: z.string().trim().max(6).nullable().optional(),
        coingeckoId: z.string().trim().max(64).nullable().optional(),
        verifyQuote: z.boolean().optional(),
      })
      .optional(),
  })
  .refine((body) => Object.keys(body).length > 0, {
    message: "At least one field is required",
  });

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function PATCH(request: Request, context: RouteContext) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const { id: transactionId } = await context.params;

  let patch: z.infer<typeof bodySchema>;
  try {
    const json: unknown = await request.json();
    patch = bodySchema.parse(json);
  } catch (err) {
    return mapApiError(err, {
      route: "logbook.transactions.update",
      userId,
      requestId,
      fallbackMessage: "Invalid payload",
    });
  }

  const personFilter = parseHouseholdPersonFilter(
    new URL(request.url).searchParams.get(HOUSEHOLD_PERSON_QUERY),
  );

  try {
    await assertCanWriteCaptainData(userId);
    if (patch.symbol) {
      await assertSymbolQuotaForSymbols(userId, [patch.symbol]);
    }
    const transaction = await updateLogbookTransaction(
      userId,
      transactionId,
      patch,
      personFilter,
    );
    if (!transaction) {
      return NextResponse.json(
        { error: "Transaction not found", code: "NOT_FOUND", requestId },
        { status: 404 },
      );
    }
    const rowOwner =
      personFilter.kind === "person" ? personFilter.userId : userId;
    const { revalidateFleetBridgeCachesForActorAndOwner } = await import(
      "@/lib/captain/fleet/invalidate-fleet-caches"
    );
    await revalidateFleetBridgeCachesForActorAndOwner(userId, rowOwner);
    const { logger } = await import("@/lib/logger");
    logger.info("logbook.transaction.updated", {
      requestId,
      userId,
      transactionId: transaction.id,
      symbol: transaction.symbol,
      transactionType: transaction.transactionType,
      attachedInstrument: Boolean(patch.instrument),
    });
    return NextResponse.json({ ok: true, transaction });
  } catch (error) {
    const forbidden = mapHouseholdWriteError(error, requestId);
    if (forbidden) return forbidden;
    return mapLogbookTransactionUpdateError(error, { userId, requestId });
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const { id: transactionId } = await context.params;
  const personFilter = parseHouseholdPersonFilter(
    new URL(request.url).searchParams.get(HOUSEHOLD_PERSON_QUERY),
  );
  try {
    await assertCanWriteCaptainData(userId);
    const deleted = await deleteLogbookTransaction(
      userId,
      transactionId,
      personFilter,
    );

    if (!deleted) {
      return NextResponse.json(
        { error: "Transaction not found", code: "NOT_FOUND", requestId },
        { status: 404 },
      );
    }

    const rowOwner =
      personFilter.kind === "person" ? personFilter.userId : userId;
    const { revalidateFleetBridgeCachesForActorAndOwner } = await import(
      "@/lib/captain/fleet/invalidate-fleet-caches"
    );
    await revalidateFleetBridgeCachesForActorAndOwner(userId, rowOwner);
    return NextResponse.json({ ok: true });
  } catch (error) {
    const forbidden = mapHouseholdWriteError(error, requestId);
    if (forbidden) return forbidden;
    return mapApiError(error, {
      route: "logbook.transactions.delete",
      userId,
      requestId,
      fallbackMessage: "Could not delete transaction.",
    });
  }
}

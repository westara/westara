import { NextResponse } from "next/server";
import { z } from "zod";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  deleteFleetHolding,
  updateFleetHoldingMetadata,
} from "@/lib/captain/fleet/holdings";
import {
  HOUSEHOLD_PERSON_QUERY,
  parseHouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import { mapHouseholdWriteError } from "@/lib/household/write-access";

const assetClassSchema = z.enum([
  "bitcoin",
  "us_equity",
  "eu_equity",
  "etf",
  "cash",
  "other",
]);

const bodySchema = z
  .object({
    name: z.string().max(128).nullable().optional(),
    assetClass: assetClassSchema.optional(),
    sector: z.string().max(128).nullable().optional(),
    roic: z.number().nullable().optional(),
    ev: z.number().nullable().optional(),
    ebitda: z.number().nullable().optional(),
    notes: z.string().max(500).nullable().optional(),
    pricingTicker: z.string().trim().min(1).max(48).optional(),
    isin: z.string().trim().max(12).nullable().optional(),
    wkn: z.string().trim().max(6).nullable().optional(),
    coingeckoId: z.string().trim().max(64).nullable().optional(),
    verifyQuote: z.boolean().optional(),
    verifiedQuote: z
      .object({
        priceEur: z.number().positive().max(1e12),
        source: z.string().trim().min(1).max(48),
        changePct: z.number().min(-1000).max(1000).nullable().optional(),
        resolvedTicker: z.string().trim().max(48).nullable().optional(),
        nativeCurrency: z.string().trim().max(8).nullable().optional(),
        priceNative: z.number().positive().max(1e12).nullable().optional(),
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

  const { id: holdingId } = await context.params;

  let patch: z.infer<typeof bodySchema>;
  try {
    const json: unknown = await request.json();
    patch = bodySchema.parse(json);
  } catch (err) {
    return mapApiError(err, {
      route: "fleet.holdings.update",
      userId,
      requestId,
      fallbackMessage: "Invalid payload",
    });
  }

  try {
    const personFilter = parseHouseholdPersonFilter(
      new URL(request.url).searchParams.get(HOUSEHOLD_PERSON_QUERY),
    );
    const holding = await updateFleetHoldingMetadata(
      userId,
      holdingId,
      patch,
      personFilter,
    );
    if (!holding) {
      return jsonApiError(
        { error: "Position not found", code: "NOT_FOUND", requestId },
        404,
      );
    }
    return NextResponse.json({ ok: true, holding });
  } catch (error) {
    const forbidden = mapHouseholdWriteError(error, requestId);
    if (forbidden) return forbidden;
    return mapApiError(error, {
      route: "fleet.holdings.update",
      userId,
      requestId,
      fallbackMessage: "Could not update position.",
    });
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const { id: holdingId } = await context.params;
  try {
    const personFilter = parseHouseholdPersonFilter(
      new URL(request.url).searchParams.get(HOUSEHOLD_PERSON_QUERY),
    );
    const deleted = await deleteFleetHolding(userId, holdingId, personFilter);
    if (!deleted) {
      return jsonApiError(
        { error: "Position not found", code: "NOT_FOUND", requestId },
        404,
      );
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    const forbidden = mapHouseholdWriteError(error, requestId);
    if (forbidden) return forbidden;
    return mapApiError(error, {
      route: "fleet.holdings.delete",
      userId,
      requestId,
      fallbackMessage: "Could not delete position.",
    });
  }
}

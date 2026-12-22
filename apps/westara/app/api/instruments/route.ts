import { NextResponse } from "next/server";
import { z } from "zod";

import { INSTRUMENTS_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { validateInstrumentSetup } from "@/lib/captain/pricing/instrument-shared";
import {
  listUserInstruments,
  upsertUserInstrument,
} from "@/lib/captain/pricing/instruments";
import {
  HOUSEHOLD_PERSON_QUERY,
  parseHouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import {
  assertCanWriteCaptainData,
  mapHouseholdWriteError,
} from "@/lib/household/write-access";

const assetClassSchema = z.enum([
  "bitcoin",
  "us_equity",
  "eu_equity",
  "etf",
  "cash",
  "other",
]);

const verifiedQuoteSchema = z
  .object({
    priceEur: z.number().positive().max(1e12),
    source: z.string().trim().min(1).max(48),
    changePct: z.number().min(-1000).max(1000).nullable().optional(),
    resolvedTicker: z.string().trim().max(48).nullable().optional(),
    nativeCurrency: z.string().trim().max(8).nullable().optional(),
    priceNative: z.number().positive().max(1e12).nullable().optional(),
  })
  .optional();

const upsertSchema = z.object({
  symbol: z.string().trim().min(1).max(32),
  name: z.string().trim().max(128).nullable().optional(),
  assetClass: assetClassSchema,
  pricingTicker: z.string().trim().min(1).max(48),
  isin: z.string().trim().max(12).nullable().optional(),
  wkn: z.string().trim().max(6).nullable().optional(),
  coingeckoId: z.string().trim().max(64).nullable().optional(),
  verifyQuote: z.boolean().optional(),
  verifiedQuote: verifiedQuoteSchema,
});

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  try {
    const personFilter = parseHouseholdPersonFilter(
      new URL(request.url).searchParams.get(HOUSEHOLD_PERSON_QUERY),
    );
    const instruments = await listUserInstruments(userId, personFilter);
    return NextResponse.json({ ok: true, instruments });
  } catch (error) {
    return mapApiError(error, {
      route: "instruments.list",
      userId,
      requestId,
      fallbackMessage: "Could not load instruments.",
    });
  }
}

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let body: z.infer<typeof upsertSchema>;
  try {
    body = upsertSchema.parse(await request.json());
  } catch (err) {
    return mapApiError(err, {
      route: "instruments.upsert",
      userId,
      requestId,
      fallbackMessage: "Invalid payload",
      fallbackStatus: 400,
    });
  }

  const validation = validateInstrumentSetup(body.symbol, {
    assetClass: body.assetClass,
    pricingTicker: body.pricingTicker,
    isin: body.isin ?? "",
    wkn: body.wkn ?? "",
    coingeckoId: body.coingeckoId ?? "",
  });
  if (!validation.ok) {
    return jsonApiError(
      { error: validation.message, code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  // Client already blocks save until "Test live quote" succeeds; avoid a second
  // external probe here (doubles latency and can disagree with the UI test).
  const markQuoteVerified = body.verifyQuote === true;

  try {
    await assertCanWriteCaptainData(userId);
    const personFilter = parseHouseholdPersonFilter(
      new URL(request.url).searchParams.get(HOUSEHOLD_PERSON_QUERY),
    );
    const instrument = await upsertUserInstrument(
      userId,
      {
        symbol: body.symbol,
        name: body.name,
        assetClass: body.assetClass,
        pricingTicker: body.pricingTicker,
        isin: body.isin,
        wkn: body.wkn,
        coingeckoId: body.coingeckoId,
        markQuoteVerified,
        verifiedQuote: body.verifiedQuote,
      },
      personFilter,
    );

    return NextResponse.json({ ok: true, instrument });
  } catch (err) {
    const forbidden = mapHouseholdWriteError(err, requestId);
    if (forbidden) return forbidden;
    const message = err instanceof Error ? err.message : "Save failed";
    if (/invalid input value for enum asset_class/i.test(message)) {
      return jsonApiError(
        {
          error:
            "Database schema is behind — run pnpm db:migrate (migration 0031_asset_class_bitcoin).",
          code: "SCHEMA_BEHIND",
          requestId,
        },
        503,
      );
    }
    return mapApiError(err, {
      route: "instruments.upsert",
      userId,
      requestId,
      domainMessages: INSTRUMENTS_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not save Price listing — try again.",
    });
  }
}

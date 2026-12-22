import { NextResponse } from "next/server";
import { z } from "zod";

import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { testUserInstrumentQuote } from "@/lib/captain/pricing/instruments";

const bodySchema = z
  .object({
    assetClass: z.enum([
      "bitcoin",
      "us_equity",
      "eu_equity",
      "etf",
      "cash",
      "other",
    ]),
    pricingTicker: z.string().trim().max(48).optional(),
    coingeckoId: z.string().trim().max(64).nullable().optional(),
    displaySymbol: z.string().trim().max(32).optional(),
    isin: z.string().trim().max(12).nullable().optional(),
    wkn: z.string().trim().max(6).nullable().optional(),
    name: z.string().trim().max(128).nullable().optional(),
  })
  .refine(
    (body) =>
      Boolean(body.pricingTicker?.trim()) ||
      Boolean(body.isin?.trim()) ||
      Boolean(body.wkn?.trim()) ||
      Boolean(body.name?.trim()),
    {
      message:
        "Enter a Price listing or fill ISIN/WKN/name for the quote test.",
    },
  );

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await request.json());
  } catch (err) {
    return mapApiError(err, {
      route: "instruments.test",
      userId,
      requestId,
      fallbackMessage: "Invalid payload",
      fallbackStatus: 400,
    });
  }

  try {
    const result = await testUserInstrumentQuote(userId, body);
    return NextResponse.json({ ok: result.ok, result });
  } catch (error) {
    return mapApiError(error, {
      route: "instruments.test",
      userId,
      requestId,
      fallbackMessage: "Could not test live quote.",
    });
  }
}

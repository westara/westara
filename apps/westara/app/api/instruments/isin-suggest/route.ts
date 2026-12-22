import { NextResponse } from "next/server";
import { z } from "zod";

import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { suggestInstrumentIsin } from "@/lib/captain/pricing/instrument-isin-suggest";

const bodySchema = z.object({
  name: z.string().trim().max(128).nullable().optional(),
  wkn: z.string().trim().max(6).nullable().optional(),
  listing: z.string().trim().max(48).nullable().optional(),
  symbol: z.string().trim().max(32).nullable().optional(),
  currentIsin: z.string().trim().max(12).nullable().optional(),
});

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await request.json());
  } catch (err) {
    return mapApiError(err, {
      route: "instruments.isinSuggest",
      userId,
      requestId,
      fallbackMessage: "Invalid payload",
      fallbackStatus: 400,
    });
  }

  try {
    const result = await suggestInstrumentIsin(userId, body);
    return NextResponse.json(result);
  } catch (error) {
    return mapApiError(error, {
      route: "instruments.isinSuggest",
      userId,
      requestId,
      fallbackMessage: "Could not suggest an ISIN.",
    });
  }
}

import { NextResponse } from "next/server";
import { z } from "zod";

import { attachRequestId, jsonApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { resolveMerchantLogos } from "@/lib/captain/merchants/merchant-logo";
import { merchantLogoCountryCode } from "@/lib/captain/merchants/merchant-logo-query-shared";

export const dynamic = "force-dynamic";

const labelSchema = z.string().trim().min(1).max(240);
const querySchema = z
  .object({
    label: labelSchema,
    country: z.string().trim().min(2).max(2).nullable().optional(),
  })
  .strict();

const bodySchema = z.union([
  z.object({ queries: z.array(querySchema).min(1).max(40) }).strict(),
  z.object({ labels: z.array(labelSchema).min(1).max(40) }).strict(),
]);

/** Scrubbed merchant lines in, domains out. People come back null. */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await request.json());
  } catch {
    return jsonApiError(
      { error: "Invalid body", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  const requests =
    "queries" in body
      ? body.queries.map((query) => ({
          label: query.label,
          country: merchantLogoCountryCode(query.country),
        }))
      : body.labels.map((label) => ({ label, country: null }));

  try {
    const domains = await resolveMerchantLogos(requests);
    return attachRequestId(NextResponse.json({ domains }), requestId);
  } catch (err) {
    console.error("[api/merchant-logos/resolve]", err);
    return jsonApiError(
      {
        error: "Could not resolve logos",
        code: "LOGO_RESOLVE_FAILED",
        requestId,
      },
      500,
    );
  }
}

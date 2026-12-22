import { z } from "zod";

import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonError, jsonOk } from "@/lib/auth/api-response";
import { MERCHANT_LOGO_SEARCH_METHODS } from "@/lib/captain/merchants/merchant-logo-search-shared";
import { searchOpsMerchantBrands } from "@/lib/ops/merchant-logo-ops-search";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";

export const dynamic = "force-dynamic";

const searchSchema = z.strictObject({
  q: z.string().trim().min(1).max(80),
  method: z.enum(MERCHANT_LOGO_SEARCH_METHODS),
});

/** Ranked Logo.dev brands for a cleaned name. Does not pin. */
export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await requireOpsApiAccess("platform:health", { requestId });
  if (userId instanceof Response) return userId;

  const url = new URL(request.url);
  const parsed = searchSchema.safeParse({
    q: url.searchParams.get("q") ?? "",
    method: url.searchParams.get("method") ?? "",
  });
  if (!parsed.success) {
    return jsonError("Use a company name.", 400, { requestId });
  }

  try {
    const result = await searchOpsMerchantBrands(
      parsed.data.q,
      parsed.data.method,
    );
    if (!result) return jsonError("Use a company name.", 400, { requestId });
    return jsonOk(result, requestId);
  } catch (err) {
    console.error("[api/ops/merchant-logos/search]", err);
    return jsonError("Could not search Logo.dev", 500, { requestId });
  }
}

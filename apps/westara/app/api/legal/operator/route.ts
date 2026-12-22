import {
  LEGAL_OPERATOR_CACHE_TAG,
  legalOperatorCacheControl,
  marketingLegalHrefs,
} from "@captain/marketing-shared";

import { getResolvedLegalOperator } from "@/lib/ops/legal-operator-store";
import { resolveLegalMarketingOrigin } from "@/lib/ops/legal-posture";

/**
 * Public identity for marketing-web + email preview. No secrets, no actor ids.
 *
 * A DB-failure fallback answers 503 (same body, no-store): Next's data cache
 * on marketing stores only 200s, so a blip can't pin catalog defaults on
 * westara.io for the 1 h revalidate window. Callers treat !ok as "use catalog
 * defaults for this render".
 */
export async function GET() {
  const resolved = await getResolvedLegalOperator();
  const hrefs = marketingLegalHrefs(resolveLegalMarketingOrigin());
  return Response.json(
    {
      operator: resolved.operator,
      source: resolved.source,
      hrefs,
    },
    {
      status: resolved.fallback ? 503 : 200,
      headers: {
        "Cache-Control": legalOperatorCacheControl(resolved),
        // Lets the Ops save purge the Vercel CDN copy by tag.
        "Vercel-Cache-Tag": LEGAL_OPERATOR_CACHE_TAG,
      },
    },
  );
}

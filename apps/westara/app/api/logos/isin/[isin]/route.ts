import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { loadHoldingLogo } from "@/lib/captain/holdings/holding-logo";
import { parseHoldingLogoIsin } from "@/lib/captain/holdings/holding-logo-shared";

import {
  holdingLogoHttpResponse,
  holdingLogoRateLimited,
  holdingLogoUnavailable,
} from "../../holding-logo-http";

type RouteContext = { params: Promise<{ isin: string }> };

function decodeParam(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return "";
  }
}

/**
 * Company mark for one ISIN. Logo.dev sees the secret key and that ISIN.
 * It does not see the captain's cookie, address, or request headers.
 */
export async function GET(request: Request, context: RouteContext) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const { isin: raw } = await context.params;
  const isin = parseHoldingLogoIsin(decodeParam(raw));
  if (!isin) return holdingLogoUnavailable();

  const limited = await holdingLogoRateLimited(userId);
  if (limited) return limited;

  return holdingLogoHttpResponse(
    request,
    await loadHoldingLogo({ kind: "isin", value: isin }),
  );
}

import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { loadHoldingLogo } from "@/lib/captain/holdings/holding-logo";
import { parseHoldingLogoTicker } from "@/lib/captain/holdings/holding-logo-shared";

import {
  holdingLogoHttpResponse,
  holdingLogoRateLimited,
  holdingLogoUnavailable,
} from "../../holding-logo-http";

type RouteContext = { params: Promise<{ ticker: string }> };

function decodeParam(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return "";
  }
}

/**
 * Company mark for one listing ticker. Logo.dev sees the secret key and that
 * ticker. It does not see the captain's cookie, address, or request headers.
 * A dot in the listing is written as `~` in the path (`TL0~F`).
 */
export async function GET(request: Request, context: RouteContext) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const { ticker: raw } = await context.params;
  const ticker = parseHoldingLogoTicker(decodeParam(raw));
  if (!ticker) return holdingLogoUnavailable();

  const limited = await holdingLogoRateLimited(userId);
  if (limited) return limited;

  return holdingLogoHttpResponse(
    request,
    await loadHoldingLogo({ kind: "ticker", value: ticker }),
  );
}

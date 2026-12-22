import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { loadHoldingLogo } from "@/lib/captain/holdings/holding-logo";
import { parseHoldingLogoCrypto } from "@/lib/captain/holdings/holding-logo-shared";

import {
  holdingLogoHttpResponse,
  holdingLogoRateLimited,
  holdingLogoUnavailable,
} from "../../holding-logo-http";

type RouteContext = { params: Promise<{ symbol: string }> };

function decodeParam(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return "";
  }
}

/**
 * Coin mark for one crypto symbol. Logo.dev sees the publishable key and
 * that symbol on the image CDN. It does not see the secret key, the
 * captain's cookie, address, or request headers.
 */
export async function GET(request: Request, context: RouteContext) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const { symbol: raw } = await context.params;
  const symbol = parseHoldingLogoCrypto(decodeParam(raw));
  if (!symbol) return holdingLogoUnavailable();

  const limited = await holdingLogoRateLimited(userId);
  if (limited) return limited;

  return holdingLogoHttpResponse(
    request,
    await loadHoldingLogo({ kind: "crypto", value: symbol }),
  );
}

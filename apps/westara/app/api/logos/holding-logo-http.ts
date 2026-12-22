import { createHash } from "node:crypto";

import {
  type HoldingLogoLoad,
  holdingLogoCacheControl,
} from "@/lib/captain/holdings/holding-logo-shared";
import { logoImageContentType } from "@/lib/captain/merchants/merchant-logo-shared";
import {
  consumeUserRateLimit,
  isRateLimitExceededError,
} from "@/lib/rate-limit";

const MISS_HEADERS = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
} as const;

export function holdingLogoUnavailable(): Response {
  return new Response(null, { status: 404, headers: MISS_HEADERS });
}

/**
 * One allowed mark for this captain. Null when the hour still has room.
 * 429 when it does not. An invalid identifier should not call this.
 */
export async function holdingLogoRateLimited(
  userId: string,
): Promise<Response | null> {
  try {
    await consumeUserRateLimit(userId, "holding_logo");
  } catch (error) {
    if (!isRateLimitExceededError(error)) throw error;
    return new Response(null, {
      status: 429,
      headers: {
        "Cache-Control": "private, no-store",
        "Retry-After": String(Math.ceil(error.windowMs / 1000)),
        "X-Content-Type-Options": "nosniff",
      },
    });
  }
  return null;
}

function quoteEtag(raw: string, bytes: Uint8Array): string {
  const clean = raw.replace(/[^A-Za-z0-9._:-]/g, "").slice(0, 200);
  const token =
    clean.length >= 8
      ? clean
      : createHash("sha256").update(bytes).digest("hex").slice(0, 32);
  return `"${token}"`;
}

function ifNoneMatch(header: string | null, etag: string): boolean {
  if (!header) return false;
  return header.split(",").some((part) => part.trim() === etag);
}

/** Image response for a cached or freshly fetched holding mark. */
export function holdingLogoHttpResponse(
  request: Request,
  loaded: HoldingLogoLoad,
): Response {
  if (loaded.status === "skip") return holdingLogoUnavailable();
  if (loaded.status === "miss") {
    return new Response(null, {
      status: 404,
      headers: {
        "Cache-Control": holdingLogoCacheControl("missing"),
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  const contentType = logoImageContentType(loaded.contentType);
  if (!contentType) return holdingLogoUnavailable();

  const etag = quoteEtag(loaded.etag, loaded.bytes);
  const cache = holdingLogoCacheControl("ready");
  if (ifNoneMatch(request.headers.get("if-none-match"), etag)) {
    return new Response(null, {
      status: 304,
      headers: { ETag: etag, "Cache-Control": cache },
    });
  }

  return new Response(Buffer.from(loaded.bytes), {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Cache-Control": cache,
      ETag: etag,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
    },
  });
}

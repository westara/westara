import { createHash } from "node:crypto";

import { NextResponse } from "next/server";

import { attachRequestId } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { loadMerchantLogo } from "@/lib/captain/merchants/merchant-logo";
import {
  logoImageContentType,
  merchantLogoThemeFromQuery,
} from "@/lib/captain/merchants/merchant-logo-shared";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ domain: string }> };

/** Same-origin logo for an allow-listed merchant domain. */
export async function GET(request: Request, context: RouteContext) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const { domain } = await context.params;
  const theme = merchantLogoThemeFromQuery(
    new URL(request.url).searchParams.get("theme"),
  );
  const logo = await loadMerchantLogo(decodeURIComponent(domain), theme);
  const contentType = logo ? logoImageContentType(logo.contentType) : null;
  if (!logo || !contentType) {
    return attachRequestId(new NextResponse(null, { status: 404 }), requestId);
  }

  const body = new Uint8Array(logo.bytes);
  // Weak etag over the stored bytes and theme. A repeat view gets a 304.
  const etag = `W/"${createHash("sha1").update(body).update(theme).digest("base64url").slice(0, 22)}"`;
  if (logo.store && request.headers.get("if-none-match") === etag) {
    return attachRequestId(
      new NextResponse(null, {
        status: 304,
        headers: {
          etag,
          "cache-control":
            "private, max-age=604800, stale-while-revalidate=2592000",
        },
      }),
      requestId,
    );
  }
  return attachRequestId(
    new NextResponse(body, {
      status: 200,
      headers: {
        "content-type": contentType,
        "cache-control": logo.store
          ? // A brand logo is the same for every user. Seven days fresh,
            // then served stale while it refreshes, so a view costs no lookup.
            "private, max-age=604800, stale-while-revalidate=2592000"
          : "private, no-store",
        "x-content-type-options": "nosniff",
        ...(logo.store ? { etag } : {}),
      },
    }),
    requestId,
  );
}

import { NextResponse } from "next/server";

import { clearCaptainSessionCookieJar } from "@/lib/auth/captain-session-cookie";
import { STALE_CAPTAIN_SESSION_PATH } from "@/lib/auth/captain-session-shared";
import {
  classifyClearStaleRequest,
  clearStaleAutoPostHtml,
  clearStaleRequestUrl,
} from "@/lib/auth/clear-stale-request-shared";
import { secureAuthCookiesEnabled } from "@/lib/env";

export const dynamic = "force-dynamic";

function forbidden(): NextResponse {
  const response = new NextResponse("Forbidden", { status: 403 });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

function clearAndRedirectToLogin(request: Request): NextResponse {
  const login = new URL("/login", clearStaleRequestUrl(request));
  const response = NextResponse.redirect(login, 303);
  clearCaptainSessionCookieJar(response.cookies, secureAuthCookiesEnabled());
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

/**
 * Same-origin auto-POST lander. Server Components redirect here with GET;
 * the cookie is cleared only on POST so a cross-site GET cannot log the
 * user out.
 */
export function GET(request: Request) {
  if (classifyClearStaleRequest(request) === "reject") return forbidden();
  const html = clearStaleAutoPostHtml(STALE_CAPTAIN_SESSION_PATH);
  return new NextResponse(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
    },
  });
}

/** Expire a stale session cookie, then open login. */
export function POST(request: Request) {
  if (classifyClearStaleRequest(request) === "reject") return forbidden();
  return clearAndRedirectToLogin(request);
}

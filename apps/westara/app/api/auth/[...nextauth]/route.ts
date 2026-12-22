import { NextRequest } from "next/server";
import NextAuth from "next-auth";

import {
  applyAuthFlowErrorToJsonResponse,
  runAuthRequestContext,
} from "@/lib/auth/auth-request-context";
import { getAuthOptions } from "@/lib/auth/config";
import {
  attachExpiredTurnstilePassCookie,
  TURNSTILE_PASS_COOKIE,
} from "@/lib/auth/turnstile";
import { logger } from "@/lib/logger";

type RouteHandlerContext = {
  params: Promise<{ nextauth: string[] }> | { nextauth: string[] };
};

type AppRouteAuthHandler = (
  req: NextRequest,
  context: RouteHandlerContext,
) => Response | Promise<Response>;

/**
 * Lazy handler — do not call getAuthOptions()/getAuthDb() at module import.
 * Eager `NextAuth(authOptions)` forced neon(DATABASE_URL) during `next build`
 * page-data collection for any route that pulled in the auth module graph.
 */
let handlerInstance: AppRouteAuthHandler | undefined;

function getHandler(): AppRouteAuthHandler {
  if (!handlerInstance) {
    handlerInstance = NextAuth(getAuthOptions()) as AppRouteAuthHandler;
  }
  return handlerInstance;
}

async function bindReferralTicket(req: NextRequest): Promise<NextRequest> {
  if (req.method !== "POST" || !req.nextUrl.pathname.includes("/signin/")) {
    return req;
  }
  const contentType = req.headers.get("content-type") ?? "";
  if (!contentType.includes("application/x-www-form-urlencoded")) return req;

  const params = new URLSearchParams(await req.text());
  const ticket = params.get("referralTicket");
  const csrfToken = params.get("csrfToken") ?? "";
  if (ticket) params.delete("referralTicket");
  try {
    const { bindReferralOauthTicket } = await import(
      "@/lib/captain/referral/referral"
    );
    await bindReferralOauthTicket(ticket, csrfToken);
  } catch (error) {
    logger.error("referral.pending_bind_failed", {
      message: error instanceof Error ? error.message : "failed",
    });
  }
  const headers = new Headers(req.headers);
  headers.delete("content-length");
  return new NextRequest(req.url, {
    method: "POST",
    headers,
    body: params.toString(),
  });
}

async function handler(req: NextRequest, context: RouteHandlerContext) {
  const nextReq = await bindReferralTicket(req);
  if (nextReq.method !== "POST") {
    return getHandler()(nextReq, context);
  }

  const turnstilePass = nextReq.cookies.get(TURNSTILE_PASS_COOKIE)?.value;
  return runAuthRequestContext(turnstilePass, async () => {
    const res = await getHandler()(nextReq, context);
    const rewritten = await applyAuthFlowErrorToJsonResponse(
      res,
      nextReq.nextUrl.origin,
    );
    return attachExpiredTurnstilePassCookie(rewritten);
  });
}

export { handler as GET, handler as POST };

import { NextRequest } from "next/server";
import NextAuth from "next-auth";

import {
  applyAuthFlowErrorToJsonResponse,
  runAuthRequestContext,
} from "@/lib/auth/auth-request-context";
import { getAuthOptions } from "@/lib/auth/config";
import { emailLinkBrowserCookie } from "@/lib/auth/email-link-browser";
import {
  EMAIL_LINK_SIGNUP_PARAM,
  type EmailLinkRequest,
  emailLinkRequestFromParams,
  emailLinkRetryLocation,
} from "@/lib/auth/email-link-handoff-shared";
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

type SignInRequest = {
  req: NextRequest;
  emailLink?: EmailLinkRequest;
  /** Address an emailed link was asked for. */
  linkAddress?: string;
};

/**
 * Take our own fields out of the sign-in form before NextAuth reads it: the
 * invitation ticket (OAuth) and the sign-up details of an emailed link.
 */
async function prepareSignInRequest(req: NextRequest): Promise<SignInRequest> {
  if (req.method !== "POST" || !req.nextUrl.pathname.includes("/signin/")) {
    return { req };
  }
  const contentType = req.headers.get("content-type") ?? "";
  if (!contentType.includes("application/x-www-form-urlencoded")) {
    return { req };
  }

  const params = new URLSearchParams(await req.text());
  const ticket = params.get("referralTicket");
  const csrfToken = params.get("csrfToken") ?? "";
  if (ticket) params.delete("referralTicket");
  const isEmailLink = req.nextUrl.pathname.endsWith("/signin/email");
  const emailLink = isEmailLink
    ? emailLinkRequestFromParams(params)
    : undefined;
  const linkAddress = isEmailLink
    ? (params.get("email") ?? undefined)
    : undefined;
  params.delete(EMAIL_LINK_SIGNUP_PARAM);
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
  return {
    req: new NextRequest(req.url, {
      method: "POST",
      headers,
      body: params.toString(),
    }),
    emailLink,
    linkAddress,
  };
}

/** An old or used link: keep the address and destination for the next one. */
function withEmailLinkRetry(res: Response, req: NextRequest): Response {
  const location = res.headers.get("location");
  if (!location) return res;
  const next = emailLinkRetryLocation(
    location,
    req.nextUrl.searchParams,
    req.nextUrl.origin,
  );
  if (next === location) return res;
  const headers = new Headers(res.headers);
  headers.set("location", next);
  return new Response(null, { status: res.status, headers });
}

/** Same cookie for a known and an unknown address: it reveals nothing. */
function withLinkBrowserCookie(
  res: Response,
  linkAddress: string | undefined,
): Response {
  const cookie = linkAddress ? emailLinkBrowserCookie(linkAddress) : null;
  if (!cookie) return res;
  const headers = new Headers(res.headers);
  headers.append("set-cookie", cookie);
  return new Response(res.body, { status: res.status, headers });
}

async function handler(req: NextRequest, context: RouteHandlerContext) {
  if (req.method !== "POST") {
    if (!req.nextUrl.pathname.endsWith("/callback/email")) {
      return getHandler()(req, context);
    }
    // The link may be opened on a device that never saw the sign-up form.
    return runAuthRequestContext(
      undefined,
      async () => withEmailLinkRetry(await getHandler()(req, context), req),
      emailLinkRequestFromParams(req.nextUrl.searchParams),
    );
  }

  const {
    req: nextReq,
    emailLink,
    linkAddress,
  } = await prepareSignInRequest(req);
  const turnstilePass = nextReq.cookies.get(TURNSTILE_PASS_COOKIE)?.value;
  return runAuthRequestContext(
    turnstilePass,
    async () => {
      const res = await getHandler()(nextReq, context);
      const rewritten = await applyAuthFlowErrorToJsonResponse(
        res,
        nextReq.nextUrl.origin,
      );
      return attachExpiredTurnstilePassCookie(
        withLinkBrowserCookie(rewritten, linkAddress),
      );
    },
    emailLink,
  );
}

export { handler as GET, handler as POST };

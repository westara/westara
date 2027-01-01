import {
  appendLocalePreferenceSetCookieHeaders,
  appendThemePreferenceSetCookieHeaders,
  buildMarketingCutoverRedirectUrl,
  CAPTAIN_LOCALE_QUERY_PARAM,
  CAPTAIN_LOCALE_REQUEST_HEADER,
  CAPTAIN_THEME_COOKIE,
  CAPTAIN_THEME_QUERY_PARAM,
  CAPTAIN_THEME_REQUEST_HEADER,
  type CaptainThemePreference,
  lastValidThemeCookieValue,
  type MarketingLocale,
  mergeThemeOntoSearchParams,
  parseMarketingLocale,
  parseThemePreference,
  resolveThemeFromQueryAndCookie,
  shouldUsePermanentMarketingCutover,
} from "@captain/marketing-shared";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import {
  classifySessionSid,
  STALE_CAPTAIN_SESSION_PATH,
} from "@/lib/auth/captain-session-shared";
import {
  readCaptainSessionSidGate,
  readCaptainSessionSidStatus,
} from "@/lib/auth/captain-session-status";
import {
  getLiveUserTokenVersion,
  getUserTokenVersion,
  isCaptainSessionTokenValid,
  isRevokeOthersReissueStillValid,
  MISSING_USER_TOKEN_VERSION,
  normalizeJwtTokenVersion,
} from "@/lib/auth/token-version";
import { isCaptainTwoFactorPendingSession } from "@/lib/auth/two-factor-shared";
import {
  BRIDGE_HOME_LAST_COOKIE,
  BRIDGE_HOME_PIN_COOKIE,
  bridgeDashboardPath,
  resolveBridgeHome,
} from "@/lib/captain/bridge/bridge-home-shared";
import { DEV_NOOP_SERVICE_WORKER } from "@/lib/captain/core/pwa-dev-shared";
import {
  CAPTAIN_PWA_SOURCE_QUERY_PARAM,
  CAPTAIN_PWA_SOURCE_QUERY_VALUE,
  CAPTAIN_PWA_SOURCE_REQUEST_HEADER,
  isCaptainPwaSourceQuery,
  isCaptainStandaloneRequest,
  parseSourceQueryFromCallbackUrl,
} from "@/lib/captain/core/pwa-display-shared";
import { getCaptainFocus } from "@/lib/captain/profile/user-settings";
import { isSplashAppRoute } from "@/lib/captain/splash/splash-b-shared";
import { CRON_PATHS, isCronAuthorized } from "@/lib/cron-auth";
import { isSaaS } from "@/lib/deployment/mode";
import { authSecret, secureAuthCookiesEnabled } from "@/lib/env";
import { logger } from "@/lib/logger";
import { opensOnboardingPage } from "@/lib/onboarding/calm-onboarding-switch";
import { CAPTAIN_REQUEST_PATH_HEADER } from "@/lib/onboarding/captain-request-path-shared";
import {
  getOnboardingStatus,
  unknownOnboardingStatus,
} from "@/lib/onboarding/onboarding-service";
import { resolveParkedCaptainEntry } from "@/lib/onboarding/preference-wizard-shared";
import {
  BOT_DIGEST_TOKEN_ENV,
  verifyBotDigestToken,
} from "@/lib/ops/bot-digest-shared";
import {
  isOpsEnabled,
  resolveOpsExposure,
} from "@/lib/ops/ops-exposure-shared";
import { isOpsSurfacePath } from "@/lib/ops/ops-surface-paths-shared";
import { resolveStaffMfaGate } from "@/lib/ops/staff-mfa-gate";
import { staffMfaGateErrorMessage } from "@/lib/ops/staff-mfa-gate-shared";
import { isStaffUser } from "@/lib/ops/staff-roles";
import {
  isCaptainHelpPath,
  isCaptainTwoFactorPendingAllowedPath,
  isOpsApiPath,
  isOpsMfaExemptPath,
  isOpsPagePath,
  isProtectedPath,
  isPublicApiPath,
  isPublicPagePath,
} from "@/lib/proxy-routes";
import { productTermsRedirect } from "@/lib/proxy-terms-redirect";
import { getClientIp } from "@/lib/request-ip";

const OPS_ROBOTS_HEADER_VALUE = "noindex, nofollow, noarchive, nosnippet";

function resolveRequestTheme(
  request: NextRequest,
): CaptainThemePreference | null {
  const themeCookies = request.cookies
    .getAll(CAPTAIN_THEME_COOKIE)
    .map((entry) => entry.value);
  return resolveThemeFromQueryAndCookie(
    request.nextUrl.searchParams.get(CAPTAIN_THEME_QUERY_PARAM),
    lastValidThemeCookieValue(themeCookies) ??
      request.cookies.get(CAPTAIN_THEME_COOKIE)?.value,
  );
}

/**
 * Clear host-only shadow + set preference cookie.
 * Must use headers.append — Next ResponseCookies Map drops dual same-name sets.
 */
function setThemeCookiesOnResponse(
  response: NextResponse,
  request: NextRequest,
  theme: CaptainThemePreference,
): void {
  appendThemePreferenceSetCookieHeaders(response.headers, theme, {
    hostname: request.nextUrl.hostname,
    secure: request.nextUrl.protocol === "https:",
  });
}

/**
 * Marketing → app theme handoff: ?theme=light|dark|system
 * - Forwards request header so SSR shell matches first paint
 * - Sets parent-domain cookie for subsequent navigations
 */
function requestIsStandalonePwa(request: NextRequest): boolean {
  return isCaptainStandaloneRequest({
    sourceQuery: request.nextUrl.searchParams.get(
      CAPTAIN_PWA_SOURCE_QUERY_PARAM,
    ),
    callbackUrl: `${request.nextUrl.pathname}${request.nextUrl.search}`,
    displayModeHeader:
      request.headers.get("sec-ch-display-mode") ??
      request.headers.get("display-mode"),
  });
}

function stampPwaSourceOnLogin(request: NextRequest, login: URL): void {
  if (login.pathname !== "/login") return;
  if (!requestIsStandalonePwa(request)) return;
  login.searchParams.set(
    CAPTAIN_PWA_SOURCE_QUERY_PARAM,
    CAPTAIN_PWA_SOURCE_QUERY_VALUE,
  );
}

function requestHasPwaSource(request: NextRequest): boolean {
  if (
    isCaptainPwaSourceQuery(
      request.nextUrl.searchParams.get(CAPTAIN_PWA_SOURCE_QUERY_PARAM),
    )
  ) {
    return true;
  }
  return isCaptainPwaSourceQuery(
    parseSourceQueryFromCallbackUrl(
      request.nextUrl.searchParams.get("callbackUrl"),
    ),
  );
}

function requestLocale(request: NextRequest): MarketingLocale | null {
  return parseMarketingLocale(
    request.nextUrl.searchParams.get(CAPTAIN_LOCALE_QUERY_PARAM),
  );
}

function mergeLocaleOntoUrl(target: URL, locale: MarketingLocale): void {
  if (
    parseMarketingLocale(target.searchParams.get(CAPTAIN_LOCALE_QUERY_PARAM))
  ) {
    return;
  }
  target.searchParams.set(CAPTAIN_LOCALE_QUERY_PARAM, locale);
}

function setLocaleCookiesOnResponse(
  response: NextResponse,
  request: NextRequest,
  locale: MarketingLocale,
): void {
  appendLocalePreferenceSetCookieHeaders(response.headers, locale, {
    hostname: request.nextUrl.hostname,
    secure: request.nextUrl.protocol === "https:",
  });
}

function nextWithThemeHandoff(request: NextRequest): NextResponse {
  const theme = parseThemePreference(
    request.nextUrl.searchParams.get(CAPTAIN_THEME_QUERY_PARAM),
  );
  const locale = requestLocale(request);
  const pwaSource = requestHasPwaSource(request);

  const requestHeaders = new Headers(request.headers);
  // Overwrite any client-supplied value. Layout uses this to park /onboarding.
  requestHeaders.set(
    CAPTAIN_REQUEST_PATH_HEADER,
    `${request.nextUrl.pathname}${request.nextUrl.search}`,
  );
  if (theme) {
    requestHeaders.set(CAPTAIN_THEME_REQUEST_HEADER, theme);
  }
  if (locale) {
    requestHeaders.set(CAPTAIN_LOCALE_REQUEST_HEADER, locale);
  }
  if (pwaSource) {
    requestHeaders.set(
      CAPTAIN_PWA_SOURCE_REQUEST_HEADER,
      CAPTAIN_PWA_SOURCE_QUERY_VALUE,
    );
  }
  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });
  if (theme) {
    setThemeCookiesOnResponse(response, request, theme);
  }
  if (locale) {
    setLocaleCookiesOnResponse(response, request, locale);
  }
  return response;
}

/**
 * Auth redirects must still hand off theme onto /login (and Set-Cookie).
 * Without this, ?theme= only survives inside callbackUrl and login FOUC-defaults.
 */
function redirectWithThemeHandoff(
  request: NextRequest,
  target: URL,
  init?: number | ResponseInit,
): NextResponse {
  const theme = resolveRequestTheme(request);
  const locale = requestLocale(request);
  if (theme) {
    mergeThemeOntoSearchParams(target.searchParams, theme);
  }
  if (locale) {
    mergeLocaleOntoUrl(target, locale);
  }
  const response = NextResponse.redirect(target, init);
  if (theme) {
    setThemeCookiesOnResponse(response, request, theme);
  }
  if (locale) {
    setLocaleCookiesOnResponse(response, request, locale);
  }
  return response;
}

const BOT_DIGEST_PATH = "/api/ops/bot-digest";

/**
 * Internal bots read the aggregate digest from outside the office allowlist.
 * Exact GET path only, ops must be on, and the bearer must match the stored
 * sha256 (constant time). Anything else stays IP-gated.
 */
function isBotDigestBearerRequest(request: NextRequest, path: string): boolean {
  if (path !== BOT_DIGEST_PATH || request.method !== "GET") return false;
  if (!isOpsEnabled(process.env)) return false;
  const expected = process.env[BOT_DIGEST_TOKEN_ENV]?.trim();
  if (!expected) return false;
  return verifyBotDigestToken(request.headers.get("authorization"), expected);
}

/**
 * Sovereign + OPS_ENABLED + OPS_IP_ALLOWLIST gate for /ops and /api/ops.
 * In sovereign mode (DEPLOYMENT_MODE=sovereign), the entire ops surface is
 * hard-disabled (404) before any cron, bearer, auth, staff, or MFA check.
 * In SaaS mode, authorized Vercel crons on ops paths (support waiting-close /
 * purge) bypass it: they carry CRON_SECRET, come from Vercel IPs, and retention
 * must run with ops off. GET /api/ops/bot-digest with the valid bot bearer
 * skips only the IP check.
 */
function isOpsSurfaceBlocked(request: NextRequest, path: string): boolean {
  if (!isOpsSurfacePath(path)) return false;
  if (!isSaaS()) return true;
  if (CRON_PATHS.has(path) && isCronAuthorized(request)) return false;
  if (isBotDigestBearerRequest(request, path)) return false;
  return (
    resolveOpsExposure(process.env, getClientIp(request.headers)) !== "allow"
  );
}

function opsNotFoundResponse(path: string): NextResponse {
  if (path.startsWith("/api/")) {
    return NextResponse.json(
      { error: "Not found" },
      {
        status: 404,
        headers: { "X-Robots-Tag": OPS_ROBOTS_HEADER_VALUE },
      },
    );
  }
  return new NextResponse(null, {
    status: 404,
    headers: { "X-Robots-Tag": OPS_ROBOTS_HEADER_VALUE },
  });
}

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;

  if (path === "/sw.js" && process.env.NODE_ENV !== "production") {
    return new NextResponse(DEV_NOOP_SERVICE_WORKER, {
      headers: {
        "Content-Type": "application/javascript; charset=utf-8",
        "Cache-Control": "no-cache, no-store, must-revalidate",
        "Service-Worker-Allowed": "/",
      },
    });
  }

  // Registration enablement is enforced authoritatively in the route handler
  // (`app/api/auth/register/route.ts`); no duplicate check here.

  if (isOpsSurfaceBlocked(request, path)) {
    return opsNotFoundResponse(path);
  }

  // No in-app AGB. Signed-out /terms (and /en/terms) must not land on login.
  const termsRedirect = productTermsRedirect({
    path,
    requestOrigin: request.nextUrl.origin,
    marketingSiteUrl: process.env.MARKETING_SITE_URL,
    publicMarketingSiteUrl: process.env.NEXT_PUBLIC_MARKETING_SITE_URL,
    productPublicOrigin: process.env.NEXTAUTH_URL || process.env.AUTH_URL,
    nodeEnv: process.env.NODE_ENV,
    search: request.nextUrl.search,
    permanent: shouldUsePermanentMarketingCutover(
      process.env.MARKETING_CUTOVER_PERMANENT,
    ),
  });
  if (termsRedirect) {
    return NextResponse.redirect(termsRedirect.url, termsRedirect.status);
  }

  if (isPublicApiPath(path) || isPublicPagePath(path)) {
    return nextWithThemeHandoff(request);
  }

  if (CRON_PATHS.has(path) && isCronAuthorized(request)) {
    return NextResponse.next();
  }

  if (!isProtectedPath(path)) {
    return nextWithThemeHandoff(request);
  }

  const token = await getToken({
    req: request,
    secret: authSecret(),
    secureCookie: secureAuthCookiesEnabled(),
  });

  // Preserve query string so marketing upgrade deep-links
  // (/settings/billing?plan=solo&source=…) survive login.
  const callbackUrl = `${path}${request.nextUrl.search}`;

  if (!token?.sub) {
    if (path.startsWith("/api/")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // In-app /help: signed-out → www FAQ when cutover is armed; else login.
    // Installed PWA stays on product login — never dump captains onto www.
    // Avoids flashing captain shell before the page redirect.
    if (isCaptainHelpPath(path)) {
      const standalonePwa = requestIsStandalonePwa(request);
      if (!standalonePwa) {
        const productOrigin =
          process.env.NEXTAUTH_URL || process.env.AUTH_URL || undefined;
        const theme = resolveRequestTheme(request);
        const cutover = buildMarketingCutoverRedirectUrl(
          process.env.MARKETING_SITE_URL,
          "/help",
          {
            search: request.nextUrl.search || undefined,
            productOrigin,
            theme,
          },
        );
        if (cutover) {
          const status = shouldUsePermanentMarketingCutover(
            process.env.MARKETING_CUTOVER_PERMANENT,
          )
            ? 308
            : 307;
          const response = NextResponse.redirect(cutover, status);
          if (theme) {
            setThemeCookiesOnResponse(response, request, theme);
          }
          return response;
        }
      }
    }

    const loginPath = path.startsWith("/ops") ? "/ops/login" : "/login";
    const login = new URL(loginPath, request.url);
    login.searchParams.set("callbackUrl", callbackUrl);
    stampPwaSourceOnLogin(request, login);
    return redirectWithThemeHandoff(request, login);
  }

  // Start the live sid lookup in parallel with the token_version check so a
  // cold/expired tokenVersion cache doesn't add a sequential DB roundtrip.
  const hasSid = typeof token.sid === "string" && token.sid.length > 0;
  const sidStatusPromise = hasSid
    ? readCaptainSessionSidStatus(token.sid as string)
    : null;

  // Session revocation check — DB blip must not hard-fail the whole navigation.
  // On persistent connection errors we fail open (allow request); version mismatch
  // forces re-login; deleted account (missing-user sentinel) goes through
  // /auth/clear-stale so the JWT cookie is actually cleared.
  try {
    let currentVersion = await getUserTokenVersion(token.sub);
    const sessionVersion = normalizeJwtTokenVersion(token.tokenVersion);
    let versionOk = isCaptainSessionTokenValid(sessionVersion, currentVersion);
    // A warm isolate can still hold the pre-bump version for 15s. The
    // reissued cookie is one ahead of that cache and is not current - 1.
    if (
      !versionOk &&
      currentVersion !== MISSING_USER_TOKEN_VERSION &&
      sessionVersion > currentVersion
    ) {
      currentVersion = await getLiveUserTokenVersion(token.sub);
      versionOk = isCaptainSessionTokenValid(sessionVersion, currentVersion);
    }
    if (!versionOk && hasSid) {
      const reissueGate = await readCaptainSessionSidGate(token.sid as string);
      versionOk = isRevokeOthersReissueStillValid({
        sessionVersion,
        currentVersion,
        sidActive: reissueGate.status === "active",
        reissueUntil: reissueGate.reissueUntil,
        now: new Date(),
      });
    }
    if (!versionOk) {
      if (path.startsWith("/api/")) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      // Deleted users row: clear the JWT via /auth/clear-stale (GET lander →
      // same-origin POST). A bare /login redirect leaves the cookie on a
      // public page; the next protected nav would otherwise loop.
      if (
        currentVersion === MISSING_USER_TOKEN_VERSION &&
        !path.startsWith("/ops")
      ) {
        return redirectWithThemeHandoff(
          request,
          new URL(STALE_CAPTAIN_SESSION_PATH, request.url),
        );
      }
      const loginPath = path.startsWith("/ops") ? "/ops/login" : "/login";
      const login = new URL(loginPath, request.url);
      login.searchParams.set("callbackUrl", callbackUrl);
      login.searchParams.set("reason", "session_expired");
      stampPwaSourceOnLogin(request, login);
      return redirectWithThemeHandoff(request, login);
    }
  } catch (err) {
    logger.error("proxy.token_version_check_failed", {
      path,
      userId: token.sub,
      message: err instanceof Error ? err.message : String(err),
      cause:
        err &&
        typeof err === "object" &&
        "cause" in err &&
        (err as { cause?: unknown }).cause instanceof Error
          ? (err as { cause: Error }).cause.message
          : undefined,
    });
    if (path.startsWith("/api/")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  // Live sid check. Missing sid is a pre-release token and stays allowed.
  // Lookup errors fail open, same as the token_version gate above.
  if (sidStatusPromise) {
    const status = await sidStatusPromise;
    const verdict = classifySessionSid({
      sid: token.sid as string,
      lookup:
        status === "active"
          ? "row_active"
          : status === "revoked"
            ? "row_revoked"
            : status === "error"
              ? "error"
              : "row_missing",
    });
    if (verdict === "reject") {
      if (path.startsWith("/api/")) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      // Sid row missing/revoked (e.g. users cascade-delete) must clear the JWT.
      // tokenVersion's 15s process cache can still look valid after an external
      // delete, so the MISSING_USER branch above never runs on this request.
      if (!path.startsWith("/ops")) {
        return redirectWithThemeHandoff(
          request,
          new URL(STALE_CAPTAIN_SESSION_PATH, request.url),
        );
      }
      const login = new URL("/ops/login", request.url);
      login.searchParams.set("callbackUrl", callbackUrl);
      login.searchParams.set("reason", "session_expired");
      stampPwaSourceOnLogin(request, login);
      return redirectWithThemeHandoff(request, login);
    }
  }

  if (
    isCaptainTwoFactorPendingSession({
      twoFactorEnabled: token.twoFactorEnabled === true,
      twoFactorSatisfied: token.twoFactorSatisfied === true,
    }) &&
    !isCaptainTwoFactorPendingAllowedPath(path)
  ) {
    if (path.startsWith("/api/")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const login = new URL("/login", request.url);
    login.searchParams.set("callbackUrl", callbackUrl);
    login.searchParams.set("reason", "two_factor");
    stampPwaSourceOnLogin(request, login);
    return redirectWithThemeHandoff(request, login);
  }

  if (isOpsPagePath(path) || isOpsApiPath(path)) {
    if (!isSaaS()) {
      if (path.startsWith("/api/")) {
        return NextResponse.json({ error: "Not found" }, { status: 404 });
      }
      return new NextResponse(null, { status: 404 });
    }

    const staff = await isStaffUser(token.sub);
    if (!staff) {
      if (path.startsWith("/api/")) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      return NextResponse.redirect(new URL("/bridge", request.url));
    }

    if (!isOpsMfaExemptPath(path)) {
      const gate = await resolveStaffMfaGate(
        token.sub,
        token.staffMfaVerified === true,
      );
      if (gate !== "ok") {
        const error = staffMfaGateErrorMessage(gate);
        if (path.startsWith("/api/")) {
          return NextResponse.json({ error }, { status: 403 });
        }
        const mfa = new URL("/ops/mfa", request.url);
        mfa.searchParams.set("callbackUrl", callbackUrl);
        return redirectWithThemeHandoff(request, mfa);
      }
    }
  }

  // Onboarding gate as a real HTTP 307 before any HTML: the captain layout
  // streams behind a Suspense boundary (splash on first paint), so a redirect()
  // there would only be a soft client redirect. The layout keeps its check as
  // a backstop. Document requests only (RSC soft navs hit the layout check).
  const isDocument = !request.headers.has("rsc");
  // `/bridge` needs the focus too: start it beside the onboarding read, not
  // after it (2026-12-22).
  const bridgeFocusPromise =
    path === "/bridge" && isDocument
      ? getCaptainFocus(token.sub).catch(() => "unified" as const)
      : null;
  if (isSplashAppRoute(path) && isDocument) {
    // Fail closed like the layout: a lookup error means onboarding, not a 500.
    const onboarding = await getOnboardingStatus(token.sub).catch(() =>
      unknownOnboardingStatus(),
    );
    if (onboarding.requiresOnboarding) {
      let target: string | null;
      if (await opensOnboardingPage()) {
        target = "/onboarding";
      } else {
        const focus = bridgeFocusPromise
          ? await bridgeFocusPromise
          : await getCaptainFocus(token.sub).catch(() => "unified" as const);
        const dashboard = resolveBridgeHome({
          focus,
          pinned: request.cookies.get(BRIDGE_HOME_PIN_COOKIE)?.value,
          last: request.cookies.get(BRIDGE_HOME_LAST_COOKIE)?.value,
        });
        target = resolveParkedCaptainEntry(
          `${path}${request.nextUrl.search}`,
          bridgeDashboardPath(dashboard),
        );
      }
      if (target) {
        return redirectWithThemeHandoff(request, new URL(target, request.url));
      }
    }
  }

  // Übersicht has no page of its own (2026-12-21): `/bridge` opens one of
  // its dashboards. A real 307 here, as for onboarding above: the page's own
  // redirect would only be a soft one behind the splash. Soft navs (RSC)
  // still use that page redirect. The query (`?person=`, `?setup=1`) stays.
  if (bridgeFocusPromise) {
    const focus = await bridgeFocusPromise;
    const dashboard = resolveBridgeHome({
      focus,
      pinned: request.cookies.get(BRIDGE_HOME_PIN_COOKIE)?.value,
      last: request.cookies.get(BRIDGE_HOME_LAST_COOKIE)?.value,
    });
    // Same origin, cookies already set: a plain 307, no theme/locale query.
    return NextResponse.redirect(
      new URL(
        `${bridgeDashboardPath(dashboard)}${request.nextUrl.search}`,
        request.url,
      ),
      307,
    );
  }

  return nextWithThemeHandoff(request);
}

export const config = {
  matcher: [
    // Always, whatever the path ends in: `/ops/x.png` must meet the ops lock too.
    "/ops/:path*",
    "/api/ops/:path*",
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};

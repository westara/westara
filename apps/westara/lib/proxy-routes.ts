/** Public routes and path helpers for proxy.ts (testable without Next.js runtime). */

import { CONTRACT_ACTION_PUBLIC_PATHS } from "@captain/marketing-shared";

import {
  MCP_HEALTH_PATH,
  MCP_SERVER_DISCOVERY_PATH,
  OPENAI_APPS_CHALLENGE_PATH,
} from "@/lib/captain/mcp/mcp-shared";
import { PRODUCT_CRAWLER_PUBLIC_PATHS } from "@/lib/seo/product-robots-shared";

export { isCaptainTwoFactorPendingAllowedPath } from "@/lib/auth/two-factor-shared";

const PUBLIC_API_PREFIXES = ["/api/auth/", "/api/health/"] as const;

const PUBLIC_API_PATHS = new Set([
  "/api/health",
  // MCP connector — OAuth 2.1 endpoints. The MCP client authenticates with a
  // bearer token, not a NextAuth session; the token is checked in the route.
  "/api/mcp",
  "/api/mcp/authorize",
  "/api/mcp/authorize/grant",
  "/api/mcp/token",
  "/api/mcp/revoke",
  "/api/mcp/metadata",
  // "Das war ich nicht" link (signed token is the credential; throttled).
  "/api/legal/contract-objection",
  "/api/deployment/runtime",
  "/api/setup/status",
  "/api/setup/sovereign",
  "/api/household/invites/preview",
  // Ops Bot Digest — bearer token (sha256 env) checked in the route; 404 when unset.
  "/api/ops/bot-digest",
  // Vendor webhooks — signature-verified in the route handlers (no session).
  "/api/billing/webhooks/stripe",
  "/api/billing/webhooks/btcpay",
  // Bank AIS: browser return (GET) + aggregator callbacks.finalised (POST).
  "/api/bank-ais/callback",
  "/api/comms/notes/confirm",
  "/api/comms/notes/unsubscribe",
  "/api/legal/operator",
  // § 312k / § 356a declarations — no login by law; throttled + Turnstile.
  "/api/legal/contract-requests",
  "/api/contact",
  "/api/help/public-vote",
  "/api/billing/cancellations",
  "/api/billing/cancellations/confirm",
]);

/** Auth flows + legacy PWA icon routes (static `/brand/*` is matcher-excluded). */
const PUBLIC_PAGE_PREFIXES = ["/auth/", "/pwa-icon/", "/notes/"] as const;

/** OAuth discovery documents (RFC 8414 / RFC 9728). Public by design. */
const PUBLIC_WELL_KNOWN_PREFIXES = [
  "/.well-known/oauth-authorization-server",
  "/.well-known/oauth-protected-resource",
] as const;

const PUBLIC_PAGE_PATHS = new Set([
  "/",
  "/login",
  "/ops/login",
  "/welcome",
  // /help is in-app only (captain shell). Signed-out handled in proxy:
  // marketing cutover when armed, otherwise login with callback.
  "/sign-up",
  "/plans",
  "/kuendigen",
  "/kuendigen/bestaetigen",
  "/register",
  "/verify-email",
  "/confirm-email",
  // /onboarding requires a live session + tokenVersion check in proxy.
  // Keeping it public allowed zombie JWTs after tenant wipe to hit the page
  // without revocation and crash on profile/settings FK writes.
  "/setup",
  "/invite",
  "/offline",
  // § 312k cancellation button + § 356a withdrawal function (no login).
  ...CONTRACT_ACTION_PUBLIC_PATHS,
  // Next metadata file routes (`app/icon.png`, `app/apple-icon.png`)
  // Next 16 serves these with extension for static PNG metadata files.
  "/icon",
  "/icon.png",
  "/apple-icon",
  "/apple-icon.png",
  "/manifest.webmanifest",
  "/sw.js",
  // Cookieless pageview script. Signed-out /login must be able to load it.
  "/stats/script.js",
  // MCP server card and the liveness path it advertises. The routes 404
  // while the connector is off; they stay public so the 404 is not a login.
  MCP_SERVER_DISCOVERY_PATH,
  MCP_HEALTH_PATH,
  // OpenAI plugin domain verification (plain-text token; 404 when unset).
  OPENAI_APPS_CHALLENGE_PATH,
  // Crawlers must reach robots.txt without a login redirect (GSC + Googlebot).
  ...PRODUCT_CRAWLER_PUBLIC_PATHS,
]);

/** In-app help — not a public marketing page; special signed-out routing in proxy. */
export function isCaptainHelpPath(path: string): boolean {
  return path === "/help";
}

/** Token in the path is the credential. The bare prefix stays signed-in. */
export function isTradingViewWebhookPath(path: string): boolean {
  return /^\/api\/webhooks\/tradingview\/[^/]+$/.test(path);
}

export function isPublicApiPath(path: string): boolean {
  if (PUBLIC_API_PATHS.has(path)) return true;
  if (isTradingViewWebhookPath(path)) return true;
  return PUBLIC_API_PREFIXES.some((prefix) => path.startsWith(prefix));
}

export function isPublicPagePath(path: string): boolean {
  if (PUBLIC_PAGE_PATHS.has(path)) return true;
  // Umami collect endpoint (/stats/api/send) must be reachable signed-out.
  if (path === "/stats" || path.startsWith("/stats/")) return true;
  if (PUBLIC_WELL_KNOWN_PREFIXES.some((prefix) => path.startsWith(prefix))) {
    return true;
  }
  return PUBLIC_PAGE_PREFIXES.some((prefix) => path.startsWith(prefix));
}

export function isOpsLoginPath(path: string): boolean {
  return path === "/ops/login";
}

/** Staff MFA setup/verify — requires auth + staff role, not prior MFA. */
export function isOpsMfaExemptPath(path: string): boolean {
  return path === "/ops/mfa" || path.startsWith("/api/ops/mfa");
}

export function isOpsPagePath(path: string): boolean {
  if (isOpsLoginPath(path)) return false;
  return path === "/ops" || path.startsWith("/ops/");
}

export function isOpsApiPath(path: string): boolean {
  return path === "/api/ops" || path.startsWith("/api/ops/");
}

export function isProtectedPath(path: string): boolean {
  if (path.startsWith("/api/")) return !isPublicApiPath(path);
  return !isPublicPagePath(path);
}

import { describe, expect, it } from "vitest";

import { STALE_CAPTAIN_SESSION_PATH } from "@/lib/auth/captain-session-shared";
import {
  isCaptainHelpPath,
  isCaptainTwoFactorPendingAllowedPath,
  isOpsApiPath,
  isOpsMfaExemptPath,
  isOpsPagePath,
  isProtectedPath,
  isPublicApiPath,
  isPublicPagePath,
  isTradingViewWebhookPath,
} from "./proxy-routes";

describe("isPublicApiPath", () => {
  it("allows auth and health endpoints", () => {
    expect(isPublicApiPath("/api/health")).toBe(true);
    expect(isPublicApiPath("/api/health/live")).toBe(true);
    expect(isPublicApiPath("/api/health/ready")).toBe(true);
    expect(isPublicApiPath("/api/ops/bot-digest")).toBe(true);
    expect(isPublicApiPath("/api/ops/cockpit")).toBe(false);
    expect(isPublicApiPath("/api/deployment/runtime")).toBe(true);
    expect(isPublicApiPath("/api/setup/status")).toBe(true);
    expect(isPublicApiPath("/api/setup/sovereign")).toBe(true);
    expect(isPublicApiPath("/api/household/invites/preview")).toBe(true);
    expect(isPublicApiPath("/api/billing/webhooks/stripe")).toBe(true);
    expect(isPublicApiPath("/api/billing/webhooks/btcpay")).toBe(true);
    expect(isPublicApiPath("/api/bank-ais/callback")).toBe(true);
    expect(isPublicApiPath("/api/comms/notes/confirm")).toBe(true);
    expect(isPublicApiPath("/api/legal/operator")).toBe(true);
    expect(isPublicApiPath("/api/contact")).toBe(true);
    expect(isPublicApiPath("/api/help/public-vote")).toBe(true);
    expect(isPublicApiPath("/api/help/useful")).toBe(false);
    expect(isPublicApiPath("/api/billing/cancellations")).toBe(true);
    expect(isPublicApiPath("/api/billing/cancellations/confirm")).toBe(true);
    expect(isPublicApiPath("/api/comms/notes/unsubscribe")).toBe(true);
    expect(isPublicApiPath("/api/auth/signin")).toBe(true);
    expect(isPublicApiPath("/api/auth/register")).toBe(true);
    expect(isPublicApiPath("/api/auth/callback/credentials")).toBe(true);
  });

  it("allows the MCP OAuth endpoints", () => {
    expect(isPublicApiPath("/api/mcp")).toBe(true);
    expect(isPublicApiPath("/api/mcp/authorize")).toBe(true);
    expect(isPublicApiPath("/api/mcp/authorize/grant")).toBe(true);
    expect(isPublicApiPath("/api/mcp/token")).toBe(true);
    expect(isPublicApiPath("/api/mcp/revoke")).toBe(true);
    expect(isPublicApiPath("/api/mcp/metadata")).toBe(true);
  });

  it("allows a TradingView webhook only when the URL carries a token", () => {
    expect(isTradingViewWebhookPath("/api/webhooks/tradingview/abc")).toBe(
      true,
    );
    expect(isPublicApiPath("/api/webhooks/tradingview/abcDEF123_-token")).toBe(
      true,
    );
    expect(isPublicApiPath("/api/webhooks/tradingview")).toBe(false);
    expect(isPublicApiPath("/api/webhooks/tradingview/")).toBe(false);
    expect(isPublicApiPath("/api/webhooks/tradingview/abc/extra")).toBe(false);
    expect(isPublicApiPath("/api/tradingview/webhook")).toBe(false);
  });

  it("denies protected API routes", () => {
    expect(isPublicApiPath("/api/import")).toBe(false);
    expect(isPublicApiPath("/api/two-factor/verify")).toBe(false);
    expect(isPublicApiPath("/api/reports/year-end-aum")).toBe(false);
    expect(isPublicApiPath("/api/alerts")).toBe(false);
    expect(isPublicApiPath("/api/bank-ais/status")).toBe(false);
    expect(isPublicApiPath("/api/bank-ais/requisitions")).toBe(false);
  });
});

describe("isPublicPagePath", () => {
  it("allows login, offline, auth confirm, PWA assets, and home redirect", () => {
    expect(isPublicPagePath("/")).toBe(true);
    expect(isPublicPagePath("/login")).toBe(true);
    expect(isPublicPagePath("/ops/login")).toBe(true);
    expect(isPublicPagePath("/welcome")).toBe(true);
    expect(isPublicPagePath("/help")).toBe(false);
    expect(isCaptainHelpPath("/help")).toBe(true);
    expect(isPublicPagePath("/plans")).toBe(true);
    expect(isPublicPagePath("/kuendigen")).toBe(true);
    expect(isPublicPagePath("/kuendigen/bestaetigen")).toBe(true);
    expect(isPublicPagePath("/invite")).toBe(true);
    expect(isPublicPagePath("/offline")).toBe(true);
    expect(isPublicPagePath("/auth/confirm")).toBe(true);
    expect(isPublicPagePath(STALE_CAPTAIN_SESSION_PATH)).toBe(true);
    expect(isProtectedPath(STALE_CAPTAIN_SESSION_PATH)).toBe(false);
    expect(isPublicPagePath("/notes/confirm")).toBe(true);
    expect(isPublicPagePath("/notes/unsubscribe")).toBe(true);
    expect(isPublicPagePath("/stats/api/send")).toBe(true);
    expect(isPublicPagePath("/statsx")).toBe(false);
    expect(isPublicPagePath("/apple-icon")).toBe(true);
    expect(isPublicPagePath("/apple-icon.png")).toBe(true);
    expect(isPublicPagePath("/icon")).toBe(true);
    expect(isPublicPagePath("/icon.png")).toBe(true);
    expect(isPublicPagePath("/manifest.webmanifest")).toBe(true);
    expect(isPublicPagePath("/pwa-icon/192")).toBe(true);
    expect(isPublicPagePath("/sw.js")).toBe(true);
    expect(isPublicPagePath("/stats/script.js")).toBe(true);
    expect(isPublicPagePath("/robots.txt")).toBe(true);
  });

  it("allows the OAuth discovery documents", () => {
    expect(isPublicPagePath("/.well-known/oauth-authorization-server")).toBe(
      true,
    );
    expect(isPublicPagePath("/.well-known/oauth-protected-resource")).toBe(
      true,
    );
    expect(isPublicPagePath("/.well-known/oauth-protected-resource/mcp")).toBe(
      true,
    );
    expect(isPublicPagePath("/.well-known/mcp-server")).toBe(true);
    expect(isPublicPagePath("/.well-known/openai-apps-challenge")).toBe(true);
    expect(isPublicPagePath("/.well-known/openai-apps-challenge/x")).toBe(
      false,
    );
    expect(isPublicPagePath("/health")).toBe(true);
    expect(isPublicPagePath("/healthz")).toBe(false);
  });

  it("denies captain pages", () => {
    expect(isPublicPagePath("/bridge")).toBe(false);
    expect(isPublicPagePath("/settings/profile")).toBe(false);
  });

  it("protects onboarding so deleted JWTs hit tokenVersion gate", () => {
    expect(isPublicPagePath("/onboarding")).toBe(false);
    expect(isProtectedPath("/onboarding")).toBe(true);
  });
});

describe("isOpsPagePath", () => {
  it("matches ops console routes", () => {
    expect(isOpsPagePath("/ops")).toBe(true);
    expect(isOpsPagePath("/ops/search")).toBe(true);
    expect(isOpsPagePath("/ops/login")).toBe(false);
    expect(isOpsPagePath("/bridge")).toBe(false);
  });
});

describe("isOpsMfaExemptPath", () => {
  it("allows MFA setup routes", () => {
    expect(isOpsMfaExemptPath("/ops/mfa")).toBe(true);
    expect(isOpsMfaExemptPath("/api/ops/mfa/setup")).toBe(true);
    expect(isOpsMfaExemptPath("/ops/search")).toBe(false);
  });
});

describe("isCaptainTwoFactorPendingAllowedPath", () => {
  it("allows login, NextAuth, and protected verify", () => {
    expect(isCaptainTwoFactorPendingAllowedPath("/login")).toBe(true);
    expect(isCaptainTwoFactorPendingAllowedPath("/api/two-factor/verify")).toBe(
      true,
    );
    expect(isCaptainTwoFactorPendingAllowedPath("/bridge")).toBe(false);
  });
});

describe("isOpsApiPath", () => {
  it("matches ops API routes", () => {
    expect(isOpsApiPath("/api/ops/tenants")).toBe(true);
    expect(
      isOpsApiPath(
        "/api/ops/tenants/11111111-1111-1111-1111-111111111111/payments",
      ),
    ).toBe(true);
    expect(
      isOpsApiPath(
        "/api/ops/tenants/archive/22222222-2222-4222-8222-222222222222/payments",
      ),
    ).toBe(true);
    expect(isOpsApiPath("/api/ops/comped-plans")).toBe(true);
    expect(isOpsApiPath("/api/admin/comped-plans")).toBe(false);
  });
});

describe("isProtectedPath", () => {
  it("protects all non-public API and page routes", () => {
    expect(isProtectedPath("/api/import")).toBe(true);
    expect(isProtectedPath("/api/reports/year-end-aum")).toBe(true);
    expect(isProtectedPath("/bridge")).toBe(true);
    expect(isProtectedPath("/help")).toBe(true);
  });

  it("does not protect public routes", () => {
    expect(isProtectedPath("/api/health")).toBe(false);
    expect(isProtectedPath("/api/health/live")).toBe(false);
    expect(isProtectedPath("/login")).toBe(false);
  });
});

describe("§ 312k / § 356a public routes (no login)", () => {
  it.each(["/kuendigen", "/widerrufen", "/cancel", "/withdraw", "/einwand"])(
    "%s is a public page",
    (path) => {
      expect(isPublicPagePath(path)).toBe(true);
      expect(isProtectedPath(path)).toBe(false);
    },
  );

  it("declaration API is public; ops queue API stays protected", () => {
    expect(isPublicApiPath("/api/legal/contract-requests")).toBe(true);
    expect(isPublicApiPath("/api/legal/contract-objection")).toBe(true);
    expect(isPublicApiPath("/api/ops/contract-requests/x/execute")).toBe(false);
    expect(isPublicApiPath("/api/ops/contract-requests")).toBe(false);
    expect(isPublicPagePath("/ops/contracts")).toBe(false);
  });
});

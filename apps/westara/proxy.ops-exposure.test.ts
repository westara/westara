import { createHash } from "node:crypto";
import { unstable_doesMiddlewareMatch as proxyMatches } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getToken = vi.fn();

vi.mock("next-auth/jwt", () => ({
  getToken: (...a: unknown[]) => getToken(...a),
}));
vi.mock("@/lib/auth/token-version", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth/token-version")>()),
  getUserTokenVersion: vi.fn(async () => 1),
  getLiveUserTokenVersion: vi.fn(async () => 1),
}));
vi.mock("@/lib/auth/captain-session-status", () => ({
  readCaptainSessionSidStatus: vi.fn(async () => "active"),
  readCaptainSessionSidGate: vi.fn(async () => ({
    status: "active",
    reissueUntil: null,
  })),
}));
vi.mock("@/lib/onboarding/onboarding-service", () => ({
  getOnboardingStatus: vi.fn(async () => ({
    completed: true,
    completedAt: "2026-10-01T00:00:00.000Z",
    requiresOnboarding: false,
  })),
  unknownOnboardingStatus: () => ({
    completed: false,
    completedAt: null,
    requiresOnboarding: true,
  }),
}));

const { config, proxy } = await import("./proxy");

const CRON_SECRET = "test-cron-secret-for-ops-exposure";
const OFFICE_IP = "203.0.113.7";

const BOT_TOKEN = "test-bot-digest-token-ops-exposure";
const BOT_TOKEN_SHA256 = createHash("sha256").update(BOT_TOKEN).digest("hex");
const BOT_IP = "198.51.100.42";
const BOT_AUTH = { authorization: `Bearer ${BOT_TOKEN}`, "x-real-ip": BOT_IP };

function req(
  path: string,
  headers: Record<string, string> = {},
  method = "GET",
) {
  return new NextRequest(new URL(path, "https://app.westara.io"), {
    headers,
    method,
  });
}

function expectPassesGate(res: Response) {
  expect(res.status).toBe(200);
  expect(res.headers.get("x-middleware-next")).toBe("1");
}

function expectOps404(res: Response) {
  expect(res.status).toBe(404);
  expect(res.headers.get("x-robots-tag")).toContain("noindex");
}

describe("proxy ops exposure gate", () => {
  beforeEach(() => {
    getToken.mockReset().mockResolvedValue(null);
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("E2E_SKIP_RATE_LIMITS", "");
    vi.stubEnv("OPS_ENABLED", "");
    vi.stubEnv("OPS_IP_ALLOWLIST", "");
    vi.stubEnv("CRON_SECRET", CRON_SECRET);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("OPS_ENABLED unset in production: pages and API are 404", async () => {
    const page = await proxy(req("/ops/login", { "x-real-ip": OFFICE_IP }));
    expectOps404(page);
    expect(await page.text()).toBe("");

    const api = await proxy(
      req("/api/ops/cockpit", { "x-real-ip": OFFICE_IP }),
    );
    expectOps404(api);
    expect(await api.json()).toEqual({ error: "Not found" });
  });

  it("OPS_ENABLED=true without an allowlist in production is 404", async () => {
    vi.stubEnv("OPS_ENABLED", "true");
    expectOps404(await proxy(req("/ops", { "x-real-ip": OFFICE_IP })));
    expectOps404(await proxy(req("/ops/login", { "x-real-ip": OFFICE_IP })));
  });

  it("enabled + allowlisted IP reaches the ops login; other IPs get 404", async () => {
    vi.stubEnv("OPS_ENABLED", "true");
    vi.stubEnv("OPS_IP_ALLOWLIST", OFFICE_IP);

    const allowed = await proxy(req("/ops/login", { "x-real-ip": OFFICE_IP }));
    expect(allowed.status).not.toBe(404);

    expectOps404(
      await proxy(req("/ops/login", { "x-real-ip": "203.0.113.8" })),
    );
    expectOps404(await proxy(req("/ops/login")));
  });

  it("bot digest stays behind the gate", async () => {
    expectOps404(
      await proxy(req("/api/ops/bot-digest", { "x-real-ip": OFFICE_IP })),
    );
  });

  it.each([
    "/api/ops/support/purge-cron",
    "/api/ops/support/waiting-close-cron",
  ])(
    "authorized cron %s passes with ops off and no allowlist",
    async (path) => {
      const res = await proxy(
        req(path, { authorization: `Bearer ${CRON_SECRET}` }),
      );
      expect(res.status).toBe(200);
      expect(res.headers.get("x-middleware-next")).toBe("1");
    },
  );

  it("authorized cron from a Vercel IP off the allowlist still passes", async () => {
    vi.stubEnv("OPS_ENABLED", "true");
    vi.stubEnv("OPS_IP_ALLOWLIST", OFFICE_IP);
    const res = await proxy(
      req("/api/ops/support/purge-cron", {
        authorization: `Bearer ${CRON_SECRET}`,
        "x-real-ip": "76.76.21.21",
      }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("x-middleware-next")).toBe("1");
  });

  it("cron path with a wrong secret is still 404", async () => {
    expectOps404(
      await proxy(
        req("/api/ops/support/purge-cron", { authorization: "Bearer nope" }),
      ),
    );
  });

  describe("bot digest bearer bypass", () => {
    beforeEach(() => {
      vi.stubEnv("OPS_ENABLED", "true");
      vi.stubEnv("OPS_IP_ALLOWLIST", OFFICE_IP);
      vi.stubEnv("OPS_BOT_DIGEST_TOKEN_SHA256", BOT_TOKEN_SHA256);
    });

    it("valid bearer from a non-allowlisted IP passes the IP gate", async () => {
      expectPassesGate(await proxy(req("/api/ops/bot-digest", BOT_AUTH)));
    });

    it("valid bearer passes with no allowlist in production", async () => {
      vi.stubEnv("OPS_IP_ALLOWLIST", "");
      expectPassesGate(await proxy(req("/api/ops/bot-digest", BOT_AUTH)));
    });

    it("stored hash with surrounding whitespace/uppercase still verifies", async () => {
      vi.stubEnv(
        "OPS_BOT_DIGEST_TOKEN_SHA256",
        `  ${BOT_TOKEN_SHA256.toUpperCase()}  `,
      );
      expectPassesGate(await proxy(req("/api/ops/bot-digest", BOT_AUTH)));
    });

    it.each([
      ["no authorization header", { "x-real-ip": BOT_IP }],
      [
        "wrong token",
        { authorization: "Bearer wrong-token", "x-real-ip": BOT_IP },
      ],
      [
        "raw token without Bearer scheme",
        { authorization: BOT_TOKEN, "x-real-ip": BOT_IP },
      ],
      [
        "the hash itself as bearer",
        { authorization: `Bearer ${BOT_TOKEN_SHA256}`, "x-real-ip": BOT_IP },
      ],
      [
        "CRON_SECRET as bearer",
        { authorization: `Bearer ${CRON_SECRET}`, "x-real-ip": BOT_IP },
      ],
    ])("%s from a non-allowlisted IP is 404", async (_label, headers) => {
      expectOps404(await proxy(req("/api/ops/bot-digest", headers)));
    });

    it.each([
      ["unset", undefined],
      ["empty", ""],
      ["whitespace", "   "],
      ["malformed", "not-a-sha256-hex"],
    ])("token hash %s: valid-looking bearer is 404", async (_label, value) => {
      vi.stubEnv("OPS_BOT_DIGEST_TOKEN_SHA256", value);
      expectOps404(await proxy(req("/api/ops/bot-digest", BOT_AUTH)));
    });

    it.each([
      ["unset", ""],
      ["false", "false"],
      ["TRUE", "TRUE"],
    ])("OPS_ENABLED %s: valid bearer is 404", async (_label, value) => {
      vi.stubEnv("OPS_ENABLED", value);
      expectOps404(await proxy(req("/api/ops/bot-digest", BOT_AUTH)));
      vi.stubEnv("OPS_IP_ALLOWLIST", "");
      expectOps404(await proxy(req("/api/ops/bot-digest", BOT_AUTH)));
    });

    it.each(["POST", "PUT", "DELETE", "HEAD"])(
      "%s with a valid bearer from a non-allowlisted IP is 404",
      async (method) => {
        expectOps404(await proxy(req("/api/ops/bot-digest", BOT_AUTH, method)));
      },
    );

    it.each([
      "/ops",
      "/ops/login",
      "/api/ops/cockpit",
      "/api/ops/bot-digest/extra",
      "/api/ops/bot-digest/",
      "/api/ops/bot-digest-extra",
      "/api/ops/support/purge-cron",
    ])(
      "%s with a valid bot bearer from a non-allowlisted IP is 404",
      async (path) => {
        expectOps404(await proxy(req(path, BOT_AUTH)));
      },
    );

    it("query string does not change the exact-path match", async () => {
      expectPassesGate(await proxy(req("/api/ops/bot-digest?x=1", BOT_AUTH)));
    });
  });

  it("non-ops paths are untouched by the gate", async () => {
    const res = await proxy(req("/login"));
    expect(res.status).not.toBe(404);
  });
});

describe("proxy matcher", () => {
  it.each([
    "/ops",
    "/ops/users/abc",
    "/ops/users/abc.png",
    "/api/ops/tenants/abc.svg",
    "/api/ops/staff/abc.ico",
    "/bridge",
  ])("runs on %s", (path) => {
    expect(proxyMatches({ config, url: path })).toBe(true);
  });

  it.each([
    "/brand/westara-mark-128.png",
    "/_next/static/chunks/a.js",
    "/favicon.ico",
  ])("leaves the static file %s alone", (path) => {
    expect(proxyMatches({ config, url: path })).toBe(false);
  });
});

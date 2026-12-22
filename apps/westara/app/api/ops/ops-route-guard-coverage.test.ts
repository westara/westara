import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { CRON_PATHS } from "@/lib/cron-auth";

/**
 * Every handler under app/api/ops must go through the shared ops guard
 * (lib/ops/saas-ops-guard): SaaS-only, signed in, staff permission, staff MFA.
 * Hand-rolled role checks drift (they skipped MFA before). The only routes
 * outside the guard are listed here with the auth they use instead.
 */
const OPS_API_DIR = path.join(__dirname);

const GUARD_CALL =
  /\b(requireOpsApiAccess|requireOpsApiContext|requireSuperAdminApiAccess)\(/g;
const HANDLER_EXPORT =
  /^export\s+(?:async\s+function|const)\s+(GET|POST|PUT|PATCH|DELETE)\b/gm;

type Exception = { reason: string; mustContain: readonly string[] };

const EXCEPTIONS: Record<string, Exception> = {
  "bot-digest/route.ts": {
    reason: "bot bearer token (OPS_BOT_DIGEST_TOKEN_SHA256), no staff session",
    mustContain: ["BOT_DIGEST_TOKEN_ENV", "verifyBotDigestToken("],
  },
  "support/purge-cron/route.ts": {
    reason: "Vercel cron, CRON_SECRET",
    mustContain: ["isCronAuthorized("],
  },
  "support/waiting-close-cron/route.ts": {
    reason: "Vercel cron, CRON_SECRET",
    mustContain: ["isCronAuthorized("],
  },
};

function listRouteFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listRouteFiles(full));
    else if (entry.name === "route.ts") out.push(full);
  }
  return out;
}

const routes = listRouteFiles(OPS_API_DIR)
  .map((file) => ({
    rel: path.relative(OPS_API_DIR, file).split(path.sep).join("/"),
    source: readFileSync(file, "utf8"),
  }))
  .sort((a, b) => a.rel.localeCompare(b.rel));

describe("ops API guard coverage", () => {
  it("finds the ops routes", () => {
    expect(routes.length).toBeGreaterThan(50);
  });

  it.each(
    routes
      .filter((r) => !(r.rel in EXCEPTIONS))
      .map((r) => [r.rel, r.source] as const),
  )("%s calls the shared ops guard once per handler", (_rel, source) => {
    const handlers = source.match(HANDLER_EXPORT)?.length ?? 0;
    const guardCalls = source.match(GUARD_CALL)?.length ?? 0;
    expect(handlers).toBeGreaterThan(0);
    expect(guardCalls).toBeGreaterThanOrEqual(handlers);
  });

  it.each(Object.entries(EXCEPTIONS))(
    "exception %s still exists and uses its own auth",
    (rel, exception) => {
      const route = routes.find((r) => r.rel === rel);
      expect(route, `${rel} is gone: drop it from EXCEPTIONS`).toBeDefined();
      for (const marker of exception.mustContain) {
        expect(route?.source, `${rel}: ${exception.reason}`).toContain(marker);
      }
    },
  );

  it("cron exceptions are registered cron paths", () => {
    for (const rel of Object.keys(EXCEPTIONS)) {
      if (!rel.includes("-cron/")) continue;
      const apiPath = `/api/ops/${rel.replace(/\/route\.ts$/, "")}`;
      expect(CRON_PATHS.has(apiPath), apiPath).toBe(true);
    }
  });
});

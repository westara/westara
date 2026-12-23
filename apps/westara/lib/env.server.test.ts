import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resetDeploymentModeCacheForTests } from "@/lib/deployment/mode";
import { checkProductionEnv } from "@/lib/env.server";

const CRON_WARNING = expect.stringContaining("INTERNAL_CRON_ENABLED");

describe("checkProductionEnv for a self-hosted install", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("DEPLOYMENT_MODE", "sovereign");
    vi.stubEnv("DATABASE_URL", "postgresql://captain_app:x@db:5432/westara");
    vi.stubEnv("NEXTAUTH_SECRET", "x".repeat(32));
    vi.stubEnv("NEXTAUTH_URL", "https://westara.example.com");
    vi.stubEnv("CRON_SECRET", "test-cron-secret");
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("INTERNAL_CRON_ENABLED", "");
    resetDeploymentModeCacheForTests();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    resetDeploymentModeCacheForTests();
  });

  it("needs no mail provider", () => {
    const result = checkProductionEnv();
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.warnings.join("\n")).not.toMatch(/RESEND/);
  });

  it("warns, without failing, while the built-in scheduler is off", () => {
    expect(checkProductionEnv()).toMatchObject({
      ok: true,
      warnings: expect.arrayContaining([CRON_WARNING]),
    });
  });

  it("does not warn once the scheduler is on", () => {
    vi.stubEnv("INTERNAL_CRON_ENABLED", "true");
    expect(checkProductionEnv().warnings).not.toContainEqual(CRON_WARNING);
  });

  it("does not emit SaaS-only Sentry/Vercel warnings on a self-hosted install", () => {
    const result = checkProductionEnv();
    expect(result.warnings.join("\n")).not.toMatch(/SENTRY_DSN|Vercel/);
  });

  it("warns when REGISTRATION_ENABLED is open on a sovereign install", () => {
    vi.stubEnv("REGISTRATION_ENABLED", "true");
    expect(checkProductionEnv().warnings).toEqual(
      expect.arrayContaining([expect.stringContaining("REGISTRATION_ENABLED")]),
    );
  });

  it("does not warn on the hosted service", () => {
    vi.stubEnv("DEPLOYMENT_MODE", "saas");
    resetDeploymentModeCacheForTests();
    expect(checkProductionEnv().warnings).not.toContainEqual(CRON_WARNING);
  });
});

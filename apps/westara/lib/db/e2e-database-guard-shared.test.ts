import { describe, expect, it } from "vitest";

import {
  applyE2eDatabaseEnv,
  evaluateE2eDatabaseGuard,
  isLocalPostgresHost,
} from "@/lib/db/e2e-database-guard-shared";

/** Next.js ProcessEnv requires NODE_ENV; tests pass a minimal env stub. */
function testEnv(
  overrides: Record<string, string | undefined>,
): NodeJS.ProcessEnv {
  return {
    NODE_ENV: "test",
    ...overrides,
  };
}

describe("e2e-database-guard", () => {
  it("detects local hosts", () => {
    expect(isLocalPostgresHost("postgresql://u:p@localhost:5432/db")).toBe(
      true,
    );
    expect(isLocalPostgresHost("postgresql://u:p@127.0.0.1:5432/db")).toBe(
      true,
    );
    expect(
      isLocalPostgresHost(
        "postgresql://u:p@ep-foo.eu-central-1.aws.neon.tech/neondb",
      ),
    ).toBe(false);
  });

  it("allows local DATABASE_URL", () => {
    const env = testEnv({
      DATABASE_URL:
        "postgresql://postgres:postgres@localhost:5432/captains_e2e",
    });
    expect(evaluateE2eDatabaseGuard(env).ok).toBe(true);
  });

  it("blocks neon without opt-in or E2E_DATABASE_URL", () => {
    const env = testEnv({
      DATABASE_URL:
        "postgresql://u:p@ep-misty.eu-central-1.aws.neon.tech/neondb",
    });
    const result = evaluateE2eDatabaseGuard(env);
    expect(result.ok).toBe(false);
  });

  it("allows neon when E2E_DATABASE_URL is set", () => {
    const env = testEnv({
      DATABASE_URL:
        "postgresql://u:p@ep-prod.eu-central-1.aws.neon.tech/neondb",
      E2E_DATABASE_URL:
        "postgresql://u:p@ep-e2e.eu-central-1.aws.neon.tech/neondb",
    });
    const result = evaluateE2eDatabaseGuard(env);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.mode).toBe("explicit_e2e_url");
    expect(env.DATABASE_URL).toContain("ep-e2e");
  });

  it("allows shared neon when E2E_ALLOW_SHARED_DB=true", () => {
    const env = testEnv({
      DATABASE_URL:
        "postgresql://u:p@ep-misty.eu-central-1.aws.neon.tech/neondb",
      E2E_ALLOW_SHARED_DB: "true",
    });
    const result = evaluateE2eDatabaseGuard(env);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.mode).toBe("shared_allowed");
  });

  it("applyE2eDatabaseEnv remaps unpooled", () => {
    const env = testEnv({
      E2E_DATABASE_URL: "postgresql://u:p@ep-e2e/db",
      E2E_DATABASE_URL_UNPOOLED: "postgresql://u:p@ep-e2e-direct/db",
    });
    applyE2eDatabaseEnv(env);
    expect(env.DATABASE_URL).toBe("postgresql://u:p@ep-e2e/db");
    expect(env.DATABASE_URL_UNPOOLED).toBe("postgresql://u:p@ep-e2e-direct/db");
  });
});

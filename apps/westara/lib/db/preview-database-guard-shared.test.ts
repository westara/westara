import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it, vi } from "vitest";

import { assertE2eDatabaseSafe } from "@/lib/db/e2e-database-guard-shared";

import { getOrCreatePool, resetPoolRegistryForTests } from "./connection";
import {
  assertPreviewDatabaseNotProduction,
  evaluatePreviewDatabaseGuard,
  neonEndpointHostname,
} from "./preview-database-guard-shared";

const PROD_HOST = "ep-prod-guard.eu-central-1.aws.neon.tech";
const E2E_HOST = "ep-e2e-guard.eu-central-1.aws.neon.tech";
const PASSWORD = "s3cret-preview-guard";
const USER = "neondb_owner";

function url(host: string, user = USER): string {
  return `postgresql://${user}:${PASSWORD}@${host}/neondb?sslmode=verify-full`;
}

function testEnv(
  overrides: Record<string, string | undefined>,
): NodeJS.ProcessEnv {
  return { NODE_ENV: "test", ...overrides };
}

function expectNoCredentials(message: string): void {
  expect(message).not.toContain(PASSWORD);
  expect(message).not.toContain(USER);
  expect(message).not.toContain("postgresql://");
  expect(message).not.toContain("sslmode");
  expect(message).not.toContain("neondb");
}

describe("preview database guard", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    resetPoolRegistryForTests();
  });

  it("treats pooler and direct hosts as one Neon endpoint", () => {
    expect(
      neonEndpointHostname(`ep-name-pooler.eu-central-1.aws.neon.tech`),
    ).toBe("ep-name.eu-central-1.aws.neon.tech");
    expect(neonEndpointHostname("EP-Name.eu-central-1.aws.neon.tech.")).toBe(
      "ep-name.eu-central-1.aws.neon.tech",
    );
  });

  it("throws when Preview DATABASE_URL is the prod endpoint", () => {
    const result = evaluatePreviewDatabaseGuard(
      testEnv({
        VERCEL_ENV: "preview",
        PROD_DATABASE_HOST: url(PROD_HOST),
        DATABASE_URL: url("ep-prod-guard-pooler.eu-central-1.aws.neon.tech"),
      }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toContain("DATABASE_URL");
      expect(result.message).toContain(PROD_HOST);
      expectNoCredentials(result.message);
    }
  });

  it("throws when only DATABASE_URL_UNPOOLED matches prod", () => {
    const result = evaluatePreviewDatabaseGuard(
      testEnv({
        VERCEL_ENV: "preview",
        PROD_DATABASE_HOST: PROD_HOST,
        DATABASE_URL: url(E2E_HOST),
        DATABASE_URL_UNPOOLED: url(PROD_HOST),
      }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toContain("DATABASE_URL_UNPOOLED");
      expectNoCredentials(result.message);
    }
  });

  it("allows Preview pointed at an e2e host", () => {
    const result = evaluatePreviewDatabaseGuard(
      testEnv({
        VERCEL_ENV: "preview",
        PROD_DATABASE_HOST: `postgresql://${USER}:${PASSWORD}@${PROD_HOST}/neondb`,
        DATABASE_URL: url(`ep-e2e-guard-pooler.eu-central-1.aws.neon.tech`),
        DATABASE_URL_UNPOOLED: url(E2E_HOST),
      }),
    );
    expect(result.ok).toBe(true);
  });

  it("allows production even when the host matches", () => {
    expect(
      evaluatePreviewDatabaseGuard(
        testEnv({
          VERCEL_ENV: "production",
          PROD_DATABASE_HOST: PROD_HOST,
          DATABASE_URL: url(PROD_HOST),
        }),
      ).ok,
    ).toBe(true);
  });

  it("allows development and a missing VERCEL_ENV", () => {
    expect(
      evaluatePreviewDatabaseGuard(
        testEnv({
          VERCEL_ENV: "development",
          DATABASE_URL: url(PROD_HOST),
        }),
      ).ok,
    ).toBe(true);
    expect(
      evaluatePreviewDatabaseGuard(
        testEnv({
          DATABASE_URL: url(PROD_HOST),
        }),
      ).ok,
    ).toBe(true);
  });

  it("refuses Preview when DATABASE_URL is missing, without credentials", () => {
    const result = evaluatePreviewDatabaseGuard(
      testEnv({
        VERCEL_ENV: "preview",
        PROD_DATABASE_HOST: PROD_HOST,
        DATABASE_URL_UNPOOLED: url(PROD_HOST),
      }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toContain("missing DATABASE_URL");
      expectNoCredentials(result.message);
    }
  });

  it("refuses an unparseable Preview URL without echoing it", () => {
    const result = evaluatePreviewDatabaseGuard(
      testEnv({
        VERCEL_ENV: "preview",
        PROD_DATABASE_HOST: PROD_HOST,
        DATABASE_URL: `not a url ${PASSWORD}`,
      }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toContain("unparseable");
      expectNoCredentials(result.message);
    }
  });

  it("fails closed when Preview has no PROD_DATABASE_HOST", () => {
    const result = evaluatePreviewDatabaseGuard(
      testEnv({
        VERCEL_ENV: "preview",
        DATABASE_URL: url(E2E_HOST),
      }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toContain("PROD_DATABASE_HOST");
      expectNoCredentials(result.message);
    }
  });

  it("assertE2eDatabaseSafe refuses Preview on the prod host", () => {
    const env = testEnv({
      VERCEL_ENV: "preview",
      PROD_DATABASE_HOST: PROD_HOST,
      DATABASE_URL: url(PROD_HOST),
    });
    expect(() => assertE2eDatabaseSafe(env)).toThrow(
      /production Neon endpoint/,
    );
    try {
      assertE2eDatabaseSafe(env);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      expectNoCredentials(message);
    }
  });

  it("getOrCreatePool throws before opening a Preview prod pool", () => {
    const connectionString = url(
      "ep-prod-guard-pooler.eu-central-1.aws.neon.tech",
    );
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("PROD_DATABASE_HOST", PROD_HOST);
    vi.stubEnv("DATABASE_URL", connectionString);

    let message = "";
    expect(() => {
      try {
        getOrCreatePool(connectionString);
      } catch (error) {
        message = error instanceof Error ? error.message : String(error);
        throw error;
      }
    }).toThrow(/production Neon endpoint/);
    expectNoCredentials(message);
  });

  it("assertPreviewDatabaseNotProduction is a no-op in production", () => {
    expect(() =>
      assertPreviewDatabaseNotProduction(
        testEnv({
          VERCEL_ENV: "production",
          DATABASE_URL: url(PROD_HOST),
        }),
      ),
    ).not.toThrow();
  });

  it("is wired into boot, pool init, auth DB, and migrate-deploy", () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const files = [
      join(here, "../../instrumentation.ts"),
      join(here, "connection.ts"),
      join(here, "auth-db.ts"),
      join(here, "../../../../scripts/migrate-deploy.mts"),
    ];
    for (const file of files) {
      expect(readFileSync(file, "utf8")).toContain(
        "assertPreviewDatabaseNotProduction",
      );
    }
  });
});

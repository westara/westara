import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const pgPoolCtor = vi.fn();
const neonCtor = vi.fn();

vi.mock("pg", async (importOriginal) => {
  const actual = await importOriginal<typeof import("pg")>();
  class FakePool {
    constructor(config: unknown) {
      pgPoolCtor(config);
    }
    async query() {
      return { rows: [{ count: "0", created_at: null }] };
    }
    async connect() {
      return {
        query: async () => ({ rows: [] }),
        release: () => {},
      };
    }
    on() {
      return this;
    }
    async end() {}
  }
  return {
    ...actual,
    default: { ...actual.default, Pool: FakePool },
    Pool: FakePool,
  };
});

vi.mock("@neondatabase/serverless", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@neondatabase/serverless")>();
  return {
    ...actual,
    neon: (connectionString: string) => {
      neonCtor(connectionString);
      return async () => [];
    },
  };
});

import { probeSchemaHealth } from "./health-probes";
import { getMigrationStatus } from "./migration-status";
import { pingDatabase } from "./ping";

/** Synthetic hosts only — never a real endpoint. */
const PROD_HOST = "ep-prod-direct-guard.eu-central-1.aws.neon.tech";
const SAFE_HOST = "ep-e2e-direct-guard.eu-central-1.aws.neon.tech";

function url(host: string): string {
  return `postgresql://synthetic_user:synthetic-pass@${host}/db?sslmode=require`;
}

const LOCAL_URL = "postgresql://synthetic_user:synthetic-pass@127.0.0.1/db";

function stubPreview(databaseUrl: string): void {
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("PROD_DATABASE_HOST", PROD_HOST);
  vi.stubEnv("DATABASE_URL", databaseUrl);
  vi.stubEnv("DATABASE_URL_UNPOOLED", databaseUrl);
}

describe("direct DB connections honour the preview prod guard", () => {
  beforeEach(() => {
    pgPoolCtor.mockClear();
    neonCtor.mockClear();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe("pingDatabase", () => {
    it("refuses a prod connection string on Preview before neon()", async () => {
      stubPreview(url(SAFE_HOST));
      await expect(pingDatabase(url(PROD_HOST))).rejects.toThrow(
        /production Neon endpoint/,
      );
      expect(neonCtor).not.toHaveBeenCalled();
    });

    it("refuses the local pg path on Preview when env points at prod", async () => {
      stubPreview(url(PROD_HOST));
      await expect(pingDatabase(LOCAL_URL)).rejects.toThrow(/Refusing/);
      expect(pgPoolCtor).not.toHaveBeenCalled();
    });

    it("proceeds for a non-prod host on Preview", async () => {
      stubPreview(url(SAFE_HOST));
      await expect(pingDatabase(url(SAFE_HOST))).resolves.toBeUndefined();
      expect(neonCtor).toHaveBeenCalledTimes(1);
    });

    it("proceeds on the local pg path off Preview", async () => {
      vi.stubEnv("VERCEL_ENV", "production");
      await expect(pingDatabase(LOCAL_URL)).resolves.toBeUndefined();
      expect(pgPoolCtor).toHaveBeenCalledTimes(1);
    });
  });

  describe("probeSchemaHealth", () => {
    it("refuses a prod connection string on Preview before pg.Pool", async () => {
      stubPreview(url(SAFE_HOST));
      await expect(probeSchemaHealth(url(PROD_HOST))).rejects.toThrow(
        /production Neon endpoint/,
      );
      expect(pgPoolCtor).not.toHaveBeenCalled();
    });

    it("proceeds for a non-prod host on Preview", async () => {
      stubPreview(url(SAFE_HOST));
      await probeSchemaHealth(url(SAFE_HOST));
      expect(pgPoolCtor).toHaveBeenCalledTimes(1);
    });
  });

  describe("getMigrationStatus", () => {
    it("refuses a prod connection string on Preview before pg.Pool", async () => {
      stubPreview(url(SAFE_HOST));
      await expect(getMigrationStatus(url(PROD_HOST))).rejects.toThrow(
        /production Neon endpoint/,
      );
      expect(pgPoolCtor).not.toHaveBeenCalled();
    });

    it("proceeds for a non-prod host on Preview", async () => {
      stubPreview(url(SAFE_HOST));
      const status = await getMigrationStatus(url(SAFE_HOST));
      expect(status.applied).toBe(0);
      expect(pgPoolCtor).toHaveBeenCalledTimes(1);
    });
  });
});

import { describe, expect, it } from "vitest";
import {
  computeMigrationParity,
  getMigrationStatus,
} from "@/lib/db/migration-status";
import journal from "../../db/migrations/meta/_journal.json";

describe("computeMigrationParity", () => {
  it("is ok only on exact match", () => {
    expect(computeMigrationParity(89, 89)).toEqual({
      pending: 0,
      extra: 0,
      ok: true,
    });
  });

  it("flags pending migrations", () => {
    expect(computeMigrationParity(89, 88)).toEqual({
      pending: 1,
      extra: 0,
      ok: false,
    });
  });

  it("flags orphan / extra applied rows (applied > expected)", () => {
    expect(computeMigrationParity(89, 90)).toEqual({
      pending: 0,
      extra: 1,
      ok: false,
    });
  });
});

describe("getMigrationStatus", () => {
  it("returns not-ok when the direct database URL is unset", async () => {
    const prevUnpooled = process.env.DATABASE_URL_UNPOOLED;
    const prevDirect = process.env.DIRECT_URL;
    delete process.env.DATABASE_URL_UNPOOLED;
    delete process.env.DIRECT_URL;
    try {
      const status = await getMigrationStatus();
      expect(status.expected).toBe(
        (journal as { entries: unknown[] }).entries.length,
      );
      expect(status.ok).toBe(false);
      expect(status.pending).toBe(status.expected);
      expect(status.extra).toBe(0);
    } finally {
      if (prevUnpooled === undefined) delete process.env.DATABASE_URL_UNPOOLED;
      else process.env.DATABASE_URL_UNPOOLED = prevUnpooled;
      if (prevDirect === undefined) delete process.env.DIRECT_URL;
      else process.env.DIRECT_URL = prevDirect;
    }
  });
});

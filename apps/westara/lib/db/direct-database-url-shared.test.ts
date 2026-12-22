import { describe, expect, it } from "vitest";

import {
  resolveDirectDatabaseUrl,
  resolveMigrationDatabaseUrl,
  resolveOwnerDatabaseUrl,
} from "./direct-database-url-shared";

const DIRECT = "postgresql://neondb_owner:secret@ep-direct.example/neondb";
const UNPOOLED = "postgresql://neondb_owner:secret@ep-unpooled.example/neondb";
const SERVICE = "postgresql://neondb_owner:secret@ep-service.example/neondb";
const RUNTIME = "postgresql://captain_app:secret@ep-pooler.example/neondb";

describe("resolveDirectDatabaseUrl", () => {
  it("prefers DIRECT_URL over DATABASE_URL_UNPOOLED", () => {
    expect(
      resolveDirectDatabaseUrl({
        DIRECT_URL: DIRECT,
        DATABASE_URL_UNPOOLED: UNPOOLED,
        DATABASE_URL: RUNTIME,
      }),
    ).toBe(DIRECT);
  });

  it("uses DATABASE_URL_UNPOOLED when DIRECT_URL is unset (today's env)", () => {
    expect(
      resolveDirectDatabaseUrl({
        DATABASE_URL_UNPOOLED: UNPOOLED,
        DATABASE_URL: RUNTIME,
      }),
    ).toBe(UNPOOLED);
  });

  it("does not follow the runtime URL", () => {
    expect(resolveDirectDatabaseUrl({ DATABASE_URL: RUNTIME })).toBe("");
  });

  it("strips a pasted DIRECT_URL= prefix", () => {
    expect(
      resolveDirectDatabaseUrl({ DIRECT_URL: `DIRECT_URL=${DIRECT}` }),
    ).toBe(DIRECT);
  });
});

describe("resolveOwnerDatabaseUrl", () => {
  it("keeps DATABASE_SERVICE_URL ahead of the direct names", () => {
    expect(
      resolveOwnerDatabaseUrl({
        DATABASE_SERVICE_URL: SERVICE,
        DIRECT_URL: DIRECT,
        DATABASE_URL_UNPOOLED: UNPOOLED,
        DATABASE_URL: RUNTIME,
      }),
    ).toBe(SERVICE);
  });

  it("stays on the unpooled owner URL when DIRECT_URL is unset", () => {
    expect(
      resolveOwnerDatabaseUrl({
        DATABASE_URL_UNPOOLED: UNPOOLED,
        DATABASE_URL: RUNTIME,
        VERCEL: "1",
      }),
    ).toBe(UNPOOLED);
  });

  it("does not fall back to the pooler runtime URL", () => {
    expect(
      resolveOwnerDatabaseUrl({ DATABASE_URL: RUNTIME, VERCEL: "1" }),
    ).toBe("");
  });
});

describe("resolveMigrationDatabaseUrl", () => {
  it("stays on DATABASE_URL_UNPOOLED for today's Vercel env", () => {
    expect(
      resolveMigrationDatabaseUrl({
        DATABASE_URL_UNPOOLED: UNPOOLED,
        DATABASE_URL: RUNTIME,
        VERCEL: "1",
      }),
    ).toEqual({ url: UNPOOLED, source: "DATABASE_URL_UNPOOLED" });
  });

  it("uses DIRECT_URL when that name is set", () => {
    expect(
      resolveMigrationDatabaseUrl({
        DIRECT_URL: ` ${DIRECT} `,
        DATABASE_URL_UNPOOLED: UNPOOLED,
        DATABASE_URL: RUNTIME,
        VERCEL: "1",
      }),
    ).toEqual({ url: DIRECT, source: "DIRECT_URL" });
  });

  it("falls back to DATABASE_URL only off Vercel when the direct names are missing", () => {
    expect(resolveMigrationDatabaseUrl({ DATABASE_URL: RUNTIME })).toEqual({
      url: RUNTIME,
      source: "DATABASE_URL",
    });
  });

  it("fails closed on Vercel when the direct names are missing", () => {
    expect(
      resolveMigrationDatabaseUrl({ DATABASE_URL: RUNTIME, VERCEL: "1" }),
    ).toBeNull();
  });

  it("treats a blank DIRECT_URL as unset", () => {
    expect(
      resolveMigrationDatabaseUrl({
        DIRECT_URL: "  ",
        DATABASE_URL_UNPOOLED: UNPOOLED,
      }),
    ).toEqual({ url: UNPOOLED, source: "DATABASE_URL_UNPOOLED" });
  });
});

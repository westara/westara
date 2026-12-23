import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  sovereign: true,
  envOk: true,
  migrationsOk: true,
  ping: vi.fn<() => Promise<void>>(),
  migrationStatus: vi.fn(),
}));

vi.mock("@/lib/deployment/mode", () => ({
  isSovereign: () => mocks.sovereign,
}));
vi.mock("@/lib/env.server", () => ({
  checkProductionEnv: () => ({ ok: mocks.envOk, warnings: ["w"], errors: [] }),
}));
vi.mock("@/lib/db/ping", () => ({ pingDatabase: mocks.ping }));
vi.mock("@/lib/db/migration-status", () => ({
  getMigrationStatus: mocks.migrationStatus,
}));

import { GET } from "./route";

const APP_URL =
  "postgresql://captain_app:secret-password@postgres:5432/westara";

beforeEach(() => {
  mocks.sovereign = true;
  mocks.envOk = true;
  mocks.migrationsOk = true;
  mocks.ping.mockReset().mockResolvedValue(undefined);
  mocks.migrationStatus
    .mockReset()
    .mockImplementation(async () => ({ ok: mocks.migrationsOk }));
  vi.stubEnv("DATABASE_URL", APP_URL);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("GET /api/health/ready", () => {
  it("answers 200 when settings, database, migrations and role are right", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ready: true,
      checks: { env: true, db: true, migrations: true, role: true },
    });
  });

  it("answers 503 when the database is down, and skips the migration check", async () => {
    mocks.ping.mockRejectedValue(new Error("connect ECONNREFUSED postgres"));
    const res = await GET();
    expect(res.status).toBe(503);
    expect(mocks.migrationStatus).not.toHaveBeenCalled();
    const body = await res.text();
    expect(body).not.toContain("ECONNREFUSED");
    expect(body).not.toContain("secret-password");
  });

  it("answers 503 when migrations are pending", async () => {
    mocks.migrationsOk = false;
    const res = await GET();
    expect(res.status).toBe(503);
    expect((await res.json()).checks.migrations).toBe(false);
  });

  it("answers 503 when a required setting is missing", async () => {
    mocks.envOk = false;
    expect((await GET()).status).toBe(503);
  });

  it("answers 503 when the app connects as the owner role", async () => {
    vi.stubEnv(
      "DATABASE_URL",
      "postgresql://westara_owner:secret-password@postgres:5432/westara",
    );
    const res = await GET();
    expect(res.status).toBe(503);
    expect((await res.json()).checks.role).toBe(false);
  });

  it("answers 503 without DATABASE_URL and never pings", async () => {
    vi.stubEnv("DATABASE_URL", "");
    expect((await GET()).status).toBe(503);
    expect(mocks.ping).not.toHaveBeenCalled();
  });

  it("answers 404 on the hosted service without touching the database", async () => {
    mocks.sovereign = false;
    expect((await GET()).status).toBe(404);
    expect(mocks.ping).not.toHaveBeenCalled();
    expect(mocks.migrationStatus).not.toHaveBeenCalled();
  });
});

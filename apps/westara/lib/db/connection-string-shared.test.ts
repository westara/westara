import { describe, expect, it } from "vitest";
import {
  databaseRoleFromUrl,
  normalizeDatabaseUrl,
  redactDatabaseErrorMessage,
  usesNeonDriver,
} from "@/lib/db/connection-string-shared";

describe("normalizeDatabaseUrl", () => {
  const good =
    "postgresql://captain_app:secret@ep-x-pooler.neon.tech/neondb?sslmode=require";

  it("passes through a normal URL", () => {
    expect(normalizeDatabaseUrl(good)).toBe(good);
  });

  it("strips accidental DATABASE_URL= prefix (Vercel paste bug)", () => {
    expect(normalizeDatabaseUrl(`DATABASE_URL=${good}`)).toBe(good);
  });

  it("strips repeated prefixes and quotes", () => {
    expect(normalizeDatabaseUrl(`"DATABASE_URL=${good}"`)).toBe(good);
    expect(normalizeDatabaseUrl(`DATABASE_URL=DATABASE_URL=${good}`)).toBe(
      good,
    );
  });

  it("strips DATABASE_URL_UNPOOLED= prefix", () => {
    expect(normalizeDatabaseUrl(`DATABASE_URL_UNPOOLED=${good}`)).toBe(good);
  });

  it("strips DIRECT_URL= prefix", () => {
    expect(normalizeDatabaseUrl(`DIRECT_URL=${good}`)).toBe(good);
  });
});

describe("redactDatabaseErrorMessage", () => {
  it("redacts neon-style full connection strings", () => {
    const raw =
      "Database connection string provided to `neon()` is not a valid URL. Connection string: DATABASE_URL=postgresql://captain_app:secret@host/db";
    const out = redactDatabaseErrorMessage(raw);
    expect(out).not.toContain("secret");
    expect(out).not.toContain("postgresql://captain_app");
    expect(out).toMatch(/\[redacted\]/);
  });
});

describe("databaseRoleFromUrl", () => {
  it("reads username after stripping KEY= prefix", () => {
    expect(
      databaseRoleFromUrl(
        "DATABASE_URL=postgresql://captain_app:x@ep-x.neon.tech/neondb",
      ),
    ).toBe("captain_app");
  });
});

describe("diagnoseDatabaseUrlEnv", () => {
  it("flags KEY= paste without exposing the secret", async () => {
    const { diagnoseDatabaseUrlEnv, databaseUrlIssueMessage } = await import(
      "@/lib/db/connection-string-shared"
    );
    const d = diagnoseDatabaseUrlEnv(
      "DATABASE_URL=postgresql://captain_app:secret@host/neondb",
    );
    expect(d.ok).toBe(false);
    if (d.ok) return;
    expect(d.issue).toBe("key_prefix");
    expect(databaseUrlIssueMessage(d.issue)).not.toContain("secret");
  });

  it("accepts a clean captain_app URL", async () => {
    const { diagnoseDatabaseUrlEnv } = await import(
      "@/lib/db/connection-string-shared"
    );
    const d = diagnoseDatabaseUrlEnv(
      "postgresql://captain_app:secret@ep-x-pooler.neon.tech/neondb",
    );
    expect(d).toEqual({ ok: true, role: "captain_app" });
  });

  it("rejects neondb_owner on runtime DATABASE_URL", async () => {
    const { diagnoseDatabaseUrlEnv } = await import(
      "@/lib/db/connection-string-shared"
    );
    const d = diagnoseDatabaseUrlEnv(
      "postgresql://neondb_owner:x@ep-x.neon.tech/neondb",
    );
    expect(d.ok).toBe(false);
    if (d.ok) return;
    expect(d.issue).toBe("owner_role");
  });
});

describe("usesNeonDriver", () => {
  it("is true for Neon hosts, direct and pooler", () => {
    for (const host of [
      "ep-x.c-4.eu-central-1.aws.neon.tech",
      "ep-x-pooler.neon.tech",
      "EP-X.NEON.TECH",
    ]) {
      expect(usesNeonDriver(`postgresql://u:p@${host}/db`), host).toBe(true);
    }
  });

  it("is false for plain Postgres, also when it is not localhost", () => {
    for (const host of [
      "localhost:5432",
      "127.0.0.1:5432",
      "[::1]:5432",
      "postgres:5432", // container name
      "192.168.1.20:5432",
      "db.example.com",
      "neon.tech.example.com",
    ]) {
      expect(usesNeonDriver(`postgres://u:p@${host}/db`), host).toBe(false);
    }
  });

  it("leaves an unreadable URL to the Neon path, which reports it", () => {
    expect(usesNeonDriver("DATABASE_URL=nope")).toBe(true);
  });
});

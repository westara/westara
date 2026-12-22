import { describe, expect, it } from "vitest";

import { resolveAuthDatabaseUrl } from "@/lib/db/auth-db";

describe("resolveAuthDatabaseUrl", () => {
  it("accepts a captain_app pooler URL", () => {
    const url =
      "postgresql://captain_app:deadbeefcafebabe@ep-example-pooler.c-4.eu-central-1.aws.neon.tech/neondb?sslmode=require";
    expect(resolveAuthDatabaseUrl(url)).toBe(url);
  });

  it("trims whitespace", () => {
    const url = "postgresql://captain_app:pw@ep-x-pooler.neon.tech/neondb";
    expect(resolveAuthDatabaseUrl(`  ${url}  `)).toBe(url);
  });

  it("rejects missing / empty", () => {
    expect(() => resolveAuthDatabaseUrl(undefined)).toThrow(/Missing/);
    expect(() => resolveAuthDatabaseUrl("")).toThrow(/Missing/);
    expect(() => resolveAuthDatabaseUrl("   ")).toThrow(/Missing/);
  });

  it("rejects non-URL junk (the Vercel neon() failure class)", () => {
    expect(() => resolveAuthDatabaseUrl("undefined")).toThrow(
      /not a valid URL/,
    );
    expect(() => resolveAuthDatabaseUrl("not-a-url")).toThrow(
      /not a valid URL/,
    );
  });

  it("rejects incomplete connection strings", () => {
    // Path "/" only — neon requires a database name segment.
    expect(() =>
      resolveAuthDatabaseUrl("postgresql://captain_app:pw@ep-x.neon.tech/"),
    ).toThrow(/missing username, host, or database name/);
  });
});

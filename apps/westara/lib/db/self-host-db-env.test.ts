import { describe, expect, it } from "vitest";

import {
  isPostgresNotReadyError,
  readSelfHostDbSettings,
} from "../../../../scripts/self-host-db-env";

const PASSWORD = "a1".repeat(32);
const OWNER = "postgresql://westara_owner:owner-pw@postgres:5432/westara";
const APP = `postgresql://captain_app:${PASSWORD}@postgres:5432/westara`;

function problem(env: Record<string, string | undefined>): string {
  const result = readSelfHostDbSettings(env);
  return "problem" in result ? result.problem : "";
}

describe("readSelfHostDbSettings", () => {
  it("takes the captain_app password from DATABASE_URL", () => {
    expect(
      readSelfHostDbSettings({
        DATABASE_URL: APP,
        DATABASE_URL_UNPOOLED: OWNER,
      }),
    ).toEqual({ ownerUrl: OWNER, appPassword: PASSWORD });
  });

  it("names the missing or unreadable variable", () => {
    expect(problem({ DATABASE_URL: APP })).toMatch(
      /DATABASE_URL_UNPOOLED is not set/,
    );
    expect(problem({ DATABASE_URL_UNPOOLED: OWNER })).toMatch(
      /DATABASE_URL is not set/,
    );
    expect(
      problem({ DATABASE_URL: APP, DATABASE_URL_UNPOOLED: "nope" }),
    ).toMatch(/DATABASE_URL_UNPOOLED is not a valid URL/);
    expect(
      problem({ DATABASE_URL: "nope", DATABASE_URL_UNPOOLED: OWNER }),
    ).toMatch(/DATABASE_URL is not a valid URL/);
  });

  it("refuses swapped roles in both directions", () => {
    expect(
      problem({ DATABASE_URL: OWNER, DATABASE_URL_UNPOOLED: APP }),
    ).toMatch(/DATABASE_URL_UNPOOLED uses captain_app/);
    expect(
      problem({ DATABASE_URL: OWNER, DATABASE_URL_UNPOOLED: OWNER }),
    ).toMatch(/must connect as captain_app/);
  });

  it("refuses two different databases", () => {
    expect(
      problem({
        DATABASE_URL: APP.replace("/westara", "/other"),
        DATABASE_URL_UNPOOLED: OWNER,
      }),
    ).toMatch(/different databases/);
  });

  it("refuses a short, missing or unsafe password without printing it", () => {
    for (const bad of ["short-pw", "", `${"x".repeat(30)}%27`]) {
      const text = problem({
        DATABASE_URL: `postgresql://captain_app:${bad}@postgres:5432/westara`,
        DATABASE_URL_UNPOOLED: OWNER,
      });
      expect(text, bad).toMatch(/password in DATABASE_URL is not usable/);
      if (bad) expect(text).not.toContain(bad);
    }
  });
});

describe("isPostgresNotReadyError", () => {
  it("waits while Postgres is starting or not reachable yet", () => {
    for (const code of ["ECONNREFUSED", "ENOTFOUND", "57P03"]) {
      expect(
        isPostgresNotReadyError(Object.assign(new Error(), { code })),
      ).toBe(true);
    }
    const refused = Object.assign(new Error(), { code: "ECONNREFUSED" });
    expect(isPostgresNotReadyError(new AggregateError([refused]))).toBe(true);
    expect(
      isPostgresNotReadyError(new Error("Connection terminated unexpectedly")),
    ).toBe(true);
  });

  it("does not wait on a wrong password or a missing database", () => {
    for (const code of ["28P01", "3D000"]) {
      expect(
        isPostgresNotReadyError(Object.assign(new Error(), { code })),
      ).toBe(false);
    }
    expect(isPostgresNotReadyError(undefined)).toBe(false);
  });
});

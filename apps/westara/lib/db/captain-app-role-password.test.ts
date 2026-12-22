import { describe, expect, it } from "vitest";

import {
  CAPTAIN_APP_PASSWORD_MIN_LENGTH,
  captainAppPasswordProblem,
  isSqlSafeCaptainAppPassword,
} from "../../../../scripts/captain-app-role-password";

describe("captainAppPasswordProblem (self-host role script)", () => {
  it("accepts openssl hex output", () => {
    expect(captainAppPasswordProblem("a1".repeat(32))).toBeNull();
  });

  it("rejects characters that break the postgres:// URL or need encoding", () => {
    // `openssl rand -base64 32` output often has `/`, which ends the URL's
    // user part, so DATABASE_URL would not parse.
    expect(
      captainAppPasswordProblem("q2Vx3+Lm9/AbCdEfGhIjKlMnOpQrStUvWxYz012345=="),
    ).toMatch(/may only contain/);
    const pad = "x".repeat(CAPTAIN_APP_PASSWORD_MIN_LENGTH);
    for (const bad of ["/", "+", "=", "%", "#", "?"]) {
      expect(isSqlSafeCaptainAppPassword(`${pad}${bad}`), bad).toBe(false);
    }
  });

  it("every accepted password makes a parseable DATABASE_URL", () => {
    const password = `${"a1".repeat(12)}_.~-`;
    expect(captainAppPasswordProblem(password)).toBeNull();
    const url = new URL(
      `postgresql://captain_app:${password}@db.example:5432/westara`,
    );
    expect(url.password).toBe(password);
    expect(url.hostname).toBe("db.example");
  });

  it("rejects a missing or blank password", () => {
    expect(captainAppPasswordProblem(undefined)).toMatch(/not set/);
    expect(captainAppPasswordProblem("")).toMatch(/not set/);
  });

  it("rejects a short password", () => {
    expect(
      captainAppPasswordProblem(
        "x".repeat(CAPTAIN_APP_PASSWORD_MIN_LENGTH - 1),
      ),
    ).toMatch(/at least/);
  });

  it("rejects characters that could break out of the SQL literal", () => {
    const pad = "x".repeat(CAPTAIN_APP_PASSWORD_MIN_LENGTH);
    for (const bad of ["'", "$", "$$", ";", " ", "\\", '"', "\n", "@", ":"]) {
      expect(captainAppPasswordProblem(`${pad}${bad}`), bad).toMatch(
        /may only contain/,
      );
      expect(isSqlSafeCaptainAppPassword(`${pad}${bad}`), bad).toBe(false);
    }
  });

  it("keeps the CI role password usable by the shared grants", () => {
    expect(isSqlSafeCaptainAppPassword("ci-captain-app-password")).toBe(true);
  });
});

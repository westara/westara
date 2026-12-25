import { describe, expect, it } from "vitest";

import { getPasswordPolicyError } from "@/lib/auth/password";

import {
  formatCreateSovereignAdminError,
  formatCreateSovereignAdminSuccess,
  parseCreateSovereignAdminArgs,
} from "../../../scripts/create-sovereign-admin-shared";

const EMAIL = "alex@example.com";
const STRONG = "Quiet-Harbour-4417";

function parse(...args: string[]) {
  return parseCreateSovereignAdminArgs(args);
}

describe("create-sovereign-admin-shared parser", () => {
  it("accepts a valid --password and never marks it generated", () => {
    expect(
      parse(
        "--email",
        " Alex@Example.com ",
        "--password",
        STRONG,
        "--name",
        "Alex",
      ),
    ).toEqual({
      kind: "create",
      email: EMAIL,
      displayName: "Alex",
      password: STRONG,
      generated: false,
      baseCurrency: "EUR",
      timezone: "Europe/Berlin",
      json: false,
    });
  });

  it("accepts --generate and produces a policy-passing 24-char password", () => {
    const parsed = parse("--email", EMAIL, "--generate", "--json");
    expect(parsed.kind).toBe("create");
    if (parsed.kind === "create") {
      expect(parsed.generated).toBe(true);
      expect(parsed.json).toBe(true);
      expect(parsed.password).toHaveLength(24);
      expect(getPasswordPolicyError(parsed.password, { email: EMAIL })).toBe(
        null,
      );
    }
  });

  it("defaults the display name to the email local part", () => {
    const parsed = parse("--email", EMAIL, "--generate");
    expect(parsed.kind === "create" && parsed.displayName).toBe("alex");
  });

  it("rejects --password together with --generate", () => {
    const parsed = parse("--email", EMAIL, "--password", STRONG, "--generate");
    expect(parsed.kind).toBe("error");
    expect(parsed.kind === "error" && parsed.message).toMatch(/not both/);
  });

  it("rejects neither --password nor --generate, and an empty --password", () => {
    expect(parse("--email", EMAIL).kind).toBe("error");
    expect(parse("--email", EMAIL, "--password").kind).toBe("error");
  });

  it.each([
    ["too short", "short"],
    ["common password", "password123"],
    ["single repeated character", "aaaaaaaaaaaa"],
    ["contains the email local part", "my-alex-password-1"],
    ["longer than 128", "aB3".repeat(43)],
  ])("rejects a weak password (%s) via getPasswordPolicyError", (_, weak) => {
    expect(getPasswordPolicyError(weak, { email: EMAIL })).not.toBe(null);
    const parsed = parse("--email", EMAIL, "--password", weak);
    expect(parsed.kind).toBe("error");
    expect(parsed.kind === "error" && parsed.message).toBe(
      getPasswordPolicyError(weak, { email: EMAIL }),
    );
  });

  it.each([
    "no-at-sign",
    "@example.com",
    "alex@",
    "alex@example",
    "a b@example.com",
  ])("rejects invalid email %s", (email) => {
    expect(parse("--email", email, "--generate").kind).toBe("error");
  });

  it("requires --email", () => {
    expect(parse("--generate").kind).toBe("error");
  });

  it("defaults currency to EUR and accepts the allowlist case-insensitively", () => {
    const def = parse("--email", EMAIL, "--generate");
    expect(def.kind === "create" && def.baseCurrency).toBe("EUR");
    for (const currency of ["EUR", "USD", "CHF", "GBP"]) {
      const parsed = parse(
        "--email",
        EMAIL,
        "--generate",
        "--currency",
        currency.toLowerCase(),
      );
      expect(parsed.kind === "create" && parsed.baseCurrency).toBe(currency);
    }
  });

  it.each(["BTC", "CAD", "XYZ"])(
    "rejects currency %s outside EUR|USD|CHF|GBP",
    (c) => {
      expect(parse("--email", EMAIL, "--generate", "--currency", c).kind).toBe(
        "error",
      );
    },
  );

  it("validates --timezone", () => {
    const ok = parse(
      "--email",
      EMAIL,
      "--generate",
      "--timezone",
      "Europe/Zurich",
    );
    expect(ok.kind === "create" && ok.timezone).toBe("Europe/Zurich");
    expect(
      parse("--email", EMAIL, "--generate", "--timezone", "Mars/Base").kind,
    ).toBe("error");
  });
});

describe("create-sovereign-admin-shared output", () => {
  const base = {
    email: EMAIL,
    displayName: "Alex",
    baseCurrency: "EUR",
    password: "GENERATED-SECRET-VALUE-1",
  };

  it("--json includes the password only when generated", () => {
    const generated = JSON.parse(
      formatCreateSovereignAdminSuccess({ ...base, generated: true }, true),
    );
    expect(generated).toEqual({
      ok: true,
      email: EMAIL,
      displayName: "Alex",
      baseCurrency: "EUR",
      generated: true,
      password: base.password,
    });

    const chosen = formatCreateSovereignAdminSuccess(
      { ...base, generated: false },
      true,
    );
    expect(chosen).not.toContain(base.password);
    expect(JSON.parse(chosen)).toEqual({
      ok: true,
      email: EMAIL,
      displayName: "Alex",
      baseCurrency: "EUR",
      generated: false,
    });
  });

  it("plain output shows a generated password once and never a chosen one", () => {
    const generated = formatCreateSovereignAdminSuccess(
      { ...base, generated: true },
      false,
    );
    expect(generated.split(base.password)).toHaveLength(2);
    expect(
      formatCreateSovereignAdminSuccess({ ...base, generated: false }, false),
    ).not.toContain(base.password);
  });

  it("formats errors as JSON with --json", () => {
    expect(JSON.parse(formatCreateSovereignAdminError("nope", true))).toEqual({
      ok: false,
      error: "nope",
    });
    expect(formatCreateSovereignAdminError("nope", false)).toBe("nope");
  });
});

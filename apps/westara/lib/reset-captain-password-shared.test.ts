import { describe, expect, it } from "vitest";

import { getPasswordPolicyError } from "@/lib/auth/password";

import {
  generateRecoveryPassword,
  parseResetPasswordArgs,
} from "../../../scripts/reset-captain-password-shared";

describe("reset-captain-password-shared", () => {
  it("generates strong, URL-safe passwords that pass password policy", () => {
    const pw = generateRecoveryPassword(24);
    expect(pw).toHaveLength(24);
    expect(pw).toMatch(/^[A-Za-z0-9]+$/);
    expect(getPasswordPolicyError(pw, { email: "captain@example.com" })).toBe(
      null,
    );
  });

  it("parses --list with optional --json", () => {
    expect(parseResetPasswordArgs(["--list"])).toEqual({
      kind: "list",
      json: false,
    });
    expect(parseResetPasswordArgs(["--list", "--json"])).toEqual({
      kind: "list",
      json: true,
    });
  });

  it("parses --email + --generate + --clear-2fa + --json", () => {
    const parsed = parseResetPasswordArgs([
      "--email",
      "Captain@Example.com",
      "--generate",
      "--clear-2fa",
      "--json",
    ]);
    expect(parsed.kind).toBe("reset");
    if (parsed.kind === "reset") {
      expect(parsed.email).toBe("captain@example.com");
      expect(parsed.generated).toBe(true);
      expect(parsed.clearTwoFactor).toBe(true);
      expect(parsed.json).toBe(true);
      expect(parsed.password).toHaveLength(24);
    }
  });

  it("parses explicit strong --password", () => {
    const parsed = parseResetPasswordArgs([
      "--email",
      "alice@example.com",
      "--password",
      "Sovereign-Vault-9921!",
    ]);
    expect(parsed).toEqual({
      kind: "reset",
      email: "alice@example.com",
      password: "Sovereign-Vault-9921!",
      generated: false,
      clearTwoFactor: false,
      json: false,
    });
  });

  it("rejects weak password, email local part, conflicting flags, and missing email", () => {
    expect(
      parseResetPasswordArgs([
        "--email",
        "alice@example.com",
        "--password",
        "short",
      ]).kind,
    ).toBe("error");
    expect(
      parseResetPasswordArgs([
        "--email",
        "alice@example.com",
        "--password",
        "my-alice-password-123",
      ]).kind,
    ).toBe("error");
    expect(
      parseResetPasswordArgs([
        "--email",
        "alice@example.com",
        "--generate",
        "--password",
        "Sovereign-Vault-9921!",
      ]).kind,
    ).toBe("error");
    expect(parseResetPasswordArgs(["--generate"]).kind).toBe("error");
  });
});

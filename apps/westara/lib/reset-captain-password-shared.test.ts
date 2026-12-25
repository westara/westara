import { readFileSync } from "node:fs";
import { getTableColumns } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { getPasswordPolicyError } from "@/lib/auth/password";
import { users } from "@/lib/db/auth-schema";

import {
  generateRecoveryPassword,
  LIST_ACCOUNTS_SQL,
  parseResetPasswordArgs,
} from "../../../scripts/reset-captain-password-shared";

const userColumns = new Set(
  Object.values(getTableColumns(users)).map((column) => column.name),
);

describe("reset-captain-password --list query (regression: column u.created_at does not exist)", () => {
  it("references only columns that exist on users", () => {
    expect(userColumns.has("created_at")).toBe(false);
    const referenced = [...LIST_ACCOUNTS_SQL.matchAll(/\bu\.([a-z_]+)/g)].map(
      (match) => match[1] ?? "",
    );
    expect(referenced.length).toBeGreaterThan(0);
    for (const column of referenced) {
      expect(userColumns, `users.${column}`).toContain(column);
    }
  });

  it("does not use created_at and orders by email", () => {
    expect(LIST_ACCOUNTS_SQL).not.toMatch(/created_at/i);
    expect(LIST_ACCOUNTS_SQL).toMatch(/ORDER BY lower\(u\.email\) ASC/);
  });

  it("is the query the CLI runs for --list", () => {
    const cli = readFileSync(
      new URL("../../../scripts/reset-captain-password.mts", import.meta.url),
      "utf8",
    );
    expect(cli).toContain("LIST_ACCOUNTS_SQL");
    expect(cli).not.toMatch(/created_at/);
  });
});

describe("reset-captain-password --password / --generate", () => {
  it("accepts an operator-chosen --password and marks it not generated", () => {
    const parsed = parseResetPasswordArgs([
      "--email",
      "marco@example.com",
      "--password",
      "Quiet-Harbour-4417",
      "--json",
    ]);
    expect(parsed).toEqual({
      kind: "reset",
      email: "marco@example.com",
      password: "Quiet-Harbour-4417",
      generated: false,
      clearTwoFactor: false,
      json: true,
    });
  });

  it("--generate creates a 24-char password that passes policy", () => {
    const parsed = parseResetPasswordArgs([
      "--email",
      "marco@example.com",
      "--generate",
    ]);
    expect(parsed.kind).toBe("reset");
    if (parsed.kind === "reset") {
      expect(parsed.generated).toBe(true);
      expect(parsed.password).toHaveLength(24);
      expect(
        getPasswordPolicyError(parsed.password, { email: "marco@example.com" }),
      ).toBe(null);
    }
  });

  it("rejects neither flag, both flags, and a weak chosen password", () => {
    expect(parseResetPasswordArgs(["--email", "marco@example.com"]).kind).toBe(
      "error",
    );
    expect(
      parseResetPasswordArgs([
        "--email",
        "marco@example.com",
        "--generate",
        "--password",
        "Quiet-Harbour-4417",
      ]).kind,
    ).toBe("error");
    for (const weak of [
      "short",
      "password123",
      "aaaaaaaaaaaa",
      "xx-marco-password-1",
    ]) {
      expect(
        parseResetPasswordArgs([
          "--email",
          "marco@example.com",
          "--password",
          weak,
        ]).kind,
        weak,
      ).toBe("error");
    }
  });

  it("prints a password only when it was generated", () => {
    const cli = readFileSync(
      new URL("../../../scripts/reset-captain-password.mts", import.meta.url),
      "utf8",
    );
    const prints = [...cli.matchAll(/password: command\.password/g)];
    expect(prints).toHaveLength(1);
    expect(cli).toMatch(
      /\.\.\.\(command\.generated \? \{ password: command\.password \} : \{\}\)/,
    );
    expect(cli).toMatch(
      /if \(command\.generated\) \{\s*console\.log\(`New password:/,
    );
    expect(cli).not.toMatch(/console\.error\([^)]*command\.password/);
    expect(cli).not.toMatch(/writeFile/);
  });
});

describe("reset-captain-password-shared (existing coverage)", () => {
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

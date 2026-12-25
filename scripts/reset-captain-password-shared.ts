/**
 * Pure CLI argument parser and password generator for self-hosted account
 * recovery (`scripts/reset-captain-password.mts`). No DB or fs access so
 * Vitest can test every edge case directly.
 */

import { randomBytes } from "node:crypto";

import { DISABLED_PASSWORD_HASH_PREFIX } from "../apps/westara/lib/auth/account-disabled-shared";
import { getPasswordPolicyError } from "../apps/westara/lib/auth/password";

export type ResetPasswordCommand =
  | { kind: "list"; json: boolean }
  | {
      kind: "reset";
      email: string;
      password: string;
      generated: boolean;
      clearTwoFactor: boolean;
      json: boolean;
    }
  | { kind: "error"; message: string };

/**
 * `--list` query (StartOS "List Accounts"). The users table has no
 * created_at column, so order by email. Keep in sync with the users schema.
 */
export const LIST_ACCOUNTS_SQL = `
  SELECT u.email,
         u.name,
         EXISTS (
           SELECT 1 FROM captain_totp t
           WHERE t.user_id = u.id AND t.enabled_at IS NOT NULL
         ) AS two_factor_enabled,
         left(COALESCE(u.password_hash, ''), ${DISABLED_PASSWORD_HASH_PREFIX.length}) = '${DISABLED_PASSWORD_HASH_PREFIX}' AS disabled
  FROM users u
  ORDER BY lower(u.email) ASC
`;

const PASSWORD_ALPHABET =
  "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Cryptographically random, URL/shell-safe 24-char password passing policy. */
export function generateRecoveryPassword(length = 24): string {
  const out: string[] = [];
  const alphabetLen = PASSWORD_ALPHABET.length;
  // Rejection sampling avoids modulo bias across the 57-character alphabet.
  const limit = 256 - (256 % alphabetLen);
  while (out.length < length) {
    const bytes = randomBytes(length * 2);
    for (const byte of bytes) {
      if (byte >= limit) continue;
      const char = PASSWORD_ALPHABET.charAt(byte % alphabetLen);
      if (char) out.push(char);
      if (out.length === length) break;
    }
  }
  return out.join("");
}

function readFlagValue(argv: readonly string[], flag: string): string | null {
  const index = argv.indexOf(flag);
  if (index === -1) return null;
  const next = argv[index + 1];
  if (!next || next.startsWith("--")) return null;
  return next;
}

export function parseResetPasswordArgs(
  argv: readonly string[],
): ResetPasswordCommand {
  const json = argv.includes("--json");
  if (argv.includes("--list")) {
    return { kind: "list", json };
  }

  const rawEmail = readFlagValue(argv, "--email")?.trim().toLowerCase() ?? "";
  if (!rawEmail.includes("@")) {
    return {
      kind: "error",
      message:
        "Usage: node scripts/reset-captain-password.mjs --list [--json]\n" +
        "       node scripts/reset-captain-password.mjs --email <email> (--generate | --password <pw>) [--clear-2fa] [--json]",
    };
  }

  const generate = argv.includes("--generate");
  const explicitPassword = readFlagValue(argv, "--password");
  if (generate && explicitPassword !== null) {
    return {
      kind: "error",
      message: "Pass either --generate or --password, not both.",
    };
  }
  if (!generate && !explicitPassword) {
    return {
      kind: "error",
      message: "Pass --generate or --password <new-password>.",
    };
  }

  const password = generate
    ? generateRecoveryPassword(24)
    : (explicitPassword ?? "");
  const policyError = getPasswordPolicyError(password, { email: rawEmail });
  if (policyError) {
    return { kind: "error", message: policyError };
  }

  return {
    kind: "reset",
    email: rawEmail,
    password,
    generated: generate,
    clearTwoFactor: argv.includes("--clear-2fa"),
    json,
  };
}

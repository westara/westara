/**
 * Pure CLI argument parser and result formatting for the self-hosted
 * first-admin CLI (`scripts/create-sovereign-admin.mts`). No DB access so
 * Vitest can test every edge case directly.
 */

import { getPasswordPolicyError } from "../apps/westara/lib/auth/password";
import { isValidIanaTimezone } from "../apps/westara/lib/captain/profile/timezone-shared";
import { generateRecoveryPassword } from "./reset-captain-password-shared";

/** Same allowlist the StartOS "Create Admin Account" action offers. */
export const SOVEREIGN_ADMIN_CURRENCIES = ["EUR", "USD", "CHF", "GBP"] as const;
export type SovereignAdminCurrency =
  (typeof SOVEREIGN_ADMIN_CURRENCIES)[number];

export const DEFAULT_SOVEREIGN_ADMIN_CURRENCY: SovereignAdminCurrency = "EUR";
export const DEFAULT_SOVEREIGN_ADMIN_TIMEZONE = "Europe/Berlin";
const MAX_DISPLAY_NAME_LENGTH = 80;

export const CREATE_SOVEREIGN_ADMIN_USAGE =
  "Usage: node scripts/create-sovereign-admin.mjs --email <email> (--password <pw> | --generate) " +
  "[--name <displayName>] [--currency <EUR|USD|CHF|GBP>] [--timezone <IANA-tz>] [--json]";

export type CreateSovereignAdminCommand =
  | {
      kind: "create";
      email: string;
      displayName: string;
      password: string;
      generated: boolean;
      baseCurrency: SovereignAdminCurrency;
      timezone: string;
      json: boolean;
    }
  | { kind: "error"; message: string; json: boolean };

function readFlagValue(argv: readonly string[], flag: string): string | null {
  const index = argv.indexOf(flag);
  if (index === -1) return null;
  const next = argv[index + 1];
  if (next === undefined || next.startsWith("--")) return null;
  return next;
}

function isCurrency(value: string): value is SovereignAdminCurrency {
  return (SOVEREIGN_ADMIN_CURRENCIES as readonly string[]).includes(value);
}

/** Loose check: trimmed, one "@", non-empty local part and a dotted domain, no spaces. */
export function isPlausibleEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function parseCreateSovereignAdminArgs(
  argv: readonly string[],
): CreateSovereignAdminCommand {
  const json = argv.includes("--json");
  const fail = (message: string): CreateSovereignAdminCommand => ({
    kind: "error",
    message,
    json,
  });

  const email = readFlagValue(argv, "--email")?.trim().toLowerCase() ?? "";
  if (!email) return fail(CREATE_SOVEREIGN_ADMIN_USAGE);
  if (!isPlausibleEmail(email)) {
    return fail("--email must be a valid email address.");
  }

  const generate = argv.includes("--generate");
  const hasPasswordFlag = argv.includes("--password");
  const explicitPassword = readFlagValue(argv, "--password");
  if (generate && hasPasswordFlag) {
    return fail("Pass either --generate or --password, not both.");
  }
  if (!generate && !hasPasswordFlag) {
    return fail("Pass --generate or --password <password>.");
  }
  if (!generate && !explicitPassword) {
    return fail("--password needs a value.");
  }

  const password = generate
    ? generateRecoveryPassword(24)
    : (explicitPassword ?? "");
  const policyError = getPasswordPolicyError(password, { email });
  if (policyError) return fail(policyError);

  const rawName = readFlagValue(argv, "--name");
  if (argv.includes("--name") && rawName === null) {
    return fail("--name needs a value.");
  }
  const displayName = rawName?.trim() || email.split("@")[0] || "Admin";
  if (displayName.length > MAX_DISPLAY_NAME_LENGTH) {
    return fail(
      `--name must be at most ${MAX_DISPLAY_NAME_LENGTH} characters.`,
    );
  }

  const rawCurrency = readFlagValue(argv, "--currency");
  if (argv.includes("--currency") && rawCurrency === null) {
    return fail("--currency needs a value.");
  }
  const currency = (rawCurrency ?? DEFAULT_SOVEREIGN_ADMIN_CURRENCY)
    .trim()
    .toUpperCase();
  if (!isCurrency(currency)) {
    return fail(
      `--currency must be one of ${SOVEREIGN_ADMIN_CURRENCIES.join(", ")}.`,
    );
  }

  const rawTimezone = readFlagValue(argv, "--timezone");
  if (argv.includes("--timezone") && rawTimezone === null) {
    return fail("--timezone needs a value.");
  }
  const timezone = rawTimezone?.trim() || DEFAULT_SOVEREIGN_ADMIN_TIMEZONE;
  if (!isValidIanaTimezone(timezone)) {
    return fail(
      "--timezone must be a valid IANA timezone (e.g. Europe/Berlin).",
    );
  }

  return {
    kind: "create",
    email,
    displayName,
    password,
    generated: generate,
    baseCurrency: currency,
    timezone,
    json,
  };
}

export type CreateSovereignAdminSuccess = {
  email: string;
  displayName: string;
  baseCurrency: string;
  generated: boolean;
  password: string;
};

/**
 * Stdout for a successful create. The password is included only when it was
 * generated; a password the operator typed is never echoed.
 */
export function formatCreateSovereignAdminSuccess(
  result: CreateSovereignAdminSuccess,
  json: boolean,
): string {
  if (json) {
    return JSON.stringify({
      ok: true,
      email: result.email,
      displayName: result.displayName,
      baseCurrency: result.baseCurrency,
      generated: result.generated,
      ...(result.generated ? { password: result.password } : {}),
    });
  }
  const lines = [
    `Admin account created for ${result.email} (${result.displayName}, ${result.baseCurrency}).`,
  ];
  if (result.generated) {
    lines.push(`Generated password: ${result.password}`);
    lines.push("Copy it now. It is shown once and never stored or logged.");
  }
  lines.push("Sign in at /login.");
  return lines.join("\n");
}

/** Stderr/stdout for a failure. Never contains a password. */
export function formatCreateSovereignAdminError(
  message: string,
  json: boolean,
): string {
  return json ? JSON.stringify({ ok: false, error: message }) : message;
}

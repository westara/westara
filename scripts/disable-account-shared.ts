/**
 * Pure CLI argument parser, decisions and result formatting for the
 * self-hosted "disable account" CLI (`scripts/disable-account.mts`).
 * No DB access so Vitest can test every edge case directly.
 */

import { isPlausibleEmail } from "./create-sovereign-admin-shared";

export {
  DISABLED_PASSWORD_HASH_PREFIX,
  disabledPasswordHash,
  enabledPasswordHash,
  isDisabledPasswordHash,
} from "../apps/westara/lib/auth/account-disabled-shared";

export const DISABLE_ACCOUNT_USAGE =
  "Usage: node scripts/disable-account.mjs --email <email> [--enable] [--json]";

export type DisableAccountCommand =
  | { kind: "run"; email: string; enable: boolean; json: boolean }
  | { kind: "help"; json: boolean }
  | { kind: "error"; message: string; json: boolean };

function readFlagValue(argv: readonly string[], flag: string): string | null {
  const index = argv.indexOf(flag);
  if (index === -1) return null;
  const next = argv[index + 1];
  if (next === undefined || next.startsWith("--")) return null;
  return next;
}

const KNOWN_FLAGS = new Set(["--email", "--enable", "--json", "--help", "-h"]);

export function parseDisableAccountArgs(
  argv: readonly string[],
): DisableAccountCommand {
  const json = argv.includes("--json");
  if (argv.includes("--help") || argv.includes("-h")) {
    return { kind: "help", json };
  }
  const unknown = argv.find(
    (arg, index) =>
      arg.startsWith("-") &&
      !KNOWN_FLAGS.has(arg) &&
      argv[index - 1] !== "--email",
  );
  if (unknown) {
    return {
      kind: "error",
      message: `Unknown option ${unknown}. ${DISABLE_ACCOUNT_USAGE}`,
      json,
    };
  }
  const email = readFlagValue(argv, "--email")?.trim().toLowerCase() ?? "";
  if (!email) return { kind: "error", message: DISABLE_ACCOUNT_USAGE, json };
  if (!isPlausibleEmail(email)) {
    return {
      kind: "error",
      message: "--email must be a valid email address.",
      json,
    };
  }
  return { kind: "run", email, enable: argv.includes("--enable"), json };
}

export type DisableAccountDecision =
  | { kind: "disable" }
  | { kind: "enable" }
  | { kind: "unchanged"; disabled: boolean }
  | { kind: "error"; message: string };

/**
 * What to do with an account. Disabling or enabling an account that is
 * already in that state changes nothing (no token bump). The last enabled
 * account that can administer a household (owner or admin) is never disabled,
 * so the server cannot lock itself out.
 */
export function decideDisableAccount(input: {
  email: string;
  enable: boolean;
  currentlyDisabled: boolean;
  canAdminister: boolean;
  otherEnabledAdministrators: number;
}): DisableAccountDecision {
  if (input.enable) {
    return input.currentlyDisabled
      ? { kind: "enable" }
      : { kind: "unchanged", disabled: false };
  }
  if (input.currentlyDisabled) return { kind: "unchanged", disabled: true };
  if (input.canAdminister && input.otherEnabledAdministrators < 1) {
    return {
      kind: "error",
      message: `${input.email} is the last enabled account that can manage a household (owner or admin). Enable or add another admin first. Nothing was changed.`,
    };
  }
  return { kind: "disable" };
}

export type DisableAccountResult = {
  email: string;
  disabled: boolean;
  changed: boolean;
};

export function formatDisableAccountSuccess(
  result: DisableAccountResult,
  json: boolean,
): string {
  if (json) {
    return JSON.stringify({
      ok: true,
      email: result.email,
      disabled: result.disabled,
      changed: result.changed,
    });
  }
  if (!result.changed) {
    return `${result.email} is already ${result.disabled ? "disabled" : "enabled"}. Nothing was changed.`;
  }
  return result.disabled
    ? `${result.email} is disabled. Its sessions were signed out and its data is kept. Undo with --enable.`
    : `${result.email} is enabled again. The old password works again.`;
}

/** Failure output. Never contains a hash or secret. */
export function formatDisableAccountError(
  message: string,
  json: boolean,
): string {
  return json ? JSON.stringify({ ok: false, error: message }) : message;
}

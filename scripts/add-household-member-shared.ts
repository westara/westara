/**
 * Pure CLI argument parser, decisions and result formatting for the
 * self-hosted "add household member" CLI (`scripts/add-household-member.mts`).
 * No DB access so Vitest can test every edge case directly.
 */

import { getPasswordPolicyError } from "../apps/westara/lib/auth/password";
import { isPlausibleEmail } from "./create-sovereign-admin-shared";
import { generateRecoveryPassword } from "./reset-captain-password-shared";

/** Roles an invite could grant (owner is never handed out). Same as INVITE_ROLES. */
export const ADD_MEMBER_ROLES = ["admin", "member", "viewer"] as const;
export type AddMemberRole = (typeof ADD_MEMBER_ROLES)[number];

/**
 * Family rule: at most 6 people per household, owner included. Same number as
 * the Family tarif (`saas_family.max_household_members`); a test keeps them equal.
 */
export const MAX_HOUSEHOLD_MEMBERS = 6;

const MAX_DISPLAY_NAME_LENGTH = 80;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const ADD_HOUSEHOLD_MEMBER_USAGE =
  "Usage: node scripts/add-household-member.mjs --email <email> " +
  "(--password <pw> | --generate | --password-stdin) [--name <displayName>] " +
  "[--household <householdId | owner email>] [--role <admin|member|viewer>] [--json]";

export type HouseholdSelector =
  | { kind: "default" }
  | { kind: "id"; id: string }
  | { kind: "ownerEmail"; email: string };

export type PasswordSource = "flag" | "generate" | "stdin";

export type AddHouseholdMemberCommand =
  | {
      kind: "add";
      email: string;
      displayName: string;
      /** Empty when passwordSource is "stdin": read it, then call validateMemberPassword. */
      password: string;
      passwordSource: PasswordSource;
      household: HouseholdSelector;
      role: AddMemberRole;
      json: boolean;
    }
  | { kind: "help"; json: boolean }
  | { kind: "error"; message: string; json: boolean };

function readFlagValue(argv: readonly string[], flag: string): string | null {
  const index = argv.indexOf(flag);
  if (index === -1) return null;
  const next = argv[index + 1];
  if (next === undefined || next.startsWith("--")) return null;
  return next;
}

function isRole(value: string): value is AddMemberRole {
  return (ADD_MEMBER_ROLES as readonly string[]).includes(value);
}

/** Policy check for a typed or piped password. Returns an error message or null. */
export function validateMemberPassword(
  password: string,
  email: string,
): string | null {
  if (!password) return "The password is empty.";
  return getPasswordPolicyError(password, { email });
}

export function parseHouseholdSelector(raw: string): HouseholdSelector | null {
  const value = raw.trim();
  if (!value) return null;
  if (UUID_RE.test(value)) return { kind: "id", id: value.toLowerCase() };
  const email = value.toLowerCase();
  if (isPlausibleEmail(email)) return { kind: "ownerEmail", email };
  return null;
}

export function parseAddHouseholdMemberArgs(
  argv: readonly string[],
): AddHouseholdMemberCommand {
  const json = argv.includes("--json");
  if (argv.includes("--help") || argv.includes("-h")) {
    return { kind: "help", json };
  }
  const fail = (message: string): AddHouseholdMemberCommand => ({
    kind: "error",
    message,
    json,
  });

  const email = readFlagValue(argv, "--email")?.trim().toLowerCase() ?? "";
  if (!email) return fail(ADD_HOUSEHOLD_MEMBER_USAGE);
  if (!isPlausibleEmail(email)) {
    return fail("--email must be a valid email address.");
  }

  const generate = argv.includes("--generate");
  const fromStdin = argv.includes("--password-stdin");
  const hasPasswordFlag = argv.includes("--password");
  const sources = [generate, fromStdin, hasPasswordFlag].filter(Boolean);
  if (sources.length > 1) {
    return fail("Pass only one of --password, --generate or --password-stdin.");
  }
  if (sources.length === 0) {
    return fail("Pass --password <pw>, --generate or --password-stdin.");
  }
  const explicitPassword = readFlagValue(argv, "--password");
  if (hasPasswordFlag && !explicitPassword) {
    return fail("--password needs a value.");
  }

  let password = "";
  let passwordSource: PasswordSource = "stdin";
  if (generate) {
    password = generateRecoveryPassword(24);
    passwordSource = "generate";
  } else if (hasPasswordFlag) {
    password = explicitPassword ?? "";
    passwordSource = "flag";
  }
  if (passwordSource !== "stdin") {
    const policyError = validateMemberPassword(password, email);
    if (policyError) return fail(policyError);
  }

  const rawName = readFlagValue(argv, "--name");
  if (argv.includes("--name") && rawName === null) {
    return fail("--name needs a value.");
  }
  const displayName = rawName?.trim() || email.split("@")[0] || "Member";
  if (displayName.length > MAX_DISPLAY_NAME_LENGTH) {
    return fail(
      `--name must be at most ${MAX_DISPLAY_NAME_LENGTH} characters.`,
    );
  }

  let household: HouseholdSelector = { kind: "default" };
  if (argv.includes("--household")) {
    const rawHousehold = readFlagValue(argv, "--household");
    if (rawHousehold === null) return fail("--household needs a value.");
    const parsed = parseHouseholdSelector(rawHousehold);
    if (!parsed) {
      return fail(
        "--household must be a household id (UUID) or the owner's email address.",
      );
    }
    if (parsed.kind === "ownerEmail" && parsed.email === email) {
      return fail("--household cannot be the new member's own email address.");
    }
    household = parsed;
  }

  const rawRole = readFlagValue(argv, "--role");
  if (argv.includes("--role") && rawRole === null) {
    return fail("--role needs a value.");
  }
  const role = (rawRole ?? "member").trim().toLowerCase();
  if (!isRole(role)) {
    return fail(`--role must be one of ${ADD_MEMBER_ROLES.join(", ")}.`);
  }

  return {
    kind: "add",
    email,
    displayName,
    password,
    passwordSource,
    household,
    role,
    json,
  };
}

/** One household row as the CLI sees it (owner email for messages). */
export type HouseholdCandidate = { id: string; ownerEmail: string };

export type HouseholdResolution =
  | { kind: "ok"; householdId: string }
  | { kind: "error"; message: string };

/**
 * Pick the target household from the rows the selector matched.
 * Default (no --household): the only household on this server; several need
 * --household. A selector that matched several (owner with more than one) is
 * ambiguous too.
 */
export function resolveTargetHousehold(
  selector: HouseholdSelector,
  candidates: readonly HouseholdCandidate[],
): HouseholdResolution {
  if (candidates.length === 1) {
    const only = candidates[0];
    if (only) return { kind: "ok", householdId: only.id };
  }
  if (candidates.length === 0) {
    if (selector.kind === "id") {
      return { kind: "error", message: `No household with id ${selector.id}.` };
    }
    if (selector.kind === "ownerEmail") {
      return {
        kind: "error",
        message: `No household owned by ${selector.email}.`,
      };
    }
    return {
      kind: "error",
      message:
        "No household exists yet. Create the first account with create-sovereign-admin first.",
    };
  }
  const list = candidates
    .map((row) => `${row.id} (owner ${row.ownerEmail})`)
    .join(", ");
  return {
    kind: "error",
    message: `More than one household matches. Pass --household <householdId>: ${list}.`,
  };
}

export type ExistingAccountState =
  | { kind: "none" }
  | { kind: "member"; role: string }
  | { kind: "elsewhere" };

export type AddMemberDecision =
  | { kind: "create" }
  | { kind: "already_member"; role: string }
  | { kind: "error"; message: string };

/**
 * What to do, given whether the email exists and how full the household is.
 * An existing member is a success that changes nothing (password untouched).
 */
export function decideAddHouseholdMember(input: {
  email: string;
  existing: ExistingAccountState;
  memberCount: number;
  maxMembers?: number;
}): AddMemberDecision {
  const max = input.maxMembers ?? MAX_HOUSEHOLD_MEMBERS;
  if (input.existing.kind === "member") {
    return { kind: "already_member", role: input.existing.role };
  }
  if (input.existing.kind === "elsewhere") {
    return {
      kind: "error",
      message: `An account with email ${input.email} already exists and is not a member of this household. Nothing was changed.`,
    };
  }
  if (input.memberCount >= max) {
    return {
      kind: "error",
      message: `This household already has ${input.memberCount} members (the limit is ${max}, owner included).`,
    };
  }
  return { kind: "create" };
}

export type AddHouseholdMemberSuccess = {
  email: string;
  displayName: string;
  householdId: string;
  role: string;
  status: "created" | "already_member";
  generated: boolean;
  password: string;
};

/**
 * Stdout for success. The password is included only when it was generated and
 * the account was created now; a typed or piped password is never echoed.
 */
export function formatAddHouseholdMemberSuccess(
  result: AddHouseholdMemberSuccess,
  json: boolean,
): string {
  const showPassword = result.generated && result.status === "created";
  if (json) {
    return JSON.stringify({
      ok: true,
      status: result.status,
      email: result.email,
      householdId: result.householdId,
      role: result.role,
      ...(result.status === "created"
        ? { displayName: result.displayName, generated: result.generated }
        : {}),
      ...(showPassword ? { password: result.password } : {}),
    });
  }
  if (result.status === "already_member") {
    return `${result.email} is already a member of household ${result.householdId} (${result.role}). Nothing was changed.`;
  }
  const lines = [
    `Added ${result.email} (${result.displayName}) to household ${result.householdId} as ${result.role}.`,
  ];
  if (showPassword) {
    lines.push(`Generated password: ${result.password}`);
    lines.push("Copy it now. It is shown once and never stored or logged.");
  }
  lines.push("They can sign in at /login.");
  return lines.join("\n");
}

/** Failure output. Never contains a password. */
export function formatAddHouseholdMemberError(
  message: string,
  json: boolean,
): string {
  return json ? JSON.stringify({ ok: false, error: message }) : message;
}

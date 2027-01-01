import type { CompedGrantablePlan } from "@/lib/billing/comped-plan-shared";
import { formatHouseholdNameDefault } from "@/lib/captain/core/household-name-shared";

export type TestCaptainProvisionResult = {
  userId: string;
  email: string;
  householdId: string;
  householdName: string;
  planId: CompedGrantablePlan;
  /** True when a new auth user was created; false when an existing account was updated. */
  created: boolean;
  skipOnboarding: boolean;
};

/** Derive a friendly display name from an email local part. */
export function defaultDisplayNameFromEmail(email: string): string {
  const local = email.split("@")[0]?.trim() ?? "";
  if (!local) return "User";
  const words = local
    .replace(/[._-]+/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase());
  return words.join(" ") || "User";
}

export function defaultHouseholdNameFromDisplayName(
  displayName: string,
): string {
  const trimmed = displayName.trim();
  return trimmed
    ? formatHouseholdNameDefault("en", trimmed)
    : "Personal Household";
}

/** Ops-only password generator — avoids embedding the email local part. */
export function generateOpsTestCaptainPassword(email: string): string {
  const local = email.split("@")[0]?.trim().toLowerCase() ?? "";
  const alphabet =
    "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
  const bytes = new Uint8Array(18);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }

  let password = "";
  for (const byte of bytes) {
    password += alphabet[byte % alphabet.length];
    if (password.length >= 16) break;
  }

  if (local.length >= 3 && password.toLowerCase().includes(local)) {
    password = `${password}Z9!`;
  }

  return password.slice(0, 20);
}

export function mapTestCaptainProvisionError(code: string): string {
  switch (code) {
    case "WEAK_PASSWORD":
      return "Password does not meet policy (10+ chars, not common, cannot contain email name).";
    case "BREACHED_PASSWORD":
      return "This password has appeared in a known data breach. Choose a different password.";
    case "INVALID_INPUT":
      return "Email and password are required.";
    case "HOUSEHOLD_NOT_FOUND":
      return "Household billing row is missing — contact engineering.";
    case "SOVEREIGN_HOUSEHOLD":
      return "Cannot provision complimentary plans on sovereign households.";
    default:
      return "Could not provision test tenant.";
  }
}

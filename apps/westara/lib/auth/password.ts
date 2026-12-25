import bcrypt from "bcryptjs";

import { isDisabledPasswordHash } from "@/lib/auth/account-disabled-shared";

export {
  evaluatePasswordRequirements,
  firstUnmetPasswordRequirement,
  getPasswordPolicyError,
  isPasswordStrongEnough,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  type PasswordRequirementId,
  type PasswordRequirementStatus,
  type PasswordStrengthOptions,
  passwordRequirementsAllMet,
} from "@/lib/auth/password-policy-shared";

/**
 * Runtime env read. A literal `process.env.VITEST` is inlined by Next at
 * build time, which would bake the build machine's flag into the cost factor.
 */
function envValue(name: string): string | undefined {
  return process.env[name];
}

/**
 * Production cost factor. Pure-JS bcrypt at 12 rounds is a few hundred
 * milliseconds and, under a fully parallel Vitest run, can miss the per-test
 * timeout. Vitest sets `VITEST=true` before collecting tests; deployed Next
 * does not.
 */
function bcryptRounds(): number {
  if (envValue("VITEST") === "true") return 4;
  return 12;
}

/**
 * A valid bcrypt digest of a throwaway string. Used by {@link verifyPasswordSafe}
 * to spend the same CPU on a missing user as on a real one, so response timing
 * cannot be used to enumerate which emails have accounts. Cost matches
 * {@link bcryptRounds}: 4 under Vitest, 12 in production.
 */
const DUMMY_HASH =
  envValue("VITEST") === "true"
    ? "$2b$04$l1lA7tTxmnqv6jO7eGT9Nezi6x2AcjH5E19xBD6lF2ad3W8I0deZG"
    : "$2b$12$v5ZsLTm3Xpuir2BCtdK.fOh9i.6a.secGUmach10XCZK8S6b518/6";

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, bcryptRounds());
}

export async function verifyPassword(
  plain: string,
  hash: string,
): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

/**
 * Constant-time-ish credential check that always performs a bcrypt comparison,
 * even when the account has no stored hash. This equalizes timing between
 * "user not found / no password" and "wrong password", preventing user
 * enumeration via response latency.
 */
export async function verifyPasswordSafe(
  plain: string,
  hash: string | null | undefined,
): Promise<boolean> {
  // A disabled login (self-hosted disable-account) never matches. Spend the
  // same CPU as a real check so timing does not tell it apart.
  if (!hash || isDisabledPasswordHash(hash)) {
    // Burn equivalent CPU, then fail. Result is intentionally discarded.
    await bcrypt.compare(plain, DUMMY_HASH);
    return false;
  }
  return bcrypt.compare(plain, hash);
}

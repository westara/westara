/**
 * Pure password-policy helpers safe for client components (zero bcrypt / Node deps).
 */

export const MIN_PASSWORD_LENGTH = 10;
export const MAX_PASSWORD_LENGTH = 128;

/** Lowercased, no-frills list of passwords too common to ever allow. */
const COMMON_PASSWORDS = new Set([
  "password",
  "password1",
  "password123",
  "12345678",
  "123456789",
  "1234567890",
  "qwertyuiop",
  "qwerty123",
  "letmein123",
  "iloveyou1",
  "admin1234",
  "welcome123",
  "changeme123",
  "captain123",
  "passw0rd",
]);

export type PasswordStrengthOptions = {
  /** When provided, rejects passwords derived from the email's local part. */
  email?: string;
  /** Dev seed only — allow passwords that contain the email local part. */
  allowEmailLocal?: boolean;
};

/**
 * Returns a human-readable reason a password is unacceptable, or `null` when it
 * passes policy. Policy: length 10–128, not a known-common password, and not a
 * trivial variant of the account email.
 */
export function getPasswordPolicyError(
  password: string,
  options: PasswordStrengthOptions = {},
): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return `Password must be at most ${MAX_PASSWORD_LENGTH} characters.`;
  }

  const lower = password.toLowerCase();
  if (COMMON_PASSWORDS.has(lower)) {
    return "That password is too common. Choose something less guessable.";
  }

  if (/^(.)\1+$/.test(password)) {
    return "Password cannot be a single repeated character.";
  }

  if (!options.allowEmailLocal) {
    const emailLocal = options.email?.split("@")[0]?.trim().toLowerCase();
    if (emailLocal && emailLocal.length >= 3 && lower.includes(emailLocal)) {
      return "Password cannot contain your email name.";
    }
  }

  return null;
}

export function isPasswordStrongEnough(
  password: string,
  options: PasswordStrengthOptions = {},
): boolean {
  return getPasswordPolicyError(password, options) === null;
}

/** Live checklist rows for sign-up / set-password UI (mirrors policy checks). */
export type PasswordRequirementId = "minLength" | "notCommon" | "notEmailLocal";

export type PasswordRequirementStatus = {
  id: PasswordRequirementId;
  met: boolean;
};

/**
 * Per-rule status for quiet live feedback. Empty password → all unmet
 * (UI usually hides the list until the user types).
 */
export function evaluatePasswordRequirements(
  password: string,
  options: PasswordStrengthOptions = {},
): PasswordRequirementStatus[] {
  const lower = password.toLowerCase();
  const emailLocal = options.email?.split("@")[0]?.trim().toLowerCase() ?? "";
  const showEmailRule = emailLocal.length >= 3;

  const items: PasswordRequirementStatus[] = [
    {
      id: "minLength",
      met: password.length >= MIN_PASSWORD_LENGTH,
    },
    {
      id: "notCommon",
      met:
        password.length > 0 &&
        !COMMON_PASSWORDS.has(lower) &&
        !/^(.)\1+$/.test(password),
    },
  ];

  if (showEmailRule) {
    items.push({
      id: "notEmailLocal",
      met: password.length > 0 && !lower.includes(emailLocal),
    });
  }

  return items;
}

/**
 * True when live checklist would be fully green *and* full policy would accept
 * (includes max length and any policy checks not shown as rows).
 */
export function passwordRequirementsAllMet(
  password: string,
  options: PasswordStrengthOptions = {},
): boolean {
  if (!password) return false;
  return isPasswordStrongEnough(password, options);
}

/** First unmet checklist label key, for client field errors before submit. */
export function firstUnmetPasswordRequirement(
  password: string,
  options: PasswordStrengthOptions = {},
): PasswordRequirementId | null {
  if (!password) return "minLength";
  const unmet = evaluatePasswordRequirements(password, options).find(
    (r) => !r.met,
  );
  if (unmet) return unmet.id;
  // Checklist green but policy still fails (e.g. over max length).
  if (!isPasswordStrongEnough(password, options)) return "minLength";
  return null;
}

export type CaptainDisplayIdentityInput = {
  displayName?: string | null;
  name?: string | null;
  email: string;
};

/** Derive a friendly label from the sign-in email local part. */
export function captainDisplayNameFromEmail(email: string): string {
  const local = email.split("@")[0] ?? "You";
  const normalized = local.replace(/[._-]+/g, " ").trim();
  if (!normalized) return "You";
  return normalized
    .split(" ")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

/**
 * Single precedence for captain-facing UI:
 * profiles.display_name → users.name → email-derived label.
 */
export function resolveCaptainDisplayName(
  input: CaptainDisplayIdentityInput,
): string {
  const fromProfile = input.displayName?.trim();
  if (fromProfile) return fromProfile;

  const fromAuth = input.name?.trim();
  if (fromAuth) return fromAuth;

  return captainDisplayNameFromEmail(input.email);
}

export function captainInitialsFromDisplayName(displayName: string): string {
  const parts = displayName.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]?.[0] ?? ""}${parts[1]?.[0] ?? ""}`.toUpperCase();
  }
  const word = parts[0] ?? "";
  return word.slice(0, 2).toUpperCase() || "WE";
}

/** Avatar initials — prefer resolved display name, fall back to email parsing. */
export function captainInitials(
  email: string,
  displayName?: string | null,
): string {
  const resolved = displayName?.trim();
  if (resolved) return captainInitialsFromDisplayName(resolved);
  return captainInitialsFromEmail(email);
}

function captainInitialsFromEmail(email: string): string {
  const local = email.split("@")[0] ?? "";
  const parts = local.split(/[._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]?.[0] ?? ""}${parts[1]?.[0] ?? ""}`.toUpperCase();
  }
  return local.slice(0, 2).toUpperCase() || "WE";
}

/** @deprecated Use captainDisplayNameFromEmail */
export function captainDisplayName(email: string): string {
  return captainDisplayNameFromEmail(email);
}

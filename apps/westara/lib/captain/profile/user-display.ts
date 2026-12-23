import {
  givenDisplayName,
  PLACEHOLDER_DISPLAY_NAME,
} from "@/lib/captain/profile/placeholder-name-shared";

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
 * The "no name yet" marker is not a name, so the email label shows instead.
 */
export function resolveCaptainDisplayName(
  input: CaptainDisplayIdentityInput,
): string {
  return (
    givenDisplayName(input.displayName) ||
    givenDisplayName(input.name) ||
    captainDisplayNameFromEmail(input.email)
  );
}

/**
 * The name to store and to greet with: what the person gave, else the marker.
 * Never the mailbox, so nobody is greeted as "Info" or "Mm1982".
 */
export function storedCaptainDisplayName(input: {
  displayName?: string | null;
  name?: string | null;
}): string {
  return (
    givenDisplayName(input.displayName) ||
    givenDisplayName(input.name) ||
    PLACEHOLDER_DISPLAY_NAME
  );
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
  const resolved = givenDisplayName(displayName);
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

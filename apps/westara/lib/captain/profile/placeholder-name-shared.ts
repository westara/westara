/**
 * Stored when an account starts without a name (`profiles.display_name` is
 * required). It is a marker, not a name: never greet anyone with it.
 */
export const PLACEHOLDER_DISPLAY_NAME = "You";

/** The name when a person gave one, otherwise "". */
export function givenDisplayName(name: string | null | undefined): string {
  const trimmed = name?.trim() ?? "";
  return trimmed === PLACEHOLDER_DISPLAY_NAME ? "" : trimmed;
}

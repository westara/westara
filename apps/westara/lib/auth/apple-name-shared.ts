/** Same limit as the profile name. */
const NAME_MAX_LENGTH = 80;

function part(value: unknown): string {
  if (typeof value !== "string") return "";
  // biome-ignore lint/suspicious/noControlCharactersInRegex: the field is typed by hand on Apple's page and arrives unsigned
  return value.replace(/[\u0000-\u001f\u007f<>]/g, " ").trim();
}

/**
 * Apple sends the name once, on the very first sign-in, as a form field next
 * to the signed token. NextAuth 4 reads only the token, so the name was lost.
 * The field is not signed: use it as a first display name and nothing else.
 */
export function appleNameFromUserField(
  field: string | null | undefined,
): string | undefined {
  if (!field || field.length > 2_000) return undefined;
  try {
    const { name } = JSON.parse(field) as {
      name?: { firstName?: unknown; lastName?: unknown } | null;
    };
    const full = `${part(name?.firstName)} ${part(name?.lastName)}`
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, NAME_MAX_LENGTH)
      .trim();
    return full || undefined;
  } catch {
    return undefined;
  }
}

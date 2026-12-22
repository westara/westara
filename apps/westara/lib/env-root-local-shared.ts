/**
 * One dotenv assignment, matching Next’s loader enough that a missing
 * `apps/westara/.env.local` symlink does not mint a different secret.
 * Unquoted ` #` comments are stripped; quoted values keep `#`.
 */
export function parseDotenvAssignment(
  line: string,
): { key: string; value: string } | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#")) return null;
  const cut = trimmed.startsWith("export ")
    ? trimmed.slice("export ".length)
    : trimmed;
  const eq = cut.indexOf("=");
  if (eq < 1) return null;
  const key = cut.slice(0, eq).trim();
  if (!key) return null;
  let value = cut.slice(eq + 1).trim();
  const quote = value[0];
  const quoted =
    (quote === '"' || quote === "'") &&
    value.length >= 2 &&
    value.endsWith(quote);
  if (quoted) {
    value = value.slice(1, -1);
    if (quote === '"') {
      value = value
        .replace(/\\n/g, "\n")
        .replace(/\\r/g, "\r")
        .replace(/\\t/g, "\t")
        .replace(/\\"/g, '"')
        .replace(/\\\\/g, "\\");
    }
  } else {
    const comment = value.search(/(^|\s)#/);
    if (comment >= 0) {
      value = value.slice(0, comment).trimEnd();
    }
  }
  return { key, value };
}

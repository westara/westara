/**
 * Connection string normalization and safe error redaction.
 * Pure / client-safe — no Node or Neon imports.
 */

const KEY_PREFIX =
  /^(?:DATABASE_URL(?:_UNPOOLED)?|DATABASE_SERVICE_URL|DIRECT_URL|POSTGRES_URL(?:_NON_POOLING)?)=/i;

/**
 * Strip accidental `KEY=` prefixes and surrounding quotes from env values.
 *
 * Vercel env paste mistake:
 *   value = `DATABASE_URL=postgresql://…`
 * makes neon() fail with "not a valid URL" and can leak the raw string in errors.
 */
function stripSurroundingQuotes(s: string): string {
  if (
    (s.startsWith('"') && s.endsWith('"')) ||
    (s.startsWith("'") && s.endsWith("'"))
  ) {
    return s.slice(1, -1).trim();
  }
  return s;
}

export function normalizeDatabaseUrl(raw: string | undefined | null): string {
  let s = raw?.trim() ?? "";
  if (!s) return "";

  s = stripSurroundingQuotes(s);

  // Repeated KEY=KEY=… paste (common when env UI value includes the name)
  while (KEY_PREFIX.test(s)) {
    s = s.replace(KEY_PREFIX, "").trim();
    s = stripSurroundingQuotes(s);
  }

  return s;
}

/** Redact credentials and connection strings in error messages for public APIs. */
export function redactDatabaseErrorMessage(message: string): string {
  return message
    .replace(/postgres(?:ql)?:\/\/[^\s"'`]+/gi, "postgresql://[redacted]")
    .replace(/Connection string:\s*.*/gi, "Connection string: [redacted]")
    .replace(
      /(?:DATABASE_URL(?:_UNPOOLED)?|DIRECT_URL)=\S+/gi,
      "DATABASE_URL=[redacted]",
    );
}

/** Username for health/role labels — never throws. */
export function databaseRoleFromUrl(
  connectionString: string | undefined | null,
): string | null {
  const url = normalizeDatabaseUrl(connectionString);
  if (!url) return null;
  try {
    return new URL(url.replace(/^postgresql:/i, "postgres:")).username || null;
  } catch {
    return null;
  }
}

/**
 * True for Neon hosts, which the app reaches over Neon's HTTP and WebSocket
 * drivers. Every other host is plain Postgres and needs node-postgres, also
 * when it is not localhost (a Postgres container, another machine).
 * An unreadable URL stays on the Neon path, which reports it.
 */
export function usesNeonDriver(connectionString: string): boolean {
  try {
    const url = connectionString.replace(/^postgresql:/i, "postgres:");
    return new URL(url).hostname.toLowerCase().endsWith(".neon.tech");
  } catch {
    return true;
  }
}

export type DatabaseUrlEnvIssue =
  | "missing"
  | "key_prefix"
  | "invalid_url"
  | "missing_parts"
  | "owner_role";

/**
 * Secret-safe diagnosis of a raw DATABASE_URL env value.
 * Use on health / ops so monitors can alert without leaking credentials.
 */
export function diagnoseDatabaseUrlEnv(
  raw: string | undefined | null,
):
  | { ok: true; role: string | null }
  | { ok: false; issue: DatabaseUrlEnvIssue } {
  const trimmed = raw?.trim() ?? "";
  if (!trimmed) {
    return { ok: false, issue: "missing" };
  }

  if (
    KEY_PREFIX.test(trimmed) ||
    KEY_PREFIX.test(stripSurroundingQuotes(trimmed))
  ) {
    return { ok: false, issue: "key_prefix" };
  }

  const url = normalizeDatabaseUrl(raw);
  if (!url) {
    return { ok: false, issue: "missing" };
  }

  let parsed: URL;
  try {
    parsed = new URL(url.replace(/^postgresql:/i, "postgres:"));
  } catch {
    return { ok: false, issue: "invalid_url" };
  }

  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    return { ok: false, issue: "invalid_url" };
  }
  if (
    !parsed.username ||
    !parsed.hostname ||
    !parsed.pathname ||
    parsed.pathname === "/"
  ) {
    return { ok: false, issue: "missing_parts" };
  }

  if (parsed.username === "neondb_owner") {
    return { ok: false, issue: "owner_role" };
  }

  return { ok: true, role: parsed.username };
}

export function databaseUrlIssueMessage(issue: DatabaseUrlEnvIssue): string {
  switch (issue) {
    case "missing":
      return "DATABASE_URL is required";
    case "key_prefix":
      return "DATABASE_URL value includes a KEY= prefix (paste only the postgresql:// URL, not DATABASE_URL=…)";
    case "invalid_url":
      return "DATABASE_URL is not a valid postgres URL";
    case "missing_parts":
      return "DATABASE_URL is missing username, host, or database name";
    case "owner_role":
      return "DATABASE_URL must use the captain_app role (not neondb_owner) — tenant RLS is bypassed on owner connections";
    default: {
      const _exhaustive: never = issue;
      return _exhaustive;
    }
  }
}

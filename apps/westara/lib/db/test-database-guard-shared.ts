/**
 * Keep Vitest off remote databases.
 *
 * `vitest.config.ts` loads `.env.local`, and the database tests write to
 * whatever it points at. Only a Postgres on this machine may be used, so every
 * other address is blanked before a worker starts. There is no opt-out: CI
 * runs its own Postgres on localhost.
 */
import { normalizeDatabaseUrl } from "./connection-string-shared";

/** Every name the app opens a connection from. Each one is checked alone. */
const DATABASE_URL_NAMES = [
  "DATABASE_URL",
  "DATABASE_URL_UNPOOLED",
  "DIRECT_URL",
  "DATABASE_SERVICE_URL",
] as const;

const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

/** Unreadable addresses count as remote. */
function isOnThisMachine(connectionString: string): boolean {
  try {
    const url = new URL(connectionString.replace(/^postgresql:/i, "postgres:"));
    // node-postgres lets `?host=` win over the host in the address.
    if (url.searchParams.has("host")) return false;
    return LOCAL_HOSTS.includes(url.hostname.toLowerCase());
  } catch {
    return false;
  }
}

/**
 * Blank every database address that is not on this machine. Returns the names
 * that were blanked, never the addresses.
 *
 * Blank, not deleted: dotenv fills in a missing name but keeps an empty one.
 */
export function blankRemoteDatabaseUrls(
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  const blanked = DATABASE_URL_NAMES.filter((name) => {
    const url = normalizeDatabaseUrl(env[name]);
    return url !== "" && !isOnThisMachine(url);
  });
  for (const name of blanked) env[name] = "";
  return blanked;
}

export function remoteDatabaseNotice(blanked: readonly string[]): string {
  return `[vitest] Ignoring ${blanked.join(", ")}: not a database on this machine. Database tests need a local Postgres.`;
}

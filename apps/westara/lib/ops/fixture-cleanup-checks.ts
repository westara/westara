import type { ClientConfig } from "pg";
import { parse as parsePgConnectionString } from "pg-connection-string";

import {
  DEMO_TENANT_EMAIL_PATTERN,
  FIXTURE_TENANT_EMAIL_PATTERN,
  isDemoTenantEmail,
  isFixtureTenantEmail,
  SHARED_E2E_CAPTAIN_EMAIL,
} from "@/lib/ops/fixture-tenant-shared";

export type CleanupEmailClass = "demo" | "shared_e2e" | "fixture" | "real";

export type CensusClassRow = {
  id: string;
  email: string;
  klass: string;
};

export type CleanupHousehold = {
  id: string;
  ownerId: string;
  memberIds: readonly string[];
};

export type RealTenantLink = {
  userId: string;
  householdId: string;
};

/** POSIX regex literal for SQL `~`, taken from the shared JS pattern. */
export function sqlRegexLiteral(pattern: string): string {
  return `'${pattern.replaceAll("'", "''")}'`;
}

export function fixtureEmailSqlLiteral(): string {
  return sqlRegexLiteral(FIXTURE_TENANT_EMAIL_PATTERN);
}

export function demoEmailSqlLiteral(): string {
  return sqlRegexLiteral(DEMO_TENANT_EMAIL_PATTERN);
}

/** Independent of the SQL CASE. Demo, then shared captain, then fixture, else real. */
export function classifyCleanupEmail(
  email: string | null | undefined,
): CleanupEmailClass {
  const normalized = email?.trim().toLowerCase() ?? "";
  if (!normalized) return "real";
  if (isDemoTenantEmail(normalized)) return "demo";
  if (normalized === SHARED_E2E_CAPTAIN_EMAIL) return "shared_e2e";
  if (isFixtureTenantEmail(normalized)) return "fixture";
  return "real";
}

export function censusClassDisagreements(
  rows: readonly CensusClassRow[],
): CensusClassRow[] {
  return rows.filter((row) => classifyCleanupEmail(row.email) !== row.klass);
}

/**
 * Emails the fixture regex and the real-captain rule both claim.
 * The two rules are disjoint; a non-empty result means the patterns overlap.
 */
export function emailsClaimedByFixtureAndReal(
  emails: readonly string[],
): string[] {
  return emails.filter((email) => {
    const fixture = isFixtureTenantEmail(email);
    const real = classifyCleanupEmail(email) === "real";
    return fixture && real;
  });
}

export function assertCensusClassesMatch(
  rows: readonly CensusClassRow[],
): void {
  const mismatches = censusClassDisagreements(rows);
  const overlap = emailsClaimedByFixtureAndReal(rows.map((row) => row.email));
  if (mismatches.length > 0 || overlap.length > 0) {
    throw new Error(
      `Census refused: ${mismatches.length} SQL/JS class mismatch(es), ${overlap.length} regex overlap(s).`,
    );
  }
}

export function assertListedFixturesAreDisposable(
  people: readonly CensusClassRow[],
): void {
  for (const row of people) {
    if (row.klass !== "fixture") continue;
    if (!isFixtureTenantEmail(row.email)) {
      throw new Error("Abort: a listed id is not a disposable fixture email.");
    }
  }
}

/**
 * Re-check every id about to be deleted. The email must still match
 * `FIXTURE_TENANT_EMAIL_PATTERN`, the same regex the candidate-list SQL
 * interpolates. A missing row or any other email aborts.
 */
export function assertFixtureUsersStillDisposable(input: {
  fixtureIds: readonly string[];
  people: readonly { id: string; email: string | null | undefined }[];
}): void {
  const emails = new Map(
    input.people.map((person) => [person.id, person.email]),
  );
  for (const id of input.fixtureIds) {
    if (!isFixtureTenantEmail(emails.get(id))) {
      throw new Error(
        "Abort: a fixture email changed before user delete. Rolling back.",
      );
    }
  }
}

function isRealCleanupEmail(email: string | null | undefined): boolean {
  return classifyCleanupEmail(email) === "real";
}

/**
 * A household a fixture owns or belongs to, which also has a real owner or member.
 * Ownership counts even when the fixture is missing from household_members.
 */
export function ambiguousFixtureHouseholdIds(input: {
  fixtureIds: readonly string[];
  households: readonly CleanupHousehold[];
  emailsByUserId: Readonly<Record<string, string | null | undefined>>;
}): string[] {
  const fixtures = new Set(input.fixtureIds);
  const ids: string[] = [];
  for (const household of input.households) {
    const touched = new Set<string>([
      household.ownerId,
      ...household.memberIds,
    ]);
    const fixtureTouches = [...touched].some((id) => fixtures.has(id));
    if (!fixtureTouches) continue;
    const realTouches = [...touched].some((id) => {
      if (fixtures.has(id)) return false;
      return isRealCleanupEmail(input.emailsByUserId[id]);
    });
    if (realTouches) ids.push(household.id);
  }
  return ids;
}

export function realTenantLinksFromBook(input: {
  people: readonly { id: string; email: string }[];
  households: readonly CleanupHousehold[];
}): RealTenantLink[] {
  const realIds = new Set(
    input.people
      .filter((person) => isRealCleanupEmail(person.email))
      .map((person) => person.id),
  );
  const links: RealTenantLink[] = [];
  for (const household of input.households) {
    if (realIds.has(household.ownerId)) {
      links.push({ userId: household.ownerId, householdId: household.id });
    }
    for (const memberId of household.memberIds) {
      if (realIds.has(memberId)) {
        links.push({ userId: memberId, householdId: household.id });
      }
    }
  }
  return links;
}

export function normalizeRealTenantLinks(
  links: readonly RealTenantLink[],
): string[] {
  return [
    ...new Set(links.map((link) => `${link.userId}:${link.householdId}`)),
  ].sort();
}

/**
 * Production Neon endpoint id, including the real suffix `asv3urzz`.
 * The phase-2 delete allows this compute only, direct or pooler.
 */
export const FIXTURE_DELETE_PROD_ENDPOINT_ID = "ep-misty-silence-asv3urzz";

/**
 * Cell plus region on the production compute (`c-4.eu-central-1`).
 * Same shape as the e2e host in the demo seed guard.
 */
const FIXTURE_DELETE_PROD_HOST_SUFFIX = "c-4.eu-central-1.aws.neon.tech";

export const FIXTURE_DELETE_PROD_DIRECT_HOST = `${FIXTURE_DELETE_PROD_ENDPOINT_ID}.${FIXTURE_DELETE_PROD_HOST_SUFFIX}`;

export const FIXTURE_DELETE_PROD_POOLER_HOST = `${FIXTURE_DELETE_PROD_ENDPOINT_ID}-pooler.${FIXTURE_DELETE_PROD_HOST_SUFFIX}`;

/** Exact hostnames the phase-2 delete may open. */
export const FIXTURE_DELETE_PROD_HOSTS = [
  FIXTURE_DELETE_PROD_DIRECT_HOST,
  FIXTURE_DELETE_PROD_POOLER_HOST,
] as const;

/**
 * Anchored at both ends. The label after `ep-misty-silence-` is `asv3urzz`.
 * A marker anywhere else in the name does not match.
 */
const FIXTURE_DELETE_PROD_HOST_RE = new RegExp(
  `^${FIXTURE_DELETE_PROD_ENDPOINT_ID}(-pooler)?\\.${FIXTURE_DELETE_PROD_HOST_SUFFIX.replaceAll(".", "\\.")}$`,
);

/** True only for the production direct or pooler hostname. */
export function isFixtureDeleteProductionHost(host: string): boolean {
  const normalized = host.trim().toLowerCase();
  if (!normalized.endsWith(".neon.tech")) return false;
  if (!FIXTURE_DELETE_PROD_HOST_RE.test(normalized)) return false;
  return (FIXTURE_DELETE_PROD_HOSTS as readonly string[]).includes(normalized);
}

/**
 * Fields passed to `pg.Client`. Same object `pg-connection-string` produced,
 * so the dial target is the host the check accepted. No raw connection string.
 */
export type FixtureDeleteClientConfig = {
  host: string;
  port?: number;
  user?: string;
  password?: string;
  database?: string;
  ssl?: ClientConfig["ssl"];
};

const RETARGET_PARAM = /^(host|hostaddr|options)$/i;

function refuseFixtureDelete(message: string): { ok: false; message: string } {
  return { ok: false, message };
}

/** Query-parameter names only. The rest of the URI is not percent-decoded. */
function rawConnectionStringHasRetargetParam(raw: string): boolean {
  const query = raw.split("#", 1)[0]?.split("?")[1] ?? "";
  if (!query) return false;
  for (const part of query.split("&")) {
    const name = part.split("=", 1)[0] ?? "";
    if (!name) continue;
    let decoded = name;
    try {
      decoded = decodeURIComponent(name.replaceAll("+", " "));
    } catch {
      return true;
    }
    if (RETARGET_PARAM.test(decoded)) return true;
  }
  return false;
}

function clientSsl(
  ssl: unknown,
): { ok: true; ssl?: ClientConfig["ssl"] } | { ok: false } {
  if (ssl == null) return { ok: true };
  if (typeof ssl === "boolean") return { ok: true, ssl };
  if (ssl === "no-verify")
    return { ok: true, ssl: { rejectUnauthorized: false } };
  if (typeof ssl === "object")
    return { ok: true, ssl: ssl as ClientConfig["ssl"] };
  return { ok: false };
}

/**
 * The phase-2 delete may open only the production compute.
 * The raw string is parsed with `pg-connection-string` (the parser `pg`
 * uses). The whole URI is not percent-decoded first: a `%2f` / `%3f` / `%23`
 * in the authority must not turn the production name into the host while
 * `pg` dials somewhere else. `host`, `hostaddr`, and `options` can retarget
 * libpq, so those parameters are refused even when the hostname matches.
 * A comma-separated host list or a unix socket is refused.
 */
export function productionFixtureDeleteHost(
  connectionString: string | null | undefined,
):
  | { ok: true; host: string; client: FixtureDeleteClientConfig }
  | { ok: false; message: string } {
  const raw = connectionString?.trim() ?? "";
  if (!raw) {
    return refuseFixtureDelete(
      "Refusing phase-2 delete: database URL is empty.",
    );
  }
  if (!/^postgres(ql)?:\/\//i.test(raw)) {
    return refuseFixtureDelete(
      "Refusing phase-2 delete: host is not a postgres URI.",
    );
  }
  let parsed: ReturnType<typeof parsePgConnectionString>;
  try {
    parsed = parsePgConnectionString(raw);
  } catch {
    return refuseFixtureDelete(
      "Refusing phase-2 delete: could not parse the database host.",
    );
  }
  if (rawConnectionStringHasRetargetParam(raw)) {
    return refuseFixtureDelete(
      "Refusing phase-2 delete: host, hostaddr, and options parameters are not allowed.",
    );
  }
  for (const key of Object.keys(parsed)) {
    if (/^(hostaddr|options)$/i.test(key)) {
      return refuseFixtureDelete(
        "Refusing phase-2 delete: host, hostaddr, and options parameters are not allowed.",
      );
    }
  }
  const parsedHost = typeof parsed.host === "string" ? parsed.host.trim() : "";
  if (!parsedHost) {
    return refuseFixtureDelete(
      "Refusing phase-2 delete: host is not the production compute.",
    );
  }
  if (parsedHost.startsWith("/") || parsedHost.includes("/")) {
    return refuseFixtureDelete(
      "Refusing phase-2 delete: socket connections are not allowed.",
    );
  }
  if (parsedHost.includes(",")) {
    return refuseFixtureDelete(
      "Refusing phase-2 delete: multiple hosts are not allowed.",
    );
  }
  const host = parsedHost.replace(/^\[|\]$/g, "").toLowerCase();
  if (!isFixtureDeleteProductionHost(host)) {
    return refuseFixtureDelete(
      "Refusing phase-2 delete: host is not the production compute.",
    );
  }
  const dialHost = FIXTURE_DELETE_PROD_HOSTS.find(
    (allowed) => allowed === host,
  );
  if (!dialHost) {
    return refuseFixtureDelete(
      "Refusing phase-2 delete: host is not the production compute.",
    );
  }
  const client: FixtureDeleteClientConfig = { host: dialHost };
  if (typeof parsed.port === "string" && parsed.port !== "") {
    const port = Number(parsed.port);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      return refuseFixtureDelete(
        "Refusing phase-2 delete: could not parse the database host.",
      );
    }
    client.port = port;
  }
  if (typeof parsed.user === "string" && parsed.user !== "") {
    client.user = parsed.user;
  }
  if (typeof parsed.password === "string" && parsed.password !== "") {
    client.password = parsed.password;
  }
  if (typeof parsed.database === "string" && parsed.database !== "") {
    client.database = parsed.database;
  }
  const ssl = clientSsl(parsed.ssl);
  if (!ssl.ok) {
    return refuseFixtureDelete(
      "Refusing phase-2 delete: could not parse the database host.",
    );
  }
  if (ssl.ssl !== undefined) client.ssl = ssl.ssl;
  return { ok: true, host: dialHost, client };
}

/**
 * Fixture cleanup must not delete a demo book.
 * Ownership counts when the fixture has no member row.
 * A demo email on the household counts even when `is_demo` is unset,
 * including when the fixture is only a member. Deleting that user would
 * cascade the membership off the demo book.
 */
export function fixtureDemoCleanupHouseholdIds(input: {
  fixtureIds: readonly string[];
  households: readonly (CleanupHousehold & { isDemo: boolean })[];
  emailsByUserId: Readonly<Record<string, string | null | undefined>>;
}): string[] {
  const fixtures = new Set(input.fixtureIds);
  const hits: string[] = [];
  for (const household of input.households) {
    const fixtureOwns = fixtures.has(household.ownerId);
    const fixtureMember = household.memberIds.some((id) => fixtures.has(id));
    if (!fixtureOwns && !fixtureMember) continue;
    if (household.isDemo) {
      hits.push(household.id);
      continue;
    }
    const demoEmailOnBook = [household.ownerId, ...household.memberIds].some(
      (id) => isDemoTenantEmail(input.emailsByUserId[id]),
    );
    if (demoEmailOnBook) hits.push(household.id);
  }
  return hits;
}

export function assertRealTenantLinksUnchanged(
  before: readonly RealTenantLink[],
  after: readonly RealTenantLink[],
): void {
  const left = normalizeRealTenantLinks(before);
  const right = normalizeRealTenantLinks(after);
  if (
    left.length !== right.length ||
    left.some((link, index) => link !== right[index])
  ) {
    throw new Error("Abort: real users or households changed.");
  }
}

type FixtureBookHousehold = CleanupHousehold & { isDemo: boolean };

/** `householdId`, role, fixture user. Sorted and de-duplicated. */
function fixtureScopeKeys(
  fixtureIds: readonly string[],
  households: readonly CleanupHousehold[],
): string[] {
  const fixtures = new Set(fixtureIds);
  const keys = new Set<string>();
  for (const household of households) {
    if (fixtures.has(household.ownerId)) {
      keys.add(`${household.id}\towner\t${household.ownerId}`);
    }
    for (const memberId of household.memberIds) {
      if (fixtures.has(memberId)) {
        keys.add(`${household.id}\tmember\t${memberId}`);
      }
    }
  }
  return [...keys].sort();
}

function scopeHouseholdId(key: string): string {
  return key.slice(0, key.indexOf("\t"));
}

/**
 * Re-check the book immediately before deleting fixture users.
 * Households already removed in this transaction are listed in
 * `deletedHouseholdIds` and are not drift. A new household, a new fixture
 * membership, a demo book, or a real-tenant link aborts the delete.
 */
export function assertFixtureBookUnchangedBeforeUserDelete(input: {
  fixtureIds: readonly string[];
  emailsByUserId: Readonly<Record<string, string | null | undefined>>;
  beforeHouseholds: readonly FixtureBookHousehold[];
  afterHouseholds: readonly FixtureBookHousehold[];
  deletedHouseholdIds: readonly string[];
  beforeRealLinks: readonly RealTenantLink[];
  afterRealLinks: readonly RealTenantLink[];
}): void {
  const demoHouseholds = fixtureDemoCleanupHouseholdIds({
    fixtureIds: input.fixtureIds,
    households: input.afterHouseholds,
    emailsByUserId: input.emailsByUserId,
  });
  if (demoHouseholds.length > 0) {
    throw new Error(
      `Abort: fixture scope changed before user delete. Demo household(s): ${demoHouseholds.join(", ")}. Rolling back.`,
    );
  }

  const shared = ambiguousFixtureHouseholdIds({
    fixtureIds: input.fixtureIds,
    households: input.afterHouseholds,
    emailsByUserId: input.emailsByUserId,
  });
  if (shared.length > 0) {
    throw new Error(
      `Abort: fixture scope changed before user delete. Shared household(s): ${shared.join(", ")}. Rolling back.`,
    );
  }

  try {
    assertRealTenantLinksUnchanged(input.beforeRealLinks, input.afterRealLinks);
  } catch {
    throw new Error(
      "Abort: fixture scope changed before user delete. Real users or households changed. Rolling back.",
    );
  }

  const removed = new Set(input.deletedHouseholdIds);
  const expected = fixtureScopeKeys(
    input.fixtureIds,
    input.beforeHouseholds,
  ).filter((key) => !removed.has(scopeHouseholdId(key)));
  const actual = fixtureScopeKeys(input.fixtureIds, input.afterHouseholds);
  const expectedSet = new Set(expected);
  const actualSet = new Set(actual);
  const added = actual.filter((key) => !expectedSet.has(key));
  const missing = expected.filter((key) => !actualSet.has(key));
  if (added.length === 0 && missing.length === 0) return;
  const addedIds = [...new Set(added.map(scopeHouseholdId))];
  const removedIds = [...new Set(missing.map(scopeHouseholdId))];
  throw new Error(
    `Abort: fixture households or memberships changed before user delete. Added: ${addedIds.join(", ") || "none"}. Removed: ${removedIds.join(", ") || "none"}. Rolling back.`,
  );
}

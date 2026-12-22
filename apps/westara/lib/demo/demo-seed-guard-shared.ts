/**
 * Host guard for the demo seed. No override flag and no env escape hatch.
 * Production is refused. There is no override.
 */

import { getTableName, type Table } from "drizzle-orm";

import { normalizeDatabaseUrl } from "@/lib/db/connection-string-shared";
import { isDemoTenantEmail } from "@/lib/ops/fixture-tenant-shared";

export const DEMO_PROD_HOST_MARKER = "ep-misty-silence";

/** Neon e2e compute id. Only the exact hostnames below are allowed. */
export const DEMO_E2E_HOST_MARKER = "ep-sparkling-breeze-asbz5rfj";

const E2E_HOST = `${DEMO_E2E_HOST_MARKER}.c-4.eu-central-1.aws.neon.tech`;

/** Exact hostnames the seed may open. Production is not on this list. */
export const DEMO_SEED_ALLOWED_HOSTS = [
  "localhost",
  "127.0.0.1",
  "::1",
  E2E_HOST,
  `${DEMO_E2E_HOST_MARKER}-pooler.c-4.eu-central-1.aws.neon.tech`,
] as const;

const DEMO_SEED_URL_KEYS = [
  "DATABASE_SERVICE_URL",
  "DATABASE_URL_UNPOOLED",
  "DATABASE_URL",
] as const;

export type DemoSeedUrlKey = (typeof DEMO_SEED_URL_KEYS)[number];

export const DEMO_FORBIDDEN_TABLES = [
  "price_cache",
  "price_history",
  "fx_rates",
  "fundamentals_cache",
  "holding_logo_cache",
  "merchant_logo_cache",
  "merchant_logo_names",
  "securities",
] as const;

/** Tables the teardown may delete. Archive tables stay untouched. */
export const DEMO_TEARDOWN_TABLES = [
  "billing_donation_events",
  "billing_btcpay_invoices",
  "household_billing",
  "households",
] as const;

export const DEMO_WRITER_TABLES = [
  "users",
  "profiles",
  "user_settings",
  "households",
  "household_members",
  "household_billing",
  "household_invites",
  "accounts",
  "user_instruments",
  "holdings",
  "transactions",
  "household_contracts",
  "budget_rules",
  "budget_entries",
  "budget_transactions",
  "budget_receipt_matches",
  "budget_receipt_lines",
  "account_statements",
  "bank_ais_connections",
  "ibkr_connect_connections",
  "etoro_connect_connections",
  "wealthapi_connect_connections",
  "btc_watch_connections",
  "audit_log",
  "aum_snapshots",
  "year_end_aum",
  "watchlist",
  "alerts",
  "momentum_signals",
  "captain_totp",
] as const;

export type DemoSeedHostMode = "local" | "e2e" | "production";

export type DemoSeedHostResult =
  | { ok: true; mode: DemoSeedHostMode }
  | { ok: false; message: string };

export class DemoTargetRefused extends Error {
  readonly status: 400 | 409;

  constructor(message: string, status: 400 | 409 = 409) {
    super(message);
    this.name = "DemoTargetRefused";
    this.status = status;
  }
}

const PRODUCTION_REFUSED = "Production is refused. There is no override.";

/** Decode percent-escapes a few times so a double-encoded marker cannot hide. */
export function decodeDemoSeedUrl(value: string): string | null {
  let current = value;
  for (let pass = 0; pass < 3; pass += 1) {
    if (!current.includes("%")) return current;
    try {
      const next = decodeURIComponent(current);
      if (next === current) return current;
      current = next;
    } catch {
      return null;
    }
  }
  return current;
}

function refusedHost(host: string): DemoSeedHostResult {
  return {
    ok: false,
    message: `Refusing demo seed host ${host}. Allowed hosts are localhost and the Neon e2e compute.`,
  };
}

/**
 * Allow only localhost, 127.0.0.1, ::1, and the exact Neon e2e hostnames.
 * Production is refused. A prod marker anywhere in the decoded URL is refused.
 * `host`, `hostaddr`, and `options` parameters, and libpq key=value strings, are refused.
 */
export function evaluateDemoSeedHost(
  connectionString: string | null | undefined,
): DemoSeedHostResult {
  const raw = connectionString?.trim() ?? "";
  if (!raw) {
    return {
      ok: false,
      message:
        "Demo seed needs DATABASE_SERVICE_URL, DATABASE_URL_UNPOOLED, and DATABASE_URL pointed at localhost or the Neon e2e branch.",
    };
  }

  const decoded = decodeDemoSeedUrl(raw);
  if (decoded == null) {
    return {
      ok: false,
      message: "Demo seed could not decode the database URL.",
    };
  }
  if (decoded.toLowerCase().includes(DEMO_PROD_HOST_MARKER)) {
    return { ok: false, message: PRODUCTION_REFUSED };
  }
  if (!/^postgres(ql)?:\/\//i.test(decoded)) {
    return {
      ok: false,
      message: "Refusing a non-URI database target.",
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(decoded.replace(/^postgresql:/i, "postgres:"));
  } catch {
    return {
      ok: false,
      message: "Demo seed could not parse the database host.",
    };
  }

  for (const key of parsed.searchParams.keys()) {
    const name = key.toLowerCase();
    if (name === "host" || name === "hostaddr" || name === "options") {
      return {
        ok: false,
        message:
          "Refusing demo seed connection: host, hostaddr, and options parameters are not allowed.",
      };
    }
  }

  const host = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!host) {
    return {
      ok: false,
      message: "Demo seed could not parse the database host.",
    };
  }
  if (!(DEMO_SEED_ALLOWED_HOSTS as readonly string[]).includes(host)) {
    return refusedHost(host);
  }
  return host === "localhost" || host === "127.0.0.1" || host === "::1"
    ? { ok: true, mode: "local" }
    : { ok: true, mode: "e2e" };
}

export type DemoSeedTarget =
  | { ok: true; mode: "local" | "e2e"; url: string }
  | { ok: false; message: string };

export type DemoSeedEnv = {
  DATABASE_SERVICE_URL?: string;
  DATABASE_URL_UNPOOLED?: string;
  DATABASE_URL?: string;
};

function configuredDemoSeedUrl(
  env: NodeJS.ProcessEnv | DemoSeedEnv,
  key: DemoSeedUrlKey,
): string {
  return normalizeDatabaseUrl((env as DemoSeedEnv)[key]);
}

/**
 * The URL the demo writer will open: service, else unpooled, else DATABASE_URL.
 * Every set URL is checked. One prod-like value refuses the whole target,
 * including a value the writer would not have picked.
 */
export function resolveDemoSeedTarget(
  env: NodeJS.ProcessEnv | DemoSeedEnv,
): DemoSeedTarget {
  const configured = DEMO_SEED_URL_KEYS.map((key) => ({
    key,
    value: configuredDemoSeedUrl(env, key),
  })).filter((item) => item.value.length > 0);

  for (const item of configured) {
    const verdict = evaluateDemoSeedHost(item.value);
    if (!verdict.ok) {
      return { ok: false, message: `${item.key}: ${verdict.message}` };
    }
  }

  const url =
    configuredDemoSeedUrl(env, "DATABASE_SERVICE_URL") ||
    configuredDemoSeedUrl(env, "DATABASE_URL_UNPOOLED") ||
    configuredDemoSeedUrl(env, "DATABASE_URL");
  const verdict = evaluateDemoSeedHost(url);
  if (!verdict.ok || verdict.mode === "production") {
    return {
      ok: false,
      message: verdict.ok ? PRODUCTION_REFUSED : verdict.message,
    };
  }
  return { ok: true, mode: verdict.mode, url };
}

/** Abort unless the secret is a Stripe test key. `sk_live_` is refused. */
export function assertStripeTestSecret(
  secret: string | null | undefined,
): void {
  const key = secret?.trim() ?? "";
  if (key.startsWith("sk_live_")) {
    throw new Error(
      "Refusing Stripe live secret. Demo seed accepts sk_test_ only.",
    );
  }
  if (!key.startsWith("sk_test_")) {
    throw new Error(
      "Stripe test mode requires a secret that starts with sk_test_. No fallback.",
    );
  }
}

/**
 * Stripe test mode stays on localhost and the e2e branch.
 * Any production target refuses `--stripe-test`. `sk_live_` is refused.
 */
export function assertDemoStripeAllowed(input: {
  mode: DemoSeedHostMode;
  stripeTest: boolean;
  secret?: string | null;
}): void {
  if (!input.stripeTest) return;
  if (input.mode === "production") {
    throw new DemoTargetRefused(
      "Demo tenants stay out of Stripe on production.",
    );
  }
  assertStripeTestSecret(input.secret);
}

export type DemoTouchHousehold = {
  isDemo: boolean;
  ownerEmail: string;
  memberEmails: readonly string[];
};

/**
 * Abort before any write when a planned or existing target is not a demo tenant.
 * Demo means a demo- email and, for a household that already exists, is_demo.
 */
export function assertDemoOnlyTargets(input: {
  plannedEmails: readonly string[];
  people: readonly { email: string }[];
  households: readonly DemoTouchHousehold[];
}): void {
  for (const email of input.plannedEmails) {
    if (!isDemoTenantEmail(email)) {
      throw new DemoTargetRefused(
        "Refusing demo seed: a planned user is not a demo tenant.",
      );
    }
  }
  for (const person of input.people) {
    if (!isDemoTenantEmail(person.email)) {
      throw new DemoTargetRefused(
        "Refusing demo seed: a target user is not a demo tenant.",
      );
    }
  }
  for (const household of input.households) {
    if (!household.isDemo) {
      throw new DemoTargetRefused(
        "Refusing demo seed: a target household is not marked demo.",
      );
    }
    if (!isDemoTenantEmail(household.ownerEmail)) {
      throw new DemoTargetRefused(
        "Refusing demo seed: a demo household owner is not a demo email.",
      );
    }
    for (const email of household.memberEmails) {
      if (!isDemoTenantEmail(email)) {
        throw new DemoTargetRefused(
          "Refusing demo seed: a demo household is shared with a real user.",
        );
      }
    }
  }
}

/** Ops reset of one household. Missing, real, or mixed households are refused. */
export function assertDemoHouseholdForAction(
  household: {
    isDemo: boolean;
    ownerEmail: string | null;
    memberEmails: readonly string[];
  } | null,
): void {
  if (!household) {
    throw new DemoTargetRefused("Household is not a demo tenant.");
  }
  assertDemoOnlyTargets({
    plannedEmails: [],
    people: [],
    households: [
      {
        isDemo: household.isDemo,
        ownerEmail: household.ownerEmail ?? "",
        memberEmails: household.memberEmails,
      },
    ],
  });
}

const DEMO_ALLOWED_WRITE_TABLES = [
  ...DEMO_WRITER_TABLES,
  ...DEMO_TEARDOWN_TABLES,
] as const;

export function assertDemoWriterTable(table: string): void {
  if ((DEMO_FORBIDDEN_TABLES as readonly string[]).includes(table)) {
    throw new Error(`Demo seed refuses shared market table ${table}.`);
  }
  if (!(DEMO_ALLOWED_WRITE_TABLES as readonly string[]).includes(table)) {
    throw new Error(`Demo seed table is not allowlisted: ${table}.`);
  }
}

/** Every insert, update, and delete in the demo writer goes through this. */
export function demoTable<T extends Table>(table: T): T {
  assertDemoWriterTable(getTableName(table));
  return table;
}

/**
 * Teardown may remove this household only when every email is a demo tenant.
 * A flagged `is_demo` book still refuses a real or blank member.
 * A legacy unflagged book is the other branch: every address is already a
 * demo tenant, and a real member refuses it the same way.
 */
export function demoHouseholdCanBeTornDown(input: {
  isDemo: boolean;
  ownerEmail: string;
  memberEmails: readonly string[];
}): boolean {
  const emails = [input.ownerEmail, ...input.memberEmails];
  if (emails.length === 0 || emails.some((email) => !email)) return false;
  const everyEmailIsDemo = emails.every((email) => isDemoTenantEmail(email));
  if (input.isDemo) return everyEmailIsDemo;
  return everyEmailIsDemo;
}

export function assertDemoTeardownHouseholds(
  households: readonly DemoTouchHousehold[],
): void {
  for (const household of households) {
    if (demoHouseholdCanBeTornDown(household)) continue;
    throw new DemoTargetRefused(
      household.isDemo
        ? "Refusing demo seed: a demo household is shared with a real user."
        : "Refusing demo seed: a target household is not marked demo.",
    );
  }
}

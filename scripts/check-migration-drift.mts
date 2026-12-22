/**
 * Compare Drizzle journal vs __drizzle_migrations and spot-check recent schema.
 * Usage: pnpm exec tsx scripts/check-migration-drift.mts
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { config } from "dotenv";
import pg from "pg";
import {
  ACCEPTED_EDITED_HASHES,
  matchMigrationJournal,
} from "./check-migration-drift-match";
import { resolveEnvLocal } from "./repo-paths.mts";

const envLocal = resolveEnvLocal();
if (envLocal) config({ path: envLocal });

const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
if (!url) {
  console.error("Missing DATABASE_URL_UNPOOLED");
  process.exit(1);
}

type Journal = { entries: Array<{ idx: number; tag: string }> };

function migrationHash(tag: string): string {
  const sql = readFileSync(
    resolve("apps/westara/db/migrations", `${tag}.sql`),
    "utf8",
  );
  return createHash("sha256").update(sql).digest("hex");
}

const journal = JSON.parse(
  readFileSync("apps/westara/db/migrations/meta/_journal.json", "utf8"),
) as Journal;

const client = new pg.Client({ connectionString: url });
await client.connect();

try {
  const applied = await client.query<{ hash: string }>(
    `SELECT hash FROM drizzle.__drizzle_migrations`,
  );
  const appliedHashes = applied.rows.map((row) => row.hash);
  const currentHashByTag: Record<string, string> = {};
  for (const entry of journal.entries) {
    currentHashByTag[entry.tag] = migrationHash(entry.tag);
  }
  const journalMatch = matchMigrationJournal({
    entries: journal.entries,
    currentHashByTag,
    appliedHashes,
    acceptedEditedHashes: ACCEPTED_EDITED_HASHES,
  });
  const missingJournal = journalMatch.missing;
  const presentJournal = journalMatch.present;

  const txTable = await client.query<{ reg: string | null }>(
    `SELECT to_regclass('public.budget_transactions')::text AS reg`,
  );
  const rulesTable = await client.query<{ reg: string | null }>(
    `SELECT to_regclass('public.budget_rules')::text AS reg`,
  );
  const lastAppliedCol = await client.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'budget_rules' AND column_name = 'last_applied_at'`,
  );
  const captainFocusCol = await client.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'user_settings' AND column_name = 'captain_focus'`,
  );
  /** 0088 dropped sample-data residual — must be absent after migrate. */
  const sampleDataCols = await client.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'user_settings'
       AND column_name IN (
         'onboarding_sample_data_active',
         'onboarding_sample_data_cleared_at',
         'onboarding_sample_data_scope'
       )`,
  );
  const platformOnboardingTable = await client.query<{ reg: string | null }>(
    `SELECT to_regclass('public.platform_onboarding_settings')::text AS reg`,
  );
  const platformOnboardingStarterCol = await client.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'platform_onboarding_settings'
       AND column_name = 'starter_shells'`,
  );
  const platformOnboardingMatchCol = await client.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'platform_onboarding_settings'
       AND column_name = 'match_focus'`,
  );
  const accountAttributionCol = await client.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'accounts' AND column_name = 'attribution'`,
  );
  const accountIbanCol = await client.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'accounts' AND column_name = 'iban'`,
  );
  const accountNetworkCol = await client.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'accounts' AND column_name = 'network'`,
  );
  const authFunnelTable = await client.query<{ reg: string | null }>(
    `SELECT to_regclass('public.auth_funnel_daily')::text AS reg`,
  );
  const bankAisVendorCol = await client.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'bank_ais_connections'
       AND column_name = 'vendor_connection_id'`,
  );
  const bankAisProviderDefault = await client.query<{
    column_default: string | null;
  }>(
    `SELECT column_default FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'bank_ais_connections'
       AND column_name = 'provider'`,
  );
  const bankAisProviderCheck = await client.query<{ def: string }>(
    `SELECT pg_get_constraintdef(oid) AS def
     FROM pg_constraint
     WHERE conrelid = 'public.bank_ais_connections'::regclass
       AND conname = 'bank_ais_connections_provider_check'`,
  );
  const connectorsCol = await client.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'platform_runtime_settings'
       AND column_name = 'connectors'`,
  );
  const signupAttributionsTable = await client.query<{
    reg: string | null;
  }>(`SELECT to_regclass('public.signup_attributions')::text AS reg`);
  const signupAttributionsCodeCol = await client.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'signup_attributions'
       AND column_name = 'code'`,
  );
  const ibkrConnectTable = await client.query<{ reg: string | null }>(
    `SELECT to_regclass('public.ibkr_connect_connections')::text AS reg`,
  );
  const ibkrCashTable = await client.query<{ reg: string | null }>(
    `SELECT to_regclass('public.ibkr_connect_cash_accounts')::text AS reg`,
  );
  const ibkrTokenCol = await client.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'ibkr_connect_connections'
       AND column_name = 'token_encrypted'`,
  );
  const ibkrForceRls = await client.query<{ n: string }>(
    `SELECT count(*)::text AS n
     FROM pg_class c
     JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public'
       AND c.relkind = 'r'
       AND c.relname IN (
         'ibkr_connect_connections',
         'ibkr_connect_cash_accounts'
       )
       AND c.relrowsecurity
       AND c.relforcerowsecurity`,
  );
  const ibkrTokenEncCheck = await client.query<{ def: string }>(
    `SELECT pg_get_constraintdef(oid) AS def
     FROM pg_constraint
     WHERE conrelid = 'public.ibkr_connect_connections'::regclass
       AND conname = 'ibkr_connect_connections_token_enc_prefix'`,
  );
  const captainFnSearchPath = await client.query<{
    name: string;
    security_definer: boolean;
    config: string[] | null;
  }>(
    `SELECT p.proname AS name, p.prosecdef AS security_definer, p.proconfig AS config
     FROM pg_proc p
     JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'captain'
       AND p.proname IN ('uid', 'household_ids_for_user', 'household_admin_ids')
     ORDER BY p.proname`,
  );

  function pinnedEmptySearchPath(config: string[] | null): boolean {
    return (config ?? []).some((entry) =>
      /^search_path=(?:''|"")?$/.test(entry),
    );
  }

  const appliedRowCount = applied.rows.length;
  const orphanHashes = journalMatch.orphans;

  console.log("Migration drift check");
  console.log("-------------------");
  console.log(`Journal entries: ${journal.entries.length}`);
  console.log(`Applied (by hash match): ${presentJournal.length}`);
  console.log(`Applied (row count): ${appliedRowCount}`);
  console.log(`Missing journal rows: ${missingJournal.length}`);
  console.log(`Orphan applied rows: ${orphanHashes.length}`);
  if (missingJournal.length > 0) {
    console.log("Missing tags:");
    for (const tag of missingJournal) console.log(`  - ${tag}`);
  }
  if (orphanHashes.length > 0) {
    console.log("Orphan hashes (in DB, not in journal):");
    for (const hash of orphanHashes) console.log(`  - ${hash.slice(0, 16)}…`);
  }
  console.log("");
  console.log("Schema spot-checks");
  console.log(`  budget_transactions: ${txTable.rows[0]?.reg ?? "MISSING"}`);
  console.log(`  budget_rules: ${rulesTable.rows[0]?.reg ?? "MISSING"}`);
  console.log(
    `  budget_rules.last_applied_at: ${Number(lastAppliedCol.rows[0]?.n ?? 0) > 0 ? "ok" : "MISSING"}`,
  );
  console.log(
    `  user_settings.captain_focus: ${Number(captainFocusCol.rows[0]?.n ?? 0) > 0 ? "ok" : "MISSING"}`,
  );
  console.log(
    `  user_settings.onboarding_sample_data_* dropped: ${Number(sampleDataCols.rows[0]?.n ?? 0) === 0 ? "ok" : "STILL PRESENT"}`,
  );
  console.log(
    `  platform_onboarding_settings: ${platformOnboardingTable.rows[0]?.reg ?? "MISSING"}`,
  );
  console.log(
    `  platform_onboarding_settings.starter_shells: ${Number(platformOnboardingStarterCol.rows[0]?.n ?? 0) > 0 ? "ok" : "MISSING"}`,
  );
  console.log(
    `  platform_onboarding_settings.match_focus: ${Number(platformOnboardingMatchCol.rows[0]?.n ?? 0) > 0 ? "ok" : "MISSING"}`,
  );
  console.log(
    `  accounts.attribution: ${Number(accountAttributionCol.rows[0]?.n ?? 0) > 0 ? "ok" : "MISSING"}`,
  );
  console.log(
    `  accounts.iban: ${Number(accountIbanCol.rows[0]?.n ?? 0) > 0 ? "ok" : "MISSING"}`,
  );
  console.log(
    `  accounts.network: ${Number(accountNetworkCol.rows[0]?.n ?? 0) > 0 ? "ok" : "MISSING"}`,
  );
  console.log(
    `  auth_funnel_daily: ${authFunnelTable.rows[0]?.reg ?? "MISSING"}`,
  );
  const providerDefault = bankAisProviderDefault.rows[0]?.column_default ?? "";
  const providerCheck = bankAisProviderCheck.rows[0]?.def ?? "";
  console.log(
    `  bank_ais_connections.vendor_connection_id: ${Number(bankAisVendorCol.rows[0]?.n ?? 0) > 0 ? "ok" : "MISSING"}`,
  );
  console.log(
    `  bank_ais_connections.provider default finapi: ${providerDefault.includes("finapi") ? "ok" : providerDefault || "MISSING"}`,
  );
  console.log(
    `  bank_ais_connections.provider allows finapi: ${providerCheck.includes("finapi") ? "ok" : providerCheck || "MISSING"}`,
  );
  console.log(
    `  bank_ais_connections.provider allows banksapi: ${providerCheck.includes("banksapi") ? "ok" : providerCheck || "MISSING"}`,
  );
  console.log(
    `  platform_runtime_settings.connectors: ${Number(connectorsCol.rows[0]?.n ?? 0) > 0 ? "ok" : "MISSING"}`,
  );
  console.log(
    `  signup_attributions: ${signupAttributionsTable.rows[0]?.reg ?? "MISSING"}`,
  );
  console.log(
    `  signup_attributions.code: ${Number(signupAttributionsCodeCol.rows[0]?.n ?? 0) > 0 ? "ok" : "MISSING"}`,
  );
  const ibkrTokenCheck = ibkrTokenEncCheck.rows[0]?.def ?? "";
  console.log(
    `  ibkr_connect_connections: ${ibkrConnectTable.rows[0]?.reg ?? "MISSING"}`,
  );
  console.log(
    `  ibkr_connect_cash_accounts: ${ibkrCashTable.rows[0]?.reg ?? "MISSING"}`,
  );
  console.log(
    `  ibkr_connect_connections.token_encrypted: ${Number(ibkrTokenCol.rows[0]?.n ?? 0) > 0 ? "ok" : "MISSING"}`,
  );
  console.log(
    `  ibkr_connect_* FORCE RLS: ${Number(ibkrForceRls.rows[0]?.n ?? 0) === 2 ? "ok" : "MISSING"}`,
  );
  console.log(
    `  ibkr_connect_connections token enc:v1: ${ibkrTokenCheck.includes("enc:v1:") ? "ok" : ibkrTokenCheck || "MISSING"}`,
  );
  const captainFns = Object.fromEntries(
    captainFnSearchPath.rows.map((row) => [row.name, row]),
  );
  const uidPinned = pinnedEmptySearchPath(captainFns.uid?.config ?? null);
  const householdIdsPinned = pinnedEmptySearchPath(
    captainFns.household_ids_for_user?.config ?? null,
  );
  const householdAdminPinned = pinnedEmptySearchPath(
    captainFns.household_admin_ids?.config ?? null,
  );
  console.log(
    `  captain.uid() search_path pinned: ${uidPinned ? "ok" : "MISSING"}`,
  );
  console.log(
    `  captain.household_ids_for_user() search_path pinned: ${householdIdsPinned ? "ok" : "MISSING"}`,
  );
  console.log(
    `  captain.household_admin_ids() search_path pinned: ${householdAdminPinned ? "ok" : "MISSING"}`,
  );

  const schemaOk =
    txTable.rows[0]?.reg != null &&
    rulesTable.rows[0]?.reg != null &&
    Number(lastAppliedCol.rows[0]?.n ?? 0) > 0 &&
    Number(captainFocusCol.rows[0]?.n ?? 0) > 0 &&
    Number(sampleDataCols.rows[0]?.n ?? 0) === 0 &&
    platformOnboardingTable.rows[0]?.reg != null &&
    Number(platformOnboardingStarterCol.rows[0]?.n ?? 0) > 0 &&
    Number(platformOnboardingMatchCol.rows[0]?.n ?? 0) > 0 &&
    Number(accountAttributionCol.rows[0]?.n ?? 0) > 0 &&
    Number(accountIbanCol.rows[0]?.n ?? 0) > 0 &&
    Number(accountNetworkCol.rows[0]?.n ?? 0) > 0 &&
    authFunnelTable.rows[0]?.reg != null &&
    Number(bankAisVendorCol.rows[0]?.n ?? 0) > 0 &&
    providerDefault.includes("finapi") &&
    providerCheck.includes("finapi") &&
    providerCheck.includes("banksapi") &&
    Number(connectorsCol.rows[0]?.n ?? 0) > 0 &&
    signupAttributionsTable.rows[0]?.reg != null &&
    Number(signupAttributionsCodeCol.rows[0]?.n ?? 0) > 0 &&
    ibkrConnectTable.rows[0]?.reg != null &&
    ibkrCashTable.rows[0]?.reg != null &&
    Number(ibkrTokenCol.rows[0]?.n ?? 0) > 0 &&
    Number(ibkrForceRls.rows[0]?.n ?? 0) === 2 &&
    ibkrTokenCheck.includes("enc:v1:") &&
    uidPinned &&
    householdIdsPinned &&
    householdAdminPinned;

  if (missingJournal.length === 0 && orphanHashes.length === 0 && schemaOk) {
    console.log("\nResult: OK — journal in sync, recent schema present.");
    process.exit(0);
  }

  if (orphanHashes.length > 0 && missingJournal.length === 0 && schemaOk) {
    console.log(
      "\nResult: ORPHAN MIGRATION ROWS — applied count > journal; inspect and delete orphans from drizzle.__drizzle_migrations if safe.",
    );
    process.exit(3);
  }

  if (missingJournal.length > 0 && schemaOk) {
    console.log(
      "\nResult: JOURNAL DRIFT — SQL likely applied; run:\n  pnpm exec tsx scripts/backfill-migration-journal.mts",
    );
    process.exit(2);
  }

  console.log("\nResult: PENDING MIGRATIONS — run:\n  pnpm db:migrate");
  process.exit(1);
} finally {
  await client.end();
}

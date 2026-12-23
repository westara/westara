/**
 * Idempotent Familie Sommer showcase household.
 *
 * Dry-run by default. `--execute` writes on localhost or the exact e2e host.
 * Any other host also needs `--confirm-prod-demo`. The marker guard is the
 * safety: wrong name, is_demo false, or an extra member writes nothing.
 * `--purge` deletes only that household.
 *
 *   pnpm db:seed:demo-tenant
 *   pnpm db:seed:demo-tenant -- --execute --login-out /home/box/secrets/westara-showcase.login
 *
 * Household rows use DATABASE_URL. Missing shared price bars use the owner
 * URL (DATABASE_URL_UNPOOLED or DATABASE_SERVICE_URL) on that same host class.
 * Inserts are ON CONFLICT DO NOTHING. Purge does not delete price rows.
 * No migration. Login passwords go to `--login-out` (default `/home/box/secrets/westara-showcase.login`,
 * mode 600). Inserted price rows append to `--price-log`. The process prints
 * paths only, never the password or a full IBAN.
 */
import { randomBytes } from "node:crypto";
import {
  appendFileSync,
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

import { config } from "dotenv";
import pg from "pg";

import {
  hashPassword,
  isPasswordStrongEnough,
} from "../apps/westara/lib/auth/password";
import { resolveOwnerDatabaseUrl } from "../apps/westara/lib/db/direct-database-url-shared";
import { SHOWCASE_WRITTEN_COUNT_TABLES } from "../apps/westara/lib/demo/showcase-count-tables";
import {
  applyShowcaseLiveMarks,
  assertShowcaseCryptoGainsInBand,
  assertShowcaseGainsVary,
  formatShowcaseLiveMark,
  type ShowcaseCloseRow,
  showcaseClosesFromRows,
} from "../apps/westara/lib/demo/showcase-live-marks";
import { insertShowcasePriceBars } from "../apps/westara/lib/demo/showcase-price-fill";
import {
  SHOWCASE_BILLING_PURGE_TABLES,
  SHOWCASE_MEMBER_PURGE_TABLES,
  type ShowcasePriceBar,
  type ShowcasePriceInstrument,
  showcasePriceInstruments,
  showcasePriceKey,
} from "../apps/westara/lib/demo/showcase-price-plan";
import {
  SHOWCASE,
  SHOWCASE_CLOCK,
} from "../apps/westara/lib/demo/showcase-tenant-config";
import {
  assessShowcaseMembers,
  classifyShowcaseHost,
  parseShowcaseArgv,
  type ShowcaseMemberRow,
  showcaseAllPurgeEmails,
  showcasePriceHostAllowed,
  showcaseWriteAllowed,
} from "../apps/westara/lib/demo/showcase-tenant-guard";
import {
  buildShowcasePlan,
  type ShowcasePerson,
  type ShowcasePlan,
} from "../apps/westara/lib/demo/showcase-tenant-plan";
import {
  SHOWCASE_BOOKING_CLEARED,
  SHOWCASE_BOOKING_IMPORT_HASH,
} from "../apps/westara/lib/demo/showcase-tenant-plan-horizon";
import {
  replayShowcaseSnapshots,
  SHOWCASE_MAX_DAILY_JUMP_PCT,
  showcaseDailyTapeProblems,
} from "../apps/westara/lib/demo/showcase-tenant-replay";
import { resolveEnvLocal } from "./repo-paths.mts";

const envLocal = resolveEnvLocal();
if (envLocal) config({ path: envLocal });

const args = parseShowcaseArgv(process.argv.slice(2));
const plan = buildShowcasePlan();
const emails = showcaseAllPurgeEmails();
const CLOCK = `${SHOWCASE_CLOCK}T12:00:00.000Z`;

function money(cents: number): string {
  return (cents / 100).toFixed(2);
}

function qty(value: number): string {
  return value.toFixed(8);
}

function px(value: number): string {
  return value.toFixed(6);
}

function printCounts(counts: Record<string, number>): void {
  for (const [key, value] of Object.entries(counts)) {
    console.log(`${key}: ${value}`);
  }
}

function readExistingLogins(filePath: string): Map<string, string> {
  const out = new Map<string, string>();
  if (!existsSync(filePath)) return out;
  try {
    const lines = readFileSync(filePath, "utf8").split(/\r?\n/);
    let currentEmail: string | null = null;
    for (const raw of lines) {
      const line = raw.trim();
      if (line.startsWith("email=")) {
        currentEmail = line.slice("email=".length).trim().toLowerCase();
      } else if (line.startsWith("password=") && currentEmail) {
        const pw = line.slice("password=".length).trim();
        if (pw) out.set(currentEmail, pw);
        currentEmail = null;
      }
    }
  } catch {
    return out;
  }
  return out;
}

function makePassword(email: string): string {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const candidate = `Wst-${randomBytes(18).toString("base64url")}`;
    if (isPasswordStrongEnough(candidate, { email })) return candidate;
  }
  throw new Error("Showcase could not generate a password.");
}

type SqlValue = string | number | boolean | null;

const JSON_COLUMNS = new Set([
  "illiquid_meta",
  "breakdown",
  "errors",
  "messages",
  "metadata",
]);
const UUID_ARRAY_COLUMNS = new Set(["created_rule_ids"]);

async function insertMany(
  client: pg.Client,
  table: string,
  columns: readonly string[],
  rows: SqlValue[][],
): Promise<void> {
  for (let start = 0; start < rows.length; start += 200) {
    const chunk = rows.slice(start, start + 200);
    if (chunk.length === 0) continue;
    const params: SqlValue[] = [];
    const tuples = chunk.map((row) => {
      const placeholders = columns.map((column, index) => {
        params.push(row[index] ?? null);
        const cast = JSON_COLUMNS.has(column)
          ? "::jsonb"
          : UUID_ARRAY_COLUMNS.has(column)
            ? "::uuid[]"
            : "";
        return `$${params.length}${cast}`;
      });
      return `(${placeholders.join(", ")})`;
    });
    await client.query(
      `INSERT INTO ${table} (${columns.join(", ")}) VALUES ${tuples.join(", ")}`,
      params,
    );
  }
}

async function setUser(client: pg.Client, userId: string): Promise<void> {
  await client.query("SELECT set_config('app.current_user_id', $1, true)", [
    userId,
  ]);
}

const MARKER = `
  user_id IN (
    SELECT showcase_user.id
    FROM users showcase_user
    JOIN household_members showcase_member
      ON showcase_member.user_id = showcase_user.id
    JOIN households showcase_household
      ON showcase_household.id = showcase_member.household_id
    WHERE showcase_household.id = $2
      AND showcase_household.is_demo = true
      AND showcase_household.name = $3
      AND lower(showcase_user.email) = ANY($4::text[])
  )`;

async function deleteMarked(
  client: pg.Client,
  people: readonly ShowcasePerson[],
  householdId: string,
): Promise<void> {
  const tables = SHOWCASE_MEMBER_PURGE_TABLES;
  const existing = await client.query<{ id: string; email: string }>(
    `SELECT id, lower(email) AS email FROM users WHERE lower(email) = ANY($1::text[])`,
    [emails],
  );
  const byId = new Map<string, { id: string; email: string }>();
  for (const person of people)
    byId.set(person.id, { id: person.id, email: person.email });
  for (const row of existing.rows)
    byId.set(row.id, { id: row.id, email: row.email });
  const purgeTargets = [...byId.values()];
  for (const person of purgeTargets) {
    await setUser(client, person.id);
    for (const table of tables) {
      await client.query(
        `DELETE FROM ${table} WHERE user_id = $1 AND ${MARKER}`,
        [person.id, householdId, SHOWCASE.householdName, emails],
      );
    }
    await client.query(
      `UPDATE accounts SET linked_loan_account_id = NULL
       WHERE user_id = $1 AND ${MARKER}`,
      [person.id, householdId, SHOWCASE.householdName, emails],
    );
    await client.query(
      `DELETE FROM accounts WHERE user_id = $1 AND ${MARKER}`,
      [person.id, householdId, SHOWCASE.householdName, emails],
    );
    await client.query(
      `DELETE FROM household_members WHERE user_id = $1 AND ${MARKER}`,
      [person.id, householdId, SHOWCASE.householdName, emails],
    );
  }
  const jan = people.find((person) => person.key === "jan");
  if (!jan) throw new Error("Showcase owner is missing.");
  await setUser(client, jan.id);
  for (const table of SHOWCASE_BILLING_PURGE_TABLES) {
    await client.query(
      `DELETE FROM ${table}
       WHERE household_id = $1
         AND household_id IN (
           SELECT id FROM households
           WHERE id = $1 AND is_demo = true AND name = $2 AND owner_id = $3
         )`,
      [householdId, SHOWCASE.householdName, jan.id],
    );
  }
  await client.query(
    `DELETE FROM households
     WHERE id = $1 AND is_demo = true AND name = $2 AND owner_id = $3`,
    [householdId, SHOWCASE.householdName, jan.id],
  );
  for (const person of purgeTargets) {
    await setUser(client, person.id);
    await client.query(
      `DELETE FROM user_settings
       WHERE user_id = $1
         AND user_id IN (SELECT id FROM users WHERE lower(email) = $2)`,
      [person.id, person.email],
    );
    await client.query(
      `DELETE FROM profiles
       WHERE id = $1
         AND id IN (SELECT id FROM users WHERE lower(email) = $2)
         AND NOT EXISTS (
           SELECT 1 FROM household_members hm
           JOIN households h ON h.id = hm.household_id
           WHERE hm.user_id = profiles.id
             AND (h.is_demo = false OR h.name <> $3)
         )`,
      [person.id, person.email, SHOWCASE.householdName],
    );
    await client.query(
      `DELETE FROM users WHERE id = $1 AND lower(email) = $2`,
      [person.id, person.email],
    );
  }
}

function accountId(plan: ShowcasePlan, key: string): string {
  const row = plan.accounts.find((account) => account.key === key);
  if (!row) throw new Error(`Showcase account ${key} is missing.`);
  return row.id;
}

async function insertPlan(
  client: pg.Client,
  plan: ShowcasePlan,
  passwordHashes: Map<string, string>,
): Promise<void> {
  await insertMany(
    client,
    "users",
    [
      "id",
      "name",
      "email",
      "email_verified",
      "email_verified_by_link",
      "password_hash",
    ],
    plan.people.map((person) => [
      person.id,
      person.name,
      person.email,
      person.login ? CLOCK : null,
      null,
      passwordHashes.get(person.email) ?? null,
    ]),
  );
  for (const person of plan.people) {
    await setUser(client, person.id);
    await insertMany(
      client,
      "profiles",
      [
        "id",
        "display_name",
        "base_currency",
        "timezone",
        "onboarding_completed_at",
        "created_at",
        "updated_at",
      ],
      [[person.id, person.name, "EUR", "Europe/Berlin", CLOCK, CLOCK, CLOCK]],
    );
    await insertMany(
      client,
      "user_settings",
      [
        "user_id",
        "locale",
        "bridge_quiet_mode",
        "illiquid_enabled",
        "contracts_enabled",
        "setup_dismissed_at",
        "setup_completion_seen_at",
        "setup_core_completed_at",
        "setup_card_seen_at",
        "updated_at",
      ],
      [
        [
          person.id,
          SHOWCASE.locale,
          true,
          true,
          true,
          CLOCK,
          CLOCK,
          CLOCK,
          CLOCK,
          CLOCK,
        ],
      ],
    );
  }
  const jan = plan.people.find((person) => person.key === "jan");
  if (!jan) throw new Error("Showcase owner is missing.");
  await setUser(client, jan.id);
  await insertMany(
    client,
    "households",
    [
      "id",
      "name",
      "owner_id",
      "ai_auto_disabled",
      "ai_auto_disabled_at",
      "ai_auto_disabled_by",
      "ai_auto_disabled_reason",
      "is_demo",
      "demo_reset_at",
      "created_at",
    ],
    [
      [
        plan.householdId,
        SHOWCASE.householdName,
        jan.id,
        true,
        CLOCK,
        jan.id,
        "demo",
        true,
        CLOCK,
        CLOCK,
      ],
    ],
  );
  await insertMany(
    client,
    "household_billing",
    [
      "household_id",
      "plan_id",
      "billing_mode",
      "stripe_customer_id",
      "stripe_subscription_id",
      "comped_until",
      "comped_note",
      "updated_at",
    ],
    [
      [
        plan.householdId,
        SHOWCASE.planId,
        "comped",
        null,
        null,
        SHOWCASE.compedUntil,
        `${SHOWCASE.showcaseLabel}. ${SHOWCASE.persona}.`,
        CLOCK,
      ],
    ],
  );
  // Migration 0127: member INSERT is household_admin_ids() only (owned
  // households). Viewers cannot insert their own row. Jan owns the household.
  await setUser(client, jan.id);
  await insertMany(
    client,
    "household_members",
    ["household_id", "user_id", "role", "joined_at"],
    plan.people.map((person) => [
      plan.householdId,
      person.id,
      person.role,
      CLOCK,
    ]),
  );
  for (const person of plan.people) {
    await setUser(client, person.id);
    const accounts = plan.accounts.filter((row) => row.owner === person.key);
    await insertMany(
      client,
      "accounts",
      [
        "id",
        "user_id",
        "household_id",
        "name",
        "slug",
        "account_type",
        "owner_label",
        "attribution",
        "base_currency",
        "connection_status",
        "iban",
        "iban_last4",
        "institution_name",
        "network",
        "sort_order",
        "is_active",
        "savings_account",
        "is_portemonnaie",
        "your_value",
        "value_as_of",
        "include_in_total",
        "illiquid_meta",
        "remaining_principal",
        "remaining_principal_as_of",
        "created_at",
        "updated_at",
      ],
      accounts.map((row) => [
        row.id,
        person.id,
        plan.householdId,
        row.name,
        row.slug,
        row.accountType,
        row.ownerLabel,
        row.attribution,
        "EUR",
        "manual",
        null,
        row.ibanLast4,
        row.institutionName,
        row.network,
        row.sortOrder,
        true,
        row.savingsAccount,
        row.isPortemonnaie,
        row.yourValueCents == null ? null : money(row.yourValueCents),
        row.yourValueCents == null ? null : "2026-10-31",
        row.includeInTotal,
        row.illiquidMeta ? JSON.stringify(row.illiquidMeta) : null,
        row.remainingPrincipalCents == null
          ? null
          : money(row.remainingPrincipalCents),
        row.remainingPrincipalCents == null ? null : "2026-10-31",
        CLOCK,
        CLOCK,
      ]),
    );
  }
  const home = plan.accounts.find((row) => row.key === "home");
  if (home?.linkedLoanKey) {
    await setUser(client, jan.id);
    await client.query(
      `UPDATE accounts SET linked_loan_account_id = $1, updated_at = $2
       WHERE id = $3 AND user_id = $4`,
      [accountId(plan, home.linkedLoanKey), CLOCK, home.id, jan.id],
    );
  }

  const personByKey = new Map(
    plan.people.map((person) => [person.key, person]),
  );
  for (const person of plan.people) {
    await setUser(client, person.id);
    const instruments = new Map<string, (typeof plan.holdings)[number]>();
    for (const holding of plan.holdings) {
      if (holding.owner !== person.key) continue;
      instruments.set(holding.instrumentId, holding);
    }
    await insertMany(
      client,
      "user_instruments",
      [
        "id",
        "user_id",
        "symbol",
        "name",
        "asset_class",
        "pricing_ticker",
        "isin",
        "coingecko_id",
        "quote_mode",
        "quote_verified_at",
        "created_at",
        "updated_at",
      ],
      [...instruments.values()].map((row) => [
        row.instrumentId,
        person.id,
        row.symbol,
        row.name,
        row.assetClass,
        row.pricingTicker ?? row.symbol,
        row.isin,
        row.coingeckoId,
        row.quoteMode,
        plan.priceMarkedAt,
        CLOCK,
        CLOCK,
      ]),
    );
    await insertMany(
      client,
      "holdings",
      [
        "id",
        "user_id",
        "account_id",
        "symbol",
        "name",
        "asset_class",
        "currency",
        "quantity",
        "avg_cost",
        "cost_basis",
        "last_price",
        "last_price_native",
        "market_value",
        "price_updated_at",
        "statement_as_of",
        "created_at",
        "updated_at",
      ],
      plan.holdings
        .filter((row) => row.owner === person.key)
        .map((row) => [
          row.id,
          person.id,
          accountId(plan, row.accountKey),
          row.symbol,
          row.name,
          row.assetClass,
          "EUR",
          qty(row.quantity),
          row.quantity === 0 ? null : px(row.costCents / 100 / row.quantity),
          money(row.costCents),
          px(row.price),
          px(row.price),
          money(row.valueCents),
          plan.priceMarkedAt,
          row.quoteMode === "statement" ? "2026-10-31" : null,
          CLOCK,
          CLOCK,
        ]),
    );
    await insertMany(
      client,
      "transactions",
      [
        "id",
        "user_id",
        "account_id",
        "symbol",
        "name",
        "transaction_type",
        "quantity",
        "price",
        "amount",
        "amount_eur",
        "fee",
        "currency",
        "fx_rate",
        "transaction_date",
        "created_at",
        "updated_at",
      ],
      plan.logbook
        .filter((row) => row.owner === person.key)
        .map((row) => [
          row.id,
          person.id,
          accountId(plan, row.accountKey),
          row.symbol,
          row.name,
          row.transactionType,
          qty(row.quantity),
          row.price == null ? null : px(row.price),
          money(row.amountCents),
          money(row.amountCents),
          "0.00",
          "EUR",
          "1",
          row.date,
          CLOCK,
          CLOCK,
        ]),
    );
    await insertMany(
      client,
      "household_contracts",
      [
        "id",
        "user_id",
        "display_name",
        "category",
        "last_amount",
        "currency",
        "cadence",
        "source",
        "status",
        "kind",
        "start_date",
        "payment_account_id",
        "linked_loan_account_id",
        "monthly_equivalent",
        "created_at",
        "updated_at",
      ],
      plan.contracts
        .filter((row) => row.owner === person.key)
        .map((row) => {
          const monthly =
            row.cadence === "yearly"
              ? Math.round(row.cents / 12)
              : row.cadence === "quarterly"
                ? Math.round(row.cents / 3)
                : row.cents;
          return [
            row.id,
            person.id,
            row.name,
            row.category,
            money(row.cents),
            "EUR",
            row.cadence,
            "user",
            row.status,
            row.kind,
            "2025-11-01",
            accountId(plan, row.accountKey),
            row.linkedLoanKey ? accountId(plan, row.linkedLoanKey) : null,
            money(monthly),
            CLOCK,
            CLOCK,
          ];
        }),
    );
    const contractId = new Map(plan.contracts.map((row) => [row.key, row.id]));
    await insertMany(
      client,
      "budget_transactions",
      [
        "id",
        "user_id",
        "account_id",
        "contract_id",
        "date",
        "payee",
        "amount",
        "flow",
        "category",
        "cleared",
        "transfer_pair_id",
        "import_hash",
        "created_at",
        "updated_at",
      ],
      plan.bookings
        .filter((row) => row.owner === person.key)
        .map((row) => [
          row.id,
          person.id,
          accountId(plan, row.accountKey),
          row.contractKey ? (contractId.get(row.contractKey) ?? null) : null,
          row.date,
          row.payee,
          money(row.cents),
          row.flow,
          row.category,
          SHOWCASE_BOOKING_CLEARED,
          row.transferPairId,
          SHOWCASE_BOOKING_IMPORT_HASH,
          CLOCK,
          CLOCK,
        ]),
    );
    await insertMany(
      client,
      "budget_entries",
      [
        "id",
        "user_id",
        "year",
        "month",
        "category",
        "entry_kind",
        "flow",
        "recurrence",
        "planned",
        "actual",
        "notes",
        "created_at",
        "updated_at",
      ],
      plan.entries
        .filter((row) => row.owner === person.key)
        .map((row) => [
          row.id,
          person.id,
          row.year,
          row.month,
          row.category,
          row.entryKind,
          row.flow,
          row.recurrence,
          money(row.plannedCents),
          money(row.actualCents),
          row.notes,
          CLOCK,
          CLOCK,
        ]),
    );
    await insertMany(
      client,
      "budget_rules",
      [
        "id",
        "user_id",
        "payee_contains",
        "amount_min",
        "amount_max",
        "category",
        "flow",
        "source",
        "normalized_pattern",
        "created_at",
      ],
      plan.rules
        .filter((row) => row.owner === person.key)
        .map((row) => [
          row.id,
          person.id,
          row.payeeContains,
          row.amountMinCents == null ? null : money(row.amountMinCents),
          row.amountMaxCents == null ? null : money(row.amountMaxCents),
          row.category,
          row.flow,
          "user",
          row.normalizedPattern,
          CLOCK,
        ]),
    );
    await insertMany(
      client,
      "account_statements",
      [
        "id",
        "user_id",
        "account_id",
        "period_start",
        "period_end",
        "opening_balance",
        "closing_balance",
        "currency",
        "source",
        "integrity_status",
        "integrity_delta",
        "signed_tx_sum",
        "tx_count",
        "iban",
        "created_at",
      ],
      plan.statements
        .filter((row) => row.owner === person.key)
        .map((row) => [
          row.id,
          person.id,
          accountId(plan, row.accountKey),
          "2025-11-01",
          "2026-10-31",
          money(row.openingCents),
          money(row.closingCents),
          "EUR",
          "manual",
          "balanced",
          "0.00",
          money(row.signedCents),
          row.txCount,
          null,
          CLOCK,
        ]),
    );
    await insertMany(
      client,
      "aum_snapshots",
      [
        "id",
        "user_id",
        "snapshot_date",
        "total_aum",
        "btc_weight",
        "breakdown",
        "created_at",
      ],
      plan.snapshots
        .filter((row) => row.owner === person.key)
        .map((row) => [
          row.id,
          person.id,
          row.date,
          money(row.totalCents),
          row.btcWeight.toFixed(4),
          JSON.stringify(row.breakdown),
          CLOCK,
        ]),
    );
    await insertMany(
      client,
      "year_end_aum",
      [
        "id",
        "user_id",
        "year",
        "as_of_date",
        "total_aum",
        "stocks_eur",
        "btc_eur",
        "cash_eur",
        "tax_refund_eur",
        "btc_weight_pct",
        "notes",
        "confirmed_at",
        "updated_at",
      ],
      plan.yearEndAum
        .filter((row) => row.owner === person.key)
        .map((row) => [
          row.id,
          person.id,
          row.year,
          row.asOfDate,
          money(row.totalAumCents),
          money(row.stocksCents),
          money(row.btcCents),
          money(row.cashCents),
          money(row.taxRefundCents),
          row.btcWeightPct.toFixed(4),
          row.notes,
          CLOCK,
          CLOCK,
        ]),
    );
    await insertMany(
      client,
      "savings_goals",
      [
        "id",
        "user_id",
        "household_id",
        "name",
        "target_amount",
        "currency",
        "created_at",
        "updated_at",
      ],
      plan.goals
        .filter((row) => row.owner === person.key)
        .map((row) => [
          row.id,
          person.id,
          plan.householdId,
          row.name,
          money(row.targetCents),
          "EUR",
          CLOCK,
          CLOCK,
        ]),
    );
    await insertMany(
      client,
      "savings_goal_accounts",
      ["goal_id", "account_id", "user_id", "household_id"],
      plan.goals
        .filter((row) => row.owner === person.key)
        .map((row) => [
          row.id,
          accountId(plan, row.accountKey),
          person.id,
          plan.householdId,
        ]),
    );
    await insertMany(
      client,
      "watchlist",
      ["id", "user_id", "symbol", "asset_class", "notes", "created_at"],
      plan.watchlist
        .filter((row) => row.owner === person.key)
        .map((row) => [
          row.id,
          person.id,
          row.symbol,
          row.assetClass,
          row.notes,
          CLOCK,
        ]),
    );
    await insertMany(
      client,
      "alerts",
      [
        "id",
        "user_id",
        "symbol",
        "alert_type",
        "threshold",
        "is_active",
        "last_triggered_at",
        "created_at",
      ],
      plan.alerts
        .filter((row) => row.owner === person.key)
        .map((row) => [
          row.id,
          person.id,
          row.symbol,
          row.alertType,
          row.threshold,
          true,
          null,
          CLOCK,
        ]),
    );
    await insertMany(
      client,
      "import_jobs",
      [
        "id",
        "user_id",
        "filename",
        "status",
        "rows_total",
        "rows_imported",
        "errors",
        "started_at",
        "completed_at",
        "created_at",
      ],
      plan.importJobs
        .filter((row) => row.owner === person.key)
        .map((row) => [
          row.id,
          person.id,
          row.filename,
          row.status,
          row.rowsTotal,
          row.rowsImported,
          "[]",
          row.startedAt,
          row.completedAt,
          row.completedAt,
        ]),
    );
    await insertMany(
      client,
      "ai_conversations",
      ["id", "user_id", "title", "messages", "created_at", "updated_at"],
      plan.aiConversations
        .filter((row) => row.owner === person.key)
        .map((row) => [
          row.id,
          person.id,
          row.title,
          JSON.stringify(row.messages),
          row.createdAt,
          row.updatedAt,
        ]),
    );
  }
  if (plan.aiCredits.length > 0) {
    await setUser(client, jan.id);
    await insertMany(
      client,
      "audit_log",
      ["user_id", "action", "entity_type", "metadata", "created_at"],
      plan.aiCredits.map((row) => [
        jan.id,
        "ai_chat",
        "ai_conversation",
        JSON.stringify({
          billedCredits: row.billedCredits,
          task: "chat",
          householdId: row.householdId,
        }),
        row.createdAt,
      ]),
    );
  }
  for (const link of plan.cashLinks) {
    const bankOwner = personByKey.get(link.owner);
    if (!bankOwner) throw new Error("Showcase cash link owner is missing.");
    // RLS: each link row belongs to the bank account owner.
    await setUser(client, bankOwner.id);
    await insertMany(
      client,
      "cash_wallet_links",
      [
        "id",
        "user_id",
        "bank_account_id",
        "wallet_account_id",
        "apply_from",
        "wallet_created",
        "created_rule_ids",
      ],
      [
        [
          link.id,
          bankOwner.id,
          accountId(plan, link.bankKey),
          accountId(plan, link.walletKey),
          link.applyFrom,
          true,
          "{}",
        ],
      ],
    );
  }
}

async function loadMembers(client: pg.Client): Promise<ShowcaseMemberRow[]> {
  const users = await client.query<{ id: string; email: string }>(
    `SELECT id, lower(email) AS email FROM users WHERE lower(email) = ANY($1::text[])`,
    [emails],
  );
  if (users.rows.length === 0) return [];
  const seen = new Map<string, ShowcaseMemberRow>();
  for (const user of users.rows) {
    await setUser(client, user.id);
    const members = await client.query<{
      email: string;
      household_id: string;
      household_name: string;
      is_demo: boolean;
      role: string;
    }>(
      `SELECT lower(u.email) AS email, h.id AS household_id, h.name AS household_name,
              h.is_demo, hm.role
       FROM household_members hm
       JOIN households h ON h.id = hm.household_id
       JOIN users u ON u.id = hm.user_id
       WHERE hm.household_id IN (
         SELECT id FROM households WHERE owner_id = $1
         UNION
         SELECT household_id FROM household_members WHERE user_id = $1
       )`,
      [user.id],
    );
    if (members.rows.length === 0) {
      seen.set(user.email, {
        email: user.email,
        householdId: "",
        householdName: "",
        isDemo: false,
        role: "",
      });
      continue;
    }
    for (const row of members.rows) {
      seen.set(`${row.email}:${row.household_id}`, {
        email: row.email,
        householdId: row.household_id,
        householdName: row.household_name,
        isDemo: row.is_demo,
        role: row.role,
      });
    }
  }
  return [...seen.values()];
}

async function assertWrittenCounts(
  client: pg.Client,
  plan: ShowcasePlan,
): Promise<void> {
  for (const [table, key] of SHOWCASE_WRITTEN_COUNT_TABLES) {
    let total = 0;
    for (const person of plan.people) {
      await setUser(client, person.id);
      const result = await client.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM ${table} WHERE user_id = $1`,
        [person.id],
      );
      total += result.rows[0]?.n ?? 0;
    }
    const expected = plan.counts[key] ?? 0;
    if (total !== expected) {
      throw new Error(`Showcase ${table} count ${total} != ${expected}`);
    }
  }
}

function expandHome(input: string): string {
  if (input === "~") return homedir();
  if (input.startsWith("~/")) return path.join(homedir(), input.slice(2));
  return input;
}

function priceLogPath(): string {
  const target = expandHome(args.priceLog);
  mkdirSync(path.dirname(target), { recursive: true });
  return target;
}

function appendPriceRows(bars: readonly ShowcasePriceBar[]): void {
  if (bars.length === 0) return;
  const lines = bars.map((bar) => `${bar.symbol}\t${bar.date}\t${bar.source}`);
  appendFileSync(priceLogPath(), `${lines.join("\n")}\n`, { mode: 0o600 });
}

/** Berlin calendar date for the real today. */
function seedTodayYmd(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Berlin",
  }).format(new Date());
}

/**
 * Replace the plan tape with a daily replay on stored closes up to today,
 * so the last point meets the live point (no cliff). Idempotent: the rows
 * are deleted and written again under the same ids.
 */
async function writeReplaySnapshots(
  client: pg.Client,
  instruments: readonly ShowcasePriceInstrument[],
): Promise<void> {
  const today = seedTodayYmd();
  const rows = await client.query<ShowcaseCloseRow>(
    `SELECT symbol, asset_class::text AS asset_class, price_date::text AS price_date,
            close::text AS close
     FROM price_history
     WHERE symbol = ANY($1::text[]) AND price_date <= $2::date`,
    [instruments.map((row) => row.storageSymbol), today],
  );
  const snapshots = replayShowcaseSnapshots({
    accounts: plan.accounts,
    holdings: plan.holdings,
    logbook: plan.logbook,
    bookings: plan.bookings,
    closes: showcaseClosesFromRows(instruments, rows.rows),
    end: today,
    refreshedAt: `${today}T12:00:00.000Z`,
  });
  const problems = showcaseDailyTapeProblems(
    snapshots,
    SHOWCASE_MAX_DAILY_JUMP_PCT,
  );
  if (problems.length > 0) throw new Error(problems.join("; "));
  for (const person of plan.people) {
    await setUser(client, person.id);
    await client.query("DELETE FROM aum_snapshots WHERE user_id = $1::uuid", [
      person.id,
    ]);
    await insertMany(
      client,
      "aum_snapshots",
      [
        "id",
        "user_id",
        "snapshot_date",
        "total_aum",
        "btc_weight",
        "breakdown",
        "created_at",
      ],
      snapshots
        .filter((row) => row.owner === person.key)
        .map((row) => [
          row.id,
          person.id,
          row.date,
          money(row.totalCents),
          row.btcWeight.toFixed(4),
          JSON.stringify(row.breakdown),
          CLOCK,
        ]),
    );
  }
  console.log(`aum_snapshots_replayed=${snapshots.length} end=${today}`);
}

async function persistLiveMarks(url: string): Promise<void> {
  const instruments = showcasePriceInstruments(plan.holdings);
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      "SELECT set_config('statement_timeout', '120000', true)",
    );
    const closeRows = await client.query<ShowcaseCloseRow>(
      `SELECT symbol, asset_class::text AS asset_class, price_date::text AS price_date,
              close::text AS close
       FROM price_history
       WHERE symbol = ANY($1::text[]) AND price_date <= $2::date`,
      [instruments.map((row) => row.storageSymbol), SHOWCASE_CLOCK],
    );
    const marks = applyShowcaseLiveMarks(
      plan.holdings,
      plan.logbook,
      showcaseClosesFromRows(instruments, closeRows.rows),
      SHOWCASE_CLOCK,
    );
    assertShowcaseGainsVary(marks);
    assertShowcaseCryptoGainsInBand(marks);
    for (const mark of marks) {
      for (const line of formatShowcaseLiveMark(mark)) console.log(line);
    }
    for (const person of plan.people) {
      await setUser(client, person.id);
      for (const holding of plan.holdings) {
        if (holding.owner !== person.key) continue;
        const gain =
          holding.costCents > 0
            ? ((holding.valueCents - holding.costCents) / holding.costCents) *
              100
            : null;
        const pct =
          gain == null
            ? null
            : Math.max(-9999.9999, Math.min(9999.9999, gain)).toFixed(4);
        const updated = await client.query(
          `UPDATE holdings SET
             quantity = $3::numeric,
             avg_cost = $4::numeric,
             cost_basis = $5::numeric,
             cost_basis_base = $5::numeric,
             last_price = $6::numeric,
             last_price_native = $6::numeric,
             market_value = $7::numeric,
             unrealized_pnl = $8::numeric,
             unrealized_pct = $9::numeric,
             price_updated_at = $10::timestamptz,
             updated_at = $10::timestamptz
           WHERE id = $1::uuid AND user_id = $2::uuid`,
          [
            holding.id,
            person.id,
            qty(holding.quantity),
            holding.quantity === 0
              ? null
              : px(holding.costCents / 100 / holding.quantity),
            money(holding.costCents),
            px(holding.price),
            money(holding.valueCents),
            money(holding.valueCents - holding.costCents),
            pct,
            plan.priceMarkedAt,
          ],
        );
        if (updated.rowCount !== 1) {
          throw new Error(`Showcase mark missed holding ${holding.key}`);
        }
      }
      for (const row of plan.logbook) {
        if (row.owner !== person.key || row.symbol === "EUR") continue;
        const updated = await client.query(
          `UPDATE transactions SET
             quantity = $3::numeric,
             price = $4::numeric,
             amount = $5::numeric,
             amount_eur = $5::numeric,
             transaction_date = $6::date,
             updated_at = $7::timestamptz
           WHERE id = $1::uuid AND user_id = $2::uuid`,
          [
            row.id,
            person.id,
            qty(row.quantity),
            row.price == null ? null : px(row.price),
            money(row.amountCents),
            row.date,
            CLOCK,
          ],
        );
        if (updated.rowCount !== 1) {
          throw new Error(`Showcase mark missed lot ${row.id}`);
        }
      }
    }
    await writeReplaySnapshots(client, instruments);
    await client.query("COMMIT");
    console.log(`live_marks=${marks.length}`);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    await client.end();
  }
}

function finishPriceLog(inserted: number): void {
  appendFileSync(priceLogPath(), `inserted=${inserted}\n\n`, { mode: 0o600 });
  console.log(`price_rows_inserted=${inserted}`);
  console.log(`price log: ${priceLogPath()}`);
}

async function countShowcasePriceRows(
  client: pg.Client,
  instruments: readonly ShowcasePriceInstrument[],
): Promise<{ count: number; keys: Set<string> }> {
  const keys = new Set<string>();
  if (instruments.length === 0) return { count: 0, keys };
  const symbols = [...new Set(instruments.map((row) => row.storageSymbol))];
  const wanted = new Set(
    instruments.map((row) => `${row.storageSymbol}|${row.assetClass}`),
  );
  const result = await client.query<{
    symbol: string;
    asset_class: string;
    price_date: string;
  }>(
    `SELECT symbol, asset_class::text AS asset_class, price_date::text AS price_date
     FROM price_history
     WHERE symbol = ANY($1::text[])`,
    [symbols],
  );
  for (const row of result.rows) {
    if (!wanted.has(`${row.symbol}|${row.asset_class}`)) continue;
    const date = row.price_date.slice(0, 10);
    keys.add(
      showcasePriceKey({
        symbol: row.symbol,
        assetClass: row.asset_class,
        date,
      }),
    );
  }
  return { count: keys.size, keys };
}

function assertPriceWriteHost(appUrl: string): void {
  const ownerUrl = resolveOwnerDatabaseUrl(process.env);
  if (!ownerUrl) {
    throw new Error(
      "Showcase price history needs DATABASE_URL_UNPOOLED or DATABASE_SERVICE_URL.",
    );
  }
  const app = classifyShowcaseHost(appUrl);
  const owner = classifyShowcaseHost(ownerUrl);
  if (
    !showcasePriceHostAllowed({
      appHostClass: app.hostClass,
      appHost: app.host,
      ownerHostClass: owner.hostClass,
      ownerHost: owner.host,
      confirmProdDemo: args.confirmProdDemo,
    })
  ) {
    throw new Error("Showcase price history refused the owner database host.");
  }
}

async function main(): Promise<void> {
  console.log(
    `Showcase ${SHOWCASE.householdName} · ${SHOWCASE.persona} · ${plan.people.length} profiles`,
  );
  printCounts(plan.counts);
  const url = process.env.DATABASE_URL?.trim() ?? "";
  if (!args.execute) {
    console.log("Dry-run only. Re-run with --execute to write.");
    return;
  }
  if (!url) {
    console.error("DATABASE_URL is required for --execute.");
    process.exit(1);
  }
  const host = classifyShowcaseHost(url);
  if (
    !showcaseWriteAllowed({
      hostClass: host.hostClass,
      execute: args.execute,
      confirmProdDemo: args.confirmProdDemo,
    })
  ) {
    console.error(
      "Showcase refused the write. Production needs --execute --confirm-prod-demo.",
    );
    process.exit(1);
  }
  console.log(`Database host accepted (${host.hostClass}).`);
  const passwords = new Map<string, string>();
  const hashes = new Map<string, string>();
  if (!args.purge) {
    const existingLogins = readExistingLogins(args.loginOut);
    for (const person of plan.people) {
      if (!person.login) continue;
      const existing = existingLogins.get(person.email.toLowerCase());
      const password =
        existing && isPasswordStrongEnough(existing, { email: person.email })
          ? existing
          : makePassword(person.email);
      passwords.set(person.email, password);
      hashes.set(person.email, await hashPassword(password));
    }
  }
  const instruments = showcasePriceInstruments(plan.holdings);
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  let committed = false;
  let existingPriceKeys = new Set<string>();
  try {
    await client.query("BEGIN");
    await client.query(
      "SELECT set_config('statement_timeout', '120000', true)",
    );
    const members = await loadMembers(client);
    const assessed = assessShowcaseMembers(members);
    if (!assessed.ok) {
      throw new Error(assessed.message);
    }
    const beforePrices = await countShowcasePriceRows(client, instruments);
    if (assessed.replace && assessed.householdId) {
      await deleteMarked(client, plan.people, assessed.householdId);
    }
    const afterPrices = await countShowcasePriceRows(client, instruments);
    console.log(`price_rows_before_delete=${beforePrices.count}`);
    console.log(`price_rows_after_delete=${afterPrices.count}`);
    if (beforePrices.count !== afterPrices.count) {
      throw new Error("Showcase delete changed shared price rows.");
    }
    if (args.purge) {
      await client.query("COMMIT");
      committed = true;
      console.log(
        assessed.replace
          ? "Purged the showcase household."
          : "Purge found no showcase household.",
      );
      console.log("Purge left shared price rows unchanged.");
      return;
    }
    await insertPlan(client, plan, hashes);
    await assertWrittenCounts(client, plan);
    existingPriceKeys = afterPrices.keys;
    await client.query("COMMIT");
    committed = true;
  } catch (error) {
    await client.query("ROLLBACK");
    const message =
      error instanceof Error ? error.message : "Showcase write failed.";
    console.error(message);
    process.exit(1);
  } finally {
    await client.end();
  }
  if (!committed) return;
  const lines = [...passwords.entries()].flatMap(([email, password]) => [
    `email=${email}`,
    `password=${password}`,
  ]);
  writeFileSync(args.loginOut, `${lines.join("\n")}\n`, { mode: 0o600 });
  chmodSync(args.loginOut, 0o600);
  console.log(`Login file: ${args.loginOut}`);
  assertPriceWriteHost(url);
  let insertedCount = 0;
  await insertShowcasePriceBars(instruments, existingPriceKeys, (note) => {
    insertedCount += note.inserted;
    appendPriceRows(note.bars);
    console.log(
      `price_symbol=${note.symbol} source=${note.source} fetched=${note.fetched} inserted=${note.inserted}`,
    );
  });
  finishPriceLog(insertedCount);
  await persistLiveMarks(url);
}

main().catch((error: unknown) => {
  const message =
    error instanceof Error ? error.message : "Showcase seed failed.";
  console.error(message);
  process.exit(1);
});

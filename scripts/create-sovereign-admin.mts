/**
 * Self-hosted first-admin CLI (Docker & StartOS).
 *
 *   node scripts/create-sovereign-admin.mjs \
 *     --email <email> (--password <pw> | --generate) \
 *     [--name <displayName>] [--currency <EUR|USD|CHF|GBP>] \
 *     [--timezone <IANA-tz>] [--json]
 *
 * Creates a complete admin user + household without going through /setup, using
 * the same bootstrapNewCaptainAccount() and completeOnboarding() helpers as
 * POST /api/setup/sovereign. Unlike /setup it also works when other accounts
 * already exist; it only refuses an email that is already taken.
 *
 * Uses DATABASE_URL_UNPOOLED (owner role); DATABASE_URL falls back to it when
 * unset, because the onboarding helpers read the runtime URL too.
 * A generated password is printed once to stdout. A typed password is never
 * echoed or logged.
 */

import pg from "pg";

import {
  type CreateSovereignAdminCommand,
  formatCreateSovereignAdminError,
  formatCreateSovereignAdminSuccess,
  parseCreateSovereignAdminArgs,
} from "./create-sovereign-admin-shared";

type CreateCommand = Extract<CreateSovereignAdminCommand, { kind: "create" }>;

class CliError extends Error {}

function prepareEnvironment(): string {
  const owner = process.env.DATABASE_URL_UNPOOLED?.trim();
  if (!owner) {
    throw new CliError(
      "DATABASE_URL_UNPOOLED is not set. Run this command with the database owner connection.",
    );
  }
  if (!process.env.DATABASE_URL?.trim()) {
    process.env.DATABASE_URL = owner;
  }
  const mode = process.env.DEPLOYMENT_MODE?.trim().toLowerCase();
  if (mode && mode !== "sovereign") {
    throw new CliError(
      "create-sovereign-admin only runs on a self-hosted (sovereign) install.",
    );
  }
  if (!mode) process.env.DEPLOYMENT_MODE = "sovereign";
  return owner;
}

async function emailTaken(client: pg.Client, email: string): Promise<boolean> {
  const res = await client.query(
    "SELECT 1 FROM users WHERE lower(email) = $1 LIMIT 1",
    [email],
  );
  return (res.rowCount ?? 0) > 0;
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: string }).code === "23505"
  );
}

async function createAdmin(ownerUrl: string, command: CreateCommand) {
  const client = new pg.Client({ connectionString: ownerUrl });
  await client.connect();
  try {
    if (await emailTaken(client, command.email)) {
      throw new CliError(
        `An account with email ${command.email} already exists.`,
      );
    }

    // Load app helpers after the environment is prepared (they read env lazily).
    const { hashPassword } = await import("../apps/westara/lib/auth/password");
    const { bootstrapNewCaptainAccount } = await import(
      "../apps/westara/lib/auth/bootstrap-new-captain-account"
    );
    const { completeOnboarding } = await import(
      "../apps/westara/lib/onboarding/onboarding-service"
    );

    const passwordHash = await hashPassword(command.password);

    let userId: string;
    try {
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO users (email, name, email_verified, password_hash)
         VALUES ($1, $2, NOW(), $3)
         RETURNING id`,
        [command.email, command.displayName, passwordHash],
      );
      const id = inserted.rows[0]?.id;
      if (!id) throw new CliError("Could not create the account.");
      userId = id;
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new CliError(
          `An account with email ${command.email} already exists.`,
        );
      }
      throw error;
    }

    try {
      await bootstrapNewCaptainAccount(userId, {
        email: command.email,
        displayName: command.displayName,
      });
      await completeOnboarding(userId, {
        profile: {
          displayName: command.displayName,
          baseCurrency: command.baseCurrency,
          timezone: command.timezone,
        },
        portfolioChoice: "fresh",
      });
    } catch (error) {
      throw new CliError(
        `Account ${command.email} was created, but finishing its household setup failed: ${
          error instanceof Error ? error.message : String(error)
        }. Check it with --list on reset-captain-password before retrying.`,
      );
    }
  } finally {
    await client.end().catch(() => undefined);
  }
}

async function run(): Promise<number> {
  const command = parseCreateSovereignAdminArgs(process.argv.slice(2));
  if (command.kind === "error") {
    const out = formatCreateSovereignAdminError(command.message, command.json);
    if (command.json) console.log(out);
    else console.error(out);
    return 1;
  }

  const json = command.json;
  // App helpers log JSON lines (console.info) to stdout. Keep stdout for the
  // result only, so --json callers (StartOS actions) can parse it.
  const writeStdout = process.stdout.write.bind(process.stdout);
  process.stdout.write = process.stderr.write.bind(
    process.stderr,
  ) as typeof process.stdout.write;
  const restoreStdout = () => {
    process.stdout.write = writeStdout;
  };
  try {
    const ownerUrl = prepareEnvironment();
    await createAdmin(ownerUrl, command);
  } catch (error) {
    const message =
      error instanceof CliError
        ? error.message
        : `Failed: ${error instanceof Error ? error.message : String(error)}`;
    const out = formatCreateSovereignAdminError(message, json);
    restoreStdout();
    if (json) console.log(out);
    else console.error(`[create-sovereign-admin] ${out}`);
    return 1;
  }

  restoreStdout();
  console.log(
    formatCreateSovereignAdminSuccess(
      {
        email: command.email,
        displayName: command.displayName,
        baseCurrency: command.baseCurrency,
        generated: command.generated,
        password: command.password,
      },
      json,
    ),
  );
  return 0;
}

// Pools opened by the app helpers keep the event loop alive; exit explicitly.
process.exit(await run());

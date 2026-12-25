/**
 * Self-hosted "add household member" CLI (Docker & StartOS).
 *
 *   node scripts/add-household-member.mjs --email <email> \
 *     (--password <pw> | --generate | --password-stdin) [--name <displayName>] \
 *     [--household <householdId | owner email>] [--role <admin|member|viewer>] [--json]
 *
 * Self-hosted installs have no public sign-up and send no email, so there are
 * no email invites. This creates a login and adds it to an existing household,
 * with the same end state as an accepted invite: one household_members row in
 * the target household. The new account gets no household of its own, so it
 * opens straight into the shared household. Email counts as verified and
 * onboarding as done.
 *
 * Without --household the only household on the server is used; with several,
 * --household is required. At most 6 people per household (owner included).
 * Re-running for an existing member exits 0 and changes nothing (the password
 * stays). An email that belongs to another household fails and changes nothing.
 *
 * Uses DATABASE_URL_UNPOOLED (owner role); DATABASE_URL falls back to it when
 * unset, because the app helpers read the runtime URL too. The user, profile,
 * settings and membership rows are written in one transaction. A generated
 * password is printed once to stdout. A typed or piped password is never
 * echoed or logged.
 */

import pg from "pg";

import {
  ADD_HOUSEHOLD_MEMBER_USAGE,
  type AddHouseholdMemberCommand,
  decideAddHouseholdMember,
  type ExistingAccountState,
  formatAddHouseholdMemberError,
  formatAddHouseholdMemberSuccess,
  type HouseholdCandidate,
  MAX_HOUSEHOLD_MEMBERS,
  parseAddHouseholdMemberArgs,
  resolveTargetHousehold,
  validateMemberPassword,
} from "./add-household-member-shared";

type AddCommand = Extract<AddHouseholdMemberCommand, { kind: "add" }>;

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
      "add-household-member only runs on a self-hosted (sovereign) install.",
    );
  }
  if (!mode) process.env.DEPLOYMENT_MODE = "sovereign";
  return owner;
}

async function readPasswordFromStdin(): Promise<string> {
  if (process.stdin.isTTY) {
    throw new CliError(
      "--password-stdin reads the password from a pipe, e.g. printf '%s' \"$PW\" | node scripts/add-household-member.mjs ...",
    );
  }
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  // Drop one trailing newline (echo / heredoc); keep everything else as typed.
  return Buffer.concat(chunks)
    .toString("utf8")
    .replace(/\r?\n$/, "");
}

async function findHouseholdCandidates(
  client: pg.Client,
  command: AddCommand,
): Promise<HouseholdCandidate[]> {
  const base = `
    SELECT h.id, COALESCE(u.email, '') AS owner_email
      FROM households h
      LEFT JOIN users u ON u.id = h.owner_id
     WHERE h.is_demo = false`;
  const selector = command.household;
  const res =
    selector.kind === "id"
      ? await client.query<{ id: string; owner_email: string }>(
          `${base} AND h.id = $1`,
          [selector.id],
        )
      : selector.kind === "ownerEmail"
        ? await client.query<{ id: string; owner_email: string }>(
            `${base} AND lower(u.email) = $1 ORDER BY h.created_at`,
            [selector.email],
          )
        : await client.query<{ id: string; owner_email: string }>(
            `${base} ORDER BY h.created_at`,
          );
  return res.rows.map((row) => ({ id: row.id, ownerEmail: row.owner_email }));
}

async function readExistingAccount(
  client: pg.Client,
  email: string,
  householdId: string,
): Promise<ExistingAccountState> {
  const res = await client.query<{ role: string | null }>(
    `SELECT m.role
       FROM users u
       LEFT JOIN household_members m
         ON m.user_id = u.id AND m.household_id = $2
      WHERE lower(u.email) = $1
      LIMIT 1`,
    [email, householdId],
  );
  const row = res.rows[0];
  if (!row) return { kind: "none" };
  return row.role ? { kind: "member", role: row.role } : { kind: "elsewhere" };
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: string }).code === "23505"
  );
}

type Outcome = {
  status: "created" | "already_member";
  householdId: string;
  role: string;
};

async function addMember(
  ownerUrl: string,
  command: AddCommand,
): Promise<Outcome> {
  const client = new pg.Client({ connectionString: ownerUrl });
  await client.connect();
  try {
    const target = resolveTargetHousehold(
      command.household,
      await findHouseholdCandidates(client, command),
    );
    if (target.kind === "error") throw new CliError(target.message);
    const householdId = target.householdId;

    // Load app helpers after the environment is prepared (they read env lazily).
    const { hashPassword } = await import("../apps/westara/lib/auth/password");
    // Hash before the transaction so the seat lock is held only briefly.
    const passwordHash = await hashPassword(command.password);

    let created = false;
    let finalRole: string = command.role;
    await client.query("BEGIN");
    try {
      // Same seat lock as invite create/accept, so parallel adds cannot overfill.
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
        `household-seats:${householdId}`,
      ]);
      const existing = await readExistingAccount(
        client,
        command.email,
        householdId,
      );
      const countRes = await client.query<{ count: number }>(
        "SELECT count(*)::int AS count FROM household_members WHERE household_id = $1",
        [householdId],
      );
      const decision = decideAddHouseholdMember({
        email: command.email,
        existing,
        memberCount: countRes.rows[0]?.count ?? 0,
        maxMembers: MAX_HOUSEHOLD_MEMBERS,
      });
      if (decision.kind === "error") throw new CliError(decision.message);

      if (decision.kind === "already_member") {
        finalRole = decision.role;
      } else {
        // The member starts with the owner's currency and timezone.
        const ownerProfile = await client.query<{
          base_currency: string;
          timezone: string;
        }>(
          `SELECT p.base_currency, p.timezone
             FROM households h JOIN profiles p ON p.id = h.owner_id
            WHERE h.id = $1`,
          [householdId],
        );
        const inserted = await client.query<{ id: string }>(
          `INSERT INTO users (email, name, email_verified, password_hash)
           VALUES ($1, $2, NOW(), $3)
           RETURNING id`,
          [command.email, command.displayName, passwordHash],
        );
        const userId = inserted.rows[0]?.id;
        if (!userId) throw new CliError("Could not create the account.");
        // Profile with onboarding done, so the member is not sent through the
        // first-run wizard (which would also give them a household of their own).
        await client.query(
          `INSERT INTO profiles (id, display_name, base_currency, timezone,
                                 onboarding_completed_at, onboarding_last_step)
           VALUES ($1, $2, COALESCE($3, 'EUR'), COALESCE($4, 'Europe/Berlin'), NOW(), 'complete')
           ON CONFLICT DO NOTHING`,
          [
            userId,
            command.displayName,
            ownerProfile.rows[0]?.base_currency ?? null,
            ownerProfile.rows[0]?.timezone ?? null,
          ],
        );
        await client.query(
          `INSERT INTO user_settings (user_id, theme) VALUES ($1, 'system')
           ON CONFLICT DO NOTHING`,
          [userId],
        );
        await client.query(
          `INSERT INTO household_members (household_id, user_id, role)
           VALUES ($1, $2, $3)`,
          [householdId, userId, command.role],
        );
        created = true;
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      if (isUniqueViolation(error)) {
        throw new CliError(
          `An account with email ${command.email} was created at the same time. Run the command again.`,
        );
      }
      throw error;
    }

    if (created) {
      // Shared first-run shell (profile + settings already exist, onboarding is
      // done, so day-0 adds no household). Best effort: the account is complete.
      try {
        const { bootstrapNewCaptainAccount } = await import(
          "../apps/westara/lib/auth/bootstrap-new-captain-account"
        );
        const idRes = await client.query<{ id: string }>(
          "SELECT id FROM users WHERE lower(email) = $1",
          [command.email],
        );
        const userId = idRes.rows[0]?.id;
        if (userId) {
          await bootstrapNewCaptainAccount(userId, {
            email: command.email,
            displayName: command.displayName,
          });
        }
      } catch (error) {
        console.error(
          `[add-household-member] Account created; profile backfill skipped: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }

    return {
      status: created ? "created" : "already_member",
      householdId,
      role: finalRole,
    };
  } finally {
    await client.end().catch(() => undefined);
  }
}

async function run(): Promise<number> {
  const command = parseAddHouseholdMemberArgs(process.argv.slice(2));
  if (command.kind === "help") {
    console.log(ADD_HOUSEHOLD_MEMBER_USAGE);
    return 0;
  }
  if (command.kind === "error") {
    const out = formatAddHouseholdMemberError(command.message, command.json);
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

  let outcome: Outcome;
  try {
    const ownerUrl = prepareEnvironment();
    if (command.passwordSource === "stdin") {
      command.password = await readPasswordFromStdin();
      const policyError = validateMemberPassword(
        command.password,
        command.email,
      );
      if (policyError) throw new CliError(policyError);
    }
    outcome = await addMember(ownerUrl, command);
  } catch (error) {
    const message =
      error instanceof CliError
        ? error.message
        : `Failed: ${error instanceof Error ? error.message : String(error)}`;
    const out = formatAddHouseholdMemberError(message, json);
    restoreStdout();
    if (json) console.log(out);
    else console.error(`[add-household-member] ${out}`);
    return 1;
  }

  restoreStdout();
  console.log(
    formatAddHouseholdMemberSuccess(
      {
        email: command.email,
        displayName: command.displayName,
        householdId: outcome.householdId,
        role: outcome.role,
        status: outcome.status,
        generated: command.passwordSource === "generate",
        password: command.password,
      },
      json,
    ),
  );
  return 0;
}

// Pools opened by the app helpers keep the event loop alive; exit explicitly.
process.exit(await run());

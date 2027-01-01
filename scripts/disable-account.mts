/**
 * Self-hosted "disable account" CLI (Docker & StartOS).
 *
 *   node scripts/disable-account.mjs --email <email> [--enable] [--json]
 *
 * Disables a login without deleting data and without a migration: the stored
 * bcrypt hash gets a "!disabled!" prefix no password can match (see
 * apps/westara/lib/auth/account-disabled-shared.ts), token_version is bumped,
 * active sessions are revoked and MCP connector grants are revoked, so the
 * account is signed out everywhere. --enable strips the prefix; the old password
 * works again (MCP connectors must be reconnected).
 *
 * Re-running in the same state exits 0 and changes nothing. The last enabled
 * account that can manage a household (owner or admin) is never disabled.
 * reset-captain-password on a disabled account sets the new password but keeps
 * the account disabled; enable it here.
 *
 * Uses DATABASE_URL_UNPOOLED (owner role). Never prints hashes or secrets.
 */

import pg from "pg";

import {
  DISABLE_ACCOUNT_USAGE,
  DISABLED_PASSWORD_HASH_PREFIX,
  type DisableAccountCommand,
  decideDisableAccount,
  disabledPasswordHash,
  enabledPasswordHash,
  formatDisableAccountError,
  formatDisableAccountSuccess,
  isDisabledPasswordHash,
  parseDisableAccountArgs,
} from "./disable-account-shared";

type RunCommand = Extract<DisableAccountCommand, { kind: "run" }>;

class CliError extends Error {}

function requireOwnerDatabaseUrl(): string {
  const url = process.env.DATABASE_URL_UNPOOLED?.trim();
  if (!url) {
    throw new CliError(
      "DATABASE_URL_UNPOOLED is not set. Run this command with the database owner connection.",
    );
  }
  const mode = process.env.DEPLOYMENT_MODE?.trim().toLowerCase();
  if (mode && mode !== "sovereign") {
    throw new CliError(
      "disable-account only runs on a self-hosted (sovereign) install.",
    );
  }
  return url;
}

/** Owner of a household, or owner/admin member of one. */
const CAN_ADMINISTER_SQL = `(
  EXISTS (SELECT 1 FROM households h WHERE h.owner_id = u.id AND h.is_demo = false)
  OR EXISTS (
    SELECT 1 FROM household_members m
     WHERE m.user_id = u.id AND m.role IN ('owner', 'admin')
  )
)`;

async function applyChange(
  ownerUrl: string,
  command: RunCommand,
): Promise<{ disabled: boolean; changed: boolean }> {
  const client = new pg.Client({ connectionString: ownerUrl });
  await client.connect();
  try {
    await client.query("BEGIN");
    try {
      const target = await client.query<{
        id: string;
        password_hash: string | null;
        can_administer: boolean;
      }>(
        `SELECT u.id, u.password_hash, ${CAN_ADMINISTER_SQL} AS can_administer
           FROM users u
          WHERE lower(u.email) = $1
          FOR UPDATE`,
        [command.email],
      );
      const row = target.rows[0];
      if (!row) throw new CliError(`No account found for ${command.email}.`);

      const others = await client.query<{ count: number }>(
        `SELECT count(*)::int AS count
           FROM users u
          WHERE u.id <> $1
            AND left(COALESCE(u.password_hash, ''), $2) <> $3
            AND ${CAN_ADMINISTER_SQL}`,
        [
          row.id,
          DISABLED_PASSWORD_HASH_PREFIX.length,
          DISABLED_PASSWORD_HASH_PREFIX,
        ],
      );

      const decision = decideDisableAccount({
        email: command.email,
        enable: command.enable,
        currentlyDisabled: isDisabledPasswordHash(row.password_hash),
        canAdminister: row.can_administer,
        otherEnabledAdministrators: others.rows[0]?.count ?? 0,
      });
      if (decision.kind === "error") throw new CliError(decision.message);
      if (decision.kind === "unchanged") {
        await client.query("ROLLBACK");
        return { disabled: decision.disabled, changed: false };
      }

      if (decision.kind === "enable") {
        await client.query(
          "UPDATE users SET password_hash = $1 WHERE id = $2",
          [enabledPasswordHash(row.password_hash), row.id],
        );
      } else {
        await client.query(
          `UPDATE users
              SET password_hash = $1,
                  token_version = token_version + 1
            WHERE id = $2`,
          [disabledPasswordHash(row.password_hash), row.id],
        );
        await client.query(
          `UPDATE captain_sessions
              SET revoked_at = NOW()
            WHERE user_id = $1 AND revoked_at IS NULL`,
          [row.id],
        );
        await client.query(
          `UPDATE mcp_oauth_grants
              SET revoked_at = NOW()
            WHERE user_id = $1 AND revoked_at IS NULL`,
          [row.id],
        );
        await client.query(
          `DELETE FROM verification_tokens
            WHERE lower(identifier) = $1
               OR starts_with(lower(identifier), 'code:' || $1 || ':')`,
          [command.email],
        );
      }
      await client.query("COMMIT");
      return { disabled: decision.kind === "disable", changed: true };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    }
  } finally {
    await client.end().catch(() => undefined);
  }
}

async function run(): Promise<number> {
  const command = parseDisableAccountArgs(process.argv.slice(2));
  if (command.kind === "help") {
    console.log(DISABLE_ACCOUNT_USAGE);
    return 0;
  }
  if (command.kind === "error") {
    const out = formatDisableAccountError(command.message, command.json);
    if (command.json) console.log(out);
    else console.error(out);
    return 1;
  }

  try {
    const ownerUrl = requireOwnerDatabaseUrl();
    const result = await applyChange(ownerUrl, command);
    console.log(
      formatDisableAccountSuccess(
        { email: command.email, ...result },
        command.json,
      ),
    );
    return 0;
  } catch (error) {
    const message =
      error instanceof CliError
        ? error.message
        : `Failed: ${error instanceof Error ? error.message : String(error)}`;
    const out = formatDisableAccountError(message, command.json);
    if (command.json) console.log(out);
    else console.error(`[disable-account] ${out}`);
    return 1;
  }
}

// pg keeps the event loop alive on some error paths; exit explicitly.
process.exit(await run());

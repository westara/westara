/**
 * Self-hosted account recovery CLI (Docker & StartOS).
 *
 *   node scripts/reset-captain-password.mjs --list [--json]
 *   node scripts/reset-captain-password.mjs --email user@example.com --generate [--clear-2fa] [--json]
 *   node scripts/reset-captain-password.mjs --email user@example.com --password <pw> [--clear-2fa]
 *
 * Uses DATABASE_URL_UNPOOLED (owner role) so it can update auth tables directly,
 * bumps token_version, revokes active sessions, deletes pending verification
 * tokens, and optionally removes TOTP 2FA + recovery codes.
 */

import bcrypt from "bcryptjs";
import pg from "pg";

import { parseResetPasswordArgs } from "./reset-captain-password-shared";

const BCRYPT_ROUNDS = 12;

function requireOwnerDatabaseUrl(): string {
  const url = process.env.DATABASE_URL_UNPOOLED?.trim();
  if (!url) {
    throw new Error(
      "DATABASE_URL_UNPOOLED is not set. Run this command with the database owner connection.",
    );
  }
  return url;
}

async function run(): Promise<void> {
  const command = parseResetPasswordArgs(process.argv.slice(2));
  if (command.kind === "error") {
    console.error(command.message);
    process.exit(1);
  }

  const client = new pg.Client({ connectionString: requireOwnerDatabaseUrl() });
  await client.connect();

  try {
    if (command.kind === "list") {
      const res = await client.query<{
        email: string;
        name: string | null;
        two_factor_enabled: boolean;
      }>(`
        SELECT u.email,
               u.name,
               EXISTS (
                 SELECT 1 FROM captain_totp t
                 WHERE t.user_id = u.id AND t.enabled_at IS NOT NULL
               ) AS two_factor_enabled
        FROM users u
        ORDER BY u.created_at ASC
      `);
      if (command.json) {
        console.log(JSON.stringify({ users: res.rows }));
      } else if (res.rows.length === 0) {
        console.log("No accounts found. Open /setup to create the first one.");
      } else {
        for (const row of res.rows) {
          const mfa = row.two_factor_enabled ? " [2FA enabled]" : "";
          const label = row.name ? ` (${row.name})` : "";
          console.log(`${row.email}${label}${mfa}`);
        }
      }
      return;
    }

    const passwordHash = await bcrypt.hash(command.password, BCRYPT_ROUNDS);

    await client.query("BEGIN");
    let userId: string | null = null;
    try {
      const updated = await client.query<{ id: string }>(
        `UPDATE users
            SET password_hash = $1,
                token_version = token_version + 1,
                email_verified = COALESCE(email_verified, NOW())
          WHERE lower(email) = $2
          RETURNING id`,
        [passwordHash, command.email],
      );
      userId = updated.rows[0]?.id ?? null;
      if (!userId) {
        await client.query("ROLLBACK");
        console.error(`No account found for ${command.email}`);
        process.exit(1);
      }

      await client.query(
        `DELETE FROM verification_tokens WHERE lower(identifier) = $1`,
        [command.email],
      );
      await client.query(
        `UPDATE captain_sessions
            SET revoked_at = NOW()
          WHERE user_id = $1 AND revoked_at IS NULL`,
        [userId],
      );
      if (command.clearTwoFactor) {
        await client.query(`DELETE FROM captain_totp WHERE user_id = $1`, [
          userId,
        ]);
        await client.query(
          `DELETE FROM captain_totp_recovery_codes WHERE user_id = $1`,
          [userId],
        );
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    }

    if (command.json) {
      console.log(
        JSON.stringify({
          ok: true,
          email: command.email,
          ...(command.generated ? { password: command.password } : {}),
          twoFactorCleared: command.clearTwoFactor,
        }),
      );
    } else {
      console.log(
        `Password updated for ${command.email}. Active sessions revoked.`,
      );
      if (command.clearTwoFactor) {
        console.log("Two-factor authentication cleared for this account.");
      }
      if (command.generated) {
        console.log(`New password: ${command.password}`);
      }
    }
  } finally {
    await client.end().catch(() => undefined);
  }
}

try {
  await run();
} catch (error) {
  console.error(
    "[reset-password] Failed:",
    error instanceof Error ? error.message : error,
  );
  process.exit(1);
}

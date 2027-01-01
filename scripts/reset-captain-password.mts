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
 *
 * An account disabled with disable-account stays disabled: the new password is
 * stored behind the same marker, and `disable-account --enable` turns it on.
 */

import bcrypt from "bcryptjs";
import pg from "pg";

import { DISABLED_PASSWORD_HASH_PREFIX } from "../apps/westara/lib/auth/account-disabled-shared";
import {
  LIST_ACCOUNTS_SQL,
  parseResetPasswordArgs,
} from "./reset-captain-password-shared";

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
        disabled: boolean;
      }>(LIST_ACCOUNTS_SQL);
      if (command.json) {
        console.log(JSON.stringify({ users: res.rows }));
      } else if (res.rows.length === 0) {
        console.log(
          "No accounts found. Create the first one with create-sovereign-admin.",
        );
      } else {
        for (const row of res.rows) {
          const mfa = row.two_factor_enabled ? " [2FA enabled]" : "";
          const off = row.disabled ? " [disabled]" : "";
          const label = row.name ? ` (${row.name})` : "";
          console.log(`${row.email}${label}${mfa}${off}`);
        }
      }
      return;
    }

    const passwordHash = await bcrypt.hash(command.password, BCRYPT_ROUNDS);

    await client.query("BEGIN");
    let userId: string | null = null;
    let stillDisabled = false;
    try {
      // Keep the disable-account marker: a reset does not re-enable a login.
      const updated = await client.query<{ id: string; disabled: boolean }>(
        `UPDATE users
            SET password_hash = CASE
                  WHEN left(COALESCE(password_hash, ''), length($3::text)) = $3::text
                  THEN $3::text || $1
                  ELSE $1
                END,
                token_version = token_version + 1,
                email_verified = COALESCE(email_verified, NOW())
          WHERE lower(email) = $2
          RETURNING id, left(password_hash, length($3::text)) = $3::text AS disabled`,
        [passwordHash, command.email, DISABLED_PASSWORD_HASH_PREFIX],
      );
      userId = updated.rows[0]?.id ?? null;
      stillDisabled = updated.rows[0]?.disabled === true;
      if (!userId) {
        await client.query("ROLLBACK");
        console.error(`No account found for ${command.email}`);
        process.exit(1);
      }

      await client.query(
        `DELETE FROM verification_tokens
            WHERE lower(identifier) = $1
               OR starts_with(lower(identifier), 'code:' || $1 || ':')`,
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
        // A passkey stands in for the authenticator code, so it goes too.
        await client.query(`DELETE FROM captain_passkeys WHERE user_id = $1`, [
          userId,
        ]);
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
          disabled: stillDisabled,
        }),
      );
    } else {
      console.log(
        `Password updated for ${command.email}. Active sessions revoked.`,
      );
      if (command.clearTwoFactor) {
        console.log(
          "Two-factor authentication and passkeys cleared for this account.",
        );
      }
      if (command.generated) {
        console.log(`New password: ${command.password}`);
      }
      if (stillDisabled) {
        console.log(
          "This account is disabled. Enable it with disable-account --enable.",
        );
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

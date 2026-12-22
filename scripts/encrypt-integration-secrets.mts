/**
 * One-time backfill: encrypt plaintext integration secrets in user_settings.
 *
 * Usage:
 *   pnpm db:encrypt:integration-secrets
 *   pnpm db:encrypt:integration-secrets --dry-run
 *
 * Requires INTEGRATION_SECRETS_KEY and DATABASE_URL_UNPOOLED (or DATABASE_URL).
 */

import { config } from "dotenv";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";

import {
  encryptIntegrationSecret,
  integrationSecretsEncryptionEnabled,
} from "../apps/westara/lib/crypto/integration-secrets-core.ts";
import { userSettings } from "../apps/westara/lib/db/auth-schema.ts";
import { resolveEnvLocal } from "./repo-paths.mts";

const envLocal = resolveEnvLocal();
if (envLocal) {
  config({ path: envLocal });
}

const dryRun = process.argv.includes("--dry-run");

if (!integrationSecretsEncryptionEnabled()) {
  console.error(
    "INTEGRATION_SECRETS_KEY is required — generate with: openssl rand -base64 32",
  );
  process.exit(1);
}

const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
if (!url) {
  console.error("Missing DATABASE_URL_UNPOOLED or DATABASE_URL");
  process.exit(1);
}

const pool = new pg.Pool({ connectionString: url });
const db = drizzle(pool);

type SecretRow = {
  userId: string;
  xaiApiKey: string | null;
  polygonApiKey: string | null;
  finnhubApiKey: string | null;
  coingeckoApiKey: string | null;
};

function needsEncryption(value: string | null | undefined): boolean {
  const v = value?.trim();
  return Boolean(v && !v.startsWith("enc:v1:"));
}

async function main() {
  const rows = await db
    .select({
      userId: userSettings.userId,
      xaiApiKey: userSettings.xaiApiKey,
      polygonApiKey: userSettings.polygonApiKey,
      finnhubApiKey: userSettings.finnhubApiKey,
      coingeckoApiKey: userSettings.coingeckoApiKey,
    })
    .from(userSettings);

  let usersUpdated = 0;
  let fieldsEncrypted = 0;

  for (const row of rows as SecretRow[]) {
    const patch: Partial<SecretRow> = {};
    const fields: (keyof Omit<SecretRow, "userId">)[] = [
      "xaiApiKey",
      "polygonApiKey",
      "finnhubApiKey",
      "coingeckoApiKey",
    ];

    for (const field of fields) {
      const current = row[field];
      if (!needsEncryption(current)) continue;
      patch[field] = encryptIntegrationSecret(current);
      fieldsEncrypted += 1;
    }

    if (Object.keys(patch).length === 0) continue;
    usersUpdated += 1;

    if (dryRun) {
      console.log(
        `[dry-run] would encrypt ${Object.keys(patch).length} field(s) for ${row.userId}`,
      );
      continue;
    }

    await db
      .update(userSettings)
      .set({ ...patch, updatedAt: sql`now()` })
      .where(eq(userSettings.userId, row.userId));
  }

  console.log(
    JSON.stringify({
      dryRun,
      usersScanned: rows.length,
      usersUpdated,
      fieldsEncrypted,
    }),
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => pool.end());

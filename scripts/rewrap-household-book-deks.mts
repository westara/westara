/**
 * Re-wrap household book DEKs from BOOK_SECRETS_KEY_PREVIOUS onto
 * BOOK_SECRETS_KEY. Field ciphertext (`enc:book:v1:`) stays under the same DEK.
 *
 * Deploy the build that reads BOOK_SECRETS_KEY_PREVIOUS first. Set the new
 * key as BOOK_SECRETS_KEY and the old key as BOOK_SECRETS_KEY_PREVIOUS on
 * Production and Preview, then redeploy, then run this command.
 *
 * Usage:
 *   pnpm db:rewrap:book-deks              # dry-run (counts only)
 *   pnpm db:rewrap:book-deks -- --execute
 *
 * Requires both keys and DATABASE_URL_UNPOOLED (or DATABASE_URL).
 */
import { config } from "dotenv";
import { and, eq } from "drizzle-orm";

import { planBookDekRewrap } from "@/lib/crypto/book-envelope-core";
import { withOwnerDb } from "@/lib/db";
import { households } from "@/lib/db/domain-schema";
import { resolveEnvLocal } from "./repo-paths.mts";

const envLocal = resolveEnvLocal();
if (envLocal) {
  config({ path: envLocal });
}

const execute = process.argv.includes("--execute");

function requireKey(name: "BOOK_SECRETS_KEY" | "BOOK_SECRETS_KEY_PREVIOUS") {
  const raw = process.env[name]?.trim();
  if (!raw) {
    console.error(
      `${name} is required — generate with: openssl rand -base64 32`,
    );
    process.exit(1);
  }
  return Buffer.from(raw, raw.length === 64 ? "hex" : "base64");
}

const currentKek = requireKey("BOOK_SECRETS_KEY");
const previousKek = requireKey("BOOK_SECRETS_KEY_PREVIOUS");

if (currentKek.length !== 32 || previousKek.length !== 32) {
  console.error(
    "BOOK_SECRETS_KEY and BOOK_SECRETS_KEY_PREVIOUS must each decode to 32 bytes",
  );
  process.exit(1);
}

if (currentKek.equals(previousKek)) {
  console.error("BOOK_SECRETS_KEY and BOOK_SECRETS_KEY_PREVIOUS must differ");
  process.exit(1);
}

async function main() {
  const summary = await withOwnerDb(async (db) => {
    const rows = await db
      .select({
        id: households.id,
        wrapped: households.bookDekWrapped,
      })
      .from(households);

    const pending: Array<{ id: string; from: string; wrapped: string }> = [];
    let empty = 0;
    let current = 0;
    let failed = 0;

    for (const row of rows) {
      const plan = planBookDekRewrap(
        row.wrapped,
        row.id,
        currentKek,
        previousKek,
      );
      if (plan.status === "empty") empty += 1;
      else if (plan.status === "current") current += 1;
      else if (plan.status === "failed") failed += 1;
      else if (row.wrapped) {
        pending.push({ id: row.id, from: row.wrapped, wrapped: plan.wrapped });
      }
    }

    let rewrapped = 0;
    if (execute && failed === 0 && pending.length > 0) {
      await db.transaction(async (tx) => {
        for (const row of pending) {
          const updated = await tx
            .update(households)
            .set({ bookDekWrapped: row.wrapped })
            .where(
              and(
                eq(households.id, row.id),
                eq(households.bookDekWrapped, row.from),
              ),
            )
            .returning({ id: households.id });
          if (!updated[0]) {
            throw new Error(
              "A household book key changed during re-wrap. Re-run the dry-run.",
            );
          }
          rewrapped += 1;
        }
      });
    }

    return {
      dryRun: !execute,
      households: rows.length,
      empty,
      alreadyCurrent: current,
      needsRewrap: pending.length,
      rewrapped,
      failed,
    };
  });

  console.log(JSON.stringify(summary));
  if (summary.failed > 0) {
    console.error(
      "Some wrapped book keys opened with neither key. Fix the keys and re-run. No rows were written.",
    );
    process.exit(1);
  }
  if (!execute) {
    console.log(
      "Dry-run only. Re-run with --execute to re-wrap household DEKs onto BOOK_SECRETS_KEY. Does not rewrite field ciphertext.",
    );
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});

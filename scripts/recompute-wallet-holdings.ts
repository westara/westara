/**
 * Recompute Portemonnaie / wallet-link cash holdings from the logbook.
 *
 * Dry run (DEFAULT). Prints counts and one drift line per account
 * (`<sha256-12> <old>→<new>`). No names, no raw ids.
 *
 *   pnpm db:recompute:wallet-holdings
 *   pnpm db:recompute:wallet-holdings -- --apply
 *
 * Refuses a production host unless WESTARA_WALLET_HOLDINGS_RECOMPUTE_PROD=yes.
 * A production run (dry or apply) needs the owner's explicit yes.
 */
import { config } from "dotenv";
import { and, eq } from "drizzle-orm";

import {
  recomputeWalletHoldingsForUserWithDb,
  type WalletHoldingDrift,
} from "@/lib/captain/budget/budget-cash-wallet-holdings";
import { withOwnerDb, withUserDb } from "@/lib/db";
import { cashWalletLinks } from "@/lib/db/cash-wallet-schema";
import { accounts } from "@/lib/db/domain-schema";
import { resolveEnvLocal } from "./repo-paths.mts";

const apply = process.argv.includes("--apply");

const envLocal = resolveEnvLocal();
if (envLocal) config({ path: envLocal });

const PROD_HOST_MARKERS = ["misty-silence", "wispy-lake"];

function hostOf(url: string | undefined): string {
  if (!url?.trim()) return "";
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
}

function assertNotProduction(): void {
  const hosts = [
    hostOf(process.env.DATABASE_URL),
    hostOf(process.env.DATABASE_URL_UNPOOLED),
    hostOf(process.env.DATABASE_SERVICE_URL),
  ];
  const prod = hosts.some((host) =>
    PROD_HOST_MARKERS.some((marker) => host.includes(marker)),
  );
  if (prod && process.env.WESTARA_WALLET_HOLDINGS_RECOMPUTE_PROD !== "yes") {
    console.error("Refusing production database.");
    process.exit(1);
  }
}

function pgCode(err: unknown): string | null {
  let cur: unknown = err;
  for (let i = 0; i < 6 && cur && typeof cur === "object"; i += 1) {
    if ("code" in cur && typeof (cur as { code: unknown }).code === "string") {
      const code = (cur as { code: string }).code;
      if (/^[0-9A-Z]{5}$/.test(code)) return code;
    }
    cur = "cause" in cur ? (cur as { cause?: unknown }).cause : undefined;
  }
  return null;
}

if (!process.env.DATABASE_URL?.trim()) {
  console.error("Missing DATABASE_URL");
  process.exit(1);
}
assertNotProduction();

async function listWalletUserIds(): Promise<string[]> {
  return withOwnerDb(async (db) => {
    const flagged = await db
      .selectDistinct({ userId: accounts.userId })
      .from(accounts)
      .where(
        and(
          eq(accounts.accountType, "bank_cash"),
          eq(accounts.isActive, true),
          eq(accounts.isPortemonnaie, true),
        ),
      );
    const linked = await db
      .selectDistinct({ userId: cashWalletLinks.userId })
      .from(cashWalletLinks)
      .innerJoin(accounts, eq(accounts.id, cashWalletLinks.walletAccountId))
      .where(
        and(eq(accounts.accountType, "bank_cash"), eq(accounts.isActive, true)),
      );
    return [
      ...new Set(
        [...flagged, ...linked].map((row) => row.userId).filter(Boolean),
      ),
    ];
  });
}

async function main(): Promise<void> {
  const userIds = await listWalletUserIds();
  let accountsSeen = 0;
  let unchanged = 0;
  let drifted = 0;
  const drifts: WalletHoldingDrift[] = [];
  for (const userId of userIds) {
    const result = await withUserDb(userId, (db) =>
      recomputeWalletHoldingsForUserWithDb(db, userId, { apply }),
    );
    accountsSeen += result.accounts;
    unchanged += result.unchanged;
    drifted += result.drifted;
    drifts.push(...result.drifts);
  }
  drifts.sort((a, b) => a.accountHash.localeCompare(b.accountHash));
  console.log(`wallet holdings recompute: ${apply ? "apply" : "dry-run"}`);
  console.log(`accounts ${accountsSeen}`);
  console.log(`unchanged ${unchanged}`);
  console.log(`drifted ${drifted}`);
  for (const drift of drifts) {
    console.log(`${drift.accountHash} ${drift.oldSum}→${drift.newSum}`);
  }
}

main().catch((err: unknown) => {
  const code = pgCode(err);
  console.error(code ? `recompute failed (${code})` : "recompute failed");
  process.exit(1);
});

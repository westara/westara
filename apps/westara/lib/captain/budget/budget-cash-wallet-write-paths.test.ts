/**
 * every Portemonnaie write path must call
 * assertCashWalletWriteAllowed (source scan) and surface CASH_WALLET_OWN_ONLY
 * as HTTP 403 (behavioural gate tests).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { DomainError, isDomainErrorCode } from "@/lib/api/domain-error-shared";
import { assertCashWalletWriteAllowed } from "@/lib/captain/budget/budget-cash-wallet";
import type { CaptainDb } from "@/lib/db/with-user";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

const dir = path.dirname(fileURLToPath(import.meta.url));

function src(name: string): string {
  return readFileSync(path.join(dir, name), "utf8");
}

/**
 * Source scan keeps the gate loud without a DB.
 */
describe("cash wallet write paths call assertCashWalletWriteAllowed", () => {
  it("createBudgetTransaction", () => {
    const body = src("budget-transactions.ts");
    const start = body.indexOf(
      "export async function createBudgetTransaction(",
    );
    const next = body.indexOf("export async function updateBudgetTransaction(");
    expect(start).toBeGreaterThan(-1);
    expect(next).toBeGreaterThan(start);
    expect(body.slice(start, next)).toContain("assertCashWalletWriteAllowed");
  });

  it("createBudgetTransactionsBulk", () => {
    const body = src("budget-transactions-bulk.ts");
    const start = body.indexOf(
      "export async function createBudgetTransactionsBulk(",
    );
    expect(start).toBeGreaterThan(-1);
    expect(body.slice(start)).toContain("assertCashWalletWriteAllowed");
  });

  it("updateBudgetTransaction", () => {
    const body = src("budget-transactions.ts");
    const start = body.indexOf(
      "export async function updateBudgetTransaction(",
    );
    const next = body.indexOf("export async function deleteBudgetTransaction(");
    expect(start).toBeGreaterThan(-1);
    expect(next).toBeGreaterThan(start);
    const slice = body.slice(start, next);
    // existing row + optional retarget account
    expect(
      slice.split("assertCashWalletWriteAllowed").length - 1,
    ).toBeGreaterThanOrEqual(2);
  });

  it("deleteBudgetTransaction", () => {
    const body = src("budget-transactions.ts");
    const start = body.indexOf(
      "export async function deleteBudgetTransaction(",
    );
    const next = body.indexOf(
      "export async function deleteBudgetTransactionsByIds(",
    );
    expect(start).toBeGreaterThan(-1);
    expect(next).toBeGreaterThan(start);
    expect(body.slice(start, next)).toContain("assertCashWalletWriteAllowed");
  });

  it("deleteBudgetTransactionsByIds", () => {
    const body = src("budget-transactions.ts");
    const start = body.indexOf(
      "export async function deleteBudgetTransactionsByIds(",
    );
    expect(start).toBeGreaterThan(-1);
    const slice = body.slice(start, start + 2500);
    expect(slice).toContain("assertCashWalletWriteAllowed");
  });

  it("splitBudgetTransaction", () => {
    const body = src("budget-split.ts");
    const start = body.indexOf("export async function splitBudgetTransaction(");
    expect(start).toBeGreaterThan(-1);
    const slice = body.slice(start, start + 3500);
    expect(slice).toContain("assertCashWalletWriteAllowed");
  });
});

function mockDbWallet(row: {
  userId: string;
  isPortemonnaie: boolean;
}): CaptainDb {
  const chain = {
    from: () => chain,
    where: () => chain,
    limit: async () => [row],
  };
  return { select: () => chain } as unknown as CaptainDb;
}

function isWallet403(err: unknown): boolean {
  return (
    isDomainErrorCode(err, "CASH_WALLET_OWN_ONLY") &&
    err instanceof DomainError &&
    err.httpStatus === 403
  );
}

/** Deny case: partner Portemonnaie, actor in household, no explicit ?person=. */
const DENY = {
  actorUserId: "user-owner",
  personFilter: { kind: "all" } as HouseholdPersonFilter,
  memberUserIds: ["user-owner", "user-partner"] as const,
  accountId: "wallet-partner",
};

const WRITE_PATHS = [
  "createBudgetTransaction",
  "createBudgetTransactionsBulk",
  "updateBudgetTransaction",
  "deleteBudgetTransaction",
  "deleteBudgetTransactionsByIds",
  "splitBudgetTransaction",
] as const;

describe("cash wallet write paths return 403", () => {
  const db = mockDbWallet({
    userId: "user-partner",
    isPortemonnaie: true,
  });

  it.each(WRITE_PATHS)(
    "%s → CASH_WALLET_OWN_ONLY httpStatus 403 (partner wallet, no ?person)",
    async () => {
      await expect(
        assertCashWalletWriteAllowed(db, {
          actorUserId: DENY.actorUserId,
          personFilter: DENY.personFilter,
          memberUserIds: DENY.memberUserIds,
          accountId: DENY.accountId,
        }),
      ).rejects.toSatisfy(isWallet403);
    },
  );

  it("allows partner wallet with explicit ?person=", async () => {
    await expect(
      assertCashWalletWriteAllowed(db, {
        actorUserId: "user-owner",
        personFilter: { kind: "person", userId: "user-partner" },
        memberUserIds: ["user-owner", "user-partner"],
        accountId: "wallet-partner",
      }),
    ).resolves.toBeUndefined();
  });

  it("allows own Portemonnaie under kind all", async () => {
    const own = mockDbWallet({
      userId: "user-owner",
      isPortemonnaie: true,
    });
    await expect(
      assertCashWalletWriteAllowed(own, {
        actorUserId: "user-owner",
        personFilter: { kind: "all" },
        memberUserIds: ["user-owner", "user-partner"],
        accountId: "wallet-own",
      }),
    ).resolves.toBeUndefined();
  });
});

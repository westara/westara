import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/captain/crypto/household-envelope", () => ({
  revealRowsBookIban: async <T>(rows: T[]) => rows,
  revealBudgetTransactionRows: async <
    T extends {
      payee?: string | null;
      bankPayee?: string | null;
      notes?: string | null;
    },
  >(
    rows: T[],
  ) =>
    rows.map((row) => ({
      ...row,
      payee:
        typeof row.payee === "string" && row.payee.startsWith("enc:book:")
          ? "REWE"
          : row.payee,
      bankPayee:
        typeof row.bankPayee === "string" &&
        row.bankPayee.startsWith("enc:book:")
          ? "REWE MARKT"
          : row.bankPayee,
      notes:
        typeof row.notes === "string" && row.notes.startsWith("enc:book:")
          ? "milk"
          : row.notes,
    })),
}));

import { loadMergeContext } from "@/lib/captain/accounts/account-merge-model";
import { buildAccountMergePreview } from "@/lib/captain/accounts/account-merge-preview-shared";
import { planAccountMerge } from "@/lib/captain/accounts/account-merge-shared";
import type { CaptainDb } from "@/lib/db";
import {
  accountStatements,
  accounts,
  bankAisConnections,
  budgetReceiptMatches,
  budgetRules,
  budgetTransactions,
  householdContracts,
} from "@/lib/db/domain-schema";

function scriptedDb(script: Map<object, unknown[][]>): CaptainDb {
  return {
    select: () => {
      let table: object | null = null;
      const thenable = {
        from(next: object) {
          table = next;
          return thenable;
        },
        where() {
          return thenable;
        },
        limit() {
          return thenable;
        },
        // biome-ignore lint/suspicious/noThenProperty: thenable query builder fake
        then(
          onFulfilled: (value: unknown[]) => unknown,
          onRejected?: (reason: unknown) => unknown,
        ) {
          const queue = table ? script.get(table) : undefined;
          const rows = queue && queue.length > 0 ? (queue.shift() ?? []) : [];
          return Promise.resolve(rows).then(onFulfilled, onRejected);
        },
      };
      return thenable;
    },
  } as unknown as CaptainDb;
}

function push(
  script: Map<object, unknown[][]>,
  table: object,
  rows: unknown[],
) {
  const list = script.get(table) ?? [];
  list.push(rows);
  script.set(table, list);
}

describe("loadMergeContext booking reveal", () => {
  it("pairs sealed payees of the same booking and keeps ciphertext for undo", async () => {
    const now = new Date("2026-08-01T00:00:00.000Z");
    const account = (id: string, name: string): Record<string, unknown> => ({
      id,
      userId: "user-1",
      name,
      accountType: "bank_cash",
      nativeCurrency: "EUR",
      createdAt: now,
      iban: null,
      ibanLast4: null,
      householdId: "house-1",
      isActive: true,
      institutionName: "Bank",
      slug: id,
    });
    const booking = (
      id: string,
      accountId: string,
      payee: string,
      bankPayee: string,
      notes: string | null,
    ) => ({
      id,
      userId: "user-1",
      accountId,
      statementId: null,
      contractId: null,
      date: "2026-08-12",
      payee,
      bankPayee,
      amount: "12.50",
      flow: "expense",
      category: "Groceries",
      notes,
      importHash: accountId === "keep" ? "bankais:demo:tx1" : null,
      importNote: null,
      cleared: true,
      transferPairId: null,
      splitParentId: null,
      splitRole: null,
      createdAt: now,
      updatedAt: now,
    });
    const script = new Map<object, unknown[][]>();
    push(script, accounts, [account("keep", "Keep"), account("drop", "Drop")]);
    push(script, bankAisConnections, [
      {
        id: "conn-keep",
        accountId: "keep",
        status: "linked",
        provider: "demo",
        remoteKind: null,
        remoteDisplayName: null,
        providerAccountId: "remote-1",
        vendorConnectionId: null,
        requisitionId: null,
      },
    ]);
    push(script, accounts, []);
    push(script, budgetTransactions, [
      booking(
        "keep-row",
        "keep",
        "enc:book:v1:aaa",
        "enc:book:v1:bank-a",
        null,
      ),
      booking(
        "drop-row",
        "drop",
        "enc:book:v1:bbb",
        "enc:book:v1:bank-b",
        "enc:book:v1:note",
      ),
    ]);
    push(script, budgetReceiptMatches, []);
    push(script, budgetRules, []);
    push(script, accountStatements, []);
    push(script, budgetRules, []);
    push(script, householdContracts, []);
    push(script, accounts, []);

    const loaded = await loadMergeContext(
      scriptedDb(script),
      "user-1",
      "keep",
      "drop",
    );
    expect(loaded.stored.map((row) => row.payee).sort()).toEqual([
      "enc:book:v1:aaa",
      "enc:book:v1:bbb",
    ]);
    expect(loaded.stored.map((row) => row.bankPayee).sort()).toEqual([
      "enc:book:v1:bank-a",
      "enc:book:v1:bank-b",
    ]);
    expect(loaded.bookings.map((row) => row.payee)).toEqual(["REWE", "REWE"]);
    expect(loaded.bookings.map((row) => row.bankPayee)).toEqual([
      "REWE MARKT",
      "REWE MARKT",
    ]);
    expect(loaded.stored.find((row) => row.id === "drop-row")?.notes).toBe(
      "enc:book:v1:note",
    );
    expect(loaded.bookings.find((row) => row.id === "drop-row")?.notes).toBe(
      "milk",
    );
    expect(loaded.bookings.find((row) => row.id === "keep-row")?.notes).toBe(
      null,
    );
    const plan = planAccountMerge(
      loaded.keep,
      loaded.drop,
      loaded.bookings,
      loaded.links,
    );
    expect(plan.ok).toBe(true);
    expect(plan.pairs).toHaveLength(1);
    expect(plan.moves).toEqual([]);
    const preview = buildAccountMergePreview(
      plan,
      loaded.keep,
      loaded.drop,
      loaded.bookings,
    );
    expect(preview?.pairCount).toBe(1);
    expect(preview?.moveCount).toBe(0);
  });
});

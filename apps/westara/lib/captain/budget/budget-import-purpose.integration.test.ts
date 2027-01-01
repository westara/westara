/**
 * A file import keeps the payment purpose on the saved booking, and importing
 * the same file again finds it. Real Postgres; skips when DATABASE_URL is
 * unset. Synthetic captain and made-up bookings only.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
  unstable_cache: (load: unknown) => load,
}));

import { generateImportHash } from "@/lib/captain/ai/bank-csv-types-shared";
import {
  createBudgetTransactionsBulk,
  getBudgetTransactions,
} from "@/lib/captain/budget/budget-transactions";
import {
  createBankCashAccount,
  deleteTestUser,
  registerEphemeralCaptain,
} from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());
const NAME = "Musterkopf GmbH";
const FULL = `${NAME}\nRechnung 2026-118, Beratung November`;

describe.skipIf(!hasDb)("file import keeps the purpose", () => {
  let userId = "";
  let accountId = "";

  beforeAll(async () => {
    userId = (await registerEphemeralCaptain("import-purpose")).id;
    accountId = await createBankCashAccount(userId, `giro-${Date.now()}`, {
      name: "SYNTH Giro",
    });
  }, 60_000);
  afterAll(async () => {
    if (userId) await deleteTestUser(userId);
  });

  const line = (
    over: { description?: string; full?: string; amount?: number } = {},
  ) => {
    const description = over.description ?? NAME;
    const amount = over.amount ?? 480;
    return {
      date: "2026-12-10",
      payee: description,
      amount,
      flow: "expense" as const,
      category: "Miscellaneous",
      accountId,
      cleared: false,
      importHash: generateImportHash({
        date: "2026-12-10",
        amount,
        description,
        flow: "expense",
      }),
      ...(over.full === undefined ? {} : { slotMatchText: over.full }),
    };
  };
  const save = (
    transactions: ReturnType<typeof line>[],
    replaceFileImport = false,
  ) =>
    createBudgetTransactionsBulk(userId, {
      transactions,
      ...(replaceFileImport ? { replaceFileImport } : {}),
    } as Parameters<typeof createBudgetTransactionsBulk>[1]);
  const stored = async () =>
    (await getBudgetTransactions(userId, { year: 2026, month: 12 })).map(
      (row) => row.payee,
    );

  it("a line saved before, without its purpose, gets it from Replace import", async () => {
    expect((await save([line()])).created).toHaveLength(1);
    expect(await stored()).toEqual([NAME]);
    // A plain second import leaves the stored row alone.
    expect((await save([line({ full: FULL })])).skipped).toBe(1);
    expect(await stored()).toEqual([NAME]);
    await save([line({ full: FULL })], true);
    expect(await stored()).toEqual([FULL]);
  }, 60_000);

  it("the same file again adds nothing", async () => {
    const again = await save([line({ full: FULL })]);
    expect(again.created).toHaveLength(0);
    expect(again.skipped).toBe(1);
    expect(await stored()).toEqual([FULL]);
  }, 60_000);

  it("a new line is saved with its purpose", async () => {
    const full = "Beispiel Hausverwaltung\nMiete Dezember, Wohnung 4";
    const { created } = await save([
      line({ description: "Beispiel Hausverwaltung", full, amount: 1120 }),
    ]);
    expect(created.map((row) => row.payee)).toEqual([full]);
    expect((await stored()).sort()).toEqual([full, FULL].sort());
  }, 60_000);
});

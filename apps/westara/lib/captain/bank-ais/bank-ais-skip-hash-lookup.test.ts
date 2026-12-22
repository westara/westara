/**
 * AIS identity skip index vs hidden twins. A cleared Holen
 * row stands for another sync line / single create only while it is a sound
 * twin (visible reconcile partner on the same account). Fake DB: the first
 * select is the slot slice, the second the partners by pair id.
 * Synthetic data only (2030, SYNTH).
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/captain/crypto/household-envelope", () => ({
  revealBudgetTransactionRows: async <T>(rows: T[]) => rows,
}));

import { loadAisIdentitySkipIndex } from "@/lib/captain/bank-ais/bank-ais-skip-hash-lookup";
import { budgetActualsSoftIdentityKey } from "@/lib/captain/budget/budget-actuals-identity-shared";
import type { CaptainDb } from "@/lib/db/with-user";

const USER = "00000000-0000-4000-8000-000000000001";
const CARD = "00000000-0000-4000-8000-00000000000c";
const GIRO = "00000000-0000-4000-8000-00000000000a";
const PAIR = "00000000-0000-4000-8000-0000000000aa";
const DATE = "2030-03-14";
const AMOUNT = 12.34;
const IDENT = budgetActualsSoftIdentityKey({
  accountId: CARD,
  date: DATE,
  amount: AMOUNT,
  flow: "expense",
}) as string;

type Partner = { accountId: string; cleared: boolean; transferPairId: string };

function fakeDb(selects: unknown[][]): CaptainDb {
  const queue = [...selects];
  const chain = {
    from: () => chain,
    where: async () => queue.shift() ?? [],
  };
  return { select: () => chain } as unknown as CaptainDb;
}

function hiddenHolenRow(transferPairId: string | null) {
  return {
    id: "00000000-0000-4000-8000-0000000000d1",
    importHash: "bankais:finapi:PA:1000001:2000001",
    payee: "SYNTH SHOP",
    bankPayee: null,
    accountId: CARD,
    date: DATE,
    amount: String(AMOUNT),
    flow: "expense",
    splitRole: null,
    cleared: true,
    transferPairId,
  };
}

async function remintRows(
  pairId: string | null,
  partners: Partner[],
): Promise<number> {
  const row = hiddenHolenRow(pairId);
  const db = fakeDb([[row], [row, ...partners]]);
  const index = await loadAisIdentitySkipIndex(db, USER, [
    { accountId: CARD, date: DATE },
  ]);
  return index.rows.get(IDENT)?.length ?? 0;
}

describe("loadAisIdentitySkipIndex vs hidden twins (S2-1)", () => {
  it("a sound same-account twin still stands for the remint line", async () => {
    expect(
      await remintRows(PAIR, [
        { accountId: CARD, cleared: false, transferPairId: PAIR },
      ]),
    ).toBe(1);
  });

  it("a cross-account drop no longer stands for the remint line", async () => {
    expect(
      await remintRows(PAIR, [
        { accountId: GIRO, cleared: false, transferPairId: PAIR },
      ]),
    ).toBe(0);
  });

  it("an orphan drop (partner gone) no longer stands for the remint line", async () => {
    expect(await remintRows(PAIR, [])).toBe(0);
  });

  it("a drop whose partner is cleared too no longer stands for the remint line", async () => {
    expect(
      await remintRows(PAIR, [
        { accountId: CARD, cleared: true, transferPairId: PAIR },
      ]),
    ).toBe(0);
  });

  it("a hidden row without a pair id no longer stands for the remint line", async () => {
    expect(await remintRows(null, [])).toBe(0);
  });

  it("a visible Holen row still stands for the remint line", async () => {
    const row = { ...hiddenHolenRow(null), cleared: false };
    const index = await loadAisIdentitySkipIndex(fakeDb([[row]]), USER, [
      { accountId: CARD, date: DATE },
    ]);
    expect(index.rows.get(IDENT)).toHaveLength(1);
  });
});

/**
 * Broken hidden twins vs re-import on real Postgres (A1-A7): a cleared
 * hashed row stands for another bank line only while its reconcile partner
 * is visible on the same account. Exact same-hash lines still skip.
 * Preview (import-impact read + analyze) must equal persist.
 * Self-skips without DATABASE_URL. Synthetic data only (2030, SYNTH).
 */
import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/captain/fleet/invalidate-fleet-caches", () => ({
  revalidateFleetBridgeCachesForActorAndOwner: vi.fn(async () => {}),
}));

import {
  analyzeBankCsvDupImpact,
  type BankCsvDupImpactRow,
} from "@/lib/captain/ai/bank-csv-periods-shared";
import { bankCsvImportKeyCandidates } from "@/lib/captain/ai/bank-csv-types-shared";
import {
  createBudgetTransaction,
  createBudgetTransactionsBulk,
  getBudgetTransactions,
} from "@/lib/captain/budget/budget-transactions";
import { withUserDb } from "@/lib/db";
import { budgetTransactions } from "@/lib/db/domain-schema";
import {
  createBankCashAccount,
  deleteTestUser,
  registerEphemeralCaptain,
} from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());
const DATE = "2030-03-14";
const KEEP_DATE = "2030-03-02";
const AMOUNT = 12.34;
const PAYEE =
  "SYNTH STEUERAMT ERSTATT.00000000042 EST-VERANL. 30 EREF: 00000000042 EST-";
const IMPACT_OPTIONS = {
  includeExpenses: true,
  includeIncome: true,
  excludeAccountTransfers: false,
};

function fileRow(description: string, ref?: string): BankCsvDupImpactRow {
  return {
    date: DATE,
    amount: AMOUNT,
    description,
    flow: "expense",
    category: "Groceries",
    ...(ref ? { ref, refSource: "servicer" as const } : {}),
  };
}

function bulkLine(row: BankCsvDupImpactRow, accountId: string) {
  const keys = bankCsvImportKeyCandidates({
    date: row.date,
    amount: row.amount,
    description: row.hashDescription || row.description,
    flow: row.flow,
    ref: row.ref,
    refSource: row.refSource,
    occurrence: row.occurrence,
    accountKeyScope: accountId,
  });
  return {
    date: row.date,
    payee: row.description,
    bankPayee: row.hashDescription || null,
    amount: row.amount,
    flow: row.flow,
    category: row.category,
    accountId,
    importHash: keys.primary,
    legacyImportHash: keys.legacyClaim,
  };
}

type Partner = "sound" | "cross" | "orphan" | "cleared" | "none";

describe.skipIf(!hasDb)("broken hidden twins vs re-import (A1-A7)", () => {
  const userIds: string[] = [];

  afterAll(async () => {
    for (const userId of userIds) await deleteTestUser(userId);
  });

  async function setup(label: string) {
    const captain = await registerEphemeralCaptain(label);
    userIds.push(captain.id);
    const stamp = Date.now();
    const card = await createBankCashAccount(
      captain.id,
      `${label}-c-${stamp}`,
      {
        name: "SYNTH Kreditkartenkonto",
      },
    );
    const giro = await createBankCashAccount(
      captain.id,
      `${label}-g-${stamp}`,
      {
        name: "SYNTH Girokonto",
      },
    );
    return { userId: captain.id, card, giro };
  }

  /** Clear the row with this hash; give it the partner shape asked for. */
  async function hide(
    userId: string,
    importHash: string,
    partner: Partner,
    accounts: { card: string; giro: string },
  ) {
    const pairId = partner === "none" ? null : randomUUID();
    if (partner === "sound" || partner === "cross" || partner === "cleared") {
      const keep = await createBudgetTransaction(userId, {
        date: KEEP_DATE,
        payee: "SYNTH KEEP",
        amount: 99.99,
        flow: "expense",
        category: "Other",
        accountId: partner === "cross" ? accounts.giro : accounts.card,
      });
      await withUserDb(userId, (db) =>
        db
          .update(budgetTransactions)
          .set({ transferPairId: pairId, cleared: partner === "cleared" })
          .where(eq(budgetTransactions.id, keep.id)),
      );
    }
    await withUserDb(userId, (db) =>
      db
        .update(budgetTransactions)
        .set({ cleared: true, transferPairId: pairId })
        .where(
          and(
            eq(budgetTransactions.userId, userId),
            eq(budgetTransactions.importHash, importHash),
          ),
        ),
    );
  }

  async function previewAndSave(
    userId: string,
    accountId: string,
    rows: BankCsvDupImpactRow[],
  ) {
    const existing = await getBudgetTransactions(userId, {
      year: 2030,
      month: 3,
      importImpact: true,
    });
    const impact = analyzeBankCsvDupImpact(rows, existing, {
      ...IMPACT_OPTIONS,
      accountId,
      mergeMode: "add",
    });
    const saved = await createBudgetTransactionsBulk(userId, {
      transactions: rows.map((row) => bulkLine(row, accountId)),
    });
    expect(saved.failed).toBe(0);
    // A7: preview == persist on every fixture.
    expect(impact.newCount).toBe(saved.created.length);
    return { impact, saved };
  }

  async function visibleCount(userId: string): Promise<number> {
    return (await getBudgetTransactions(userId, { year: 2030, month: 3 }))
      .length;
  }

  async function seedCamtDrop(label: string, partner: Partner) {
    const ctx = await setup(label);
    const camt = fileRow("SYNTH SHOP", "SYNTHREF0001");
    const first = await previewAndSave(ctx.userId, ctx.card, [camt]);
    expect(first.saved.created).toHaveLength(1);
    await hide(ctx.userId, bulkLine(camt, ctx.card).importHash, partner, ctx);
    return { ...ctx, camt };
  }

  for (const partner of ["cross", "orphan", "cleared", "none"] as const) {
    it(`A1/A2: refless card line vs ${partner} drop → saves 1 (preview == persist)`, async () => {
      const { userId, card } = await seedCamtDrop(`ct-a12-${partner}`, partner);
      const csv = await previewAndSave(userId, card, [fileRow("SYNTH SHOP")]);
      expect(csv.impact.newCount).toBe(1);
      expect(csv.saved.created).toHaveLength(1);
    }, 60_000);
  }

  it("A3: refless card line vs a sound same-account twin → still skips (C-1 pin)", async () => {
    const { userId, card } = await seedCamtDrop("ct-a3", "sound");
    const csv = await previewAndSave(userId, card, [fileRow("SYNTH SHOP")]);
    expect(csv.impact.newCount).toBe(0);
    expect(csv.saved.created).toHaveLength(0);
    expect(csv.saved.skipped).toBe(1);
  }, 60_000);

  for (const partner of ["sound", "cross", "orphan"] as const) {
    it(`A4: the same CAMT line again vs a ${partner} cleared row → skip, no insert`, async () => {
      const { userId, card, camt } = await seedCamtDrop(
        `ct-a4-${partner}`,
        partner,
      );
      const before = await visibleCount(userId);
      const again = await previewAndSave(userId, card, [camt]);
      expect(again.impact.newCount).toBe(0);
      expect(again.saved.created).toHaveLength(0);
      expect(again.saved.skipped).toBe(1);
      expect(await visibleCount(userId)).toBe(before);
    }, 60_000);
  }

  async function seedHolenDrop(label: string, partner: Partner) {
    const ctx = await setup(label);
    const importHash = "bankais:finapi:PA:1000001:2000001";
    await createBudgetTransaction(ctx.userId, {
      date: DATE,
      payee: PAYEE,
      amount: AMOUNT,
      flow: "expense",
      category: "Other",
      accountId: ctx.card,
      importHash,
    });
    await hide(ctx.userId, importHash, partner, ctx);
    return ctx;
  }

  const holenLine = (accountId: string, importHash: string) => ({
    date: DATE,
    payee: PAYEE,
    amount: AMOUNT,
    flow: "expense" as const,
    category: "Other",
    accountId,
    importHash,
  });

  for (const [partner, created] of [
    ["sound", 0],
    ["cross", 1],
    ["orphan", 1],
  ] as const) {
    it(`A5: Holen content-hash line vs a ${partner} cleared row → ${created} created`, async () => {
      const { userId, card } = await seedHolenDrop(
        `ct-a5c-${partner}`,
        partner,
      );
      const out = await createBudgetTransactionsBulk(userId, {
        transactions: [holenLine(card, "bankais:content:synth-0001")],
      });
      expect(out.failed).toBe(0);
      expect(out.created).toHaveLength(created);
    }, 60_000);

    it(`A5: Holen remint line vs a ${partner} cleared row → ${created} created`, async () => {
      const { userId, card } = await seedHolenDrop(
        `ct-a5r-${partner}`,
        partner,
      );
      const out = await createBudgetTransactionsBulk(userId, {
        transactions: [holenLine(card, "bankais:finapi:PA:1000002:2000002")],
      });
      expect(out.failed).toBe(0);
      expect(out.created).toHaveLength(created);
    }, 60_000);
  }

  it("A6: the same refless file twice vs a broken drop → second run 0 inserts, visible count unchanged", async () => {
    const { userId, card } = await seedCamtDrop("ct-a6", "cross");
    const file = [fileRow("SYNTH SHOP")];
    const first = await previewAndSave(userId, card, file);
    expect(first.saved.created).toHaveLength(1);
    const visible = await visibleCount(userId);
    const second = await previewAndSave(userId, card, file);
    expect(second.saved.created).toHaveLength(0);
    expect(second.impact.newCount).toBe(0);
    expect(await visibleCount(userId)).toBe(visible);
  }, 60_000);
});

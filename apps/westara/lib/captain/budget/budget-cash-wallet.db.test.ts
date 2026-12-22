/**
 * Integration: Bargeld service household isolation + undo safety (0170).
 * Skips when DATABASE_URL is unset. Synthetic captains "Mara" and "Tom" only.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({
  revalidateTag: () => undefined,
  revalidatePath: () => undefined,
  unstable_cache: (fn: unknown) => fn,
}));

const hasDb = Boolean(process.env.DATABASE_URL?.trim());

describe.skipIf(!hasDb)("Bargeld service (0170)", () => {
  let mara: { id: string };
  let tom: { id: string };
  let giro = "";
  let wallet = "";
  let linkId = "";
  let handRuleId = "";

  beforeAll(async () => {
    const helpers = await import("@/test/db/integration-helpers");
    const { withUserDb } = await import("@/lib/db");
    const { budgetRules, budgetTransactions } = await import(
      "@/lib/db/domain-schema"
    );
    const { cashWalletLinks } = await import("@/lib/db/cash-wallet-schema");
    mara = await helpers.registerEphemeralCaptain("cash-mara");
    tom = await helpers.registerEphemeralCaptain("cash-tom");
    giro = await helpers.createBankCashAccount(mara.id, `giro-${Date.now()}`, {
      name: "Vitest Giro",
    });
    wallet = await helpers.createBankCashAccount(
      mara.id,
      `wallet-${Date.now()}`,
      {
        name: "Vitest Portemonnaie",
      },
    );
    await withUserDb(mara.id, async (db) => {
      await db.insert(budgetTransactions).values({
        userId: mara.id,
        accountId: giro,
        date: new Date().toISOString().slice(0, 10),
        payee: "Sparkasse",
        bankPayee: "Bargeldauszahlung GA 12345678",
        amount: "100.00",
        flow: "expense",
        category: "Miscellaneous",
      });
      const [rule] = await db
        .insert(budgetRules)
        .values({
          userId: mara.id,
          payeeContains: "bargeldauszahlung",
          category: "Account transfer",
          flow: "expense",
          destinationAccountId: wallet,
        })
        .returning({ id: budgetRules.id });
      handRuleId = rule?.id ?? "";
      const [link] = await db
        .insert(cashWalletLinks)
        .values({
          userId: mara.id,
          bankAccountId: giro,
          walletAccountId: wallet,
          applyFrom: new Date().toISOString().slice(0, 10),
          walletCreated: false,
          createdRuleIds: [],
        })
        .returning({ id: cashWalletLinks.id });
      linkId = link?.id ?? "";
    });
  }, 60_000);

  afterAll(async () => {
    if (!hasDb) return;
    const { deleteTestUser } = await import("@/test/db/integration-helpers");
    for (const id of [mara?.id, tom?.id]) {
      if (id) await deleteTestUser(id).catch(() => undefined);
    }
  });

  it("Tom's overview never shows Mara's wallet, slips or setup", async () => {
    const { loadCashOverview } = await import(
      "@/lib/captain/budget/budget-cash-wallet"
    );
    const seen = await loadCashOverview(tom.id, { kind: "me" });
    expect(seen.wallets).toEqual([]);
    expect(seen.open).toEqual([]);
    expect(seen.setup).toEqual([]);
    const own = await loadCashOverview(mara.id, { kind: "me" });
    expect(own.wallets.map((row) => row.id)).toEqual([wallet]);
  });

  it("Tom can't link Mara's bank account or undo Mara's link", async () => {
    const { createCashWalletLink, undoCashWalletLink } = await import(
      "@/lib/captain/budget/budget-cash-wallet"
    );
    await expect(
      createCashWalletLink(tom.id, { bankAccountId: giro }, { kind: "me" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      undoCashWalletLink(tom.id, { linkId }, { kind: "me" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("undo keeps an existing wallet and hand-made rules", async () => {
    const { undoCashWalletLink } = await import(
      "@/lib/captain/budget/budget-cash-wallet"
    );
    const { withUserDb } = await import("@/lib/db");
    const { accounts, budgetRules } = await import("@/lib/db/domain-schema");
    const { eq } = await import("drizzle-orm");
    await undoCashWalletLink(mara.id, { linkId }, { kind: "me" });
    const [walletRows, ruleRows] = await withUserDb(mara.id, (db) =>
      Promise.all([
        db
          .select({ id: accounts.id })
          .from(accounts)
          .where(eq(accounts.id, wallet)),
        db
          .select({ id: budgetRules.id })
          .from(budgetRules)
          .where(eq(budgetRules.id, handRuleId)),
      ]),
    );
    expect(walletRows).toHaveLength(1);
    expect(ruleRows).toHaveLength(1);
  });
});

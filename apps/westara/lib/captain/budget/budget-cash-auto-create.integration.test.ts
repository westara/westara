import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({
  revalidateTag: () => undefined,
  revalidatePath: () => undefined,
  unstable_cache: (fn: unknown) => fn,
}));

vi.mock("next-intl/server", () => ({
  getTranslations: async () => (key: string) => key,
}));

const hasDb = Boolean(process.env.DATABASE_URL);

function berlinToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(
    new Date(),
  );
}

async function giroWithSlip(userId: string, attribution?: "joint") {
  const helpers = await import("@/test/db/integration-helpers");
  const { withUserDb } = await import("@/lib/db");
  const { accounts, budgetTransactions } = await import(
    "@/lib/db/domain-schema"
  );
  const { eq } = await import("drizzle-orm");
  const giro = await helpers.createBankCashAccount(userId, `g-${Date.now()}`, {
    name: "Vitest Giro",
  });
  await withUserDb(userId, async (db) => {
    if (attribution) {
      await db
        .update(accounts)
        .set({ attribution })
        .where(eq(accounts.id, giro));
    }
    await db.insert(budgetTransactions).values({
      userId,
      accountId: giro,
      date: berlinToday(),
      payee: "Sparkasse",
      bankPayee: "Bargeldauszahlung GA 12345678",
      amount: "120.00",
      flow: "expense",
      category: "Miscellaneous",
    });
  });
  return giro;
}

async function walletRows(userId: string) {
  const { withUserDb } = await import("@/lib/db");
  const { accounts } = await import("@/lib/db/domain-schema");
  const { and, eq } = await import("drizzle-orm");
  return withUserDb(userId, (db) =>
    db
      .select({
        id: accounts.id,
        cashOrigin: accounts.cashOrigin,
        isPortemonnaie: accounts.isPortemonnaie,
      })
      .from(accounts)
      .where(
        and(eq(accounts.userId, userId), eq(accounts.isPortemonnaie, true)),
      ),
  );
}

describe.skipIf(!hasDb)(
  "Portemonnaie is created from the offer, not from a withdrawal (flag on)",
  () => {
    const users: string[] = [];
    const prevFlag = process.env.PORTEMONNAIE_COMING_ENABLED;

    afterAll(async () => {
      if (prevFlag === undefined)
        delete process.env.PORTEMONNAIE_COMING_ENABLED;
      else process.env.PORTEMONNAIE_COMING_ENABLED = prevFlag;
      if (!hasDb) return;
      const { deleteTestUser } = await import("@/test/db/integration-helpers");
      for (const id of users) await deleteTestUser(id).catch(() => undefined);
    });

    it("an ATM slip stays an offer until the captain creates the wallet", async () => {
      process.env.PORTEMONNAIE_COMING_ENABLED = "true";
      const helpers = await import("@/test/db/integration-helpers");
      const { loadCashOverview } = await import(
        "@/lib/captain/budget/budget-cash-wallet"
      );
      const user = await helpers.registerEphemeralCaptain("s4e");
      users.push(user.id);
      const giro = await giroWithSlip(user.id);
      const view = await loadCashOverview(user.id, { kind: "me" });
      expect(view.wallets).toHaveLength(0);
      expect(view.setup.map((offer) => offer.bankAccountId)).toContain(giro);
      expect(await walletRows(user.id)).toHaveLength(0);
    }, 60_000);

    it("origin auto still shows the explainer once, never after dismissal", async () => {
      process.env.PORTEMONNAIE_COMING_ENABLED = "true";
      const helpers = await import("@/test/db/integration-helpers");
      const { dismissCashExplainer } = await import(
        "@/lib/captain/budget/budget-cash-auto-create"
      );
      const { createCashWalletLink, loadCashOverview } = await import(
        "@/lib/captain/budget/budget-cash-wallet"
      );
      const user = await helpers.registerEphemeralCaptain("s4a-auto");
      users.push(user.id);
      const giro = await giroWithSlip(user.id);
      await createCashWalletLink(
        user.id,
        { bankAccountId: giro },
        { kind: "me" },
        { origin: "auto" },
      );
      const rows = await walletRows(user.id);
      expect(rows).toHaveLength(1);
      expect(rows[0]?.cashOrigin).toBe("auto");
      const before = await loadCashOverview(user.id, { kind: "me" });
      expect(before.wallets[0]?.firstExplainer).toBe(true);
      await dismissCashExplainer(user.id, rows[0]?.id ?? "");
      const after = await loadCashOverview(user.id, { kind: "me" });
      expect(after.wallets[0]?.firstExplainer).toBeUndefined();
    }, 60_000);

    it("S4-a: a manual wallet created on the withdrawal day never carries the explainer", async () => {
      process.env.PORTEMONNAIE_COMING_ENABLED = "true";
      const helpers = await import("@/test/db/integration-helpers");
      const { createCashWalletLink, loadCashOverview } = await import(
        "@/lib/captain/budget/budget-cash-wallet"
      );
      const user = await helpers.registerEphemeralCaptain("s4a-manual");
      users.push(user.id);
      const giro = await giroWithSlip(user.id);
      await createCashWalletLink(
        user.id,
        { bankAccountId: giro },
        { kind: "me" },
      );
      expect((await walletRows(user.id))[0]?.cashOrigin).toBe("manual");
      const view = await loadCashOverview(user.id, { kind: "me" });
      expect(view.wallets[0]?.firstExplainer).toBeUndefined();
    }, 60_000);

    it("a withdrawal on a joint Giro is offered and does not create a wallet", async () => {
      process.env.PORTEMONNAIE_COMING_ENABLED = "true";
      const helpers = await import("@/test/db/integration-helpers");
      const { loadCashOverview } = await import(
        "@/lib/captain/budget/budget-cash-wallet"
      );
      const user = await helpers.registerEphemeralCaptain("s4d");
      users.push(user.id);
      const giro = await giroWithSlip(user.id, "joint");
      const view = await loadCashOverview(user.id, { kind: "me" });
      expect(view.setup.map((offer) => offer.bankAccountId)).toContain(giro);
      expect(view.wallets).toHaveLength(0);
      expect(await walletRows(user.id)).toHaveLength(0);
    }, 60_000);
  },
);

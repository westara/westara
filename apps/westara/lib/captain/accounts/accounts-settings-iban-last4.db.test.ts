/**
 * Account edit must not clear a stored ibanLast4 (last4-only rows, `iban` null).
 * Server contract: an omitted `iban` keeps both columns; an explicit `iban: null`
 * is the clear path (sent by the form only when the user empties a filled field
 * or moves a cash account to a non-bank type; see accountIbanPayload).
 * Skips when DATABASE_URL is unset. Synthetic captains only.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({
  revalidateTag: () => undefined,
  revalidatePath: () => undefined,
  unstable_cache: (fn: unknown) => fn,
}));

const hasDb = Boolean(process.env.DATABASE_URL?.trim());

describe.skipIf(!hasDb)("account edit keeps ibanLast4", () => {
  let userId = "";
  let accountId = "";

  async function stored() {
    const { withUserDb } = await import("@/lib/db");
    const { accounts } = await import("@/lib/db/domain-schema");
    const { eq } = await import("drizzle-orm");
    const [row] = await withUserDb(userId, (db) =>
      db
        .select({
          iban: accounts.iban,
          ibanLast4: accounts.ibanLast4,
          name: accounts.name,
          householdId: accounts.householdId,
        })
        .from(accounts)
        .where(eq(accounts.id, accountId)),
    );
    return row;
  }

  async function seedLast4Only() {
    const { withUserDb } = await import("@/lib/db");
    const { accounts } = await import("@/lib/db/domain-schema");
    const { eq } = await import("drizzle-orm");
    await withUserDb(userId, (db) =>
      db
        .update(accounts)
        .set({ iban: null, ibanLast4: "3000", institutionName: "Testbank" })
        .where(eq(accounts.id, accountId)),
    );
  }

  beforeAll(async () => {
    const helpers = await import("@/test/db/integration-helpers");
    userId = (await helpers.registerEphemeralCaptain("iban-last4-edit")).id;
    accountId = await helpers.createBankCashAccount(
      userId,
      `l4-${Date.now()}`,
      {
        name: "Giro",
      },
    );
  });

  afterAll(async () => {
    const helpers = await import("@/test/db/integration-helpers");
    if (userId) await helpers.deleteTestUser(userId);
  });

  it("rename without iban in the patch keeps ibanLast4", {
    timeout: 60_000,
  }, async () => {
    const { updateAccountSettings } = await import(
      "@/lib/captain/accounts/accounts-settings-write"
    );
    await seedLast4Only();
    await updateAccountSettings(userId, accountId, { name: "Giro neu" });
    expect(await stored()).toMatchObject({
      name: "Giro neu",
      ibanLast4: "3000",
      iban: null,
    });
  });

  it("repro of the old form payload: iban null clears ibanLast4 (explicit clear path)", {
    timeout: 60_000,
  }, async () => {
    const { updateAccountSettings } = await import(
      "@/lib/captain/accounts/accounts-settings-write"
    );
    await seedLast4Only();
    await updateAccountSettings(userId, accountId, {
      name: "Giro",
      iban: null,
    });
    expect((await stored())?.ibanLast4).toBeNull();
  });

  it("a newly entered IBAN replaces ibanLast4 and stores the full IBAN sealed", {
    timeout: 60_000,
  }, async () => {
    const { updateAccountSettings } = await import(
      "@/lib/captain/accounts/accounts-settings-write"
    );
    const { revealStoredAccountIban } = await import(
      "@/lib/captain/accounts/accounts-iban-match"
    );
    const { bookEnvelopeEnabled, isBookFieldCiphertext } = await import(
      "@/lib/crypto/book-envelope-core"
    );
    await seedLast4Only();
    const dto = await updateAccountSettings(userId, accountId, {
      iban: "de02 1203 0000 0000 2020 51",
    });
    expect(dto?.iban).toBeNull();
    expect(JSON.stringify(dto)).not.toContain("DE02120300000000202051");
    const row = await stored();
    expect(row?.ibanLast4).toBe("2051");
    expect(row?.iban).toBeTruthy();
    // Sealed when the book envelope is configured, else legacy plaintext.
    if (bookEnvelopeEnabled()) {
      expect(isBookFieldCiphertext(row?.iban)).toBe(true);
    }
    expect(
      await revealStoredAccountIban({
        householdId: row?.householdId ?? null,
        iban: row?.iban ?? null,
      }),
    ).toBe("DE02120300000000202051");
  });

  it("clearing the IBAN clears both the full IBAN and ibanLast4", {
    timeout: 60_000,
  }, async () => {
    const { updateAccountSettings } = await import(
      "@/lib/captain/accounts/accounts-settings-write"
    );
    await updateAccountSettings(userId, accountId, {
      iban: "DE02120300000000202051",
    });
    await updateAccountSettings(userId, accountId, { iban: "" });
    expect(await stored()).toMatchObject({ ibanLast4: null, iban: null });
  });
});

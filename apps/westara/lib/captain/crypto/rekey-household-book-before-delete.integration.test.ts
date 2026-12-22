import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  getHouseholdBookDek,
  revealBudgetTransactionRows,
  revealRowsAccountBookFields,
} from "@/lib/captain/crypto/household-envelope";
import {
  HouseholdBookRekeyError,
  rekeyHouseholdBookBeforeDelete,
} from "@/lib/captain/crypto/rekey-household-book-before-delete";
import { encryptBookField } from "@/lib/crypto/book-envelope-core";
import { withOwnerDb, withServiceDb } from "@/lib/db";
import {
  accounts,
  budgetTransactions,
  householdMembers,
  households,
} from "@/lib/db/domain-schema";
import { ensurePersonalHousehold } from "@/lib/entitlements/household";
import { deleteHousehold } from "@/lib/household/member-actions";
import { createEphemeralCaptainTracker } from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());
const tenants = createEphemeralCaptainTracker();
const bookKey = Buffer.alloc(32, 11).toString("base64");
let previousBookKey: string | undefined;

describe.skipIf(!hasDb)("rekey household book before delete", () => {
  beforeAll(() => {
    previousBookKey = process.env.BOOK_SECRETS_KEY;
    process.env.BOOK_SECRETS_KEY = bookKey;
  });

  afterAll(async () => {
    if (previousBookKey === undefined) delete process.env.BOOK_SECRETS_KEY;
    else process.env.BOOK_SECRETS_KEY = previousBookKey;
    await tenants.cleanup();
  });

  it("keeps sealed notes and payee readable after disband", async () => {
    const owner = await tenants.register("rekey-owner");
    const partner = await tenants.register("rekey-partner");
    const shared = await ensurePersonalHousehold(
      owner.id,
      "Vitest Rekey Household",
    );
    const partnerShell = await ensurePersonalHousehold(
      partner.id,
      "Vitest Partner Shell",
    );

    await withOwnerDb(async (db) => {
      await db.insert(householdMembers).values({
        householdId: shared.id,
        userId: partner.id,
        role: "member",
      });
    });

    const dek = await getHouseholdBookDek(shared.id);
    if (!dek) throw new Error("expected a household book key");
    const ownerNotes = encryptBookField("owner-note", dek, shared.id);
    const partnerNotes = encryptBookField("partner-note", dek, shared.id);
    const partnerPayee = encryptBookField("REWE", dek, shared.id);

    const ownerAccountId = await withOwnerDb(async (db) => {
      const [account] = await db
        .insert(accounts)
        .values({
          userId: owner.id,
          householdId: shared.id,
          name: "Owner Giro",
          slug: `rekey-owner-${owner.id.slice(0, 8)}`,
          notes: ownerNotes,
        })
        .returning({ id: accounts.id });
      return account.id;
    });

    const partnerAccountId = await withOwnerDb(async (db) => {
      const [account] = await db
        .insert(accounts)
        .values({
          userId: partner.id,
          householdId: shared.id,
          name: "Partner Giro",
          slug: `rekey-partner-${partner.id.slice(0, 8)}`,
          notes: partnerNotes,
        })
        .returning({ id: accounts.id });
      await db.insert(budgetTransactions).values({
        userId: partner.id,
        accountId: account.id,
        date: "2026-09-01",
        payee: partnerPayee,
        amount: "12.00",
        flow: "expense",
        category: "groceries",
      });
      return account.id;
    });

    await deleteHousehold({
      actorUserId: owner.id,
      householdId: shared.id,
      confirmName: shared.name,
    });

    const [ownerShell] = await withOwnerDb(async (db) =>
      db
        .select({ id: households.id, name: households.name })
        .from(households)
        .where(eq(households.ownerId, owner.id)),
    );
    expect(ownerShell?.id).toBeTruthy();
    expect(ownerShell?.id).not.toBe(shared.id);
    expect(ownerShell?.name).toBe("Personal Household");

    const [ownerAccount] = await withOwnerDb(async (db) =>
      db
        .select({
          householdId: accounts.householdId,
          notes: accounts.notes,
        })
        .from(accounts)
        .where(eq(accounts.id, ownerAccountId)),
    );
    expect(ownerAccount?.householdId).toBe(ownerShell?.id);
    expect(ownerAccount?.notes).not.toBe(ownerNotes);
    const [ownerRevealed] = await revealRowsAccountBookFields([
      {
        householdId: ownerAccount?.householdId,
        notes: ownerAccount?.notes,
      },
    ]);
    expect(ownerRevealed?.notes).toBe("owner-note");

    const [partnerAccount] = await withOwnerDb(async (db) =>
      db
        .select({
          householdId: accounts.householdId,
          notes: accounts.notes,
        })
        .from(accounts)
        .where(eq(accounts.id, partnerAccountId)),
    );
    expect(partnerAccount?.householdId).toBe(partnerShell.id);
    const [partnerRevealed] = await revealRowsAccountBookFields([
      {
        householdId: partnerAccount?.householdId,
        notes: partnerAccount?.notes,
      },
    ]);
    expect(partnerRevealed?.notes).toBe("partner-note");

    const [payeeRow] = await withOwnerDb(async (db) =>
      db
        .select({
          accountId: budgetTransactions.accountId,
          payee: budgetTransactions.payee,
        })
        .from(budgetTransactions)
        .where(eq(budgetTransactions.userId, partner.id)),
    );
    expect(payeeRow?.payee).not.toBe(partnerPayee);
    const [revealedPayee] = await revealBudgetTransactionRows([
      { accountId: payeeRow?.accountId, payee: payeeRow?.payee },
    ]);
    expect(revealedPayee?.payee).toBe("REWE");

    const [gone] = await withOwnerDb(async (db) =>
      db
        .select({ id: households.id })
        .from(households)
        .where(eq(households.id, shared.id)),
    );
    expect(gone).toBeUndefined();
  });

  it("refuses disband when the book key is missing and a DEK is wrapped", async () => {
    const owner = await tenants.register("rekey-blocked-owner");
    const partner = await tenants.register("rekey-blocked-partner");
    const shared = await ensurePersonalHousehold(
      owner.id,
      "Vitest Rekey Blocked",
    );
    await withOwnerDb(async (db) => {
      await db.insert(householdMembers).values({
        householdId: shared.id,
        userId: partner.id,
        role: "member",
      });
    });
    const dek = await getHouseholdBookDek(shared.id);
    if (!dek) throw new Error("expected a household book key");

    delete process.env.BOOK_SECRETS_KEY;
    try {
      await expect(
        deleteHousehold({
          actorUserId: owner.id,
          householdId: shared.id,
          confirmName: shared.name,
        }),
      ).rejects.toBeInstanceOf(HouseholdBookRekeyError);
    } finally {
      process.env.BOOK_SECRETS_KEY = bookKey;
    }

    const [stillThere] = await withOwnerDb(async (db) =>
      db
        .select({ id: households.id })
        .from(households)
        .where(eq(households.id, shared.id)),
    );
    expect(stillThere?.id).toBe(shared.id);
  });

  it("moves a partner's sealed notes when the owner account is deleted", async () => {
    const owner = await tenants.register("rekey-depart-owner");
    const partner = await tenants.register("rekey-depart-partner");
    const shared = await ensurePersonalHousehold(
      owner.id,
      "Vitest Rekey Depart",
    );
    const partnerShell = await ensurePersonalHousehold(
      partner.id,
      "Vitest Depart Partner",
    );
    await withOwnerDb(async (db) => {
      await db.insert(householdMembers).values({
        householdId: shared.id,
        userId: partner.id,
        role: "member",
      });
    });
    const dek = await getHouseholdBookDek(shared.id);
    if (!dek) throw new Error("expected a household book key");
    const ownerNotes = encryptBookField("owner-stays", dek, shared.id);
    const partnerNotes = encryptBookField("partner-moves", dek, shared.id);

    const ownerAccountId = await withOwnerDb(async (db) => {
      const [account] = await db
        .insert(accounts)
        .values({
          userId: owner.id,
          householdId: shared.id,
          name: "Depart Owner",
          slug: `rekey-depart-owner-${owner.id.slice(0, 8)}`,
          notes: ownerNotes,
        })
        .returning({ id: accounts.id });
      return account.id;
    });
    const partnerAccountId = await withOwnerDb(async (db) => {
      const [account] = await db
        .insert(accounts)
        .values({
          userId: partner.id,
          householdId: shared.id,
          name: "Depart Partner",
          slug: `rekey-depart-partner-${partner.id.slice(0, 8)}`,
          notes: partnerNotes,
        })
        .returning({ id: accounts.id });
      return account.id;
    });

    await withServiceDb(async (db) => {
      await db.transaction(async (tx) => {
        await rekeyHouseholdBookBeforeDelete(tx, {
          householdId: shared.id,
          departingUserId: owner.id,
        });
      });
    });

    const [ownerAccount] = await withOwnerDb(async (db) =>
      db
        .select({
          householdId: accounts.householdId,
          notes: accounts.notes,
        })
        .from(accounts)
        .where(eq(accounts.id, ownerAccountId)),
    );
    expect(ownerAccount?.householdId).toBeNull();
    expect(ownerAccount?.notes).toBe(ownerNotes);

    const [partnerAccount] = await withOwnerDb(async (db) =>
      db
        .select({
          householdId: accounts.householdId,
          notes: accounts.notes,
        })
        .from(accounts)
        .where(eq(accounts.id, partnerAccountId)),
    );
    expect(partnerAccount?.householdId).toBe(partnerShell.id);
    const [partnerRevealed] = await revealRowsAccountBookFields([
      {
        householdId: partnerAccount?.householdId,
        notes: partnerAccount?.notes,
      },
    ]);
    expect(partnerRevealed?.notes).toBe("partner-moves");

    const ownerShells = await withOwnerDb(async (db) =>
      db
        .select({ id: households.id })
        .from(households)
        .where(eq(households.ownerId, owner.id)),
    );
    expect(ownerShells.map((row) => row.id)).toEqual([shared.id]);
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const keys = vi.hoisted(() => ({
  householdByUser: new Map<string, string>(),
  dek: null as Buffer | null,
}));

/** DB lookups are faked; seal and reveal use the real book envelope core. */
vi.mock("@/lib/captain/crypto/household-envelope", async () => {
  const core = await import("@/lib/crypto/book-envelope-core");
  return {
    isBookFieldCiphertext: core.isBookFieldCiphertext,
    revealBookField: core.revealBookField,
    encryptHouseholdBookFieldWithDek: (
      householdId: string,
      dek: Buffer | null,
      plaintext: string | null | undefined,
    ) => {
      const value = plaintext?.trim() || null;
      if (!value) return null;
      if (!dek) return value;
      return core.encryptBookField(value, dek, householdId);
    },
    getBookHouseholdIdForUser: vi.fn(
      async (userId: string) => keys.householdByUser.get(userId) ?? null,
    ),
    getHouseholdBookDek: vi.fn(async () => keys.dek),
    loadUserBookHouseholdIdMap: vi.fn(async (userIds: readonly string[]) => {
      const out = new Map<string, string>();
      for (const id of userIds) {
        const householdId = keys.householdByUser.get(id);
        if (householdId) out.set(id, householdId);
      }
      return out;
    }),
    loadHouseholdBookDekMap: vi.fn(async (ids: readonly string[]) => {
      const out = new Map<string, Buffer>();
      if (keys.dek) for (const id of ids) out.set(id, keys.dek);
      return out;
    }),
  };
});

import {
  getBookHouseholdIdForUser,
  loadUserBookHouseholdIdMap,
} from "@/lib/captain/crypto/household-envelope";
import {
  BOOK_FIELD_PREFIX,
  encryptBookField,
  mintBookDek,
} from "@/lib/crypto/book-envelope-core";
import {
  loadBudgetEntryNotesSealer,
  revealBudgetEntryNotes,
  sealBudgetEntryNotes,
} from "./budget-entry-notes-crypto";
import {
  BUDGET_BANK_CSV_LEGACY_ENTRY_NOTES,
  BUDGET_LEGACY_MIGRATION_NOTES,
  BUDGET_TRANSACTION_ROLLUP_NOTES,
  isBudgetTransactionRollupEntry,
} from "./budget-rollup-shared";

const USER = "11111111-1111-4111-8111-111111111111";
const HOUSEHOLD = "22222222-2222-4222-8222-222222222222";

beforeEach(() => {
  keys.householdByUser = new Map([[USER, HOUSEHOLD]]);
  keys.dek = mintBookDek();
  vi.mocked(getBookHouseholdIdForUser).mockClear();
  vi.mocked(loadUserBookHouseholdIdMap).mockClear();
});

describe("sealBudgetEntryNotes", () => {
  it("stores a captain's plan note with the enc:book:v1: prefix", async () => {
    const sealed = await sealBudgetEntryNotes(USER, "Kita fee goes up in May");
    expect(sealed).toMatch(new RegExp(`^${BOOK_FIELD_PREFIX}`));
    expect(sealed).not.toContain("Kita");
  });

  it.each([null, undefined, ""])(
    "leaves %j unchanged without a key lookup",
    async (notes) => {
      expect(await sealBudgetEntryNotes(USER, notes)).toBe(notes ?? null);
      expect(getBookHouseholdIdForUser).not.toHaveBeenCalled();
    },
  );

  it.each([
    BUDGET_TRANSACTION_ROLLUP_NOTES,
    BUDGET_LEGACY_MIGRATION_NOTES,
    BUDGET_BANK_CSV_LEGACY_ENTRY_NOTES,
    "qa-synthetic-marketplace",
  ])("keeps the system marker %j plaintext", async (marker) => {
    expect(await sealBudgetEntryNotes(USER, marker)).toBe(marker);
  });

  it("keeps rollup detection working after a seal pass", async () => {
    const notes = await sealBudgetEntryNotes(
      USER,
      BUDGET_TRANSACTION_ROLLUP_NOTES,
    );
    expect(
      isBudgetTransactionRollupEntry({
        entryKind: "variable",
        recurrence: "",
        notes,
      }),
    ).toBe(true);
  });

  it("does not seal a note twice", async () => {
    const once = await sealBudgetEntryNotes(USER, "Holiday");
    expect(await sealBudgetEntryNotes(USER, once)).toBe(once);
  });

  it("keeps plaintext when the user has no book household", async () => {
    keys.householdByUser.clear();
    expect(await sealBudgetEntryNotes(USER, "Holiday")).toBe("Holiday");
  });

  it("keeps plaintext when no book key is configured (self-host without key)", async () => {
    keys.dek = null;
    expect(await sealBudgetEntryNotes(USER, "Holiday")).toBe("Holiday");
  });

  it("loads the key once for a batch sealer", async () => {
    const seal = await loadBudgetEntryNotesSealer(USER);
    const a = seal("A");
    const b = seal("B");
    expect(a).toMatch(new RegExp(`^${BOOK_FIELD_PREFIX}`));
    expect(b).toMatch(new RegExp(`^${BOOK_FIELD_PREFIX}`));
    expect(seal(null)).toBeNull();
    expect(seal(BUDGET_TRANSACTION_ROLLUP_NOTES)).toBe(
      BUDGET_TRANSACTION_ROLLUP_NOTES,
    );
    expect(getBookHouseholdIdForUser).toHaveBeenCalledTimes(1);
  });
});

describe("revealBudgetEntryNotes", () => {
  it("decrypts a sealed note back to plaintext", async () => {
    const sealed = await sealBudgetEntryNotes(USER, "Kita fee goes up in May");
    const [row] = await revealBudgetEntryNotes([
      { id: "a", userId: USER, notes: sealed },
    ]);
    expect(row?.notes).toBe("Kita fee goes up in May");
  });

  it("reads a legacy plaintext row unchanged, with no key lookup", async () => {
    const rows = [
      { id: "a", userId: USER, notes: "Old plain note" },
      { id: "b", userId: USER, notes: null },
      { id: "c", userId: USER, notes: "" },
      { id: "d", userId: USER, notes: BUDGET_TRANSACTION_ROLLUP_NOTES },
    ];
    const out = await revealBudgetEntryNotes(rows);
    expect(out).toEqual(rows);
    expect(loadUserBookHouseholdIdMap).not.toHaveBeenCalled();
  });

  it("mixes sealed and legacy rows in one read", async () => {
    const sealed = await sealBudgetEntryNotes(USER, "Sealed");
    const out = await revealBudgetEntryNotes([
      { userId: USER, notes: sealed },
      { userId: USER, notes: "Legacy" },
      { userId: USER, notes: null },
    ]);
    expect(out.map((row) => row.notes)).toEqual(["Sealed", "Legacy", null]);
  });

  it("uses the fallback user when the select left out userId", async () => {
    const sealed = await sealBudgetEntryNotes(USER, "Sealed");
    const [row] = await revealBudgetEntryNotes([{ notes: sealed }], USER);
    expect(row?.notes).toBe("Sealed");
  });

  it("fails soft (null, never ciphertext) when the note will not decrypt", async () => {
    const foreign = encryptBookField("Other key", mintBookDek(), HOUSEHOLD);
    const [row] = await revealBudgetEntryNotes([
      { userId: USER, notes: foreign },
    ]);
    expect(row?.notes).toBeNull();
  });
});

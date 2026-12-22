import { describe, expect, it } from "vitest";

import {
  type PortemonnaieMergeRow,
  planPortemonnaieMerge,
} from "../../../../../scripts/merge-portemonnaie-duplicates-shared";

function row(
  extra: Partial<PortemonnaieMergeRow> &
    Pick<PortemonnaieMergeRow, "id" | "name">,
): PortemonnaieMergeRow {
  return {
    userId: "user-a",
    displayName: "Household A",
    ownerLabel: "Alex",
    currency: "EUR",
    isPortemonnaie: false,
    linkedWallet: false,
    openBanking: false,
    createdAt: "2026-10-06T00:00:00.000Z",
    txCount: 0,
    bookingCount: 0,
    ...extra,
  };
}

describe("planPortemonnaieMerge", () => {
  it("leaves Giro and open-banking books alone and does not promote Bargeld", () => {
    const plan = planPortemonnaieMerge([
      row({ id: "giro", name: "Giro Nord", bookingCount: 10 }),
      row({ id: "tages", name: "Tagesgeld A" }),
      row({ id: "bauspar", name: "Bausparvertrag A" }),
      row({ id: "lvm", name: "LVM Vermögensverwaltung" }),
      row({
        id: "revolut",
        name: "MB · Revolut · 5518",
        openBanking: false,
      }),
      row({
        id: "connected",
        name: "Giro Schrift",
        openBanking: true,
      }),
      row({
        id: "bargeld",
        name: "Bargeld",
        ownerLabel: "Sam",
        txCount: 1,
        bookingCount: 2,
      }),
    ]);
    expect(plan.mergeGroups).toEqual([]);
    expect(plan.duplicateWallets).toBe(0);
    expect(plan.transactionsToMove).toBe(0);
    expect(plan.unflaggedBargeldNotPromoted).toBe(1);
    expect(plan.bankBooksExcluded).toBeGreaterThan(0);
    expect(plan.openBankingExcluded).toBe(1);
    expect(plan.owners.map((owner) => owner.ownerLabel)).toEqual(["Alex"]);
    expect(plan.owners[0]?.bankBooks).toBe(5);
  });

  it("merges two flagged EUR wallets, keeps the older one, and sums the moves", () => {
    const plan = planPortemonnaieMerge([
      row({
        id: "new",
        name: "Portemonnaie",
        isPortemonnaie: true,
        createdAt: "2026-10-08T00:00:00.000Z",
        txCount: 2,
        bookingCount: 1,
      }),
      row({
        id: "old",
        name: "Wallet",
        isPortemonnaie: true,
        createdAt: "2026-10-01T00:00:00.000Z",
        txCount: 4,
        bookingCount: 3,
      }),
      row({
        id: "chf",
        name: "Bargeld Franken",
        currency: "CHF",
        isPortemonnaie: true,
      }),
    ]);
    expect(plan.duplicateWallets).toBe(1);
    expect(plan.mergeGroups).toEqual([
      {
        userId: "user-a",
        survivorId: "old",
        dropIds: ["new"],
        transactionsToMove: 2,
        bookingsToMove: 1,
      },
    ]);
    expect(plan.flaggedEur).toBe(2);
  });
});

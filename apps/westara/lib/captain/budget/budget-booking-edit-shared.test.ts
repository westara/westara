import { describe, expect, it } from "vitest";

import {
  budgetBookingEditPayee,
  composeBudgetBookingEditPayee,
  repairHandEnteredPayee,
} from "@/lib/captain/budget/budget-booking-edit-shared";
import { cleanPayeeDisplayName } from "@/lib/captain/budget/derive-card-merchant-shared";

const PENSION = "Rente Max Beispiel, incl. ZVK 1/4 Jährl. 123 €";
const PENSION_HEAD = "Rente Max Beispiel, incl. ZVK 1";
const PENSION_TAIL = "4 Jährl. 123 €";

describe("repairHandEnteredPayee", () => {
  it("folds a quarterly fraction the slip cutter split off", () => {
    expect(repairHandEnteredPayee(`${PENSION_HEAD}\n${PENSION_TAIL}`)).toBe(
      PENSION,
    );
  });

  it("drops a fraction tail the captain already typed back into the name", () => {
    expect(repairHandEnteredPayee(`${PENSION}\n${PENSION_TAIL}`)).toBe(PENSION);
  });

  it("folds a street slash the cutter split on a hand-entered name", () => {
    expect(repairHandEnteredPayee("ALDI SE + CO. KG\nMUSTERSTR. 49")).toBe(
      "ALDI SE + CO. KG/MUSTERSTR. 49",
    );
  });

  it("restores a sagt-danke slip with a period, not a slash", () => {
    expect(repairHandEnteredPayee("REWE SAGT DANKE\n40000001/Musterweg")).toBe(
      "REWE SAGT DANKE. 40000001/Musterweg",
    );
  });

  it("keeps a name that was never split", () => {
    expect(repairHandEnteredPayee(PENSION)).toBe(PENSION);
  });
});

describe("budgetBookingEditPayee", () => {
  it("hides Bankvermerk on a hand-entered row", () => {
    expect(
      budgetBookingEditPayee({
        payee: `${PENSION_HEAD}\n${PENSION_TAIL}`,
        importHash: null,
      }),
    ).toEqual({ payee: PENSION, bankMemo: "" });
  });

  it("keeps a stored bank purpose on an import", () => {
    expect(
      budgetBookingEditPayee({
        payee: "Nina Beispiel\nMiete Musterweg",
        importHash: "csv:abc",
      }),
    ).toEqual({ payee: "Nina Beispiel", bankMemo: "Miete Musterweg" });
  });

  it("does not show a generic booking type as Bankvermerk", () => {
    expect(
      budgetBookingEditPayee({
        payee: "REWE SAGT DANKE. 40000001/Musterweg\nKartenzahlung",
        importHash: "csv:abc",
      }),
    ).toEqual({
      payee: "REWE SAGT DANKE. 40000001/Musterweg",
      bankMemo: "",
    });
  });

  it("keeps the stored bank name while the list cleaner shortens it", () => {
    const raw = "REWE MARKT GMBH 3301";
    expect(
      budgetBookingEditPayee({ payee: raw, importHash: "csv:abc" }).payee,
    ).toBe(raw);
    expect(cleanPayeeDisplayName(raw)).toBe("REWE Markt");
  });

  it("shows the shop when Empfänger is still DZ BANK AG", () => {
    const edit = budgetBookingEditPayee({
      payee:
        "DZ BANK AG\nMuster Salon/Musterstadt/DE/0 07.10.2026 / 08:12 OrtszeitECTL R0000001",
      importHash: "csv:abc",
    });
    expect(edit.payee).toBe("Muster Salon");
    expect(edit.bankMemo).toMatch(/Musterstadt/i);
  });

  it("folds a fraction slice on an import instead of showing it as a purpose", () => {
    expect(
      budgetBookingEditPayee({
        payee: `${PENSION_HEAD}\n${PENSION_TAIL}`,
        importHash: "csv:abc",
      }),
    ).toEqual({ payee: PENSION, bankMemo: "" });
  });

  it("keeps a dated purpose when the name ends in a contract number", () => {
    expect(
      budgetBookingEditPayee({
        payee: "Vertrag 4821\n01.04.2026 Beitrag",
        importHash: "csv:abc",
      }),
    ).toEqual({
      payee: "Vertrag 4821",
      bankMemo: "01.04.2026 Beitrag",
    });
  });
});

describe("composeBudgetBookingEditPayee", () => {
  it("saves a hand-entered name without a memo line", () => {
    expect(
      composeBudgetBookingEditPayee({
        payee: PENSION,
        bankMemo: PENSION_TAIL,
        importHash: null,
      }),
    ).toBe(PENSION);
  });

  it("keeps a slash inside an imported name and the original purpose", () => {
    const stored = composeBudgetBookingEditPayee({
      payee: PENSION,
      bankMemo: "Miete Musterweg",
      importHash: "csv:abc",
    });
    expect(stored.startsWith(`${PENSION}\n`)).toBe(true);
    expect(stored).toContain("Miete Musterweg");
  });
});

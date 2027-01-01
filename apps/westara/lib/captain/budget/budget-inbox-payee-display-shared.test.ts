import { describe, expect, it } from "vitest";

import {
  budgetInboxPayeeDisplay,
  formatBudgetInboxDayMeta,
} from "@/lib/captain/budget/budget-inbox-payee-display-shared";

describe("budgetInboxPayeeDisplay", () => {
  it("returns empty when payee is blank", () => {
    expect(budgetInboxPayeeDisplay("  ")).toEqual({ title: "", memo: null });
    expect(budgetInboxPayeeDisplay(null)).toEqual({ title: "", memo: null });
  });

  it("keeps a short counterparty as the only line", () => {
    expect(budgetInboxPayeeDisplay("Netto Marken-Discount")).toEqual({
      title: "Netto Marken-Discount",
      memo: null,
    });
  });

  it("strips SEPA tails into a muted memo", () => {
    const d = budgetInboxPayeeDisplay(
      "REWE SAGT DANKE MREF: 40000001 EREF: 123 IBAN: DE00",
    );
    expect(d.title).toBe("REWE Sagt Danke");
    expect(d.memo).toMatch(/MREF/i);
  });

  it("cuts address slashes after the brand", () => {
    const d = budgetInboxPayeeDisplay(
      "ALDI SE + CO. KG/MUSTERSTR. 49/MUSTERSTADT/DE",
    );
    expect(d.title).toBe("ALDI");
    expect(d.memo).toMatch(/MUSTERSTR/i);
  });

  it("cuts Netto at country + Umsatz noise", () => {
    const d = budgetInboxPayeeDisplay(
      "Netto Marken-Discount DE Neustadt EUR 6,48 Umsatz vom 12.08.2026 Visa Hauptkarte",
    );
    expect(d.title).toBe("Netto Marken-Discount");
    expect(d.memo).toMatch(/Neustadt|Umsatz|Visa/i);
  });

  it("cuts a hotel at EUR amount", () => {
    const d = budgetInboxPayeeDisplay(
      "MUSTER HOTEL - LOBI ME KOTOR EUR 2,80 1,00% AUSLANDSUMS. 0,03Umsatz vom 12.08.2026 Visa Hauptkarte",
    );
    expect(d.title).toBe("Muster Hotel - Lobi ME Kotor");
    expect(d.memo).toMatch(/EUR/i);
  });

  it("keeps a refund preamble as the title", () => {
    const d = budgetInboxPayeeDisplay(
      "RETURN/REFUND, Retoure SEPA Lastschrift vom 11.08.2026, Rueckgabeground: MD06",
    );
    expect(d.title).toBe("RETURN/REFUND");
    expect(d.memo).toMatch(/Retoure|SEPA/i);
  });

  it("uses a stored counterpart/purpose split as title + memo", () => {
    const d = budgetInboxPayeeDisplay(
      "REWE Markt GmbH\nREWE SAGT DANKE. 40000001/Neustadt",
    );
    expect(d.title).toBe("REWE Markt");
    expect(d.memo).toMatch(/REWE SAGT DANKE/);
  });

  it("keeps a captain-edited payee description after save", () => {
    const d = budgetInboxPayeeDisplay("Weekly groceries\n40000001/Musterweg");
    expect(d.title).toBe("Weekly groceries");
    expect(d.memo).toMatch(/40000001/);
  });

  it("keeps PID in a captain-edited World Vision title", () => {
    const d = budgetInboxPayeeDisplay(
      "World Vision Deutschland PID 001234567\nPID 001234567",
    );
    expect(d.title).toBe("World Vision Deutschland PID 001234567");
    expect(d.memo).toBe("PID 001234567");
  });

  it("does not show a stripped legal form as a detail line", () => {
    for (const [payee, title] of [
      ["Musterkopf GmbH", "Musterkopf"],
      ["Musterkopf GmbH & Co. KG", "Musterkopf"],
      ["Musterkopf AG", "Musterkopf"],
      ["Musterkopf e.K.", "Musterkopf"],
    ] as const) {
      expect(budgetInboxPayeeDisplay(payee)).toEqual({ title, memo: null });
    }
  });

  it("heals a Girocard slip stored as Empfänger with Kartenzahlung memo", () => {
    const d = budgetInboxPayeeDisplay(
      "REWE SAGT DANKE. 40000001/Musterweg\nKartenzahlung",
    );
    expect(d.title).toBe("REWE Sagt Danke");
    expect(d.memo).toBe("40000001/Musterweg");
  });

  it("shows Muster Salon instead of DZ BANK AG on a girocard row", () => {
    const d = budgetInboxPayeeDisplay(
      "DZ BANK AG\nMuster Salon/Musterstadt/DE/0 07.10.2026 / 08:12 OrtszeitECTL R0000001",
    );
    expect(d.title).toBe("Muster Salon");
    expect(d.memo).toMatch(/Musterstadt/i);
  });

  it("cuts a short card-scheme merchant on a single line", () => {
    const d = budgetInboxPayeeDisplay("DEEPEND//FRANKFURT AM/DE/O");
    expect(d.title).toBe("Deepend");
    expect(d.memo).toMatch(/FRANKFURT/i);
  });

  it("does not slash-cut a joint counterpart name", () => {
    const d = budgetInboxPayeeDisplay("Adler/Adler-Horn\nMiete Musterweg");
    expect(d.title).toBe("Adler/Adler-Horn");
    expect(d.memo).toBe("Miete Musterweg");
  });

  it("cuts slash addresses without a leading space", () => {
    const d = budgetInboxPayeeDisplay("GS-Kiosk/Musterweg 33/Musterstadt");
    expect(d.title).toBe("GS-Kiosk");
    expect(d.memo).toMatch(/Musterweg/i);
  });

  it("treats PID without a colon as remittance noise", () => {
    const d = budgetInboxPayeeDisplay("Betterplace PID 001234567 Spende");
    expect(d.title).toBe("Betterplace");
    expect(d.memo).toMatch(/PID/i);
  });

  it("keeps a quarterly fraction whole on a hand-entered row", () => {
    const display = budgetInboxPayeeDisplay(
      "Rente Max Beispiel, incl. ZVK 1\n4 Jährl. 123 €",
      { imported: false },
    );
    expect(display.memo).toBeNull();
    expect(display.title).toContain("1/4");
  });

  it("clips long titles at a word boundary under 40 letters", () => {
    const d = budgetInboxPayeeDisplay(
      "This is a very long merchant name without any bank markers at all",
    );
    expect(d.title.length).toBeLessThanOrEqual(41);
    expect(d.title).toMatch(/…$/);
  });

  it("keeps full titles for insight copy", () => {
    const long =
      "GOLFPLATZ MUSTERSTADT GOLF UND LANDWIRTSCHAFTLICHE GENOSSENSCHAFT";
    const d = budgetInboxPayeeDisplay(long, { insightTitle: true });
    expect(d.title).toBe(
      "Golfplatz Musterstadt Golf Und Landwirtschaftliche Genossenschaft",
    );
    expect(d.title.length).toBeGreaterThan(40);
  });

  it("leaves a captain-typed payee unchanged, including ALL-CAPS", () => {
    const display = budgetInboxPayeeDisplay("ROSSMANN GMBH 3301", {
      imported: false,
    });
    expect(display.title).toBe("ROSSMANN GMBH 3301");
    expect(display.memo).toBeNull();
  });

  it("leaves a renamed payee when the bank title is frozen", () => {
    const display = budgetInboxPayeeDisplay("Lieblingsbäcker", {
      imported: true,
      bankPayee: "ROSSMANN GMBH 3301 BERLIN",
    });
    expect(display.title).toBe("Lieblingsbäcker");
  });
});

describe("formatBudgetInboxDayMeta", () => {
  it("shows day and month", () => {
    expect(formatBudgetInboxDayMeta("2026-10-23", "de-DE")).toBe("23.10.");
    expect(formatBudgetInboxDayMeta("2026-08-03", "de-DE")).toBe("3.08.");
  });

  it("returns empty for a non-date", () => {
    expect(formatBudgetInboxDayMeta("", "de-DE")).toBe("");
    expect(formatBudgetInboxDayMeta("not-a-date", "de-DE")).toBe("");
  });
});

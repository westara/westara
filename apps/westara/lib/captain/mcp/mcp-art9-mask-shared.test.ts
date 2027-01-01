import { describe, expect, it } from "vitest";

import { matchesArt9CustomLabel } from "@/lib/captain/ai/art9-exclusions-shared";
import {
  accumulateMcpBudgetLines,
  cleanMcpCounterpartyPayee,
  collectMcpShownPage,
  foldMcpBudgetCategories,
  MCP_ART9_NOTE,
  MCP_ART9_NOTE_CONSENT,
  MCP_ART9_NOTE_CONSENT_DE,
  MCP_ART9_NOTE_DE,
  MCP_PAYEE_UNKNOWN,
  mcpArt9ConsentActive,
  mcpArt9ResponseNote,
  mcpShownBudgetTotals,
  mcpTextHitsArt9,
  mcpUnreadableBookField,
  projectMcpBudgetRules,
  projectMcpBudgetSummary,
  projectMcpContracts,
  projectMcpTransactions,
  roundMcpAmount,
} from "@/lib/captain/mcp/mcp-art9-mask-shared";
import { mcpBookingOwnedByActor } from "@/lib/captain/mcp/mcp-data-filters";

describe("mcp Art. 9 matcher groups", () => {
  it("masks health: insurers, pharmacies, doctors, labs, clinics, care", () => {
    for (const label of [
      "Health & Medical",
      "Krankenversicherung",
      "Beihilfe",
      "Shop Apotheke",
      "DocMorris",
      "Dr. med. Müller",
      "MVZ Mitte",
      "Labor Berlin",
      "Praxis am Park",
      "Klinik",
      "Sanitätshaus",
      "Hörakustik",
      "Ergotherapie",
      "Pflegedienst",
      "Hebamme",
      "Optiker",
      "pharmacy",
      "pharmacie",
      "farmacia",
      "gesundheit",
      "medical",
    ]) {
      expect(mcpTextHitsArt9(label), label).toBe(true);
    }
  });

  it("masks religion: church tax, parish, diocese, mosque, synagogue", () => {
    for (const label of [
      "Kirchensteuer",
      "Kirchgeld",
      "Kirche",
      "Parish of St Mary",
      "Diocese of Cologne",
      "Bistum Köln",
      "Moschee",
      "Synagoge",
      "Temple Beth El",
      "Malteser Hilfsdienst",
      "Johanniter",
      "KiSt",
      "Katholische Jugend",
    ]) {
      expect(mcpTextHitsArt9(label), label).toBe(true);
    }
  });

  it("masks trade unions", () => {
    for (const label of [
      "Gewerkschaft",
      "ver.di Beitrag",
      "IG Metall",
      "IG BCE",
      "GEW",
      "NGG",
      "EVG",
      "DGB",
    ]) {
      expect(mcpTextHitsArt9(label), label).toBe(true);
    }
  });

  it("masks political parties, donations and foundations", () => {
    for (const label of [
      "Partei",
      "SPD Mitgliedsbeitrag",
      "Parteispende",
      "Konrad-Adenauer-Stiftung",
      "Friedrich-Ebert-Stiftung",
      "Heinrich-Böll-Stiftung",
      "Rosa-Luxemburg-Stiftung",
    ]) {
      expect(mcpTextHitsArt9(label), label).toBe(true);
    }
  });

  it("masks dating, adult and LGBTQ+ organisations", () => {
    for (const label of [
      "Tinder",
      "OnlyFans",
      "Parship",
      "Grindr",
      "LGBTQ+ centre",
      "CSD Köln",
    ]) {
      expect(mcpTextHitsArt9(label), label).toBe(true);
    }
  });

  it("masks DNA and genetic-test payees", () => {
    for (const label of [
      "23andMe",
      "MyHeritage",
      "AncestryDNA",
      "Gentest",
      "DNA Test Kit",
    ]) {
      expect(mcpTextHitsArt9(label), label).toBe(true);
    }
  });

  it("leaves ordinary bookings alone", () => {
    for (const label of ["REWE Markt", "Groceries", "Miete", "Gehalt"]) {
      expect(mcpTextHitsArt9(label), label).toBe(false);
      expect(matchesArt9CustomLabel(label), label).toBe(false);
    }
  });
});

describe("cleanMcpCounterpartyPayee", () => {
  it("keeps the counterparty and drops SEPA tokens plus the memo", () => {
    expect(
      cleanMcpCounterpartyPayee(
        "REWE Markt EREF+ABC123 MREF+XYZ SVWZ+Einkauf ABWA+REWE CRED+DE98ZZ",
      ),
    ).toBe("REWE Markt");
  });

  it("masks an IBAN that sits in the counterparty", () => {
    const payee = cleanMcpCounterpartyPayee(
      "REWE Markt DE89370400440532013000 EREF+999",
    );
    expect(payee).not.toContain("DE89370400440532013000");
    expect(payee.startsWith("REWE Markt")).toBe(true);
    expect(payee).toContain("[account]");
  });

  it("never returns a grouped full card number in the counterparty", () => {
    for (const [raw, digits] of [
      ["Hotel Synthetic 4111 1111 1111 1111", "4111111111111111"],
      ["Hotel Synthetic 4111-1111-1111-1111", "4111111111111111"],
      ["Hotel Synthetic 3782 822463 10005", "378282246310005"],
    ] as const) {
      const payee = cleanMcpCounterpartyPayee(raw);
      expect(payee.startsWith("Hotel Synthetic")).toBe(true);
      expect(payee.replace(/\D/g, "")).not.toContain(digits);
      expect(payee.replace(/\D/g, "").length).toBeLessThan(13);
    }
    expect(
      cleanMcpCounterpartyPayee("Hotel Synthetic 4111 1111 1111 1111"),
    ).toBe("Hotel Synthetic [account]");
  });

  it("keeps a masked card tail", () => {
    expect(
      cleanMcpCounterpartyPayee("Hotel Synthetic XXXX XXXX XXXX 1111"),
    ).toBe("Hotel Synthetic XXXX XXXX XXXX 1111");
  });

  it("strips a token that starts the line", () => {
    expect(cleanMcpCounterpartyPayee("SVWZ+Beitrag Krankenkasse")).toBe(
      MCP_PAYEE_UNKNOWN,
    );
  });

  const sepaCodes = [
    "EREF",
    "MREF",
    "CRED",
    "SVWZ",
    "ABWA",
    "KREF",
    "ABWE",
    "PURP",
    "COAM",
    "OAMT",
    "SQTP",
    "BIC",
    "IBAN",
  ] as const;

  it.each(sepaCodes)("strips %s+ and everything after it", (code) => {
    expect(cleanMcpCounterpartyPayee(`REWE Markt ${code}+ABC123 extra`)).toBe(
      "REWE Markt",
    );
  });

  it.each(sepaCodes)("strips %s: and everything after it", (code) => {
    expect(cleanMcpCounterpartyPayee(`REWE Markt ${code}: ABC123 extra`)).toBe(
      "REWE Markt",
    );
    expect(cleanMcpCounterpartyPayee(`REWE Markt ${code}:ABC123`)).toBe(
      "REWE Markt",
    );
  });

  it.each(sepaCodes)("strips /%s/ and everything after it", (code) => {
    expect(
      cleanMcpCounterpartyPayee(`REWE Markt /${code}/ABC123/SVWZ/Einkauf`),
    ).toBe("REWE Markt");
    expect(cleanMcpCounterpartyPayee(`REWE Markt/${code}/ABC123`)).toBe(
      "REWE Markt",
    );
  });

  it("strips a token that starts the line in each form", () => {
    expect(cleanMcpCounterpartyPayee("KREF+Auftrag")).toBe(MCP_PAYEE_UNKNOWN);
    expect(cleanMcpCounterpartyPayee("MREF: MANDATE1")).toBe(MCP_PAYEE_UNKNOWN);
    expect(cleanMcpCounterpartyPayee("/SVWZ/Beitrag")).toBe(MCP_PAYEE_UNKNOWN);
  });

  it("matches SEPA tokens without case sensitivity", () => {
    expect(cleanMcpCounterpartyPayee("REWE eref+abc")).toBe("REWE");
    expect(cleanMcpCounterpartyPayee("REWE mref:abc")).toBe("REWE");
    expect(cleanMcpCounterpartyPayee("REWE /svwz/abc")).toBe("REWE");
    expect(cleanMcpCounterpartyPayee("REWE/kref/abc")).toBe("REWE");
  });

  it("drops a separator that sits immediately before the token", () => {
    expect(cleanMcpCounterpartyPayee("REWE Markt, EREF+1")).toBe("REWE Markt");
    expect(cleanMcpCounterpartyPayee("REWE Markt;KREF:1")).toBe("REWE Markt");
    expect(cleanMcpCounterpartyPayee("REWE Markt, /PURP/SALA")).toBe(
      "REWE Markt",
    );
  });

  it("keeps a slash that is not a SEPA code", () => {
    expect(cleanMcpCounterpartyPayee("Müller/Schmidt GmbH")).toBe(
      "Müller/Schmidt GmbH",
    );
    expect(cleanMcpCounterpartyPayee("REFERENCE Shop")).toBe("REFERENCE Shop");
  });

  it("strips a code when / or . sits directly against CODE+ or CODE:", () => {
    expect(cleanMcpCounterpartyPayee("Meier/SVWZ+Therapie")).toBe("Meier");
    expect(cleanMcpCounterpartyPayee("Meier.SVWZ+Therapie")).toBe("Meier");
    expect(cleanMcpCounterpartyPayee("Meier/EREF+1 SVWZ+Therapie")).toBe(
      "Meier",
    );
    expect(cleanMcpCounterpartyPayee("Meier.EREF:1")).toBe("Meier");
    expect(cleanMcpCounterpartyPayee("Meier/SVWZ:Beitrag")).toBe("Meier");
    expect(cleanMcpCounterpartyPayee("/EREF+1")).toBe(MCP_PAYEE_UNKNOWN);
  });

  const gluedCodes = [
    "EREF",
    "KREF",
    "MREF",
    "CRED",
    "SVWZ",
    "ABWA",
    "ABWE",
    "IBAN",
    "BIC",
  ] as const;

  it.each(gluedCodes)("strips %s+ after a hyphen", (code) => {
    expect(cleanMcpCounterpartyPayee(`Meier-${code}+Therapie`)).toBe("Meier");
  });

  it.each(gluedCodes)("strips %s+ after an underscore", (code) => {
    expect(cleanMcpCounterpartyPayee(`Meier_${code}+Therapie`)).toBe("Meier");
  });

  it.each(gluedCodes)("strips %s+ glued to the name", (code) => {
    expect(cleanMcpCounterpartyPayee(`Meier${code}+Therapie`)).toBe("Meier");
  });

  it("strips a lowercase code glued to the name", () => {
    expect(cleanMcpCounterpartyPayee("Meiersvwz+Therapie")).toBe("Meier");
    expect(cleanMcpCounterpartyPayee("Meier-kref+1")).toBe("Meier");
    expect(cleanMcpCounterpartyPayee("Meier_bic+DEUTDEFF")).toBe("Meier");
  });

  it("keeps a merchant in a long remittance that has no CODE+ prefix", () => {
    const tail = "9".repeat(210);
    const raw = `REWE Markt ${tail}`;
    expect(raw.length).toBeGreaterThan(200);
    expect(raw).not.toMatch(/(?:EREF|MREF|CRED|SVWZ|ABWA)\+/);
    expect(cleanMcpCounterpartyPayee(raw)).toBe("REWE Markt");
  });

  it("returns Unknown for a long reference with no counterparty name", () => {
    const raw = `${"9".repeat(80)} ${"8".repeat(146)}`;
    expect(raw).not.toMatch(/(?:EREF|MREF|CRED|SVWZ|ABWA)\+/);
    expect(raw.length).toBeGreaterThan(200);
    expect(cleanMcpCounterpartyPayee(raw)).toBe(MCP_PAYEE_UNKNOWN);
    expect(cleanMcpCounterpartyPayee("")).toBe(MCP_PAYEE_UNKNOWN);
    expect(cleanMcpCounterpartyPayee(`Aldi\n${"7".repeat(220)}`)).toBe("Aldi");
  });

  it("caps a long counterparty name at 80 characters", () => {
    const name = `${"Musterfirma ".repeat(12)}GmbH`;
    expect(name.length).toBeGreaterThan(80);
    const payee = cleanMcpCounterpartyPayee(name);
    expect(payee.length).toBeLessThanOrEqual(80);
    expect(payee.startsWith("Musterfirma")).toBe(true);
    expect(payee).not.toBe(MCP_PAYEE_UNKNOWN);
  });
});

const rewe = {
  date: "2099-01-15",
  payee: "REWE Markt DE89370400440532013000 EREF+999 SVWZ+Einkauf",
  amount: 12.5,
  flow: "expense",
  category: "Groceries",
  accountName: "Giro",
  accountLast4: "1300",
};

function sumAmounts(rows: readonly { amount: number }[]): number {
  return roundMcpAmount(rows.reduce((sum, row) => sum + row.amount, 0));
}

/** Row data only: the fixed Art. 9 note names example categories (Art. 9 GDPR), so leak checks skip it. */
function dumpRows(value: unknown): string {
  return JSON.stringify(value, (key, v) => (key === "note" ? undefined : v));
}

function numbersIn(value: unknown): number[] {
  if (typeof value === "number") return [value];
  if (Array.isArray(value)) return value.flatMap(numbersIn);
  if (value && typeof value === "object") {
    return Object.values(value).flatMap(numbersIn);
  }
  return [];
}

describe("list_transactions", () => {
  it("drops a health category and a pharmacy payee and keeps no total of them", () => {
    const page = projectMcpTransactions([
      {
        ...rewe,
        payee: "Shop Apotheke EREF+1 SVWZ+Rezept",
        amount: 19.9,
        category: "Health & Medical",
        notes: "Ibuprofen",
      },
      {
        ...rewe,
        payee: "REWE Markt",
        amount: 8,
        category: "Groceries",
        notes: "DocMorris Gutschein",
      },
      rewe,
    ]);

    expect(page.rows).toHaveLength(1);
    expect(page.rows[0]?.payee.startsWith("REWE Markt")).toBe(true);
    expect(page.rows[0]?.payee).not.toMatch(/EREF\+|SVWZ\+|DE89/);
    expect(page.rows[0]?.category).toBe("Groceries");
    expect(page.note).toBe(MCP_ART9_NOTE);
    expect(sumAmounts(page.rows)).toBe(12.5);
    const dumped = dumpRows(page);
    expect(dumped).not.toMatch(/Apotheke|DocMorris|Health|Medical|Rezept/i);
    expect(dumped).not.toContain("19.9");
    expect(dumped).not.toContain("sonstiges");
    expect(dumped).not.toMatch(/"count"/);
  });

  it("keeps a drugstore under Personal Care, not a pharmacy", () => {
    const page = projectMcpTransactions([
      { ...rewe, payee: "Rossmann", category: "Personal Care", notes: null },
      {
        ...rewe,
        payee: "Shop Apotheke",
        category: "Personal Care",
        notes: null,
      },
    ]);
    expect(page.rows.map((row) => row.category)).toEqual(["Personal Care"]);
    expect(page.rows[0]?.payee).toContain("Rossmann");
  });

  it("drops a memo hit when the category is ordinary", () => {
    const page = projectMcpTransactions([
      {
        ...rewe,
        payee: "Musterbank",
        category: "Groceries",
        notes: null,
        bankPayee: "Musterbank SVWZ+Dr. med. Schmidt",
        amount: 60,
      },
    ]);
    expect(page.rows).toEqual([]);
    expect(page.note).toBe(MCP_ART9_NOTE);
    expect(JSON.stringify(page)).not.toContain("60");
  });

  it("drops a sealed payee that did not decrypt", () => {
    const page = projectMcpTransactions([
      { ...rewe, payee: "", forceMask: true, amount: 15 },
    ]);
    expect(page.rows).toEqual([]);
    expect(page.note).toBe(MCP_ART9_NOTE);
    expect(JSON.stringify(page)).not.toContain("15");
  });

  it("has no unmask switch", () => {
    const page = projectMcpTransactions([
      {
        ...rewe,
        payee: "AOK",
        category: "Krankenversicherung",
        amount: 400,
      },
    ]);
    expect(page.rows).toEqual([]);
    expect(page.note).toBe(MCP_ART9_NOTE);
    expect(JSON.stringify(page)).not.toContain("400");
    expect(JSON.stringify(page)).not.toContain("includeArt9");
  });

  it("drops an import memo and an account name on an ordinary category", () => {
    const page = projectMcpTransactions([
      {
        ...rewe,
        payee: "Edeka",
        category: "Groceries",
        notes: null,
        importNote: "Praxis Rechnung",
        amount: 4,
      },
      {
        ...rewe,
        payee: "Edeka",
        category: "Groceries",
        accountName: "Apotheke Privat",
        amount: 6,
      },
    ]);
    expect(page.rows).toEqual([]);
    expect(page.note).toBe(MCP_ART9_NOTE);
    expect(JSON.stringify(page)).not.toMatch(/Praxis|Apotheke/i);
    expect(JSON.stringify(page)).not.toMatch(
      /"amount":4|"amount":6|"amount":10/,
    );
  });

  it("uses the same note when nothing is masked", () => {
    const clear = projectMcpTransactions([rewe]);
    const masked = projectMcpTransactions([
      { ...rewe, payee: "AOK", category: "Krankenversicherung", amount: 400 },
    ]);
    const empty = projectMcpTransactions([]);
    expect(clear.note).toBe(masked.note);
    expect(empty.note).toBe(clear.note);
    expect(clear.rows).toHaveLength(1);
    expect(sumAmounts(clear.rows)).toBe(12.5);
  });

  it("limit 1 on a day with one hidden and one shown booking ignores the hidden row", async () => {
    const day = "2099-08-17";
    const shown = {
      ...rewe,
      date: day,
      payee: "REWE Markt",
      amount: 7.4,
      category: "Groceries",
      accountName: null,
      accountLast4: null,
    };
    const hidden = {
      ...shown,
      payee: "Shop Apotheke",
      amount: 9.1,
      category: "Health & Medical",
      notes: "Rezept",
    };
    const later = { ...shown, payee: "Aldi", amount: 1.25 };

    async function pageFor(
      rows: readonly (typeof shown)[],
      limit: number,
      batchSize: number,
    ) {
      const collected = await collectMcpShownPage({
        limit,
        batchSize,
        reportTruncation: true,
        fetchBatch: async (offset, size) => rows.slice(offset, offset + size),
        project: (batch) => projectMcpTransactions(batch).rows,
      });
      return {
        rows: collected.rows,
        note: MCP_ART9_NOTE,
        truncated: collected.truncated,
        total: collected.rows.length,
      };
    }

    const alone = await pageFor([shown], 1, 1);
    expect(alone).toEqual({
      rows: [
        {
          date: day,
          payee: "REWE Markt",
          amount: 7.4,
          flow: "expense",
          category: "Groceries",
          accountName: null,
          accountLast4: null,
        },
      ],
      note: MCP_ART9_NOTE,
      truncated: false,
      total: 1,
    });

    for (const batchSize of [1, 2]) {
      for (const ordered of [
        [hidden, shown],
        [shown, hidden],
        [hidden, shown, hidden],
      ] as const) {
        const mixed = await pageFor(ordered, 1, batchSize);
        expect(mixed, `batch ${batchSize}`).toEqual(alone);
        expect(dumpRows(mixed)).not.toMatch(/Apotheke|Rezept|Health/i);
        expect(JSON.stringify(mixed)).not.toContain("9.1");
      }
    }

    const twoShown = await pageFor([shown, later], 1, 1);
    const twoShownWithHidden = await pageFor([shown, hidden, later], 1, 1);
    expect(twoShown.truncated).toBe(true);
    expect(twoShown.total).toBe(1);
    expect(twoShown.rows).toEqual(alone.rows);
    expect(twoShownWithHidden).toEqual(twoShown);
  });

  it("fills a shown-row cap without counting masked rows or reporting a next page", async () => {
    const first = { ...rewe, payee: "REWE Markt", amount: 1 };
    const second = { ...rewe, payee: "Aldi", amount: 2 };
    const hidden = {
      ...rewe,
      payee: "AOK",
      category: "Krankenversicherung",
      amount: 50,
    };
    const collected = await collectMcpShownPage({
      limit: 2,
      batchSize: 2,
      reportTruncation: false,
      fetchBatch: async (offset, size) =>
        [hidden, first, hidden, second].slice(offset, offset + size),
      project: (batch) => projectMcpTransactions(batch).rows,
    });
    expect(collected.truncated).toBe(false);
    expect(collected.rows.map((row) => row.payee)).toEqual([
      "REWE Markt",
      "Aldi",
    ]);
    expect(JSON.stringify(collected)).not.toContain("50");
  });
});

describe("mcpUnreadableBookField", () => {
  it("fails closed when a sealed field did not decrypt", () => {
    expect(mcpUnreadableBookField("enc:book:v1:abc", null)).toBe(true);
    expect(mcpUnreadableBookField("enc:book:v1:abc", "enc:book:v1:abc")).toBe(
      true,
    );
    expect(mcpUnreadableBookField("enc:book:v1:abc", "REWE")).toBe(false);
    expect(mcpUnreadableBookField("REWE", "REWE")).toBe(false);
  });
});

describe("get_budget_summary", () => {
  it("drops masked categories and keeps their amounts out of the totals", () => {
    const rows = foldMcpBudgetCategories([
      {
        category: "Health & Medical",
        flow: "expense",
        planned: 200,
        actual: 180,
      },
      {
        category: "Kirchensteuer",
        flow: "expense",
        planned: 40,
        actual: 40,
      },
      {
        category: "Beihilfe",
        flow: "income",
        planned: 0,
        actual: 90,
      },
      { category: "Groceries", flow: "expense", planned: 300, actual: 250 },
    ]);

    expect(rows).toEqual([
      {
        category: "Groceries",
        flow: "expense",
        planned: 300,
        actual: 250,
        variance: -50,
      },
    ]);
    expect(mcpShownBudgetTotals(rows)).toEqual({
      planned: 300,
      actual: 250,
      variance: -50,
    });
    expect(JSON.stringify(rows)).not.toMatch(
      /Health|Kirche|Beihilfe|Sonstiges/i,
    );
    expect(numbersIn(mcpShownBudgetTotals(rows))).not.toContain(180);
  });

  it("keeps a captain category named Sonstiges and does not add masked amounts to it", () => {
    const rows = foldMcpBudgetCategories([
      { category: "Sonstiges", flow: "expense", planned: 10, actual: 4 },
      {
        category: "Health & Medical",
        flow: "expense",
        planned: 5,
        actual: 6,
      },
    ]);
    expect(rows).toEqual([
      {
        category: "Sonstiges",
        flow: "expense",
        planned: 10,
        actual: 4,
        variance: -6,
      },
    ]);
    expect(mcpShownBudgetTotals(rows)).toEqual({
      planned: 10,
      actual: 4,
      variance: -6,
    });
  });

  it("pulls a payee or memo hit out of an ordinary category", () => {
    const accumulated = accumulateMcpBudgetLines([
      {
        category: "Groceries",
        flow: "expense",
        actual: 12.5,
        payee: "REWE Markt",
      },
      {
        category: "Groceries",
        flow: "expense",
        actual: 19.9,
        payee: "Shop Apotheke",
      },
      {
        category: "Groceries",
        flow: "expense",
        planned: 8,
        notes: "Dr. med. Praxis",
      },
      {
        category: "Health & Medical",
        flow: "expense",
        planned: 200,
        actual: 40,
      },
      {
        category: "Gehalt",
        flow: "income",
        actual: 3000,
        payee: "Arbeitgeber",
      },
    ]);
    const folded = foldMcpBudgetCategories(accumulated.rows);
    expect(folded).toEqual([
      {
        category: "Groceries",
        flow: "expense",
        planned: 0,
        actual: 12.5,
        variance: 12.5,
      },
      {
        category: "Gehalt",
        flow: "income",
        planned: 0,
        actual: 3000,
        variance: 3000,
      },
    ]);
    expect(accumulated.shownActualCount).toBe(2);
    expect(mcpShownBudgetTotals(folded)).toEqual({
      planned: 0,
      actual: 3012.5,
      variance: 3012.5,
    });
    expect(JSON.stringify(folded)).not.toMatch(
      /Apotheke|Praxis|Health|Medical|Sonstiges/i,
    );
    expect(numbersIn(folded)).not.toContain(19.9);
    expect(numbersIn(folded)).not.toContain(40);
  });

  it("drops an internal transfer pair and keeps a salary income row", () => {
    const summary = projectMcpBudgetSummary([
      {
        category: "Account transfer",
        flow: "expense",
        actual: 500,
        payee: "Umbuchung Tagesgeld",
      },
      {
        category: "Account transfer",
        flow: "income",
        actual: 500,
        payee: "Umbuchung Giro",
      },
      {
        category: "Account transfer",
        flow: "expense",
        planned: 500,
      },
      {
        category: "Groceries",
        flow: "expense",
        actual: 12.5,
        payee: "REWE Markt",
      },
      {
        category: "Salary — Full-time",
        flow: "income",
        actual: 3200,
        payee: "Arbeitgeber GmbH",
      },
    ]);

    expect(summary.byCategory).toEqual([
      {
        category: "Groceries",
        flow: "expense",
        planned: 0,
        actual: 12.5,
        variance: 12.5,
      },
      {
        category: "Salary — Full-time",
        flow: "income",
        planned: 0,
        actual: 3200,
        variance: 3200,
      },
    ]);
    expect(summary.totals).toEqual({
      planned: 0,
      actual: 3212.5,
      variance: 3212.5,
    });
    expect(summary.rowCount).toBe(2);
    expect(JSON.stringify(summary)).not.toMatch(/Umbuchung|Account transfer/);
    expect(numbersIn(summary)).not.toContain(500);
  });
});

describe("list_budget_rules", () => {
  it("drops a union rule and a party rule and keeps an ordinary one", () => {
    const page = projectMcpBudgetRules([
      {
        id: "gew",
        category: "Membership",
        flow: "expense",
        payeeContains: "GEW Beitrag",
        amountMin: 20,
        amountMax: 40,
      },
      {
        id: "spd",
        category: "Donations",
        flow: "expense",
        payeeContains: "SPD",
        amountMin: null,
        amountMax: null,
      },
      {
        id: "rewe",
        category: "Groceries",
        flow: "expense",
        payeeContains: "REWE EREF+123",
        amountMin: null,
        amountMax: null,
      },
    ]);

    expect(page.rules.map((rule) => rule.id)).toEqual(["rewe"]);
    expect(page.rules[0]?.payeeContains).toBe("REWE");
    expect(page.note).toBe(MCP_ART9_NOTE);
    expect(JSON.stringify(page)).not.toMatch(
      /GEW|SPD|Donations|sonstiges|"count"/,
    );
    expect(numbersIn(page.rules)).not.toContain(20);
    expect(numbersIn(page.rules)).not.toContain(40);
  });
});

describe("list_contracts", () => {
  it("keeps renewal dates, drops rejected, and folds a health contract", () => {
    const page = projectMcpContracts([
      {
        id: "rent",
        displayName: "Vermieter GmbH EREF+1 SVWZ+Miete",
        category: "Rent",
        cadence: "monthly",
        lastAmount: 900,
        currency: "EUR",
        status: "active",
        nextRenewal: "2027-01-01",
        noticeBy: "2026-10-01",
      },
      {
        id: "health",
        displayName: "Techniker Krankenkasse",
        category: "Krankenversicherung",
        notes: "Pflegeversicherung",
        cadence: "monthly",
        lastAmount: 420,
        currency: "EUR",
        status: "active",
        nextRenewal: "2027-03-01",
        noticeBy: "2026-12-01",
      },
      {
        id: "rejected",
        displayName: "Old Gym",
        category: "Fitness",
        cadence: "monthly",
        lastAmount: 30,
        currency: "EUR",
        status: "rejected",
        nextRenewal: "2026-05-01",
        noticeBy: null,
      },
    ]);

    expect(page.contracts).toEqual([
      {
        id: "rent",
        displayName: "Vermieter GmbH",
        category: "Rent",
        cadence: "monthly",
        lastAmount: 900,
        currency: "EUR",
        status: "active",
        nextRenewal: "2027-01-01",
        noticeBy: "2026-10-01",
      },
    ]);
    expect(page.note).toBe(MCP_ART9_NOTE);
    expect(
      page.contracts.reduce((sum, row) => sum + (row.lastAmount ?? 0), 0),
    ).toBe(900);
    expect(JSON.stringify(page)).not.toContain("420");

    const sealed = projectMcpContracts([
      {
        id: "sealed",
        displayName: "",
        category: "Rent",
        forceMask: true,
        cadence: "monthly",
        lastAmount: 50,
        currency: "EUR",
        status: "active",
        nextRenewal: null,
        noticeBy: null,
      },
    ]);
    expect(sealed.contracts).toEqual([]);
    expect(sealed.note).toBe(page.note);
    expect(JSON.stringify(sealed)).not.toContain("50");
    expect(JSON.stringify(page)).not.toMatch(
      /Krankenkasse|Krankenversicherung|Pflege|rejected|Old Gym/i,
    );
  });

  it("fills an empty renewal from the next debit and leaves notice-by typed", () => {
    const page = projectMcpContracts([
      {
        id: "miete",
        displayName: "Hausverwaltung Meier",
        category: "Rent",
        kind: "rent",
        notes: null,
        cadence: "monthly",
        lastAmount: 980.4,
        currency: "EUR",
        status: "active",
        nextRenewal: null,
        noticeBy: null,
        todayIso: "2026-10-05",
        evidenceBookings: [
          { date: "2026-08-12", amount: -980.4 },
          { date: "2026-09-12", amount: -980.4 },
        ],
      },
    ]);

    expect(page.contracts).toEqual([
      {
        id: "miete",
        displayName: "Hausverwaltung Meier",
        category: "Rent",
        cadence: "monthly",
        lastAmount: 980.4,
        currency: "EUR",
        status: "active",
        nextRenewal: "2026-10-12",
        noticeBy: null,
      },
    ]);
    expect(JSON.stringify(page)).not.toContain("2026-09-12");
    expect(JSON.stringify(page)).not.toContain("2026-08-12");
  });
});

describe("Art. 9 across the four tools", () => {
  it("drops every legal group from all four tools and has no unmask switch", () => {
    const transactions = projectMcpTransactions([
      {
        ...rewe,
        payee: "Shop Apotheke",
        category: "Health & Medical",
        notes: "Rezept",
        amount: 10,
      },
      {
        ...rewe,
        payee: "Edeka",
        category: "Groceries",
        notes: "Kirchensteuer",
        amount: 11,
      },
      {
        ...rewe,
        payee: "GEW Beitrag",
        category: "Membership",
        amount: 12,
      },
      {
        ...rewe,
        payee: "SPD Parteispende",
        category: "Donations",
        amount: 13,
      },
      {
        ...rewe,
        payee: "Tinder",
        category: "Subscriptions",
        amount: 14,
      },
      {
        ...rewe,
        payee: "23andMe",
        category: "Shopping",
        importNote: "DNA Test Kit",
        amount: 15,
      },
      rewe,
    ]);
    const summary = projectMcpBudgetSummary([
      {
        category: "Groceries",
        flow: "expense",
        actual: 12.5,
        payee: "REWE Markt",
      },
      {
        category: "Groceries",
        flow: "expense",
        actual: 10,
        payee: "DocMorris",
      },
      {
        category: "Religion",
        flow: "expense",
        planned: 4,
        notes: "Kirchgeld",
      },
    ]);
    const rules = projectMcpBudgetRules([
      {
        id: "union",
        category: "Membership",
        flow: "expense",
        payeeContains: "ver.di",
        amountMin: 15,
        amountMax: 15,
      },
      {
        id: "grocer",
        category: "Groceries",
        flow: "expense",
        payeeContains: "REWE",
        amountMin: null,
        amountMax: null,
      },
    ]);
    const contracts = projectMcpContracts([
      {
        id: "health",
        displayName: "Debeka Krankenversicherung",
        category: "Versicherung",
        notes: "Pflegeversicherung",
        cadence: "monthly",
        lastAmount: 80,
        currency: "EUR",
        status: "active",
        nextRenewal: "2027-01-01",
        noticeBy: null,
      },
      {
        id: "rent",
        displayName: "Vermieter GmbH",
        category: "Rent",
        cadence: "monthly",
        lastAmount: 900,
        currency: "EUR",
        status: "active",
        nextRenewal: "2027-01-01",
        noticeBy: "2026-10-01",
      },
    ]);

    expect(transactions.rows).toHaveLength(1);
    expect(sumAmounts(transactions.rows)).toBe(12.5);
    expect(transactions.note).toBe(MCP_ART9_NOTE);
    expect(summary.byCategory).toEqual([
      {
        category: "Groceries",
        flow: "expense",
        planned: 0,
        actual: 12.5,
        variance: 12.5,
      },
    ]);
    expect(summary.totals).toEqual(mcpShownBudgetTotals(summary.byCategory));
    expect(summary.rowCount).toBe(1);
    expect(summary.note).toBe(transactions.note);
    expect(rules.rules.map((rule) => rule.id)).toEqual(["grocer"]);
    expect(rules.note).toBe(transactions.note);
    expect(contracts.contracts.map((row) => row.id)).toEqual(["rent"]);
    expect(contracts.note).toBe(transactions.note);
    expect(
      contracts.contracts.reduce((sum, row) => sum + (row.lastAmount ?? 0), 0),
    ).toBe(900);

    const dumped = dumpRows({
      transactions,
      summary,
      rules,
      contracts,
    });
    expect(dumped).not.toMatch(
      /Apotheke|Kirchensteuer|Kirchgeld|Religion|GEW|ver\.di|SPD|Parteispende|Tinder|23andMe|DNA|DocMorris|Krankenversicherung|Pflege|Health|Medical|Donations/i,
    );
    expect(dumped).not.toContain("includeArt9");
    expect(dumped).not.toContain("sonstiges");
    expect(numbersIn(transactions.rows)).toEqual([12.5]);
    expect(numbersIn(rules)).not.toContain(15);
    expect(numbersIn(contracts)).not.toContain(80);
  });
});

describe("overlapping windows", () => {
  it("differencing 1.–3. minus 1.–2. reveals no masked amount", () => {
    const bookings = [
      {
        date: "2099-01-01",
        payee: "REWE Markt",
        amount: 10,
        category: "Groceries",
        notes: null as string | null,
      },
      {
        date: "2099-01-02",
        payee: "REWE Markt",
        amount: 20,
        category: "Groceries",
        notes: null,
      },
      {
        date: "2099-01-03",
        payee: "Aldi",
        amount: 5,
        category: "Groceries",
        notes: null,
      },
      {
        date: "2099-01-03",
        payee: "Shop Apotheke",
        amount: 77.77,
        category: "Health & Medical",
        notes: "Rezept",
      },
    ];
    const through = (to: string) => bookings.filter((row) => row.date <= to);
    const transactionsFor = (to: string) =>
      projectMcpTransactions(
        through(to).map((row) => ({
          ...rewe,
          date: row.date,
          payee: row.payee,
          amount: row.amount,
          category: row.category,
          notes: row.notes,
        })),
      );
    const budgetFor = (to: string) =>
      projectMcpBudgetSummary(
        through(to).map((row) => ({
          category: row.category,
          flow: "expense",
          actual: row.amount,
          payee: row.payee,
          notes: row.notes,
        })),
      );

    const wideTx = transactionsFor("2099-01-03");
    const narrowTx = transactionsFor("2099-01-02");
    expect(
      roundMcpAmount(sumAmounts(wideTx.rows) - sumAmounts(narrowTx.rows)),
    ).toBe(5);
    expect(wideTx.rows).toHaveLength(3);
    expect(narrowTx.rows).toHaveLength(2);
    expect(wideTx.note).toBe(MCP_ART9_NOTE);
    expect(narrowTx.note).toBe(wideTx.note);
    expect(numbersIn(wideTx)).not.toContain(77.77);
    expect(numbersIn(narrowTx)).not.toContain(77.77);

    const wideBudget = budgetFor("2099-01-03");
    const narrowBudget = budgetFor("2099-01-02");
    expect(
      roundMcpAmount(wideBudget.totals.actual - narrowBudget.totals.actual),
    ).toBe(5);
    expect(wideBudget.totals.planned).toBe(
      roundMcpAmount(
        wideBudget.byCategory.reduce((sum, row) => sum + row.planned, 0),
      ),
    );
    expect(wideBudget.totals.actual).toBe(
      roundMcpAmount(
        wideBudget.byCategory.reduce((sum, row) => sum + row.actual, 0),
      ),
    );
    expect(wideBudget.totals.variance).toBe(
      roundMcpAmount(
        wideBudget.byCategory.reduce((sum, row) => sum + row.variance, 0),
      ),
    );
    expect(narrowBudget.totals.actual).toBe(
      roundMcpAmount(
        narrowBudget.byCategory.reduce((sum, row) => sum + row.actual, 0),
      ),
    );
    expect(wideBudget.rowCount - narrowBudget.rowCount).toBe(1);
    expect(wideBudget.note).toBe(narrowTx.note);
    expect(numbersIn(wideBudget)).not.toContain(77.77);
    expect(dumpRows(wideBudget)).not.toMatch(/Apotheke|Health|Rezept/i);
  });
});

const ACTOR = "actor-1";
const unmask = { unmaskOwn: true as const };

describe("Art. 9 own-account consent", () => {
  const pharmacy = {
    ...rewe,
    payee: "Shop Apotheke",
    category: "Health & Medical",
    notes: "Rezept",
    amount: 42.17,
    ownedByActor: true,
  };
  const jointPharmacy = {
    ...pharmacy,
    payee: "Kirchengemeinde",
    category: "Donations",
    notes: "Kirchensteuer",
    amount: 77.77,
    ownedByActor: false,
  };

  it("shows an own Art. 9 row and keeps it in the total", () => {
    const page = projectMcpTransactions([pharmacy, rewe], unmask);
    expect(page.rows.map((row) => row.amount).sort()).toEqual([12.5, 42.17]);
    expect(sumAmounts(page.rows)).toBe(54.67);
    expect(page.note).toBe(MCP_ART9_NOTE_CONSENT);
    expect(JSON.stringify(page)).toContain("Shop Apotheke");
    expect(JSON.stringify(page)).not.toContain("includeArt9");
  });

  it("keeps a joint Art. 9 row out of the rows and the total", () => {
    const page = projectMcpTransactions([jointPharmacy, rewe], unmask);
    expect(page.rows).toHaveLength(1);
    expect(sumAmounts(page.rows)).toBe(12.5);
    expect(JSON.stringify(page)).not.toMatch(/Kirchensteuer|77\.77/);
    expect(page.note).toBe(MCP_ART9_NOTE_CONSENT);
    const summary = projectMcpBudgetSummary(
      [
        {
          category: jointPharmacy.category,
          flow: "expense",
          actual: jointPharmacy.amount,
          payee: jointPharmacy.payee,
          notes: jointPharmacy.notes,
          ownedByActor: false,
        },
        {
          category: "Groceries",
          flow: "expense",
          actual: 12.5,
          payee: "REWE Markt",
          ownedByActor: true,
        },
      ],
      unmask,
    );
    expect(summary.totals.actual).toBe(12.5);
    expect(summary.rowCount).toBe(1);
    expect(JSON.stringify(summary)).not.toContain("77.77");
  });

  it("keeps an own Art. 9 category in the budget summary fold", () => {
    const lines = [
      {
        category: "Health & Medical",
        flow: "expense",
        actual: 42.17,
        payee: "Shop Apotheke",
        notes: "Rezept",
        ownedByActor: true,
      },
      {
        category: "Groceries",
        flow: "expense",
        actual: 13.75,
        payee: "REWE Markt",
        ownedByActor: true,
      },
      {
        category: "Donations",
        flow: "expense",
        actual: 77.77,
        payee: "Kirchengemeinde",
        notes: "Kirchensteuer",
        ownedByActor: false,
      },
    ];
    const summary = projectMcpBudgetSummary(lines, unmask);
    expect(summary.totals.actual).toBe(55.92);
    expect(
      summary.byCategory.find((row) => row.category === "Health & Medical"),
    ).toMatchObject({ actual: 42.17, planned: 0 });
    expect(
      summary.byCategory.find((row) => row.category === "Groceries"),
    ).toMatchObject({ actual: 13.75, planned: 0 });
    expect(JSON.stringify(summary)).not.toContain("77.77");
    expect(summary.note).toBe(MCP_ART9_NOTE_CONSENT);

    const masked = projectMcpBudgetSummary(lines);
    expect(masked.totals.actual).toBe(13.75);
    expect(JSON.stringify(masked)).not.toContain("42.17");
    expect(JSON.stringify(masked)).not.toContain("77.77");
    expect(masked.note).toBe(MCP_ART9_NOTE);
  });

  it("stays on option C when consent is off, including a decrypt failure", () => {
    const page = projectMcpTransactions([
      pharmacy,
      { ...pharmacy, forceMask: true, payee: "REWE", category: "Groceries" },
    ]);
    expect(page.rows).toEqual([]);
    expect(page.note).toBe(MCP_ART9_NOTE);
    expect(mcpArt9ResponseNote({ locale: "de" })).toBe(MCP_ART9_NOTE_DE);
    expect(mcpArt9ResponseNote({ unmaskOwn: true, locale: "de-DE" })).toBe(
      MCP_ART9_NOTE_CONSENT_DE,
    );
  });

  it("does not unmask rules or contracts", () => {
    const rules = projectMcpBudgetRules(
      [
        {
          id: "gew",
          category: "Membership",
          flow: "expense",
          payeeContains: "GEW Beitrag",
          amountMin: null,
          amountMax: null,
        },
      ],
      unmask,
    );
    expect(rules.rules).toEqual([]);
    expect(rules.note).toBe(MCP_ART9_NOTE_CONSENT);
    const contracts = projectMcpContracts(
      [
        {
          id: "kk",
          displayName: "Techniker Krankenkasse",
          category: "Krankenversicherung",
          cadence: "monthly",
          lastAmount: 420,
          currency: "EUR",
          status: "active",
          nextRenewal: null,
          noticeBy: null,
        },
      ],
      unmask,
    );
    expect(contracts.contracts).toEqual([]);
    expect(JSON.stringify(contracts)).not.toContain("420");
    expect(JSON.stringify({ rules, contracts })).not.toContain("includeArt9");
  });

  it("treats consent as active only with a timestamp and no withdrawal", () => {
    const consentedAt = new Date("2026-10-23T10:00:00Z");
    expect(
      mcpArt9ConsentActive({
        includeArt9: true,
        consentedAt,
        withdrawnAt: null,
      }),
    ).toBe(true);
    expect(
      mcpArt9ConsentActive({
        includeArt9: true,
        consentedAt: null,
        withdrawnAt: null,
      }),
    ).toBe(false);
    expect(
      mcpArt9ConsentActive({
        includeArt9: true,
        consentedAt,
        withdrawnAt: new Date(),
      }),
    ).toBe(false);
    expect(
      mcpArt9ConsentActive({
        includeArt9: false,
        consentedAt,
        withdrawnAt: null,
      }),
    ).toBe(false);
  });

  it("marks only the actor's own accounts", () => {
    expect(
      mcpBookingOwnedByActor({
        actorUserId: ACTOR,
        bookingUserId: ACTOR,
        accountId: "acc",
        accountUserId: ACTOR,
        accountAttribution: "mine",
      }),
    ).toBe(true);
    expect(
      mcpBookingOwnedByActor({
        actorUserId: ACTOR,
        bookingUserId: ACTOR,
        accountId: "acc",
        accountUserId: ACTOR,
        accountAttribution: "unassigned",
      }),
    ).toBe(true);
    expect(
      mcpBookingOwnedByActor({
        actorUserId: ACTOR,
        bookingUserId: ACTOR,
        accountId: null,
        accountUserId: null,
        accountAttribution: null,
      }),
    ).toBe(true);
    expect(
      mcpBookingOwnedByActor({
        actorUserId: ACTOR,
        bookingUserId: ACTOR,
        accountId: "acc",
        accountUserId: ACTOR,
        accountAttribution: "joint",
      }),
    ).toBe(false);
    expect(
      mcpBookingOwnedByActor({
        actorUserId: ACTOR,
        bookingUserId: "partner",
        accountId: "acc",
        accountUserId: "partner",
        accountAttribution: "joint",
      }),
    ).toBe(false);
    expect(
      mcpBookingOwnedByActor({
        actorUserId: ACTOR,
        bookingUserId: "partner",
        accountId: null,
        accountUserId: null,
        accountAttribution: null,
      }),
    ).toBe(false);
  });
});

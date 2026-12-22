/**
 * C-1 card follow-up: a refless card-account CSV line (Name = card holder,
 * Verwendungszweck = shop + foreign fee + "Umsatz vom") vs a cleared CAMT
 * twin booked on another day inside the card slip window. Synthetic only.
 */
import { describe, expect, it } from "vitest";

import {
  type BankCsvDupImpactExisting,
  type BankCsvDupImpactRow,
  listBankCsvRowPeriods,
  markBankCsvImportRows,
} from "@/lib/captain/ai/bank-csv-periods-shared";
import { bankCsvImportKeyCandidates } from "@/lib/captain/ai/bank-csv-types-shared";
import { resolveBankBookingDisplay } from "@/lib/captain/budget/bank-booking-identity-shared";
import {
  budgetActualsCardSlipAltIdents,
  budgetActualsClaimedCoverTexts,
  budgetActualsLineLookupDates,
} from "@/lib/captain/budget/budget-actuals-card-date-slot-shared";

const accountId = "card-synth";
const BOOKED = "2023-09-29";
const VALUTA = "2023-09-28";
const SLIP = "2023-09-27";
const AMOUNT = 17.4;
const SHOP = "SYNTHTOOL, SOFTWARE US SYNTHTOOL.COM";
const OTHER_SHOP = "SYNTHCAFE, ROASTERY DE SYNTHCAFE.COM";
const options = {
  includeExpenses: true,
  includeIncome: true,
  excludeAccountTransfers: true,
  accountId,
  mergeMode: "add" as const,
};

function cardLine(shop = SHOP, slip: string | null = "27.09.2023") {
  const tail = slip ? `Umsatz vom ${slip}` : "";
  return `MUSTER MAX\n${shop} EUR 17,23 1,00% AUSLANDSUMS. 0,17${tail}`;
}

function camtTwin(
  date: string,
  payee = SHOP,
  cleared = true,
): BankCsvDupImpactExisting {
  return {
    date,
    amount: AMOUNT,
    flow: "expense",
    accountId,
    importHash: bankCsvImportKeyCandidates({
      date,
      amount: AMOUNT,
      description: payee,
      flow: "expense",
      ref: `SYNTHREF-${date}`,
      refSource: "servicer",
      accountKeyScope: accountId,
    }).primary,
    cleared,
    // Import-impact verdict: a sound reconcile twin (keep visible on this
    // account). Broken twins take no slot (cleared-twin-shared tests).
    clearedTwinCovers: cleared ? true : undefined,
    payee,
    statementSource: "camt",
  };
}

function refless(description = cardLine()): BankCsvDupImpactRow {
  return {
    date: BOOKED,
    amount: AMOUNT,
    description,
    flow: "expense",
    category: "Software",
  };
}

const marks = (
  row: BankCsvDupImpactRow,
  existing: BankCsvDupImpactExisting[],
) => markBankCsvImportRows([row], existing, options);

/** Legacy UI path: description clamped to the holder, full text on slotMatchText. */
function clampedLine(shop = SHOP, slip: string | null = "27.09.2023") {
  return { ...refless("MUSTER MAX"), slotMatchText: cardLine(shop, slip) };
}

const SHOP_HEADLINE = "SYNTHTOOL, SOFTWARE";
const SLOGAN_SHOP = "REWE SAGT DANKE";
const SLOGAN_REMAINDER = "12345 KOELN";
const SLOGAN_MATCH = `${SLOGAN_SHOP} ${SLOGAN_REMAINDER}`;

/** Current UI path: shop headline, slip (FX + Umsatz vom) on slotMatchText. */
function clampedShopLine(shop = SHOP, slip: string | null = "27.09.2023") {
  const tail = slip
    ? `EUR 17,23 1,00% AUSLANDSUMS. 0,17Umsatz vom ${slip}`
    : "EUR 17,23 1,00% AUSLANDSUMS. 0,17";
  // Real composeBankBookingPayee after extractBookingHeadline cuts at " US ".
  const headline = shop === SHOP ? SHOP_HEADLINE : shop;
  const rest = shop === SHOP ? `US SYNTHTOOL.COM ${tail}` : tail;
  return { ...refless(headline), slotMatchText: `${headline}\n${rest}` };
}

/** New UI path after extractBookingHeadline cuts at "SAGT DANKE". */
function clampedSloganLine(slip: string | null = "27.09.2023") {
  const tail = slip
    ? `EUR 17,23 1,00% AUSLANDSUMS. 0,17Umsatz vom ${slip}`
    : "EUR 17,23 1,00% AUSLANDSUMS. 0,17";
  return {
    ...refless(SLOGAN_SHOP),
    slotMatchText: `${SLOGAN_SHOP}\n${SLOGAN_REMAINDER} ${tail}`,
  };
}

describe("card slip window on clamped rows via slotMatchText (C-1 card)", () => {
  it("clamped holder headline alone never opens the window (absent field = before)", () => {
    expect(marks(refless("MUSTER MAX"), [camtTwin(VALUTA)])).toEqual(["save"]);
  });

  it("slotMatchText opens the window: twin on Valuta / Umsatz-vom day is taken", () => {
    expect(marks(clampedLine(), [camtTwin(VALUTA)])).toEqual([
      "skip_visible_row",
    ]);
    expect(marks(clampedLine(), [camtTwin(SLIP)])).toEqual([
      "skip_visible_row",
    ]);
  });

  it("controls: other shop, visible row, own bank ref, no slip date stay new", () => {
    expect(marks(clampedLine(), [camtTwin(VALUTA, OTHER_SHOP)])).toEqual([
      "save",
    ]);
    expect(marks(clampedLine(), [camtTwin(VALUTA, "MUSTER MAX")])).toEqual([
      "save",
    ]);
    expect(marks(clampedLine(), [camtTwin(VALUTA, SHOP, false)])).toEqual([
      "save",
    ]);
    expect(
      marks({ ...clampedLine(), ref: "SYNTHREF0099", refSource: "servicer" }, [
        camtTwin(VALUTA),
      ]),
    ).toEqual(["save"]);
    expect(marks(clampedLine(SHOP, null), [camtTwin(VALUTA)])).toEqual([
      "save",
    ]);
  });

  it("own-key match still uses the stored text, not slotMatchText", () => {
    // Holder-only headline: does not take a same-day shop twin on its own key.
    expect(marks(clampedLine(), [camtTwin(BOOKED)])).toEqual(["save"]);
  });

  it("C-1: shop headline takes a hidden CAMT twin on the booking day", () => {
    expect(marks(clampedShopLine(), [camtTwin(BOOKED)])).toEqual([
      "skip_visible_row",
    ]);
    expect(marks(clampedShopLine(), [camtTwin(VALUTA)])).toEqual([
      "skip_visible_row",
    ]);
    expect(marks(clampedShopLine(), [camtTwin(SLIP)])).toEqual([
      "skip_visible_row",
    ]);
  });

  it("C-1 / C384-1: a genuine second identical shop charge stays new", () => {
    expect(
      markBankCsvImportRows(
        [clampedShopLine(), { ...clampedShopLine(), occurrence: 2 }],
        [camtTwin(BOOKED)],
        options,
      ),
    ).toEqual(["skip_visible_row", "save"]);
  });

  it("C387-1: slogan headline + postcode/city remainder takes the CAMT twin on the window", () => {
    const twin = camtTwin(VALUTA, SLOGAN_MATCH);
    expect(marks(clampedSloganLine(), [twin])).toEqual(["skip_visible_row"]);
    expect(marks(clampedSloganLine(), [camtTwin(SLIP, SLOGAN_MATCH)])).toEqual([
      "skip_visible_row",
    ]);
    expect(
      marks(clampedSloganLine(), [camtTwin(BOOKED, SLOGAN_MATCH)]),
    ).toEqual(["skip_visible_row"]);
  });

  it("C387-1 / C384-1: a second identical slogan charge on the booking day stays new", () => {
    expect(
      markBankCsvImportRows(
        [clampedSloganLine(), { ...clampedSloganLine(), occurrence: 2 }],
        [camtTwin(BOOKED, SLOGAN_MATCH)],
        options,
      ),
    ).toEqual(["skip_visible_row", "save"]);
  });

  it("G387-1: a short shop before a postcode inverts and takes the same-day CAMT twin", () => {
    const shop = "LIDL 12345 BERLIN";
    const purpose = `${shop} Umsatz vom 29.09.2023`;
    const resolved = resolveBankBookingDisplay({
      counterpart: "MUSTER MAX",
      purpose,
      invertCardHolderSlip: true,
    });
    expect(resolved.title).toBe(shop);
    expect(resolved.title).not.toBe("MUSTER MAX");
    const amount = 4.2;
    const row: BankCsvDupImpactRow = {
      date: BOOKED,
      amount,
      description: resolved.title,
      flow: "expense",
      category: "Software",
      hashDescription: "MUSTER MAX",
      slotMatchText: resolved.payee,
    };
    const twin: BankCsvDupImpactExisting = {
      date: BOOKED,
      amount,
      flow: "expense",
      accountId,
      importHash: bankCsvImportKeyCandidates({
        date: BOOKED,
        amount,
        description: shop,
        flow: "expense",
        ref: "SYNTHREF-LIDL-BOOKED",
        refSource: "servicer",
        accountKeyScope: accountId,
      }).primary,
      cleared: true,
      clearedTwinCovers: true, // sound reconcile twin (import-impact verdict)
      payee: shop,
      statementSource: "camt",
    };
    expect(markBankCsvImportRows([row], [twin], options)).toEqual([
      "skip_visible_row",
    ]);
  });

  it("O387-2: slip on the booking day itself (no window days) still takes the short-slogan CAMT twin", () => {
    expect(
      marks(clampedSloganLine("29.09.2023"), [camtTwin(BOOKED, SLOGAN_MATCH)]),
    ).toEqual(["skip_visible_row"]);
    // Controls: another shop, or a second identical charge, stay new.
    expect(
      marks(clampedSloganLine("29.09.2023"), [camtTwin(BOOKED, OTHER_SHOP)]),
    ).toEqual(["save"]);
    expect(
      markBankCsvImportRows(
        [
          clampedSloganLine("29.09.2023"),
          { ...clampedSloganLine("29.09.2023"), occurrence: 2 },
        ],
        [camtTwin(BOOKED, SLOGAN_MATCH)],
        options,
      ),
    ).toEqual(["skip_visible_row", "save"]);
  });

  it("G387-2: a shop-first earlier-slip line does not take the same-day other charge's CAMT", () => {
    expect(
      markBankCsvImportRows(
        [
          clampedSloganLine("27.09.2023"),
          { ...clampedSloganLine("29.09.2023"), occurrence: 2 },
        ],
        [camtTwin(SLIP, SLOGAN_MATCH), camtTwin(BOOKED, SLOGAN_MATCH)],
        options,
      ),
    ).toEqual(["skip_visible_row", "skip_visible_row"]);
  });

  it("G387-2: a long shop headline also prefers its slip-day CAMT over the booking-day twin", () => {
    expect(
      markBankCsvImportRows(
        [
          clampedShopLine(SHOP, "27.09.2023"),
          { ...clampedShopLine(SHOP, "29.09.2023"), occurrence: 2 },
        ],
        [camtTwin(SLIP), camtTwin(BOOKED)],
        options,
      ),
    ).toEqual(["skip_visible_row", "skip_visible_row"]);
  });

  it("C387-1: the window text is the shop, not the postcode/city remainder alone", () => {
    const cityOnly = camtTwin(VALUTA, SLOGAN_REMAINDER);
    expect(marks(clampedSloganLine(), [cityOnly])).toEqual(["save"]);
  });

  it("persist lookup days include the window only via slotMatchText", () => {
    expect(
      budgetActualsLineLookupDates({ date: BOOKED, payee: "MUSTER MAX" }),
    ).toEqual([BOOKED]);
    expect(
      budgetActualsLineLookupDates({
        date: BOOKED,
        payee: "MUSTER MAX",
        slotMatchText: cardLine(),
      }),
    ).toEqual([BOOKED, VALUTA, SLIP]);
  });
});

describe("card slip date window for hidden text slots (C-1 card)", () => {
  it("same booking day still matches with the holder in Name", () => {
    expect(marks(refless(), [camtTwin(BOOKED)])).toEqual(["skip_visible_row"]);
  });

  it("twin booked on the Valuta day (D-1) is taken", () => {
    expect(marks(refless(), [camtTwin(VALUTA)])).toEqual(["skip_visible_row"]);
  });

  it("twin booked on the Umsatz-vom day (D-2) is taken", () => {
    expect(marks(refless(), [camtTwin(SLIP)])).toEqual(["skip_visible_row"]);
  });

  it("control: another shop on the same day and amount stays new", () => {
    expect(marks(refless(), [camtTwin(VALUTA, OTHER_SHOP)])).toEqual(["save"]);
  });

  it("control: a twin before the Umsatz-vom day stays new", () => {
    expect(marks(refless(), [camtTwin("2023-09-26")])).toEqual(["save"]);
  });

  it("control: without an Umsatz-vom date there is no window", () => {
    expect(marks(refless(cardLine(SHOP, null)), [camtTwin(VALUTA)])).toEqual([
      "save",
    ]);
  });

  it("control: a visible (not cleared) row on another day is no slot", () => {
    expect(marks(refless(), [camtTwin(VALUTA, SHOP, false)])).toEqual(["save"]);
  });

  it("control: a line with its own bank ref never takes the window (#359)", () => {
    const row: BankCsvDupImpactRow = {
      ...refless(),
      ref: "SYNTHREF0099",
      refSource: "servicer",
    };
    expect(marks(row, [camtTwin(VALUTA)])).toEqual(["save"]);
  });

  it("one hidden twin takes one line only", () => {
    expect(
      markBankCsvImportRows(
        [refless(), { ...refless(), occurrence: 2 }],
        [camtTwin(VALUTA)],
        options,
      ),
    ).toEqual(["skip_visible_row", "save"]);
  });

  it("control: same holder line, another shop in the window stays new", () => {
    // Stored twin is itself a holder-first card line (e.g. an older CSV
    // import, cleared): the shared holder line alone must not match.
    expect(marks(refless(), [camtTwin(VALUTA, cardLine(OTHER_SHOP))])).toEqual([
      "save",
    ]);
    expect(marks(refless(), [camtTwin(VALUTA, "MUSTER MAX")])).toEqual([
      "save",
    ]);
    // Same shop stored as a holder-first card line is still that booking.
    expect(marks(refless(), [camtTwin(VALUTA, cardLine())])).toEqual([
      "skip_visible_row",
    ]);
  });

  it("alt idents run from the slip day up to the day before booking", () => {
    expect(
      budgetActualsCardSlipAltIdents(
        `${accountId}|${BOOKED}|-17.40`,
        cardLine(),
      ),
    ).toEqual([`${accountId}|${VALUTA}|-17.40`, `${accountId}|${SLIP}|-17.40`]);
    expect(
      budgetActualsCardSlipAltIdents(
        `${accountId}|${BOOKED}|-17.40`,
        cardLine(SHOP, "01.09.2023"),
      ),
    ).toEqual([]);
    expect(
      budgetActualsCardSlipAltIdents(
        `${accountId}|${BOOKED}|-17.40`,
        cardLine(SHOP, "30.09.2023"),
      ),
    ).toEqual([]);
  });
});

/** Stored visible CSV row of the card line on its booking day (keep of T). */
function visibleKeep(
  date = BOOKED,
  importHash: string | null = bankCsvImportKeyCandidates({
    date: BOOKED,
    amount: AMOUNT,
    description: cardLine(),
    flow: "expense",
    accountKeyScope: accountId,
  }).primary,
): BankCsvDupImpactExisting {
  return {
    date,
    amount: AMOUNT,
    flow: "expense",
    accountId,
    importHash,
    cleared: false,
    payee: cardLine(),
    statementSource: "csv",
  };
}

describe("card slip window coverage across keys (C384-1)", () => {
  const twoLines = [refless(), { ...refless(), occurrence: 2 }];

  it("visible keep V on the booking day claimed by hash covers hidden twin T on the slip day: occurrence 2 is new", () => {
    const out = markBankCsvImportRows(
      twoLines,
      [visibleKeep(), camtTwin(SLIP)],
      options,
    );
    expect(out[0]).not.toBe("save");
    expect(out[1]).toBe("save");
  });

  it("same with T on the Valuta day", () => {
    expect(
      markBankCsvImportRows(
        twoLines,
        [visibleKeep(), camtTwin(VALUTA)],
        options,
      )[1],
    ).toBe("save");
  });

  it("unclaimed visible keep (no hash) on the booking day covers T: the second line is new", () => {
    expect(
      markBankCsvImportRows(
        twoLines,
        [visibleKeep(BOOKED, null), camtTwin(VALUTA)],
        options,
      ),
    ).toEqual(["skip_visible_row", "save"]);
  });

  it("a keep covers only one twin: two hidden twins + one keep leave one slot", () => {
    const out = markBankCsvImportRows(
      twoLines,
      [visibleKeep(), camtTwin(SLIP), camtTwin(VALUTA)],
      options,
    );
    expect(out[0]).not.toBe("save");
    expect(out[1]).toBe("skip_visible_row");
  });

  it("control: a visible row of another shop on the booking day does not cover T", () => {
    const other = { ...visibleKeep(BOOKED, null), payee: cardLine(OTHER_SHOP) };
    expect(
      markBankCsvImportRows(twoLines, [other, camtTwin(VALUTA)], options),
    ).toEqual(["skip_visible_row", "skip_visible_row"]);
  });

  it("C387-1: claimed cover text is the shop plus remainder, not the postcode/city alone", () => {
    const sloganLine = clampedSloganLine();
    const hash = "bankcsv:synth-slogan-keep";
    const cover = budgetActualsClaimedCoverTexts(
      [{ ...sloganLine, importHash: hash }],
      (line) => line.importHash,
    );
    expect(cover.get(hash)).toEqual([SLOGAN_MATCH]);
    expect(cover.get(hash)).not.toEqual([SLOGAN_REMAINDER]);
  });

  it("O387-1: a keep claimed by hash on the booking day covers T on the booking day: the shop-first second charge is new", () => {
    // Real VR CSV: line 1 re-claims its stored row by hash (holder hash text);
    // the CAMT twin T is cleared on the same Buchungstag. Line 2 is a genuine
    // second identical charge; its shop headline must not take T on its own
    // key while V (claimed) still stands for T.
    const shopLine = (occurrence?: number) => ({
      ...clampedShopLine(),
      hashDescription: "MUSTER MAX",
      ...(occurrence ? { occurrence } : {}),
    });
    const keep = visibleKeep(
      BOOKED,
      bankCsvImportKeyCandidates({
        date: BOOKED,
        amount: AMOUNT,
        description: "MUSTER MAX",
        flow: "expense",
        accountKeyScope: accountId,
      }).primary,
    );
    const out = markBankCsvImportRows(
      [shopLine(), shopLine(2)],
      [keep, camtTwin(BOOKED)],
      options,
    );
    expect(out[0]).not.toBe("save");
    expect(out[1]).toBe("save");
    // Control: without the keep, the single line still takes T.
    expect(marks(shopLine(), [camtTwin(BOOKED)])).toEqual(["skip_visible_row"]);
  });

  it("C-1 card stays: no V, only T → skip", () => {
    expect(marks(refless(), [camtTwin(SLIP)])).toEqual(["skip_visible_row"]);
  });
});

describe("preview month set includes the card slip window (C384-2)", () => {
  const octLine = (): BankCsvDupImpactRow => ({
    date: "2023-10-03",
    amount: AMOUNT,
    description: "MUSTER MAX",
    slotMatchText: cardLine(SHOP, "29.09.2023"),
    flow: "expense",
    category: "Software",
  });

  it("line booked 03.10.2023 with Umsatz vom 29.09.2023 fetches 2023-09 and 2023-10", () => {
    expect(listBankCsvRowPeriods([octLine()])).toEqual([
      { year: 2023, month: 9 },
      { year: 2023, month: 10 },
    ]);
  });

  it("without slip text only the booking month", () => {
    expect(
      listBankCsvRowPeriods([{ ...octLine(), slotMatchText: undefined }]),
    ).toEqual([{ year: 2023, month: 10 }]);
  });

  it("preview over the fetched months takes the previous-month hidden twin (matches persist)", () => {
    // Ledger holds only the September hidden twin; the preview loads the
    // months listBankCsvRowPeriods names, as the save hook does.
    const ledger = [camtTwin("2023-09-29")];
    const months = new Set(
      listBankCsvRowPeriods([octLine()]).map((p) => `${p.year}-${p.month}`),
    );
    const fetched = ledger.filter((row) => {
      const [y, m] = row.date.split("-").map(Number);
      return months.has(`${y}-${m}`);
    });
    expect(markBankCsvImportRows([octLine()], fetched, options)).toEqual([
      "skip_visible_row",
    ]);
  });
});

describe("card slip window edges (S3-3)", () => {
  const ident = (booked: string) => `${accountId}|${booked}|-17.40`;

  it("7 days back is inside, 8 days back is outside", () => {
    expect(
      budgetActualsCardSlipAltIdents(
        ident("2023-09-29"),
        cardLine(SHOP, "22.09.2023"),
      ),
    ).toHaveLength(7);
    expect(
      budgetActualsCardSlipAltIdents(
        ident("2023-09-29"),
        cardLine(SHOP, "21.09.2023"),
      ),
    ).toEqual([]);
  });

  it("year boundary: Umsatz vom 29.12.2023, booked 02.01.2024", () => {
    expect(
      budgetActualsLineLookupDates({
        date: "2024-01-02",
        payee: "MUSTER MAX",
        slotMatchText: cardLine(SHOP, "29.12.2023"),
      }),
    ).toEqual([
      "2024-01-02",
      "2024-01-01",
      "2023-12-31",
      "2023-12-30",
      "2023-12-29",
    ]);
    expect(
      listBankCsvRowPeriods([
        {
          date: "2024-01-02",
          description: "MUSTER MAX",
          slotMatchText: cardLine(SHOP, "29.12.2023"),
        },
      ]),
    ).toEqual([
      { year: 2023, month: 12 },
      { year: 2024, month: 1 },
    ]);
  });

  it("2-digit year: Umsatz vom 27.09.23 opens the window as 2023", () => {
    expect(
      budgetActualsLineLookupDates({
        date: BOOKED,
        payee: "MUSTER MAX",
        slotMatchText: cardLine(SHOP, "27.09.23"),
      }),
    ).toEqual([BOOKED, VALUTA, SLIP]);
    expect(
      marks(refless(cardLine(SHOP, "27.09.23")), [camtTwin(SLIP)]),
    ).toEqual(["skip_visible_row"]);
  });
});

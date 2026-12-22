import { describe, expect, it } from "vitest";
import type { HouseholdContractRow } from "@/lib/captain/contracts/contracts-shared";
import {
  CONTRACT_LIST_VIEW_DEFAULT,
  contractCategoryTitle,
  contractListSubtitle,
  contractNextDebitIso,
  contractsHaveMultipleCategories,
  earliestActiveContractDebit,
  groupHouseholdContractRowsByCategory,
  monthlyFromYearlyPaymentSum,
  parseContractListView,
  sortHouseholdContractRows,
  splitContractBookRows,
  sumActiveMonthlyByCurrency,
  sumYearlyPaymentsByCurrency,
} from "@/lib/captain/contracts/contracts-table-shared";
import { formatDateDayShortMonth } from "@/lib/captain/core/formatters";
import { formatLocaleForUiLocale } from "@/lib/i18n/config";

function row(
  partial: Pick<HouseholdContractRow, "id" | "displayName"> &
    Partial<
      Pick<
        HouseholdContractRow,
        | "status"
        | "cadence"
        | "lastAmount"
        | "monthlyEquivalent"
        | "currency"
        | "category"
      >
    >,
) {
  return {
    id: partial.id,
    displayName: partial.displayName,
    status: partial.status ?? "active",
    cadence: partial.cadence ?? "monthly",
    lastAmount: partial.lastAmount ?? null,
    monthlyEquivalent: partial.monthlyEquivalent ?? null,
    currency: partial.currency ?? "EUR",
    category: partial.category ?? null,
  };
}

describe("sortHouseholdContractRows", () => {
  it("sorts names with a locale-aware collator", () => {
    const sorted = sortHouseholdContractRows(
      [
        row({ id: "2", displayName: "Telekom" }),
        row({ id: "1", displayName: "Netflix" }),
      ],
      "name",
      false,
      "de-DE",
      "Contract",
    );
    expect(sorted.map((item) => item.id)).toEqual(["1", "2"]);
  });

  it("orders status by the product machine, not alphabet", () => {
    const sorted = sortHouseholdContractRows(
      [
        row({ id: "ended", displayName: "A", status: "ended" }),
        row({ id: "active", displayName: "B", status: "active" }),
        row({ id: "paused", displayName: "C", status: "paused" }),
      ],
      "status",
      false,
      "en-DE",
      "Contract",
    );
    expect(sorted.map((item) => item.id)).toEqual([
      "active",
      "paused",
      "ended",
    ]);
  });

  it("orders cadence from weekly to irregular", () => {
    const sorted = sortHouseholdContractRows(
      [
        row({ id: "y", displayName: "A", cadence: "yearly" }),
        row({ id: "w", displayName: "B", cadence: "weekly" }),
        row({ id: "m", displayName: "C", cadence: "monthly" }),
      ],
      "cadence",
      false,
      "en-DE",
      "Contract",
    );
    expect(sorted.map((item) => item.id)).toEqual(["w", "m", "y"]);
  });

  it("keeps empty last-seen amounts at the end in both directions", () => {
    const rows = [
      row({ id: "empty", displayName: "A", lastAmount: null }),
      row({ id: "low", displayName: "B", lastAmount: 8 }),
      row({ id: "high", displayName: "C", lastAmount: 40 }),
    ];
    const asc = sortHouseholdContractRows(
      rows,
      "lastAmount",
      false,
      "en-DE",
      "Contract",
    );
    const desc = sortHouseholdContractRows(
      rows,
      "lastAmount",
      true,
      "en-DE",
      "Contract",
    );
    expect(asc.map((item) => item.id)).toEqual(["low", "high", "empty"]);
    expect(desc.map((item) => item.id)).toEqual(["high", "low", "empty"]);
  });

  it("sorts yearly payment from cadence × last-seen, empty last", () => {
    const rows = [
      row({ id: "empty", displayName: "A", lastAmount: null }),
      row({
        id: "monthly",
        displayName: "B",
        cadence: "monthly",
        lastAmount: 10,
      }),
      row({
        id: "yearly",
        displayName: "C",
        cadence: "yearly",
        lastAmount: 80,
      }),
      row({
        id: "irregular",
        displayName: "D",
        cadence: "irregular",
        lastAmount: 200,
        monthlyEquivalent: 5,
      }),
    ];
    const desc = sortHouseholdContractRows(
      rows,
      "yearlyPayment",
      true,
      "en-DE",
      "Contract",
    );
    expect(desc.map((item) => item.id)).toEqual([
      "monthly",
      "yearly",
      "irregular",
      "empty",
    ]);
  });
});

describe("sumYearlyPaymentsByCurrency", () => {
  it("sums cadence × last-seen in native currency and skips blanks", () => {
    expect(
      sumYearlyPaymentsByCurrency([
        row({
          id: "monthly",
          displayName: "B",
          cadence: "monthly",
          lastAmount: 10,
        }),
        row({
          id: "yearly",
          displayName: "C",
          cadence: "yearly",
          lastAmount: 80,
        }),
        row({ id: "empty", displayName: "A", lastAmount: null }),
        row({
          id: "irregular",
          displayName: "D",
          cadence: "irregular",
          lastAmount: 200,
          monthlyEquivalent: 5,
        }),
      ]),
    ).toEqual([{ currency: "EUR", total: 260 }]);
  });

  it("does not add mixed currencies together", () => {
    expect(
      sumYearlyPaymentsByCurrency([
        row({
          id: "eur",
          displayName: "A",
          cadence: "monthly",
          lastAmount: 10,
          currency: "EUR",
        }),
        row({
          id: "chf",
          displayName: "B",
          cadence: "yearly",
          lastAmount: 80,
          currency: "CHF",
        }),
      ]),
    ).toEqual([
      { currency: "CHF", total: 80 },
      { currency: "EUR", total: 120 },
    ]);
  });
});

describe("monthlyFromYearlyPaymentSum", () => {
  it("divides a yearly sum by 12 per currency", () => {
    expect(monthlyFromYearlyPaymentSum(1200)).toBe(100);
    expect(monthlyFromYearlyPaymentSum(0)).toBe(0);
    const sums = sumYearlyPaymentsByCurrency([
      row({
        id: "eur",
        displayName: "A",
        cadence: "monthly",
        lastAmount: 10,
        currency: "EUR",
      }),
      row({
        id: "chf",
        displayName: "B",
        cadence: "yearly",
        lastAmount: 80,
        currency: "CHF",
      }),
    ]);
    expect(
      sums.map((item) => ({
        currency: item.currency,
        monthly: monthlyFromYearlyPaymentSum(item.total),
      })),
    ).toEqual([
      { currency: "CHF", monthly: 80 / 12 },
      { currency: "EUR", monthly: 10 },
    ]);
  });
});

describe("contractCategoryTitle", () => {
  const label = (category: string) =>
    category === "Debt Repayment" ? "Schuldenrückzahlung" : category;

  it("wears the Konten financing name on debt repayment", () => {
    expect(contractCategoryTitle("Debt Repayment", label, "Finanzierung")).toBe(
      "Finanzierung (Schuldenrückzahlung)",
    );
    expect(contractCategoryTitle("Debt repayment", label, "Financing")).toBe(
      "Financing (Schuldenrückzahlung)",
    );
  });

  it("leaves other categories as the budget label", () => {
    expect(contractCategoryTitle("Rent", label, "Finanzierung")).toBe("Rent");
    expect(contractCategoryTitle("  ", label, "Finanzierung")).toBe("  ");
  });

  it("does not repeat the name when financing already matches", () => {
    expect(
      contractCategoryTitle(
        "Debt Repayment",
        () => "Finanzierung",
        "Finanzierung",
      ),
    ).toBe("Finanzierung");
  });
});

describe("groupHouseholdContractRowsByCategory", () => {
  const label = (category: string) =>
    category === "Rent"
      ? "Miete"
      : category === "Insurance"
        ? "Versicherung"
        : category;

  it("groups by category, sorts labels, and keeps uncategorized last", () => {
    const grouped = groupHouseholdContractRowsByCategory(
      [
        row({ id: "none", displayName: "X", category: null }),
        row({ id: "rent-b", displayName: "B", category: "Rent" }),
        row({ id: "ins", displayName: "C", category: "Insurance" }),
        row({ id: "rent-a", displayName: "A", category: "Rent" }),
        row({ id: "blank", displayName: "Y", category: "  " }),
      ],
      "de-DE",
      label,
    );
    expect(grouped.map((group) => group.category)).toEqual([
      "Rent",
      "Insurance",
      null,
    ]);
    expect(grouped[0]?.rows.map((item) => item.id)).toEqual([
      "rent-b",
      "rent-a",
    ]);
    expect(grouped[2]?.rows.map((item) => item.id)).toEqual(["none", "blank"]);
  });
});

describe("contract list view", () => {
  it("parses list vs by-category", () => {
    expect(CONTRACT_LIST_VIEW_DEFAULT).toBe("list");
    expect(parseContractListView("list")).toBe("list");
    expect(parseContractListView("category")).toBe("category");
    expect(parseContractListView("nope")).toBeNull();
    expect(parseContractListView(null)).toBeNull();
  });

  it("needs two named categories before grouping is offered", () => {
    expect(
      contractsHaveMultipleCategories([
        row({ id: "1", displayName: "A", category: "Rent" }),
        row({ id: "2", displayName: "B", category: null }),
      ]),
    ).toBe(false);
    expect(
      contractsHaveMultipleCategories([
        row({ id: "1", displayName: "A", category: "Rent" }),
        row({ id: "2", displayName: "B", category: "Insurance" }),
      ]),
    ).toBe(true);
  });

  it("keeps paused and ended rows in trailing groups", () => {
    const split = splitContractBookRows([
      row({ id: "paused", displayName: "Disney+", status: "paused" }),
      row({ id: "active", displayName: "Netflix", status: "active" }),
      row({ id: "ended", displayName: "Old", status: "ended" }),
      row({ id: "suggested", displayName: "Maybe", status: "suggested" }),
      row({ id: "rejected", displayName: "No", status: "rejected" }),
    ]);
    expect(split.listed.map((item) => item.id)).toEqual(["active"]);
    expect(split.paused.map((item) => item.id)).toEqual(["paused"]);
    expect(split.ended.map((item) => item.id)).toEqual(["ended"]);
    const listed = sortHouseholdContractRows(
      split.listed,
      "status",
      false,
      "de-DE",
      "Vertrag",
    );
    const paused = sortHouseholdContractRows(
      split.paused,
      "status",
      false,
      "de-DE",
      "Vertrag",
    );
    const ended = sortHouseholdContractRows(
      split.ended,
      "status",
      false,
      "de-DE",
      "Vertrag",
    );
    expect([...listed, ...paused, ...ended].map((item) => item.id)).toEqual([
      "active",
      "paused",
      "ended",
    ]);
  });
});

const TODAY = "2026-10-05";

function debitRow(partial: {
  id: string;
  displayName: string;
  status?: "active" | "paused" | "ended";
  cadence?: "weekly" | "monthly" | "quarterly" | "yearly" | "irregular";
  nextRenewal?: string | null;
  evidenceDate?: string | null;
  lastAmount?: number | null;
  currency?: string;
}) {
  return {
    id: partial.id,
    displayName: partial.displayName,
    status: partial.status ?? "active",
    cadence: partial.cadence ?? "monthly",
    nextRenewal: partial.nextRenewal ?? null,
    evidenceBookings: partial.evidenceDate
      ? [{ date: partial.evidenceDate, amount: 1 }]
      : [],
    lastAmount: partial.lastAmount ?? 10,
    monthlyEquivalent: null,
    currency: partial.currency ?? "EUR",
  };
}

describe("contract next debit", () => {
  it("steps the booking ahead of a future renewal", () => {
    expect(
      contractNextDebitIso(
        debitRow({
          id: "netflix",
          displayName: "Netflix",
          nextRenewal: "2026-10-08",
          evidenceDate: "2026-09-01",
        }),
        TODAY,
      ),
    ).toBe("2026-11-01");
  });

  it("steps the booking when the renewal is far in the future", () => {
    expect(
      contractNextDebitIso(
        debitRow({
          id: "far",
          displayName: "Far",
          nextRenewal: "2027-06-01",
          evidenceDate: "2026-09-08",
        }),
        TODAY,
      ),
    ).toBe("2026-10-08");
  });

  it("steps a past renewal when the row has no booking", () => {
    expect(
      contractNextDebitIso(
        debitRow({
          id: "past-only",
          displayName: "Past only",
          nextRenewal: "2026-09-12",
        }),
        TODAY,
      ),
    ).toBe("2026-10-12");
  });

  it("leaves a future renewal off the debit when there is no booking", () => {
    expect(
      contractNextDebitIso(
        debitRow({
          id: "future-only",
          displayName: "Future only",
          nextRenewal: "2026-10-08",
        }),
        TODAY,
      ),
    ).toBeNull();
  });

  it("steps a newer booking when the stored renewal is already past", () => {
    expect(
      contractNextDebitIso(
        debitRow({
          id: "stale",
          displayName: "Stale",
          nextRenewal: "2024-01-15",
          evidenceDate: "2026-09-12",
        }),
        TODAY,
      ),
    ).toBe("2026-10-12");
  });

  it("steps the newest booking forward by cadence", () => {
    expect(
      contractNextDebitIso(
        debitRow({
          id: "rent",
          displayName: "Miete",
          evidenceDate: "2026-09-12",
        }),
        TODAY,
      ),
    ).toBe("2026-10-12");
    expect(
      contractNextDebitIso(
        debitRow({
          id: "week",
          displayName: "Week",
          cadence: "weekly",
          evidenceDate: "2026-10-01",
        }),
        TODAY,
      ),
    ).toBe("2026-10-08");
  });

  it("keeps the original day when a month is shorter", () => {
    expect(
      contractNextDebitIso(
        debitRow({
          id: "end",
          displayName: "End",
          evidenceDate: "2026-01-31",
        }),
        "2026-03-01",
      ),
    ).toBe("2026-03-31");
  });

  it("does not invent a debit for irregular", () => {
    expect(
      contractNextDebitIso(
        debitRow({
          id: "odd",
          displayName: "Odd",
          cadence: "irregular",
          evidenceDate: "2026-09-01",
        }),
        TODAY,
      ),
    ).toBeNull();
    expect(
      contractNextDebitIso(
        debitRow({
          id: "past",
          displayName: "Past",
          cadence: "irregular",
          nextRenewal: "2026-09-01",
        }),
        TODAY,
      ),
    ).toBeNull();
    expect(
      contractNextDebitIso(
        debitRow({
          id: "soon",
          displayName: "Soon",
          cadence: "irregular",
          nextRenewal: "2026-10-20",
        }),
        TODAY,
      ),
    ).toBeNull();
  });

  it("picks the soonest active debit and skips paused", () => {
    const next = earliestActiveContractDebit(
      [
        debitRow({
          id: "disney",
          displayName: "Disney+",
          status: "paused",
          evidenceDate: "2026-10-06",
        }),
        debitRow({
          id: "netflix",
          displayName: "Netflix",
          evidenceDate: "2026-10-08",
        }),
        debitRow({
          id: "rent",
          displayName: "Miete",
          evidenceDate: "2026-10-12",
        }),
      ],
      TODAY,
      "de-DE",
      "Vertrag",
    );
    expect(next).toEqual({
      id: "netflix",
      name: "Netflix",
      date: "2026-10-08",
    });
  });

  it("formats the list subline as category and day-month, or paused or ended", () => {
    const de = formatLocaleForUiLocale("de");
    const date = formatDateDayShortMonth("2026-10-08", de);
    expect(
      contractListSubtitle({
        status: "active",
        categoryLabel: "Abos",
        debitDateLabel: date,
        pausedLabel: "pausiert",
        endedLabel: "beendet",
      }),
    ).toMatch(/^Abos · 8\.\s*Okt/i);
    expect(
      contractListSubtitle({
        status: "paused",
        categoryLabel: "Abos",
        debitDateLabel: date,
        pausedLabel: "pausiert",
        endedLabel: "beendet",
      }),
    ).toBe("Abos · pausiert");
    expect(
      contractListSubtitle({
        status: "ended",
        categoryLabel: "Abos",
        debitDateLabel: date,
        pausedLabel: "pausiert",
        endedLabel: "beendet",
      }),
    ).toBe("Abos · beendet");
  });
});

describe("sumActiveMonthlyByCurrency", () => {
  it("sums active monthly equivalents and leaves paused out", () => {
    expect(
      sumActiveMonthlyByCurrency([
        debitRow({
          id: "netflix",
          displayName: "Netflix",
          lastAmount: 10,
        }),
        debitRow({
          id: "disney",
          displayName: "Disney+",
          status: "paused",
          lastAmount: 8.99,
        }),
        debitRow({
          id: "old",
          displayName: "Old",
          status: "ended",
          lastAmount: 20,
        }),
        debitRow({
          id: "chf",
          displayName: "Swiss",
          lastAmount: 12,
          currency: "CHF",
        }),
      ]),
    ).toEqual([
      { currency: "CHF", total: 12 },
      { currency: "EUR", total: 10 },
    ]);
  });
});

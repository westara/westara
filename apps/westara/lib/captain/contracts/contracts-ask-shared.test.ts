import { describe, expect, it } from "vitest";

import {
  buildContractsAskNotes,
  contractKindOverlap,
  contractsMissingNoticeBy,
  shrinkContractsAskPayloadJson,
  sumContractsAnnual,
} from "@/lib/captain/contracts/contracts-ask-shared";
import type { HouseholdContractRow } from "@/lib/captain/contracts/contracts-shared";

function row(
  partial: Partial<HouseholdContractRow> &
    Pick<HouseholdContractRow, "displayName">,
): HouseholdContractRow {
  return {
    id: partial.id ?? "c1",
    userId: "u1",
    displayName: partial.displayName,
    category: partial.category ?? null,
    lastAmount: partial.lastAmount ?? 10,
    currency: partial.currency ?? "EUR",
    cadence: partial.cadence ?? "monthly",
    source: partial.source ?? "user",
    confidence: null,
    status: partial.status ?? "active",
    rejectKey: null,
    kind: partial.kind ?? null,
    startDate: null,
    minimumTermUntil: null,
    noticePeriodDays: null,
    noticeBy: partial.noticeBy ?? null,
    nextRenewal: null,
    hasCustomerNumber: false,
    paymentAccountId: null,
    linkedLoanAccountId: null,
    notes: null,
    monthlyEquivalent: partial.monthlyEquivalent ?? null,
    evidenceTransactionIds: [],
    evidenceBookings: partial.evidenceBookings ?? [],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

describe("contracts ask notes", () => {
  it("flags streaming overlap and missing yearly notice-by", () => {
    const rows = [
      row({ displayName: "Netflix", kind: "streaming", lastAmount: 13 }),
      row({ displayName: "Disney+", kind: "streaming", lastAmount: 10 }),
      row({
        displayName: "Haftpflicht",
        kind: "insurance",
        cadence: "yearly",
        lastAmount: 80,
      }),
    ];
    expect(contractKindOverlap(rows)).toEqual([
      { kind: "streaming", count: 2 },
    ]);
    expect(contractsMissingNoticeBy(rows)).toEqual(["Haftpflicht"]);
    const notes = buildContractsAskNotes({
      scope: "me",
      rows,
      planExpenseAnnual: 12_000,
    });
    expect(notes.some((line) => line.includes("streaming × 2"))).toBe(true);
    expect(notes.some((line) => line.includes("Haftpflicht"))).toBe(true);
    expect(notes.some((line) => line.includes("vs plan expenses"))).toBe(true);
    expect(notes.join("\n")).not.toMatch(/Kündigungsservice|cancel Disney/i);
  });

  it("counts streaming overlap from bookings in the last 90 days", () => {
    const old = row({
      displayName: "Oldflix",
      kind: "streaming",
      evidenceBookings: [
        {
          id: "1",
          date: "2025-01-01",
          payee: "Oldflix",
          amount: 10,
          flow: "expense",
        },
      ],
    });
    const recent = row({
      displayName: "Netflix",
      kind: "streaming",
      evidenceBookings: [
        {
          id: "2",
          date: "2026-08-01",
          payee: "Netflix",
          amount: 13,
          flow: "expense",
        },
      ],
    });
    const other = row({
      displayName: "Disney+",
      kind: "streaming",
      evidenceBookings: [
        {
          id: "3",
          date: "2026-08-20",
          payee: "Disney",
          amount: 10,
          flow: "expense",
        },
      ],
    });
    expect(contractKindOverlap([old, recent, other], "2026-09-02")).toEqual([
      { kind: "streaming", count: 2 },
    ]);
  });

  it("annualizes only active last-seen", () => {
    expect(
      sumContractsAnnual([
        row({ displayName: "A", status: "active", lastAmount: 10 }),
        row({ displayName: "B", status: "paused", lastAmount: 100 }),
      ]),
    ).toBe(120);
  });

  it("reports how many contracts remain after shrinking", () => {
    const payload = Array.from({ length: 40 }, (_, i) => ({
      name: `Contract with a longer display name ${i}`,
      status: "active",
      cadence: "monthly",
      lastAmount: 12.34,
      currency: "EUR",
      kind: "streaming",
      noticeBy: "2026-12-31",
      category: "Subscriptions",
    }));
    const shrunk = shrinkContractsAskPayloadJson(payload, 2000);
    expect(shrunk.total).toBe(40);
    expect(shrunk.shown).toBeLessThan(40);
    expect(shrunk.shown).toBeGreaterThan(0);
    expect(JSON.parse(shrunk.json)).toHaveLength(shrunk.shown);
  });
});

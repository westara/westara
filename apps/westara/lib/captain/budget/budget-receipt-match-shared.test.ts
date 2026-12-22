import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { parseAmazonOrderHistoryCsv } from "@/lib/captain/budget/budget-receipt-amazon-shared";
import {
  AMAZON_UNASSIGNED_MEMO,
  type AmazonReceiptProposal,
  amazonReceiptGrokTitleWindow,
  amazonReceiptItemsInWindow,
  amazonReceiptLeftoverPromptRows,
  amazonReceiptLeftoverTitleWindow,
  amazonReceiptOrderWindow,
  amazonReceiptProductLabels,
  amazonReceiptRemainderEuros,
  isAmazonReceiptCandidateBooking,
  matchAmazonReceipts,
  withAmazonReceiptCategory,
} from "@/lib/captain/budget/budget-receipt-match-shared";

const DE_FIXTURE = readFileSync(
  join(
    dirname(fileURLToPath(import.meta.url)),
    "fixtures/amazon-order-history-de.csv",
  ),
  "utf8",
);

const SAMPLE = `Order ID,Order Date,Total Owed,ASIN,Product Name,Quantity,Order Status
302-aaa,2026-09-01,40.00,B00FOOD,Kaffee,1,Shipped
302-aaa,2026-09-01,47.43,B00SHOE,Schuhe,1,Shipped
302-gift,2026-09-08,30.00,B00GIFT,Teil,1,Shipped
`;

function booking(
  partial: Partial<
    Parameters<typeof matchAmazonReceipts>[0]["bookings"][number]
  > & {
    id: string;
    amount: number;
    date: string;
  },
) {
  return {
    payee: "Amazon EU",
    flow: "expense" as const,
    category: "Other",
    ...partial,
  };
}

describe("matchAmazonReceipts", () => {
  it("uniquely matches an Amazon debit to Σ Total Owed and splits by title category", () => {
    const parsed = parseAmazonOrderHistoryCsv(SAMPLE);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const result = matchAmazonReceipts({
      items: parsed.items,
      bookings: [
        booking({ id: "tx-amazon", amount: 87.43, date: "2026-09-02" }),
        booking({
          id: "tx-coffee",
          amount: 40,
          date: "2026-09-02",
          payee: "Cafe Central",
        }),
      ],
      asOfDate: "2026-09-10",
      categorizeTitle: (title) =>
        title.includes("Kaffee") ? "Groceries" : "Clothing",
    });
    expect(result.proposals).toHaveLength(1);
    expect(result.proposals[0]?.identityId).toBe("tx-amazon");
    expect(result.proposals[0]?.payee).toBe("Amazon EU");
    expect(result.proposals[0]?.date).toBe("2026-09-02");
    expect(result.proposals[0]?.amount).toBe(87.43);
    expect(result.proposals[0]?.coverage).toBe("exact");
    expect(result.proposals[0]?.kind).toBe("split");
    expect(result.proposals[0]?.parts).toEqual([
      { amount: 40, category: "Groceries", notes: null },
    ]);
    expect(result.proposals[0]?.remainderCategory).toBe("Clothing");
    expect(result.proposals[0]?.remainderNotes).toBeNull();
    expect(result.unmatchedBookingIds).toEqual([]);
  });

  it("does not let a €40 Amazon line eat a €40 coffee booking", () => {
    const parsed = parseAmazonOrderHistoryCsv(SAMPLE);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const result = matchAmazonReceipts({
      items: parsed.items,
      bookings: [
        booking({
          id: "tx-coffee",
          amount: 40,
          date: "2026-09-02",
          payee: "Cafe Central",
        }),
      ],
      asOfDate: "2026-09-10",
    });
    expect(result.proposals).toEqual([]);
    expect(result.unmatchedBookingIds).toEqual([]);
  });

  it("puts an Other remainder when Total Owed does not cover the debit", () => {
    const parsed = parseAmazonOrderHistoryCsv(SAMPLE);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const result = matchAmazonReceipts({
      items: parsed.items.filter((item) => item.orderId === "302-gift"),
      bookings: [booking({ id: "tx-partial", amount: 50, date: "2026-09-08" })],
      asOfDate: "2026-09-10",
    });
    expect(result.proposals[0]?.kind).toBe("split");
    expect(result.proposals[0]?.coverage).toBe("remainder");
    expect(result.proposals[0]?.parts).toEqual([
      { amount: 30, category: "Other", notes: null },
    ]);
    expect(result.proposals[0]?.remainderCategory).toBe("Other");
    expect(result.proposals[0]?.remainderNotes).toBe(AMAZON_UNASSIGNED_MEMO);
  });

  it("falls back to 90 days for unique cents and drops 2014 rows from the item window", () => {
    const parsed =
      parseAmazonOrderHistoryCsv(`Order ID,Order Date,Total Owed,ASIN,Product Name,Quantity,Order Status
302-delay,2026-08-20,9.99,B00Y,Alt,1,Shipped
302-old,2014-01-02,9.99,B00Z,Vintage,1,Shipped
`);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const bookings = [
      booking({ id: "tx-delay", amount: 9.99, date: "2026-09-10" }),
    ];
    const window = amazonReceiptOrderWindow({
      bookings,
      asOfDate: "2026-09-10",
    });
    expect(
      amazonReceiptItemsInWindow(parsed.items, window).map(
        (item) => item.orderId,
      ),
    ).toEqual(["302-delay"]);
    const result = matchAmazonReceipts({
      items: parsed.items,
      bookings,
      asOfDate: "2026-09-10",
    });
    expect(result.proposals[0]?.identityId).toBe("tx-delay");
    expect(result.proposals[0]?.kind).toBe("recategorize");
    expect(result.proposals[0]?.itemSourceHashes).toHaveLength(1);
  });

  it("overrides review categories without changing matched amounts", () => {
    const recategorize: AmazonReceiptProposal = {
      identityId: "tx-one",
      payee: "AMZN Mktp",
      date: "2026-07-16",
      amount: 19.99,
      coverage: "exact",
      kind: "recategorize",
      parts: [{ amount: 19.99, category: "Other", notes: null }],
      remainderCategory: "Other",
      remainderNotes: null,
      itemSourceHashes: ["h1"],
      lines: [],
    };
    const recategorized = withAmazonReceiptCategory(
      recategorize,
      { role: "remainder" },
      "Projects",
    );
    expect(recategorized.remainderCategory).toBe("Projects");
    expect(recategorized.parts[0]?.category).toBe("Projects");
    expect(recategorized.amount).toBe(19.99);

    const split: AmazonReceiptProposal = {
      ...recategorize,
      identityId: "tx-split",
      amount: 50,
      kind: "split",
      coverage: "remainder",
      parts: [{ amount: 19.99, category: "Other", notes: null }],
      remainderCategory: "Other",
      remainderNotes: AMAZON_UNASSIGNED_MEMO,
    };
    expect(amazonReceiptRemainderEuros(split)).toBe(30.01);
    const partPatched = withAmazonReceiptCategory(
      split,
      { role: "part", index: 0 },
      "Home & Repairs",
    );
    expect(partPatched.parts[0]?.category).toBe("Home & Repairs");
    expect(partPatched.remainderCategory).toBe("Other");
    expect(
      withAmazonReceiptCategory(split, { role: "remainder" }, "Projects")
        .remainderCategory,
    ).toBe("Projects");
  });

  it("summarizes product titles for the confirm list", () => {
    expect(
      amazonReceiptProductLabels([
        { title: "Anonymized serum" },
        { title: "Anonymized mixer" },
        { title: "Anonymized bowl" },
      ]),
    ).toEqual({
      titles: ["Anonymized serum", "Anonymized mixer"],
      extra: 1,
    });
  });

  it("limits leftover Grok titles to ±7 days of as-of", () => {
    expect(amazonReceiptGrokTitleWindow("2026-09-10")).toEqual({
      start: "2026-09-03",
      end: "2026-09-17",
    });
  });

  it("matches the 80.94 three-item order on Σ Total Amount once", () => {
    const parsed = parseAmazonOrderHistoryCsv(DE_FIXTURE);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const result = matchAmazonReceipts({
      items: parsed.items,
      bookings: [
        booking({ id: "tx-multi", amount: 80.94, date: "2025-05-23" }),
      ],
      asOfDate: "2025-05-30",
    });
    expect(result.proposals).toHaveLength(1);
    expect(result.proposals[0]?.identityId).toBe("tx-multi");
    expect(result.proposals[0]?.itemSourceHashes).toHaveLength(3);
  });

  it("drops 2006 rows from a 2026 match window", () => {
    const parsed = parseAmazonOrderHistoryCsv(DE_FIXTURE);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const bookings = [
      booking({ id: "tx-now", amount: 19.99, date: "2026-09-01" }),
    ];
    const window = amazonReceiptOrderWindow({
      bookings,
      asOfDate: "2026-09-10",
    });
    expect(
      amazonReceiptItemsInWindow(parsed.items, window).some(
        (item) => item.orderId === "302-4444444-0000004",
      ),
    ).toBe(false);
    const result = matchAmazonReceipts({
      items: parsed.items,
      bookings,
      asOfDate: "2026-09-10",
    });
    expect(result.proposals[0]?.identityId).toBe("tx-now");
    expect(result.proposals[0]?.itemSourceHashes).toHaveLength(1);
  });

  it("counts a split shipment with one Order ID once", () => {
    const parsed = parseAmazonOrderHistoryCsv(DE_FIXTURE);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const result = matchAmazonReceipts({
      items: parsed.items.filter(
        (item) => item.orderId === "302-8888888-0000008",
      ),
      bookings: [booking({ id: "tx-ship", amount: 35, date: "2026-09-04" })],
      asOfDate: "2026-09-10",
    });
    expect(result.proposals).toHaveLength(1);
    expect(result.proposals[0]?.kind).toBe("recategorize");
    expect(result.proposals[0]?.itemSourceHashes).toHaveLength(2);
  });

  it("matches two nearby orders only when the subset is unique", () => {
    const parsed =
      parseAmazonOrderHistoryCsv(`Order ID,Order Date,Total Amount,ASIN,Product Name,Quantity,Order Status
302-a,2026-09-01,20.00,B00A,One,1,Closed
302-b,2026-09-02,15.00,B00B,Two,1,Closed
`);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const unique = matchAmazonReceipts({
      items: parsed.items,
      bookings: [booking({ id: "tx-pair", amount: 35, date: "2026-09-02" })],
      asOfDate: "2026-09-10",
    });
    expect(unique.proposals).toHaveLength(1);
    expect(unique.proposals[0]?.itemSourceHashes).toHaveLength(2);

    const ambiguous =
      parseAmazonOrderHistoryCsv(`Order ID,Order Date,Total Amount,ASIN,Product Name,Quantity,Order Status
302-a,2026-09-01,10.00,B00A,One,1,Closed
302-b,2026-09-01,20.00,B00B,Two,1,Closed
302-c,2026-09-01,15.00,B00C,Three,1,Closed
302-d,2026-09-01,15.00,B00D,Four,1,Closed
`);
    expect(ambiguous.ok).toBe(true);
    if (!ambiguous.ok) return;
    const skipped = matchAmazonReceipts({
      items: ambiguous.items,
      bookings: [booking({ id: "tx-amb", amount: 30, date: "2026-09-01" })],
      asOfDate: "2026-09-10",
    });
    expect(skipped.proposals).toEqual([]);
  });

  it("does not treat an under-cover remainder as unique when a second under-debit order sits outside the N-order cap", () => {
    const overRows = Array.from({ length: 7 }, (_, index) => {
      const n = String(index + 1).padStart(3, "0");
      return `302-over-${n},2026-09-10,80.00,B00O${n},Over ${n},1,Closed`;
    }).join("\n");
    const parsed =
      parseAmazonOrderHistoryCsv(`Order ID,Order Date,Total Amount,ASIN,Product Name,Quantity,Order Status
${overRows}
302-under-a,2026-09-09,30.00,B00UA,Under A,1,Closed
302-under-b,2026-09-03,20.00,B00UB,Under B,1,Closed
`);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const result = matchAmazonReceipts({
      items: parsed.items,
      bookings: [booking({ id: "tx-partial", amount: 50, date: "2026-09-10" })],
      asOfDate: "2026-09-10",
    });
    expect(result.proposals).toEqual([]);
  });

  it("does not attach an order larger than the Giro debit", () => {
    const parsed =
      parseAmazonOrderHistoryCsv(`Order ID,Order Date,Total Amount,ASIN,Product Name,Quantity,Order Status
302-big,2026-09-01,80.94,B00Z,Bundle,1,Closed
`);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const result = matchAmazonReceipts({
      items: parsed.items,
      bookings: [booking({ id: "tx-gift", amount: 50, date: "2026-09-01" })],
      asOfDate: "2026-09-10",
    });
    expect(result.proposals).toEqual([]);
  });

  it("does not treat a split Amazon leg as a receipt candidate", () => {
    const parsed = parseAmazonOrderHistoryCsv(SAMPLE);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const leg = booking({
      id: "leg-groceries",
      amount: 40,
      date: "2026-09-02",
      splitRole: "leg",
      splitParentId: "tx-split",
      category: "Groceries",
    });
    expect(isAmazonReceiptCandidateBooking(leg)).toBe(false);
    const result = matchAmazonReceipts({
      items: parsed.items,
      bookings: [
        booking({ id: "tx-amazon", amount: 87.43, date: "2026-09-02" }),
        leg,
      ],
      asOfDate: "2026-09-10",
    });
    expect(result.proposals).toHaveLength(1);
    expect(result.proposals[0]?.identityId).toBe("tx-amazon");
  });

  it("windows leftover Grok around unmatched Amazon debits", () => {
    expect(
      amazonReceiptLeftoverTitleWindow([
        booking({
          id: "tx-coffee",
          amount: 40,
          date: "2026-09-20",
          payee: "Cafe Central",
        }),
        booking({ id: "tx-amazon", amount: 87.43, date: "2026-09-02" }),
      ]),
    ).toEqual({ start: "2026-08-26", end: "2026-09-09" });
    expect(
      amazonReceiptLeftoverPromptRows([
        {
          orderId: "302-aaa",
          orderDate: "2026-09-01",
          asin: "B00FOOD",
          title: "Kaffee",
          quantity: 1,
          totalOwed: 40,
          status: "Shipped",
          department: "",
          sourceHash: "amazonoh|302-aaa|B00FOOD|2026-09-01|4000",
        },
      ]),
    ).toEqual([
      {
        promptId: "L1",
        sourceHash: "amazonoh|302-aaa|B00FOOD|2026-09-01|4000",
      },
    ]);
  });
});

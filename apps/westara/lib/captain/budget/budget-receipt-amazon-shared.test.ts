import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  amazonReceiptCategoryFromDepartment,
  looksLikeAmazonActualsPayee,
  parseAmazonOrderHistoryCsv,
} from "@/lib/captain/budget/budget-receipt-amazon-shared";

const SAMPLE = `Website,Order ID,Order Date,Currency,Total Owed,ASIN,Product Name,Quantity,Order Status,Shipping Address,Gift Message
Amazon.de,302-aaa,2026-09-01T10:00:00+00:00,EUR,40.00,B00FOOD,Kaffee,1,Shipped,"Berlin Street 1","Happy birthday"
Amazon.de,302-aaa,2026-09-01T10:00:00+00:00,EUR,47.43,B00SHOE,Schuhe,1,Shipped,"Berlin Street 1",
Amazon.de,302-bbb,2026-09-03,EUR,12.00,B00X,Storniert,1,Cancelled,"Hamburg",
Amazon.de,302-ccc,2026-08-20,EUR,9.99,B00Y,Alt,1,Shipped,,
`;

const DE_FIXTURE = readFileSync(
  join(
    dirname(fileURLToPath(import.meta.url)),
    "fixtures/amazon-order-history-de.csv",
  ),
  "utf8",
);

describe("parseAmazonOrderHistoryCsv", () => {
  it("parses Total Owed, drops address/gift columns, and skips cancelled", () => {
    const parsed = parseAmazonOrderHistoryCsv(SAMPLE);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.droppedPiiColumns).toEqual(
      expect.arrayContaining(["Shipping Address", "Gift Message"]),
    );
    expect(parsed.skippedCancelled).toBe(1);
    expect(parsed.items).toHaveLength(3);
    expect(parsed.items.map((item) => item.totalOwed)).toEqual([
      40, 47.43, 9.99,
    ]);
    expect(parsed.items[0]?.title).toBe("Kaffee");
    expect(JSON.stringify(parsed)).not.toMatch(/Berlin Street/);
    expect(JSON.stringify(parsed)).not.toMatch(/Happy birthday/);
  });

  it("parses Order History.csv Total Amount and drops tracking, serial, and payment method", () => {
    const parsed = parseAmazonOrderHistoryCsv(DE_FIXTURE);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.droppedPiiColumns).toEqual(
      expect.arrayContaining([
        "Shipping Address",
        "Billing Address",
        "Gift Message",
        "Carrier Name & Tracking Number",
        "Item Serial Number",
        "Payment Method Type",
      ]),
    );
    expect(parsed.skippedCancelled).toBe(1);
    expect(parsed.items).toHaveLength(10);
    const multi = parsed.items.filter(
      (item) => item.orderId === "302-9990000-1111111",
    );
    expect(multi.map((item) => item.totalOwed)).toEqual([14.95, 50, 15.99]);
    expect(multi.reduce((sum, item) => sum + item.totalOwed, 0)).toBeCloseTo(
      80.94,
      2,
    );
    expect(
      parsed.items.find((item) => item.orderId === "302-7777777-0000007")
        ?.quantity,
    ).toBe(2);
    const splitShip = parsed.items.filter(
      (item) => item.orderId === "302-8888888-0000008",
    );
    expect(splitShip).toHaveLength(2);
    expect(splitShip.reduce((sum, item) => sum + item.totalOwed, 0)).toBe(35);
    const dump = JSON.stringify(parsed);
    expect(dump).not.toMatch(/Example Street/);
    expect(dump).not.toMatch(/Happy birthday/);
    expect(dump).not.toMatch(/DHL /);
    expect(dump).not.toMatch(/UPS /);
    expect(dump).not.toMatch(/SN000000/);
    expect(dump).not.toMatch(/Visa - 0000/);
    expect(dump).not.toMatch(/68\.02/);
  });

  it("keeps Closed rows and drops zero Total Amount without treating Closed as cancelled", () => {
    const parsed = parseAmazonOrderHistoryCsv(DE_FIXTURE);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.items.every((item) => item.status === "Closed")).toBe(true);
    expect(
      parsed.items.some((item) => item.orderId === "302-6666666-0000006"),
    ).toBe(false);
  });

  it("does not subtract quoted Total Discounts from Total Amount", () => {
    const parsed = parseAmazonOrderHistoryCsv(DE_FIXTURE);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(
      parsed.items.find((item) => item.orderId === "302-3333333-0000003")
        ?.totalOwed,
    ).toBe(10);
  });

  it("rejects a bank CSV", () => {
    expect(
      parseAmazonOrderHistoryCsv("Date,Payee,Amount\n2026-09-01,Shop,-12.00"),
    ).toEqual({ ok: false, error: "not_amazon_order_history" });
  });

  it("rejects Cart History and Digital Content dumps", () => {
    expect(
      parseAmazonOrderHistoryCsv(
        "Product Name,Date Added,Quantity\nThing,2026-09-01,1",
      ),
    ).toEqual({ ok: false, error: "not_amazon_order_history" });
    expect(
      parseAmazonOrderHistoryCsv(
        "Order ID,Product Name,Order Date\nD1,Ebook,2026-09-01",
      ),
    ).toEqual({ ok: false, error: "not_amazon_order_history" });
  });
});

describe("amazonReceiptCategoryFromDepartment", () => {
  it("seeds existing expense categories and skips bindings", () => {
    expect(amazonReceiptCategoryFromDepartment("Grocery")).toBe("Groceries");
    expect(amazonReceiptCategoryFromDepartment("Kitchen")).toBe(
      "Home & Repairs",
    );
    expect(amazonReceiptCategoryFromDepartment("Health and Beauty")).toBe(
      "Health & Medical",
    );
    expect(amazonReceiptCategoryFromDepartment("Sports")).toBe(
      "Entertainment & Sport",
    );
    expect(
      amazonReceiptCategoryFromDepartment("Tools & Home Improvement"),
    ).toBe("Home & Repairs");
    expect(amazonReceiptCategoryFromDepartment("Not Available")).toBeNull();
    expect(amazonReceiptCategoryFromDepartment("Taschenbuch")).toBeNull();
  });
});

describe("looksLikeAmazonActualsPayee", () => {
  it("matches Amazon bank counterparts", () => {
    expect(looksLikeAmazonActualsPayee("Amazon EU S.a.r.l.")).toBe(true);
    expect(looksLikeAmazonActualsPayee("AMZN Mktp DE")).toBe(true);
    expect(looksLikeAmazonActualsPayee("REWE SAGT DANKE")).toBe(false);
  });
});

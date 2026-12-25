import { describe, expect, it } from "vitest";

import {
  parseGermanMoneyInput,
  parseGermanPriceInput,
} from "@/lib/captain/core/number-input-shared";
import {
  applyLogbookSellNetProceeds,
  applyLogbookTradeMath,
  deriveLogbookSellNetProceeds,
  formatDerivedTradeNumber,
} from "@/lib/captain/reports/logbook-trade-math-shared";

const base = {
  quantity: "",
  price: "",
  amountEur: "",
};

describe("formatDerivedTradeNumber", () => {
  it("formats derived values with German decimals", () => {
    expect(formatDerivedTradeNumber(10.5, "quantity")).toBe("10,5");
    expect(formatDerivedTradeNumber(3, "quantity")).toBe("3");
    expect(formatDerivedTradeNumber(500, "amount")).toBe("500,00");
  });
});

describe("applyLogbookTradeMath", () => {
  it("derives amount when quantity and price are set", () => {
    const result = applyLogbookTradeMath({ ...base, price: "50" }, "quantity", {
      quantity: "10",
    });
    expect(result.amountEur).toBe("500,00");
    expect(result.price).toBe("50");
  });

  it("derives price when quantity and amount are set", () => {
    const result = applyLogbookTradeMath(
      { ...base, amountEur: "500" },
      "quantity",
      { quantity: "10" },
    );
    expect(result.price).toBe("50");
  });

  it("derives quantity when price and amount are set", () => {
    const result = applyLogbookTradeMath(
      { ...base, amountEur: "500" },
      "price",
      { price: "50" },
    );
    expect(result.quantity).toBe("10");
  });

  it("derives price when amount changes with quantity present", () => {
    const result = applyLogbookTradeMath({ ...base, quantity: "4" }, "amount", {
      amountEur: "200",
    });
    expect(result.price).toBe("50");
  });

  it("parses German thousands in price fields", () => {
    const result = applyLogbookTradeMath(
      { ...base, quantity: "0,05" },
      "price",
      { price: "55.000" },
    );
    expect(result.amountEur).toBe("2750,00");
  });

  it("does not 1000x penny-stock prices like 1,095", () => {
    const result = applyLogbookTradeMath(
      { ...base, quantity: "16000" },
      "price",
      { price: "1,095" },
    );
    expect(result.amountEur).toBe("17520,00");
    expect(
      applyLogbookTradeMath({ ...base, quantity: "16000" }, "price", {
        price: "1,059",
      }).amountEur,
    ).toBe("16944,00");
    const roundTrip = applyLogbookTradeMath(
      { ...base, quantity: "16000", amountEur: "17520,00" },
      "amount",
      { amountEur: "17520,00" },
    );
    expect(roundTrip.price).toBe("1,095");
    const tabBetweenFields = applyLogbookTradeMath(
      {
        quantity: "16000",
        price: "1,095",
        amountEur: "17520,00",
      },
      "amount",
      { amountEur: "17520,00" },
    );
    expect(tabBetweenFields.price).toBe("1,095");
    expect(tabBetweenFields.amountEur).toBe("17520,00");
  });

  it("does not derive when driver is empty", () => {
    const result = applyLogbookTradeMath(
      { ...base, price: "12", amountEur: "120" },
      "quantity",
      { quantity: "" },
    );
    expect(result.amountEur).toBe("120");
    expect(result.price).toBe("12");
  });
});

describe("sell net proceeds (card 355332756)", () => {
  // Broker shows Kurs 0,7501; Kurswert 7.500,86 implies 0,750086.
  const card = {
    quantity: "10000",
    price: "0,7501",
    amountEur: "7501,00",
    fee: "",
    tax: "",
  };

  it("net 7.500,86 sets amount to the cent and keeps a 6-decimal price", () => {
    const result = applyLogbookSellNetProceeds(card, "7500,86");
    expect(result).toEqual({
      ok: true,
      fields: { quantity: "10000", price: "0,750086", amountEur: "7500,86" },
    });
    if (!result.ok) return;
    const amount = parseGermanMoneyInput(result.fields.amountEur) ?? 0;
    // Net = amount - fee - tax = broker net, 0,00 drift (was 0,14).
    expect(Math.round(amount * 100) - 750086).toBe(0);
    expect(parseGermanPriceInput(result.fields.price)).toBe(0.750086);
    expect(deriveLogbookSellNetProceeds({ ...card, ...result.fields })).toBe(
      "7500,86",
    );
  });

  it("adds fee and tax to the net in whole cents", () => {
    const result = applyLogbookSellNetProceeds(
      { ...card, fee: "4,95", tax: "12,37" },
      "7483,54",
    );
    expect(result.ok && result.fields.amountEur).toBe("7500,86");
    expect(result.ok && result.fields.price).toBe("0,750086");
  });

  it("derives quantity from amount and price when quantity is blank", () => {
    const result = applyLogbookSellNetProceeds(
      { quantity: "", price: "2,5", amountEur: "", fee: "1", tax: "" },
      "99",
    );
    expect(result).toEqual({
      ok: true,
      fields: { quantity: "40", price: "2,5", amountEur: "100,00" },
    });
  });

  it("blank net leaves amount, price and quantity unchanged", () => {
    expect(applyLogbookSellNetProceeds(card, "  ")).toEqual({
      ok: true,
      fields: { quantity: "10000", price: "0,7501", amountEur: "7501,00" },
    });
  });

  it("zero net is allowed when fee or tax keep the amount above zero", () => {
    const result = applyLogbookSellNetProceeds(
      { ...card, fee: "5", tax: "" },
      "0",
    );
    expect(result.ok && result.fields.amountEur).toBe("5,00");
  });

  it.each(["abc", "-5", "-0,01"])(
    "rejects invalid net %s without touching the fields",
    (input) => {
      expect(applyLogbookSellNetProceeds(card, input)).toEqual({
        ok: false,
        code: "invalidNetProceeds",
      });
    },
  );

  it("rejects a net that leaves the gross amount at or below zero", () => {
    expect(applyLogbookSellNetProceeds(card, "0")).toEqual({
      ok: false,
      code: "netProceedsTooLow",
    });
    expect(
      applyLogbookSellNetProceeds({ ...card, fee: "-10", tax: "" }, "5"),
    ).toEqual({ ok: false, code: "netProceedsTooLow" });
  });

  it("derived net is amount minus fee and tax, blank without an amount", () => {
    expect(
      deriveLogbookSellNetProceeds({ ...card, fee: "4,95", tax: "12,37" }),
    ).toBe("7483,68");
    expect(deriveLogbookSellNetProceeds({ ...card, amountEur: "" })).toBe("");
  });
});

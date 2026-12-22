import { describe, expect, it } from "vitest";

import {
  applyLogbookTradeMath,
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

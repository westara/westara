import { describe, expect, it } from "vitest";

import {
  budgetCounterpartColumnLabel,
  budgetCounterpartFieldLabel,
} from "@/lib/captain/budget/budget-counterpart-copy-shared";

const labels = {
  payee: "Empfänger",
  payer: "Von",
  mixed: "Von / Empfänger",
};

describe("budgetCounterpartColumnLabel", () => {
  it("uses Empfänger only on spend", () => {
    expect(budgetCounterpartColumnLabel("expense", labels)).toBe("Empfänger");
  });

  it("uses Von on income", () => {
    expect(budgetCounterpartColumnLabel("income", labels)).toBe("Von");
  });

  it("keeps both on mixed views", () => {
    expect(budgetCounterpartColumnLabel("all", labels)).toBe("Von / Empfänger");
    expect(budgetCounterpartColumnLabel(undefined, labels)).toBe(
      "Von / Empfänger",
    );
  });
});

describe("budgetCounterpartFieldLabel", () => {
  it("follows the open line’s flow", () => {
    expect(budgetCounterpartFieldLabel("income", labels)).toBe("Von");
    expect(budgetCounterpartFieldLabel("expense", labels)).toBe("Empfänger");
    expect(budgetCounterpartFieldLabel(undefined, labels)).toBe("Empfänger");
  });
});

import { describe, expect, it } from "vitest";

import {
  logbookMobileAmountClass,
  logbookMobileAmountTone,
  logbookMobileRealizedClass,
} from "@/lib/captain/reports/logbook-mobile-row-shared";

describe("logbookMobileAmountTone", () => {
  it("keeps a purchase neutral when cash leaves", () => {
    expect(
      logbookMobileAmountTone({ transactionType: "buy", amountEur: -10015 }),
    ).toBe("neutral");
  });

  it("keeps a transfer out neutral", () => {
    expect(
      logbookMobileAmountTone({
        transactionType: "transfer_out",
        amountEur: -40,
      }),
    ).toBe("neutral");
  });

  it("marks a fee with the loss token", () => {
    expect(
      logbookMobileAmountTone({ transactionType: "fee", amountEur: -2.5 }),
    ).toBe("loss");
  });

  it("marks sell and dividend inflows with the gain token", () => {
    expect(
      logbookMobileAmountTone({ transactionType: "sell", amountEur: 672 }),
    ).toBe("inflow");
    expect(
      logbookMobileAmountTone({ transactionType: "dividend", amountEur: 4.62 }),
    ).toBe("inflow");
    expect(
      logbookMobileAmountTone({
        transactionType: "transfer_in",
        amountEur: 20,
      }),
    ).toBe("inflow");
  });

  it("keeps sale proceeds as inflow even when a later FIFO loss exists", () => {
    expect(
      logbookMobileAmountTone({ transactionType: "sell", amountEur: 10 }),
    ).toBe("inflow");
  });

  it("marks a negative non-purchase as a loss and a zero as muted", () => {
    expect(
      logbookMobileAmountTone({ transactionType: "sell", amountEur: -1 }),
    ).toBe("loss");
    expect(
      logbookMobileAmountTone({ transactionType: "dividend", amountEur: 0 }),
    ).toBe("muted");
    expect(
      logbookMobileAmountTone({ transactionType: "fee", amountEur: 0 }),
    ).toBe("muted");
  });
});

describe("logbookMobileAmountClass", () => {
  it("uses the existing gain and loss tokens", () => {
    expect(logbookMobileAmountClass("inflow")).toBe(
      "text-[var(--captain-gold)]",
    );
    expect(logbookMobileAmountClass("loss")).toBe(
      "text-[var(--captain-crimson)]",
    );
    expect(logbookMobileAmountClass("neutral")).toBe("text-foreground");
    expect(logbookMobileAmountClass("muted")).toBe("text-muted-foreground");
  });
});

describe("logbookMobileRealizedClass", () => {
  it("colours a losing sale crimson and a gain gold", () => {
    expect(logbookMobileRealizedClass(-120)).toBe(
      "text-[var(--captain-crimson)]",
    );
    expect(logbookMobileRealizedClass(80)).toBe("text-[var(--captain-gold)]");
    expect(logbookMobileRealizedClass(0)).toBe("text-muted-foreground");
    expect(logbookMobileRealizedClass(null)).toBe("text-muted-foreground");
  });
});

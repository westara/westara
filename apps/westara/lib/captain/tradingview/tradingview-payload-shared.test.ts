import { describe, expect, it } from "vitest";

import {
  normalizeTradingViewSymbol,
  parseTradingViewPayload,
  TRADINGVIEW_MAX_BODY_BYTES,
  TRADINGVIEW_MAX_STRING,
  tradingViewBodyTooLarge,
  tradingViewContentKind,
} from "@/lib/captain/tradingview/tradingview-payload-shared";

describe("tradingView content type and size", () => {
  it("accepts json and plain text, including a charset", () => {
    expect(tradingViewContentKind("application/json")).toBe("json");
    expect(tradingViewContentKind("text/plain; charset=utf-8")).toBe("text");
    expect(tradingViewContentKind("application/xml")).toBeNull();
    expect(tradingViewContentKind(null)).toBeNull();
  });

  it("rejects a declared body over the cap", () => {
    expect(tradingViewBodyTooLarge(String(TRADINGVIEW_MAX_BODY_BYTES))).toBe(
      false,
    );
    expect(
      tradingViewBodyTooLarge(String(TRADINGVIEW_MAX_BODY_BYTES + 1)),
    ).toBe(true);
    expect(tradingViewBodyTooLarge(null)).toBe(false);
  });
});

describe("parseTradingViewPayload", () => {
  it("reads an allowlisted JSON alert and ignores unknown fields", () => {
    const parsed = parseTradingViewPayload(
      "json",
      JSON.stringify({
        ticker: "NASDAQ:AAPL",
        action: "buy",
        price: "190,5",
        message: "hello",
        timestamp: "2026-11-02T08:00:00.000Z",
        strategy: "do-not-store",
      }),
    );
    expect(parsed.reject).toBeNull();
    expect(parsed.parseError).toBe(false);
    expect(parsed.symbol).toBe("AAPL");
    expect(parsed.action).toBe("BUY");
    expect(parsed.price).toBe("190.5");
    expect(parsed.message).toBe("hello");
    expect(parsed.eventAt).toBe("2026-11-02T08:00:00.000Z");
    expect(parsed.raw).not.toContain("strategy stored");
    expect(JSON.parse(parsed.raw)).toMatchObject({ strategy: "do-not-store" });
  });

  it("reads a plain-text alert", () => {
    const parsed = parseTradingViewPayload(
      "text",
      "ticker=SAP.DE action=sell price=10.25\nWatch the close",
    );
    expect(parsed.reject).toBeNull();
    expect(parsed.parseError).toBe(false);
    expect(parsed.symbol).toBe("SAP.DE");
    expect(parsed.action).toBe("SELL");
    expect(parsed.price).toBe("10.25");
    expect(parsed.message).toContain("Watch the close");
  });

  it("keeps malformed JSON as text", () => {
    const parsed = parseTradingViewPayload("json", "{not json");
    expect(parsed.reject).toBeNull();
    expect(parsed.parseError).toBe(true);
    expect(parsed.raw).toBe("{not json");
  });

  it("rejects a deeply nested object", () => {
    let body = "1";
    for (let depth = 0; depth < 12; depth += 1) body = `{"a":${body}}`;
    const parsed = parseTradingViewPayload("json", body);
    expect(parsed.reject).toBe("nested");
  });

  it("rejects an oversized string after parse", () => {
    const parsed = parseTradingViewPayload(
      "json",
      JSON.stringify({ message: "a".repeat(TRADINGVIEW_MAX_STRING + 1) }),
    );
    expect(parsed.reject).toBe("oversized_string");
  });

  it("rejects a body that is mostly control characters", () => {
    const parsed = parseTradingViewPayload("text", "\u0001".repeat(40));
    expect(parsed.reject).toBe("control_chars");
  });

  it("rejects one NUL instead of failing the database insert", () => {
    const parsed = parseTradingViewPayload("text", "ticker=AAPL\u0000");
    expect(parsed.reject).toBe("control_chars");
  });

  it("drops a price that does not fit numeric(18, 6)", () => {
    const parsed = parseTradingViewPayload(
      "json",
      JSON.stringify({ ticker: "AAPL", price: 1_000_000_000_000 }),
    );
    expect(parsed.reject).toBeNull();
    expect(parsed.price).toBeNull();
    expect(parsed.symbol).toBe("AAPL");
  });

  it("rejects a deeply nested array", () => {
    let body = "1";
    for (let depth = 0; depth < 12; depth += 1) body = `[${body}]`;
    const parsed = parseTradingViewPayload("json", body);
    expect(parsed.reject).toBe("nested");
  });
});

describe("normalizeTradingViewSymbol", () => {
  it("strips an exchange prefix", () => {
    expect(normalizeTradingViewSymbol(" nasdaq:aapl ")).toBe("AAPL");
    expect(normalizeTradingViewSymbol("bad/symbol")).toBeNull();
  });
});

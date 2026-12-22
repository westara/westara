import { describe, expect, it } from "vitest";

import {
  MCP_SPENDING_RANGE_ERROR,
  mcpBerlinDayStartUtc,
  mcpNextCalendarDay,
  parseMcpSpendingInput,
} from "@/lib/captain/mcp/mcp-spending-period-shared";

describe("MCP A spending from/to", () => {
  it("accepts legacy year/month unchanged", () => {
    const parsed = parseMcpSpendingInput({
      year: 2026,
      month: 3,
      group: "category",
    });
    expect(parsed).toEqual({
      ok: true,
      value: { mode: "legacy", year: 2026, month: 3, group: "category" },
    });
  });

  it("accepts same-year range and builds Berlin half-open period", () => {
    const parsed = parseMcpSpendingInput({
      from: "2026-03-29",
      to: "2026-03-29",
      group: "category",
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.mode).toBe("range");
    if (parsed.value.mode !== "range") return;
    expect(parsed.value.year).toBe(2026);
    expect(parsed.value.month).toBeNull();
    expect(parsed.value.period.startInclusive).toBe(
      mcpBerlinDayStartUtc("2026-03-29"),
    );
    expect(parsed.value.period.endExclusive).toBe(
      mcpBerlinDayStartUtc(mcpNextCalendarDay("2026-03-29")),
    );
    // DST spring-forward day in Berlin has 23 hours.
    expect(parsed.value.period.startInclusive).toBe("2026-03-28T23:00:00.000Z");
    expect(parsed.value.period.endExclusive).toBe("2026-03-29T22:00:00.000Z");
  });

  it("uses the 25-hour Berlin day on the autumn DST fold", () => {
    const parsed = parseMcpSpendingInput({
      from: "2026-10-25",
      to: "2026-10-25",
      group: "category",
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok || parsed.value.mode !== "range") return;
    expect(parsed.value.period.startInclusive).toBe("2026-10-24T22:00:00.000Z");
    expect(parsed.value.period.endExclusive).toBe("2026-10-25T23:00:00.000Z");
  });

  it("rejects mixed modes and cross-year ranges", () => {
    expect(
      parseMcpSpendingInput({
        year: 2026,
        month: 3,
        from: "2026-03-01",
        to: "2026-03-31",
        group: "category",
      }).ok,
    ).toBe(false);
    expect(
      parseMcpSpendingInput({
        from: "2026-12-31",
        to: "2027-01-01",
        group: "category",
      }),
    ).toEqual({ ok: false, error: MCP_SPENDING_RANGE_ERROR });
    expect(
      parseMcpSpendingInput({
        from: "2026-02-29",
        to: "2026-02-29",
        group: "category",
      }).ok,
    ).toBe(false);
  });
});

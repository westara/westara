import { describe, expect, it } from "vitest";

import {
  decodeMcpAfterCursor,
  encodeMcpRulesAfterCursor,
  encodeMcpTransactionsAfterCursor,
  mcpAfterCursorInvalid,
  mcpIdOrderedPage,
} from "@/lib/captain/mcp/mcp-after-cursor-shared";

const RULE_A = "00000000-0000-4000-8000-000000000001";
const RULE_B = "00000000-0000-4000-8000-000000000002";
const RULE_C = "00000000-0000-4000-8000-000000000003";
const TX_ID = "11111111-1111-4111-8111-111111111111";

describe("opaque after cursor", () => {
  it("round-trips a rules cursor", () => {
    const sealed = encodeMcpRulesAfterCursor(RULE_A);
    expect(sealed).not.toContain(RULE_A);
    expect(decodeMcpAfterCursor(sealed, "list_budget_rules")).toEqual({
      tool: "list_budget_rules",
      id: RULE_A,
    });
  });

  it("round-trips a transactions cursor", () => {
    const sealed = encodeMcpTransactionsAfterCursor({
      id: TX_ID,
      date: "2026-11-01",
      createdAt: "2026-11-01T10:00:00.000Z",
    });
    expect(sealed).not.toContain(TX_ID);
    expect(decodeMcpAfterCursor(sealed, "list_transactions")).toEqual({
      tool: "list_transactions",
      id: TX_ID,
      date: "2026-11-01",
      createdAt: "2026-11-01T10:00:00.000Z",
    });
  });

  it("keeps microsecond createdAt through the seal", () => {
    // Same-insert rows share one µs timestamp; a ms value skips them.
    const createdAt = "2026-06-10T08:00:00.123456Z";
    const sealed = encodeMcpTransactionsAfterCursor({
      id: TX_ID,
      date: "2026-06-10",
      createdAt,
    });
    const decoded = decodeMcpAfterCursor(sealed, "list_transactions");
    expect(decoded && "createdAt" in decoded ? decoded.createdAt : null).toBe(
      createdAt,
    );
  });

  it("rejects a tampered signature", () => {
    const sealed = encodeMcpRulesAfterCursor(RULE_A);
    const [payload, sig] = sealed.split(".");
    const tampered = `${payload}.${(sig ?? "").slice(0, -1)}x`;
    expect(decodeMcpAfterCursor(tampered, "list_budget_rules")).toBeNull();
    expect(mcpAfterCursorInvalid(tampered, "list_budget_rules")).toBe(true);
  });

  it("rejects a wrong-tool cursor", () => {
    const sealed = encodeMcpRulesAfterCursor(RULE_A);
    expect(decodeMcpAfterCursor(sealed, "list_transactions")).toBeNull();
    expect(mcpAfterCursorInvalid(sealed, "list_transactions")).toBe(true);
  });

  it("treats omit / blank after as valid (legacy first page)", () => {
    expect(mcpAfterCursorInvalid(undefined, "list_budget_rules")).toBe(false);
    expect(mcpAfterCursorInvalid(null, "list_budget_rules")).toBe(false);
    expect(mcpAfterCursorInvalid("", "list_budget_rules")).toBe(false);
    expect(mcpAfterCursorInvalid("   ", "list_budget_rules")).toBe(false);
  });

  it("rejects garbage", () => {
    expect(mcpAfterCursorInvalid("not-a-cursor", "list_budget_rules")).toBe(
      true,
    );
    expect(mcpAfterCursorInvalid(RULE_A, "list_budget_rules")).toBe(true);
  });
});

describe("id-ordered page edges", () => {
  const rows = [
    { id: RULE_A, label: "a" },
    { id: RULE_B, label: "b" },
    { id: RULE_C, label: "c" },
  ];

  it("returns the first page", () => {
    const page = mcpIdOrderedPage({ rows, limit: 2, countAll: true });
    expect(page.rows.map((row) => row.id)).toEqual([RULE_A, RULE_B]);
    expect(page.truncated).toBe(true);
    expect(page.total).toBe(3);
    expect(page.nextAfterId).toBe(RULE_B);
  });

  it("returns the last page with no duplicates", () => {
    const page = mcpIdOrderedPage({
      rows,
      afterId: RULE_B,
      limit: 2,
      countAll: true,
    });
    expect(page.rows.map((row) => row.id)).toEqual([RULE_C]);
    expect(page.truncated).toBe(false);
    expect(page.total).toBe(1);
    expect(page.nextAfterId).toBeNull();
  });

  it("returns an empty page", () => {
    const page = mcpIdOrderedPage({ rows: [], limit: 50 });
    expect(page).toEqual({
      rows: [],
      truncated: false,
      total: 0,
      nextAfterId: null,
    });
  });

  it("returns empty for an unknown after id (no rewind)", () => {
    const page = mcpIdOrderedPage({
      rows,
      afterId: "99999999-9999-4999-8999-999999999999",
      limit: 50,
      countAll: true,
    });
    expect(page.rows).toEqual([]);
    expect(page.total).toBe(0);
    expect(page.truncated).toBe(false);
  });

  it("keeps stable id order across pages", () => {
    const first = mcpIdOrderedPage({ rows, limit: 1, countAll: true });
    const second = mcpIdOrderedPage({
      rows,
      afterId: first.nextAfterId,
      limit: 1,
      countAll: true,
    });
    const third = mcpIdOrderedPage({
      rows,
      afterId: second.nextAfterId,
      limit: 1,
      countAll: true,
    });
    expect(
      [...first.rows, ...second.rows, ...third.rows].map((row) => row.id),
    ).toEqual([RULE_A, RULE_B, RULE_C]);
    expect(new Set([RULE_A, RULE_B, RULE_C]).size).toBe(3);
  });

  it("honours limit bounds", () => {
    expect(mcpIdOrderedPage({ rows, limit: 0, countAll: true }).rows).toEqual(
      [],
    );
    expect(
      mcpIdOrderedPage({ rows, limit: 200, countAll: true }).rows,
    ).toHaveLength(3);
  });
});

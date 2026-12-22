import { describe, expect, it } from "vitest";

import { parseCashSnapshotUndoBody } from "@/lib/captain/import/cash-snapshot-undo-shared";

describe("parseCashSnapshotUndoBody", () => {
  it("accepts expected + previous, and a null previous", () => {
    expect(
      parseCashSnapshotUndoBody({
        accountId: "a",
        token: "t",
        expected: { balanceEur: 10.5, asOfDate: "2030-03-31" },
        previous: { balanceEur: 9, asOfDate: "2030-02-28", notes: "n" },
      }),
    ).toEqual({
      accountId: "a",
      token: "t",
      expected: { balanceEur: 10.5, asOfDate: "2030-03-31" },
      previous: { balanceEur: 9, asOfDate: "2030-02-28", notes: "n" },
    });
    expect(
      parseCashSnapshotUndoBody({
        accountId: "a",
        token: "t",
        expected: { balanceEur: 0, asOfDate: "2030-03-31" },
        previous: null,
      })?.previous,
    ).toBeNull();
  });

  it("rejects a body without a token", () => {
    expect(
      parseCashSnapshotUndoBody({
        accountId: "a",
        expected: { balanceEur: 1, asOfDate: "2030-03-31" },
        previous: null,
      }),
    ).toBeNull();
  });

  it("rejects malformed bodies", () => {
    expect(parseCashSnapshotUndoBody(null)).toBeNull();
    expect(parseCashSnapshotUndoBody({ accountId: "a" })).toBeNull();
    expect(
      parseCashSnapshotUndoBody({
        accountId: "a",
        token: "t",
        expected: { balanceEur: "x", asOfDate: "2030-03-31" },
      }),
    ).toBeNull();
    expect(
      parseCashSnapshotUndoBody({
        accountId: "a",
        token: "t",
        expected: { balanceEur: 1, asOfDate: "31.03.2030" },
      }),
    ).toBeNull();
  });
});

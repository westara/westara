import { describe, expect, it } from "vitest";

import {
  CASH_SNAPSHOT_UNDO_TOKEN_TTL_MS,
  type CashSnapshotUndoClaims,
  signCashSnapshotUndoToken,
  verifyCashSnapshotUndoToken,
} from "@/lib/captain/import/cash-snapshot-undo-token";

const claims: CashSnapshotUndoClaims = {
  accountId: "acct-1",
  expected: { balanceEur: 150.25, asOfDate: "2030-02-28" },
  previous: { balanceEur: 100, asOfDate: "2030-01-31", notes: "n" },
};

describe("cash snapshot undo token", () => {
  const now = 1_900_000_000_000;
  const token = signCashSnapshotUndoToken("u1", claims, "s1", now);

  it("verifies the exact claims for the same user and secret", () => {
    expect(verifyCashSnapshotUndoToken(token, "u1", claims, "s1", now)).toBe(
      true,
    );
  });

  it("rejects a changed amount, date, previous, account, user, secret", () => {
    const bad = (c: typeof claims, user = "u1", secret = "s1") =>
      verifyCashSnapshotUndoToken(token, user, c, secret, now);
    expect(bad({ ...claims, accountId: "acct-2" })).toBe(false);
    expect(
      bad({ ...claims, expected: { ...claims.expected, balanceEur: 150.26 } }),
    ).toBe(false);
    expect(
      bad({
        ...claims,
        expected: { ...claims.expected, asOfDate: "2030-03-01" },
      }),
    ).toBe(false);
    expect(bad({ ...claims, previous: null })).toBe(false);
    expect(
      bad({
        ...claims,
        previous: {
          balanceEur: 101,
          asOfDate: "2030-01-31",
          notes: "n",
        },
      }),
    ).toBe(false);
    expect(bad(claims, "u2")).toBe(false);
    expect(bad(claims, "u1", "s2")).toBe(false);
  });

  it("rejects an expired or malformed token", () => {
    expect(
      verifyCashSnapshotUndoToken(
        token,
        "u1",
        claims,
        "s1",
        now + CASH_SNAPSHOT_UNDO_TOKEN_TTL_MS + 1,
      ),
    ).toBe(false);
    for (const t of ["", "x", ".abc", "abc.", "1.2"]) {
      expect(verifyCashSnapshotUndoToken(t, "u1", claims, "s1", now)).toBe(
        false,
      );
    }
  });

  it("a previous:null token only verifies for previous:null", () => {
    const first = signCashSnapshotUndoToken(
      "u1",
      { ...claims, previous: null },
      "s1",
      now,
    );
    expect(
      verifyCashSnapshotUndoToken(
        first,
        "u1",
        { ...claims, previous: null },
        "s1",
        now,
      ),
    ).toBe(true);
    expect(verifyCashSnapshotUndoToken(first, "u1", claims, "s1", now)).toBe(
      false,
    );
  });
});

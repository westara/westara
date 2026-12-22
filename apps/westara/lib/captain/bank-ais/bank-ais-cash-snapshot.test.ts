import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/captain/import/cash-snapshot", () => ({
  applyCashBalanceSnapshot: vi.fn(),
  rebuildHoldingsFromActivityAndBustCaches: vi.fn(async () => {}),
}));

vi.mock("@/lib/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { applyHolenCashSnapshot } from "@/lib/captain/bank-ais/bank-ais-cash-snapshot";
import {
  applyCashBalanceSnapshot,
  rebuildHoldingsFromActivityAndBustCaches,
} from "@/lib/captain/import/cash-snapshot";
import { CashSnapshotError } from "@/lib/captain/import/cash-snapshot-errors-shared";
import { logger } from "@/lib/logger";

const input = {
  actorUserId: "user-synth",
  snapshot: {
    accountId: "acct-synth",
    balanceEur: 16.85,
    asOfDate: "2023-08-01",
    notesKind: "statement_closing" as const,
  },
  locale: "de" as const,
  personFilter: { kind: "me" as const },
  rebuildUserId: "user-synth",
};

describe("T2b Holen sync cash snapshot (H1)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("older dateTo → stored figure kept, staleAsOf logged, never forced", async () => {
    vi.mocked(applyCashBalanceSnapshot).mockRejectedValue(
      new CashSnapshotError("staleAsOf"),
    );
    await expect(applyHolenCashSnapshot(input)).resolves.toBe("stale");
    expect(applyCashBalanceSnapshot).toHaveBeenCalledTimes(1);
    expect(
      vi.mocked(applyCashBalanceSnapshot).mock.calls[0]?.[1],
    ).toMatchObject({ force: false });
    expect(logger.info).toHaveBeenCalledWith("bank_ais.cash_snapshot_stale", {
      code: "staleAsOf",
    });
    // The log line carries no amount, account id or user id.
    const logged = JSON.stringify(vi.mocked(logger.info).mock.calls);
    expect(logged).not.toContain("16.85");
    expect(logged).not.toContain("acct-synth");
    expect(logged).not.toContain("user-synth");
  });

  it("S3-7: stale still rebuilds Holdings once, best-effort", async () => {
    vi.mocked(applyCashBalanceSnapshot).mockRejectedValue(
      new CashSnapshotError("staleAsOf"),
    );
    await expect(applyHolenCashSnapshot(input)).resolves.toBe("stale");
    expect(rebuildHoldingsFromActivityAndBustCaches).toHaveBeenCalledTimes(1);
    expect(rebuildHoldingsFromActivityAndBustCaches).toHaveBeenCalledWith(
      "user-synth",
      { kind: "person", userId: "user-synth" },
    );
    // A failing rebuild never turns stale into an error.
    vi.mocked(rebuildHoldingsFromActivityAndBustCaches).mockRejectedValueOnce(
      new Error("synth rebuild failure"),
    );
    await expect(applyHolenCashSnapshot(input)).resolves.toBe("stale");
  });

  it("pin: written does not rebuild here", async () => {
    vi.mocked(applyCashBalanceSnapshot).mockResolvedValue({
      accountId: "acct-synth",
      balanceEur: 16.85,
      asOfDate: "2023-08-01",
      message: "ok",
    });
    await applyHolenCashSnapshot(input);
    expect(rebuildHoldingsFromActivityAndBustCaches).not.toHaveBeenCalled();
  });

  it("pin: same date → written", async () => {
    vi.mocked(applyCashBalanceSnapshot).mockResolvedValue({
      accountId: "acct-synth",
      balanceEur: 16.85,
      asOfDate: "2023-08-01",
      message: "ok",
    });
    await expect(applyHolenCashSnapshot(input)).resolves.toBe("written");
  });

  it("pin: other failure still rebuilds Holdings", async () => {
    vi.mocked(applyCashBalanceSnapshot).mockRejectedValue(
      new CashSnapshotError("fxRateMissing"),
    );
    await expect(applyHolenCashSnapshot(input)).resolves.toBe("failed");
    expect(rebuildHoldingsFromActivityAndBustCaches).toHaveBeenCalledTimes(1);
  });
});

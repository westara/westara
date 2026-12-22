import { beforeEach, describe, expect, it, vi } from "vitest";

const undoLast = vi.fn(async () => undefined);
const legacyUnsplit = vi.fn(async () => ({}));
vi.mock("@/lib/captain/budget/budget-cash-wallet-client-shared", () => ({
  cashSplitClient: vi.fn(),
  undoLastCashSplitClient: (...args: unknown[]) => undoLast(...(args as [])),
}));
vi.mock("@/lib/captain/budget/budget-split-client-shared", () => ({
  splitBudgetTransactionClient: vi.fn(),
  unsplitBudgetTransactionClient: (...args: unknown[]) =>
    legacyUnsplit(...(args as [])),
}));
vi.mock("@/lib/captain/toast/captain-toast", () => ({
  toast: { error: vi.fn(), info: vi.fn(), success: vi.fn(), custom: vi.fn() },
}));

describe("undoCashSplit (S3 F5: one stack path for toast, sheet, Verlauf)", () => {
  beforeEach(() => {
    undoLast.mockClear();
    legacyUnsplit.mockClear();
  });

  it("undoes only the last step on the server, never a whole unsplit", async () => {
    const { undoCashSplit } = await import(
      "@/components/captain/cash/cash-split-sheet"
    );
    const onSaved = vi.fn();
    await undoCashSplit({
      budgetTransactionId: "w1",
      person: "p1",
      failedMessage: "x",
      onSaved,
    });
    expect(undoLast).toHaveBeenCalledWith("w1", "p1");
    expect(legacyUnsplit).not.toHaveBeenCalled();
    expect(onSaved).toHaveBeenCalledOnce();
  });

  it("the split toast uses the shared undo strip", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(
      `${process.cwd()}/components/captain/cash/cash-undo-toast.tsx`,
      "utf8",
    );
    expect(src).toContain("captain-undo-toast-inner");
    expect(src).toContain("captain-undo-toast-btn");
    expect(src).toContain("cn-toast--undo");
    expect(src).not.toContain("shadow-md");
    expect(src).not.toContain("underline");
  });

  it("the Verlauf undo uses the same helper", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(
      `${process.cwd()}/components/captain/cash/cash-page-client.tsx`,
      "utf8",
    );
    expect(src).toContain("undoCashSplit({");
    expect(src).not.toContain("unsplitBudgetTransactionClient");
  });
});

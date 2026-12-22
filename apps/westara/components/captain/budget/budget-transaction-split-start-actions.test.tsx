/**
 * @vitest-environment happy-dom
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@/hooks/use-captain-error-toast", () => ({
  useCaptainErrorToast: () => ({ toastCaptainError: vi.fn() }),
}));

import { BudgetTransactionSplitStartActions } from "@/components/captain/budget/budget-transaction-split-start-actions";

describe("BudgetTransactionSplitStartActions", () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    host.remove();
  });

  it("renders Split and Match receipt as outlined icon chips without passive dot chrome", () => {
    const onEnterSplit = vi.fn();
    act(() => {
      root.render(
        createElement(BudgetTransactionSplitStartActions, {
          splitLabel: "Split",
          receiptLabel: "Match receipt",
          errorFallback: "Could not match",
          onEnterSplit,
          onReceiptFile: vi.fn().mockResolvedValue(undefined),
        }),
      );
    });

    const splitBtn = host.querySelector(
      '[data-testid="budget-tx-split"]',
    ) as HTMLButtonElement | null;
    const receiptBtn = host.querySelector(
      '[data-testid="budget-tx-receipt"]',
    ) as HTMLButtonElement | null;

    expect(splitBtn?.textContent).toBe("Split");
    expect(receiptBtn?.textContent).toBe("Match receipt");
    expect(splitBtn?.className).toContain("captain-quiet-outline");
    expect(receiptBtn?.className).toContain("captain-quiet-outline");
    expect(splitBtn?.querySelector("svg")).not.toBeNull();
    expect(receiptBtn?.querySelector("svg")).not.toBeNull();
    expect(host.textContent).not.toContain("·");

    act(() => {
      splitBtn?.click();
    });
    expect(onEnterSplit).toHaveBeenCalledTimes(1);
  });
});

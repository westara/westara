/**
 * @vitest-environment happy-dom
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  BudgetBulkDeleteDialog,
  type BudgetBulkDeleteDialogProps,
} from "@/components/captain/budget/budget-bulk-delete-dialog";
import type { BudgetBulkT } from "@/lib/captain/budget/budget-bulk-delete-copy-shared";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const t: BudgetBulkT = (key, values) =>
  values
    ? `${key}(${Object.entries(values)
        .map(([k, v]) => `${k}=${v}`)
        .join(",")})`
    : key;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function props(
  over: Partial<BudgetBulkDeleteDialogProps> = {},
): BudgetBulkDeleteDialogProps {
  return {
    t,
    phase: "confirm",
    count: 3,
    sumText: "-42,00 €",
    fromText: "01.02.2026",
    toText: "20.02.2026",
    accountNames: ["Test Giro", "Test Cash"],
    unassignedCount: 1,
    preview: [
      {
        id: "a",
        label: "Test Payee 1",
        date: "01.02.2026",
        amount: "-10,00 €",
      },
      {
        id: "b",
        label: "Test Payee 2",
        date: "02.02.2026",
        amount: "-11,00 €",
      },
    ],
    previewMore: 1,
    progress: { done: 0, total: 0 },
    result: null,
    onConfirm: vi.fn(),
    onRetry: vi.fn(),
    onClose: vi.fn(),
    ...over,
  };
}

function render(p: BudgetBulkDeleteDialogProps) {
  act(() => root.render(createElement(BudgetBulkDeleteDialog, p)));
}

function dialogText(): string {
  return document.body.textContent ?? "";
}

function byTestId(id: string): HTMLElement | null {
  return document.body.querySelector(`[data-testid="${id}"]`);
}

describe("BudgetBulkDeleteDialog", () => {
  it("renders nothing while closed", () => {
    render(props({ phase: "closed" }));
    expect(document.body.querySelector("[role=alertdialog]")).toBeNull();
  });

  it("confirm shows the exact count, the sum, the date span and the accounts", () => {
    render(props());
    const facts = byTestId("budget-bulk-confirm-facts")?.textContent ?? "";
    expect(facts).toContain("3");
    expect(facts).toContain("-42,00 €");
    expect(facts).toContain("confirmRange(from=01.02.2026,to=20.02.2026)");
    expect(dialogText()).toContain("confirmTitle(count=3)");
    expect(byTestId("budget-bulk-confirm")?.textContent).toBe(
      "confirmButton(count=3)",
    );
    expect(dialogText()).toContain("confirmWarning");
  });

  it("names the accounts and lists the first bookings with a 'more' line", () => {
    render(props());
    const facts = byTestId("budget-bulk-confirm-facts")?.textContent ?? "";
    expect(facts).toContain("Test Giro, Test Cash, confirmNoAccount(count=1)");
    const preview = byTestId("budget-bulk-confirm-preview");
    expect(preview?.querySelectorAll("li")).toHaveLength(2);
    expect(preview?.textContent).toContain("Test Payee 1");
    expect(preview?.textContent).toContain("-11,00 €");
    expect(dialogText()).toContain("confirmPreviewMore(count=1)");
  });

  it("shows no preview block when there is nothing to preview", () => {
    render(props({ preview: [], previewMore: 0 }));
    expect(byTestId("budget-bulk-confirm-preview")).toBeNull();
  });

  it("deletes nothing on render; only the confirm button starts a run", () => {
    const p = props();
    render(p);
    expect(p.onConfirm).not.toHaveBeenCalled();
    act(() => byTestId("budget-bulk-confirm")?.click());
    expect(p.onConfirm).toHaveBeenCalledOnce();
  });

  it("cancel closes without confirming", () => {
    const p = props();
    render(p);
    const cancel = [...document.body.querySelectorAll("button")].find(
      (b) => b.textContent === "cancel",
    );
    act(() => cancel?.click());
    expect(p.onConfirm).not.toHaveBeenCalled();
    expect(p.onClose).toHaveBeenCalled();
  });

  it("a single day shows the date once", () => {
    render(props({ fromText: "05.02.2026", toText: "05.02.2026" }));
    const facts = byTestId("budget-bulk-confirm-facts")?.textContent ?? "";
    expect(facts).toContain("05.02.2026");
    expect(facts).not.toContain("confirmRange(");
  });

  it("running shows progress and has no confirm or close button", () => {
    render(props({ phase: "running", progress: { done: 200, total: 750 } }));
    expect(dialogText()).toContain("runningProgress(done=200,total=750)");
    expect(
      document.body
        .querySelector("[role=progressbar]")
        ?.getAttribute("aria-valuenow"),
    ).toBe("200");
    expect(byTestId("budget-bulk-confirm")).toBeNull();
    expect(document.body.querySelectorAll("button")).toHaveLength(0);
  });

  it("nothing deleted: error text, list unchanged note and a retry", () => {
    const p = props({
      phase: "result",
      result: {
        kind: "error-nothing-deleted",
        total: 3,
        deletedCount: 0,
        remainingCount: 3,
        unverifiedCount: 0,
        message: "Server down",
      },
    });
    render(p);
    expect(dialogText()).toContain("errorTitle");
    expect(dialogText()).toContain("errorNothingDeleted");
    expect(dialogText()).toContain("Server down");
    act(() => byTestId("budget-bulk-retry")?.click());
    expect(p.onRetry).toHaveBeenCalledOnce();
  });

  it("partial failure says how many went and offers to retry the rest", () => {
    render(
      props({
        phase: "result",
        result: {
          kind: "partial",
          total: 750,
          deletedCount: 400,
          remainingCount: 350,
          unverifiedCount: 0,
          message: "Timeout",
        },
      }),
    );
    expect(dialogText()).toContain(
      "partialBody(deleted=400,total=750,remaining=350)",
    );
    expect(byTestId("budget-bulk-retry")?.textContent).toBe(
      "retryRemaining(count=350)",
    );
    expect(document.body.querySelector("[role=alert]")).not.toBeNull();
  });

  it("unverified (server deleted fewer): tells the user, no blind retry", () => {
    render(
      props({
        phase: "result",
        result: {
          kind: "unverified",
          total: 5,
          deletedCount: 3,
          remainingCount: 0,
          unverifiedCount: 5,
          message: "",
        },
      }),
    );
    expect(dialogText()).toContain("unverifiedBody(count=5)");
    expect(byTestId("budget-bulk-retry")).toBeNull();
  });
});

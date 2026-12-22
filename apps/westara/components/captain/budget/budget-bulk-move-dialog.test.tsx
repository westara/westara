/**
 * @vitest-environment happy-dom
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  BudgetBulkMoveDialog,
  type BudgetBulkMoveDialogProps,
} from "@/components/captain/budget/budget-bulk-move-dialog";
import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";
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

/** Synthetic accounts only. */
const accounts = [
  { id: "acct-a", name: "Test Giro A", accountType: "bank_cash" },
  { id: "acct-b", name: "Test Giro B", accountType: "bank_cash" },
] as unknown as AccountSettingsRow[];

function props(
  over: Partial<BudgetBulkMoveDialogProps> = {},
): BudgetBulkMoveDialogProps {
  return {
    t,
    phase: "confirm",
    count: 3,
    sumText: "-42,00 €",
    sourceNames: ["Test Giro A"],
    preview: [
      {
        id: "a",
        label: "Test Payee 1",
        date: "01.02.2026",
        amount: "-10,00 €",
      },
    ],
    previewMore: 2,
    accounts,
    accountsLoaded: true,
    targetId: "",
    message: "",
    onTargetChange: vi.fn(),
    onConfirm: vi.fn(),
    onBack: vi.fn(),
    onClose: vi.fn(),
    ...over,
  };
}

function render(p: BudgetBulkMoveDialogProps) {
  act(() => root.render(createElement(BudgetBulkMoveDialog, p)));
}

function byTestId(id: string): HTMLElement | null {
  return document.body.querySelector(`[data-testid="${id}"]`);
}

describe("BudgetBulkMoveDialog", () => {
  it("renders nothing while closed", () => {
    render(props({ phase: "closed" }));
    expect(document.body.querySelector("[role=alertdialog]")).toBeNull();
  });

  it("shows count, sum, source Konto, preview and the no-undo warning", () => {
    render(props());
    const facts = byTestId("budget-bulk-move-facts")?.textContent ?? "";
    expect(facts).toContain("3");
    expect(facts).toContain("-42,00 €");
    expect(facts).toContain("Test Giro A");
    expect(byTestId("budget-bulk-move-preview")?.textContent).toContain(
      "Test Payee 1",
    );
    const text = document.body.textContent ?? "";
    expect(text).toContain("moveTitle(count=3)");
    expect(text).toContain("confirmPreviewMore(count=2)");
    expect(text).toContain("moveWarning");
  });

  it("offers the household accounts and keeps confirm off until a Konto is chosen", () => {
    const p = props();
    render(p);
    const select = byTestId("budget-bulk-move-target") as HTMLSelectElement;
    expect([...select.options].map((o) => o.value)).toEqual([
      "",
      "acct-a",
      "acct-b",
    ]);
    const confirm = byTestId("budget-bulk-move-confirm") as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    act(() => confirm.click());
    expect(p.onConfirm).not.toHaveBeenCalled();
    act(() => {
      select.value = "acct-b";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(p.onTargetChange).toHaveBeenCalledWith("acct-b");
  });

  it("confirms once with a target chosen", () => {
    const p = props({ targetId: "acct-b" });
    render(p);
    const confirm = byTestId("budget-bulk-move-confirm") as HTMLButtonElement;
    expect(confirm.disabled).toBe(false);
    expect(confirm.textContent).toBe("moveConfirmButton(count=3)");
    act(() => confirm.click());
    expect(p.onConfirm).toHaveBeenCalledOnce();
  });

  it("locks the dialog while the move runs", () => {
    const p = props({ phase: "running", targetId: "acct-b" });
    render(p);
    expect(
      (byTestId("budget-bulk-move-confirm") as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (byTestId("budget-bulk-move-target") as HTMLSelectElement).disabled,
    ).toBe(true);
    expect(document.body.textContent).toContain("moveRunningTitle");
  });

  it("says nothing moved and shows the server reason on error", () => {
    render(
      props({
        phase: "error",
        message: "The target account has another currency.",
      }),
    );
    expect(document.body.textContent).toContain("moveErrorNothingMoved");
    expect(byTestId("budget-bulk-move-error")?.textContent).toBe(
      "The target account has another currency.",
    );
    expect(byTestId("budget-bulk-move-confirm")).toBeNull();
  });

  it("goes back to the picker from the error state", () => {
    const p = props({ phase: "error", message: "x" });
    render(p);
    act(() => byTestId("budget-bulk-move-back")?.click());
    expect(p.onBack).toHaveBeenCalledOnce();
  });

  it("says so when no other account can take the bookings", () => {
    render(props({ accounts: [] }));
    expect(byTestId("budget-bulk-move-no-accounts")?.textContent).toBe(
      "moveNoAccounts",
    );
  });
});

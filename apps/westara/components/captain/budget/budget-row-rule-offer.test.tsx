/**
 * @vitest-environment happy-dom
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BudgetRowRuleOffer } from "@/components/captain/budget/budget-row-rule-offer";
import type { BudgetRowCategory } from "@/hooks/use-budget-row-category";
import { BudgetRuleDuplicateError } from "@/lib/captain/budget/budget-rules-client-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  preview: vi.fn(),
  mismatches: vi.fn(),
  rules: vi.fn(),
  create: vi.fn(),
  error: vi.fn(),
}));

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string, values?: Record<string, unknown>) =>
    values ? `${key} ${Object.values(values).join(" ")}` : key,
}));
vi.mock("@/hooks/use-budget-copy", () => ({
  useBudgetCopy: () => ({
    categoryLabel: (c: string) => c,
    toast: { couldNotSave: "couldNotSave" },
  }),
}));
vi.mock("@/hooks/use-budget-autopilot-copy", () => ({
  useBudgetAutopilotCopy: () => ({
    toast: {
      appliedOne: "one",
      appliedMany: (n: number) => `many ${n}`,
      applyFailed: "applyFailed",
    },
  }),
}));
vi.mock("@/hooks/use-captain-error-toast", () => ({
  useCaptainErrorToast: () => ({ toastCaptainError: mocks.error }),
}));
vi.mock("@/lib/captain/budget/budget-immer-so-client", () => ({
  previewImmerSoClient: mocks.preview,
  immerSoMismatchesClient: mocks.mismatches,
}));
vi.mock(
  "@/lib/captain/budget/budget-rules-client-shared",
  async (original) => ({
    ...(await original<object>()),
    fetchBudgetRules: mocks.rules,
    createBudgetRuleClient: mocks.create,
  }),
);

// Synthetic booking only.
const row = {
  id: "00000000-0000-4000-8000-000000000001",
  date: "2026-12-09",
  payee: "Cafe Beispiel 46/Musterweg 7/Neuberg",
  bankPayee: null,
  amount: 28,
  flow: "expense",
  category: "Restaurants",
} as unknown as BudgetTransactionRow;

let host: HTMLDivElement;
let root: Root;
const refresh = vi.fn();

async function mount(
  over: Partial<BudgetTransactionRow> = {},
  person: string | null = "partner",
) {
  const rowCategory = {
    labelFor: () => "Cafe Beispiel",
    person,
    refresh,
  } as unknown as BudgetRowCategory;
  await act(async () =>
    root.render(
      createElement(BudgetRowRuleOffer, {
        row: { ...row, ...over },
        rowCategory,
      }),
    ),
  );
}

const find = (id: string) =>
  document.querySelector<HTMLElement>(`[data-testid=${id}]`);
async function click(target: HTMLElement | null) {
  expect(target).not.toBeNull();
  await act(async () => {
    target?.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}
const bubble = () =>
  document.querySelector("[data-slot=popover-content]")?.textContent ?? "";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.preview.mockResolvedValue({ ownerId: "owner-b" });
  mocks.rules.mockResolvedValue([]);
  mocks.create.mockResolvedValue({ row: { id: "rule-1" }, duplicates: [] });
  mocks.mismatches.mockResolvedValue(3);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe("a rule from the booking row", () => {
  it("writes nothing until the captain saves", async () => {
    await mount();
    await click(find("budget-row-always"));
    expect(bubble()).toContain("alwaysTitle Restaurants");
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.mismatches).not.toHaveBeenCalled();
  });

  it("saves the chosen name for whoever owns the booking", async () => {
    await mount();
    await click(find("budget-row-always"));
    const names = [
      ...document.querySelectorAll<HTMLElement>("[aria-pressed]"),
    ].map((node) => node.textContent);
    expect(names).toEqual(["cafe", "cafe beispiel"]);
    expect(document.querySelector("[aria-pressed=true]")?.textContent).toBe(
      "cafe beispiel",
    );
    await click(find("budget-row-always-save"));
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        payeeContains: "cafe beispiel",
        category: "Restaurants",
        flow: "expense",
        amountMin: null,
        amountMax: null,
      }),
      "partner",
    );
    expect(mocks.mismatches).toHaveBeenCalledExactlyOnceWith(
      "rule-1",
      "owner-b",
      false,
      "partner",
    );
    expect(find("budget-row-always")?.textContent).toBe("alwaysOn");
    expect(refresh).not.toHaveBeenCalled();
  });

  it("changes older bookings only on a second yes", async () => {
    await mount();
    await click(find("budget-row-always"));
    await click(find("budget-row-always-save"));
    expect(bubble()).toContain("alwaysOlder 3 Restaurants");
    await click(find("budget-row-always-older"));
    expect(mocks.mismatches).toHaveBeenLastCalledWith(
      "rule-1",
      "owner-b",
      true,
      "partner",
    );
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("does not ask about older bookings when there are none", async () => {
    mocks.mismatches.mockResolvedValue(0);
    await mount();
    await click(find("budget-row-always"));
    await click(find("budget-row-always-save"));
    expect(bubble()).toContain("alwaysSaved");
    expect(find("budget-row-always-older")).toBeNull();
  });

  it("points to the rule that already covers the name", async () => {
    mocks.preview.mockResolvedValue(null);
    mocks.rules.mockResolvedValue([
      {
        id: "rule-9",
        payeeContains: "cafe",
        category: "Restaurants",
        flow: "expense",
        amountMin: null,
        amountMax: null,
        priority: 0,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ]);
    await mount();
    await click(find("budget-row-always"));
    expect(bubble()).toContain("alwaysExists");
    expect(find("budget-row-always-save")).toBeNull();
  });

  it("asks before it changes a rule that books another category", async () => {
    mocks.rules
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { id: "rule-9", payeeContains: "cafe beispiel", category: "Groceries" },
      ]);
    mocks.create.mockRejectedValueOnce(new BudgetRuleDuplicateError("rule-9"));
    await mount();
    await click(find("budget-row-always"));
    await click(find("budget-row-always-save"));
    expect(bubble()).toContain("alwaysOther Groceries Restaurants");
    expect(mocks.create).toHaveBeenCalledOnce();
    expect(mocks.create.mock.calls[0]?.[0]).not.toHaveProperty("onConflict");
    expect(mocks.mismatches).not.toHaveBeenCalled();

    await click(find("budget-row-always-replace"));
    expect(mocks.create).toHaveBeenLastCalledWith(
      expect.objectContaining({
        category: "Restaurants",
        onConflict: "update_existing",
      }),
      "partner",
    );
    expect(find("budget-row-always")?.textContent).toBe("alwaysOn");
  });

  it("looks at the captain's own rules when no one is picked", async () => {
    await mount({}, null);
    await click(find("budget-row-always"));
    expect(mocks.rules).toHaveBeenCalledWith("me");
    await click(find("budget-row-always-save"));
    expect(mocks.create.mock.calls[0]?.[1]).toBeNull();
  });

  it("says so when the rule cannot be prepared", async () => {
    mocks.preview.mockResolvedValue(null);
    await mount();
    await click(find("budget-row-always"));
    expect(bubble()).toContain("alwaysFailed");
    expect(find("budget-row-always-save")).toBeNull();
  });

  it("is not offered while the booking waits to be sent", async () => {
    await mount({ id: "temp-1" });
    expect(find("budget-row-always")).toBeNull();
  });
});

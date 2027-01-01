/** @vitest-environment happy-dom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { apply, refresh, toastError } = vi.hoisted(() => ({
  apply: vi.fn(),
  refresh: vi.fn(),
  toastError: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
  usePathname: () => "/budget/spend",
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: toastError } }));
vi.mock(
  "@/lib/captain/budget/bank-import-fleet-cash-shared",
  async (original) => ({
    ...(await original<object>()),
    applyBankImportFleetCashSnapshot: apply,
  }),
);

import { BudgetStatementGaps } from "@/components/captain/budget/budget-statement-gaps";
import type { AccountStatementRow } from "@/lib/captain/budget/budget-statement-shared";
import messages from "@/messages/en.json";

const GAP: AccountStatementRow = {
  id: "s1",
  accountId: "a1",
  periodStart: "2026-12-01",
  periodEnd: "2026-12-08",
  openingBalance: 1000,
  closingBalance: 893.33,
  currency: "EUR",
  source: "camt",
  integrityStatus: "gap",
  integrityDelta: -4.17,
  signedTxSum: -106.67,
  txCount: 3,
  iban: null,
  multiStatement: false,
  fileLabel: null,
  createdAt: "2026-12-08T10:00:00.000Z",
  gapKind: "balance",
};

let host: HTMLDivElement;
let root: Root;

function show(
  statements: AccountStatementRow[],
  accounts: readonly { id: string; name?: string | null }[] = [
    { id: "a1", name: "Test Giro" },
    { id: "a2", name: "Test Cash" },
  ],
) {
  act(() =>
    root.render(
      <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
        <QueryClientProvider client={new QueryClient()}>
          <BudgetStatementGaps
            statements={statements}
            accounts={accounts}
            year={2026}
            month={12}
          />
        </QueryClientProvider>
      </NextIntlClientProvider>,
    ),
  );
}

const lines = () =>
  [...host.querySelectorAll("li")].map((item) => item.textContent ?? "");
const useBank = () =>
  host.querySelector<HTMLButtonElement>('button[aria-label^="Use bank"]');

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("BudgetStatementGaps", () => {
  it("shows nothing without a gap", () => {
    show([{ ...GAP, integrityStatus: "balanced" }]);
    expect(host.textContent).toBe("");
  });

  it("names each account and says who shows more", () => {
    show([GAP, { ...GAP, id: "s2", accountId: "a2", integrityDelta: 3 }]);
    expect(lines()[0]).toMatch(/Test Giro: Westara shows .*4\.17.* more than/);
    expect(lines()[1]).toMatch(/Test Cash: Westara shows .*3\.00.* less than/);
  });

  it("takes the bank's balance for the statement's last day", async () => {
    apply.mockResolvedValue({
      ok: true,
      balanceEur: 893.33,
      asOfDate: "2026-12-08",
    });
    show([GAP]);
    expect(useBank()?.getAttribute("aria-label")).toBe(
      "Use bank balance: Test Giro",
    );
    await act(async () => useBank()?.click());
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(apply).toHaveBeenCalledWith(
      expect.objectContaining({
        accountId: "a1",
        balanceEur: 893.33,
        asOfDate: "2026-12-08",
      }),
    );
  });

  it("says so when the balance was not saved", async () => {
    apply.mockResolvedValue({ ok: false, error: "Not saved" });
    show([GAP]);
    await act(async () => useBank()?.click());
    expect(toastError).toHaveBeenCalledWith("Not saved");
    expect(refresh).not.toHaveBeenCalled();
  });

  it.each(["USD", " usd "])(
    "never offers a %j closing as the EUR balance",
    async (currency) => {
      show([{ ...GAP, currency }]);
      expect(lines()).toEqual([]);
      expect(useBank()).toBeNull();
      await act(async () => {
        for (const button of host.querySelectorAll("button")) button.click();
      });
      expect(apply).not.toHaveBeenCalled();
    },
  );

  it.each([null, "", "  "])(
    "uses the plain label when the account name is %j",
    (name) => {
      show([GAP], [{ id: "a1", name }]);
      expect(useBank()?.getAttribute("aria-label")).toBe("Use bank balance");
      expect(lines()[0]).not.toMatch(/^\s*:/);
    },
  );

  it("shows a USD file that does not add up, without a balance to take", async () => {
    show([{ ...GAP, currency: "USD", gapKind: "file", signedTxSum: -100 }]);
    expect(lines()[0]).toContain("Test Giro");
    expect(lines()[0]).toContain("does not add up");
    expect(useBank()).toBeNull();
    await act(async () => {
      for (const button of host.querySelectorAll("button")) button.click();
    });
    expect(apply).not.toHaveBeenCalled();
  });

  it("offers no balance when the file itself does not add up", () => {
    show([{ ...GAP, gapKind: "file" }]);
    expect(lines()[0]).toContain("does not add up");
    expect(useBank()).toBeNull();
  });
});

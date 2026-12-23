/**
 * @vitest-environment happy-dom
 */
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { create, updateFund, updateStrategy } = vi.hoisted(() => ({
  create: vi.fn(),
  updateFund: vi.fn(),
  updateStrategy: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/fleet",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/captain/statements/statement-client", () => ({
  createStatementEntry: create,
  updateStatementFund: updateFund,
  updateStatementStrategy: updateStrategy,
  deleteStatementFund: vi.fn(),
  deleteStatementStrategy: vi.fn(),
  deleteStatementStrategyMark: vi.fn(),
}));

import {
  StatementSheet,
  type StatementSheetTarget,
} from "@/components/captain/fleet/statement-sheet";
import type { FleetAccount } from "@/lib/captain/fleet/fleet-shared";
import type { StatementLine } from "@/lib/captain/statements/statement-shared";
import de from "@/messages/de.json";

const depot = {
  id: "depot",
  name: "Depot",
  color: null,
  accountType: "bank_portfolio",
  nativeCurrency: "EUR",
  ownerLabel: null,
  statementBook: true,
} as FleetAccount;

const strategy: StatementLine = {
  id: "line",
  kind: "sleeve",
  accountId: "depot",
  accountName: "Depot",
  name: "Strategie",
  kennung: null,
  valueBase: 5000,
  valueNative: 5000,
  currency: "EUR",
  asOf: "2026-11-30",
  previousValueBase: null,
  stale: false,
  externalRef: null,
  cadence: "monthly",
  managerLabel: null,
  riskLabel: null,
  notes: null,
  costBasisNative: null,
  equityPct: null,
  bondPct: null,
  otherPct: null,
  marks: [{ asOf: "2026-11-30", valueNative: 5000 }],
  quantity: null,
  nav: null,
  isin: null,
  wkn: null,
};

const fund: StatementLine = {
  ...strategy,
  kind: "fund",
  name: "Fonds",
  kennung: "LU0000000001",
  isin: "LU0000000001",
  marks: [],
  quantity: 3,
  nav: 4.115,
  valueNative: 12.345,
  costBasisNative: 10.125,
};

let root: Root;
let host: HTMLDivElement;

function show(target: StatementSheetTarget) {
  act(() =>
    root.render(
      <NextIntlClientProvider
        locale="de"
        timeZone="Europe/Berlin"
        messages={de}
      >
        <StatementSheet
          open
          target={target}
          accounts={[depot]}
          baseCurrency="EUR"
          onOpenChange={() => {}}
          onSaved={() => {}}
        />
      </NextIntlClientProvider>,
    ),
  );
}

function field(id: string): HTMLInputElement {
  const input = document.querySelector<HTMLInputElement>(`input[id$="-${id}"]`);
  if (!input) throw new Error(`no field ${id}`);
  return input;
}

function type(id: string, text: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set?.call(field(id), text);
    field(id).dispatchEvent(new Event("input", { bubbles: true }));
  });
}

const openDetails = () =>
  act(() =>
    document
      .querySelector<HTMLButtonElement>("[data-testid=statement-tab-details]")
      ?.click(),
  );

const submit = () =>
  act(async () => {
    document
      .querySelector("form")
      ?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });

const alert = () => document.querySelector("[role='alert']")?.textContent;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const saved = { ok: true, data: { sleeve: { marks: strategy.marks } } };
  create.mockResolvedValue(saved);
  updateFund.mockResolvedValue(saved);
  updateStrategy.mockResolvedValue(saved);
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

describe("StatementSheet money", () => {
  it.each([
    ["3.214", 3214],
    ["1.250.000", 1_250_000],
    ["3.214,80", 3214.8],
    ["3214,80", 3214.8],
    ["3214", 3214],
  ])("saves value and cost typed as %s", async (typed, amount) => {
    show({ mode: "create", accountId: "depot" });
    type("name", "Strategie");
    type("value", typed);
    type("cost", typed);
    await submit();
    expect(alert()).toBeUndefined();
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ value: amount, costBasis: amount }),
    );
  });

  it("saves shares times price to the cent, not a thousand times too much", async () => {
    show({ mode: "create", accountId: "depot" });
    type("name", "Strategie");
    type("shares", "3");
    type("nav", "4,115");
    expect(field("value").value).toBe("12,35");
    await submit();
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ value: 12.35 }),
    );
  });

  it("keeps decimals in shares and price per share", async () => {
    show({ mode: "create", accountId: "depot" });
    type("name", "Fonds");
    type("kennung", "LU0000000001");
    type("shares", "1.234");
    type("nav", "2.469");
    await submit();
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "fund", quantity: 1.234, nav: 2.469 }),
    );
  });

  it("opens a stored fund to the cent and keeps its exact price", async () => {
    show({ mode: "line", line: fund, initialReportMode: "new" });
    expect(field("value").value).toBe("12,35");
    await submit();
    expect(updateFund).toHaveBeenCalledWith(
      "line",
      expect.objectContaining({ quantity: 3, nav: 4.115 }),
    );
    openDetails();
    expect(field("cost").value).toBe("10,13");
  });

  it("does not save the old value when the typed one cannot be read", async () => {
    show({ mode: "line", line: strategy, initialReportMode: "new" });
    type("value", "1.250.00");
    openDetails();
    type("kennung", "LU0000000001");
    type("shares", "10");
    await submit();
    expect(create).not.toHaveBeenCalled();
    expect(alert()).toBe("Wert");
    // The entry is on screen again, so it can be corrected.
    expect(field("value").value).toBe("1.250.00");
  });

  it("still takes the last value when none was typed", async () => {
    show({ mode: "line", line: strategy, initialTab: "details" });
    type("kennung", "LU0000000001");
    type("shares", "10");
    await submit();
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "fund", quantity: 10, nav: 500 }),
    );
  });
});

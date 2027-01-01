/**
 * @vitest-environment happy-dom
 */
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { formatBudgetMoneyInput } from "@/lib/captain/budget/budget-money-input-shared";
import type {
  SavingsGoalCard,
  SavingsGoalPotOption,
} from "@/lib/captain/budget/savings-goals-shared";
import { formatIsoDateForLocaleInput } from "@/lib/captain/core/date-input-shared";
import { formatLocaleForAppRequestLocale } from "@/lib/i18n/app-request-locale-shared";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@/hooks/use-mobile", () => ({
  useIsMobile: () => false,
}));

import { SavingsGoalSheet } from "./savings-goal-sheet";

const formatLocale = formatLocaleForAppRequestLocale("de");

const pots: SavingsGoalPotOption[] = [
  { id: "a", name: "Sparkonto", balance: 1200 },
  { id: "b", name: "Tagesgeld", balance: null },
];

const copy = {
  add: "Add goal",
  edit: "Edit goal",
  save: "Save goal",
  cancel: "Cancel",
  delete: "Delete goal",
  deleteConfirm: "Delete this goal?",
  confirmDelete: "Confirm delete",
  name: "Name",
  namePlaceholder: "Goal name",
  amount: "Amount",
  date: "Target date",
  dateOptional: "Optional",
  accounts: "Accounts",
  accountsHint: "Pick one or more",
  accountsRequired: "Pick an account",
  noAccounts: "No accounts",
  accountsLink: "Open accounts",
  doesNotMove: "Does not move money",
  close: "Close",
  invalid: "Check the fields",
  upgrade: "Upgrade required",
  upgradeLink: "See billing",
  cap: "Goal cap",
  saveError: "Could not save",
  deleteError: "Could not delete",
};

function goal(overrides: Partial<SavingsGoalCard> = {}): SavingsGoalCard {
  return {
    id: "g1",
    name: "Alpha",
    target: 10,
    currency: "EUR",
    targetDate: "2027-04-01",
    current: 0,
    percent: 0,
    status: "on_track",
    perMonth: null,
    lump: null,
    accountIds: ["a"],
    accountLabels: ["Sparkonto"],
    sharing: null,
    balanceIncomplete: false,
    ...overrides,
  };
}

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

function renderSheet(
  open: boolean,
  card: SavingsGoalCard | null,
  options: readonly SavingsGoalPotOption[] = pots,
) {
  act(() => {
    root.render(
      <NextIntlClientProvider
        locale="de"
        messages={{}}
        timeZone="Europe/Berlin"
      >
        <SavingsGoalSheet
          open={open}
          goal={card}
          pots={options}
          currency="EUR"
          limitReason="cap"
          copy={copy}
          onOpenChange={() => undefined}
          onSaved={() => undefined}
        />
      </NextIntlClientProvider>,
    );
  });
}

function inputByPlaceholder(placeholder: string): HTMLInputElement {
  const input = document.body.querySelector(
    `input[placeholder="${placeholder}"]`,
  );
  if (!(input instanceof HTMLInputElement)) {
    throw new Error(`missing input ${placeholder}`);
  }
  return input;
}

function inputByAria(label: string): HTMLInputElement {
  const input = [...document.body.querySelectorAll("input")].find(
    (node) => node.getAttribute("aria-label") === label,
  );
  if (!(input instanceof HTMLInputElement)) {
    throw new Error(`missing input ${label}`);
  }
  return input;
}

function buttonByText(label: string): HTMLButtonElement {
  const button = [...document.body.querySelectorAll("button")].find(
    (node) => node.textContent?.trim() === label,
  );
  if (!(button instanceof HTMLButtonElement)) {
    throw new Error(`missing button ${label}`);
  }
  return button;
}

function accountBox(name: string): HTMLInputElement {
  const row = [
    ...document.body.querySelectorAll("[data-savings-goal-account]"),
  ].find((node) => node.textContent?.startsWith(name));
  const box = row?.querySelector("input[type=checkbox]");
  if (!(box instanceof HTMLInputElement)) throw new Error(`missing ${name}`);
  return box;
}

function checkedAccounts(): string[] {
  return pots.map((pot) => pot.name).filter((name) => accountBox(name).checked);
}

function type(input: HTMLInputElement, value: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("SavingsGoalSheet", () => {
  it("asks for an account right at the accounts, and sends the ticked one", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    renderSheet(true, null);
    expect(checkedAccounts()).toEqual([]);
    expect(document.body.textContent).toContain("1.200,00");

    type(inputByPlaceholder(copy.namePlaceholder), "Island");
    type(inputByAria("Amount · EUR"), "3000");
    act(() => buttonByText(copy.save).click());
    expect(document.body.textContent).toContain(copy.accountsRequired);
    expect(document.body.textContent).not.toContain(copy.invalid);
    expect(fetchMock).not.toHaveBeenCalled();

    act(() => accountBox("Tagesgeld").click());
    expect(checkedAccounts()).toEqual(["Tagesgeld"]);
    expect(document.body.textContent).not.toContain(copy.accountsRequired);
    await act(async () => buttonByText(copy.save).click());
    const [, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(JSON.parse(String(init.body)).accountIds).toEqual(["b"]);
  });

  it("ticks the only account of a new goal", () => {
    renderSheet(true, null, pots.slice(0, 1));
    expect(accountBox("Sparkonto").checked).toBe(true);
  });

  it("seeds fields from the goal being edited", () => {
    renderSheet(true, goal());

    expect(inputByPlaceholder(copy.namePlaceholder).value).toBe("Alpha");
    expect(inputByAria("Amount · EUR").value).toBe(formatBudgetMoneyInput(10));
    expect(inputByAria(copy.date).value).toBe(
      formatIsoDateForLocaleInput("2027-04-01", formatLocale),
    );
    expect(checkedAccounts()).toEqual(["Sparkonto"]);
    expect(document.body.textContent).toContain(copy.edit);
  });

  it("seeds an empty form for a new goal", () => {
    renderSheet(true, null);

    expect(inputByPlaceholder(copy.namePlaceholder).value).toBe("");
    expect(inputByAria("Amount · EUR").value).toBe("");
    expect(inputByAria(copy.date).value).toBe("");
    expect(document.body.textContent).toContain(copy.add);
    expect(
      [...document.body.querySelectorAll("button")].some(
        (node) => node.textContent?.trim() === copy.delete,
      ),
    ).toBe(false);
  });

  it("reseeds when the open goal changes", () => {
    renderSheet(true, goal());
    renderSheet(
      true,
      goal({
        id: "g2",
        name: "Beta",
        target: 20,
        targetDate: null,
        accountIds: ["b"],
        accountLabels: ["Tagesgeld"],
      }),
    );

    expect(inputByPlaceholder(copy.namePlaceholder).value).toBe("Beta");
    expect(inputByAria("Amount · EUR").value).toBe(formatBudgetMoneyInput(20));
    expect(inputByAria(copy.date).value).toBe("");
    expect(checkedAccounts()).toEqual(["Tagesgeld"]);
  });

  it("clears delete confirm and a validation error after close and reopen", () => {
    const card = goal();
    renderSheet(true, card);
    act(() => {
      buttonByText(copy.delete).click();
    });
    expect(document.body.textContent).toContain(copy.deleteConfirm);

    renderSheet(false, card);
    renderSheet(true, card);
    expect(document.body.textContent).not.toContain(copy.deleteConfirm);
    expect(buttonByText(copy.delete).disabled).toBe(false);

    renderSheet(true, null);
    act(() => {
      buttonByText(copy.save).click();
    });
    expect(document.body.textContent).toContain(copy.invalid);

    renderSheet(false, null);
    renderSheet(true, null);
    expect(document.body.textContent).not.toContain(copy.invalid);
  });

  it("clears a busy save when the sheet closes and reopens", async () => {
    let release: ((value: Response) => void) | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            release = resolve;
          }),
      ),
    );
    const card = goal();
    renderSheet(true, card);
    act(() => {
      buttonByText(copy.save).click();
    });
    expect(buttonByText(copy.save).disabled).toBe(true);

    renderSheet(false, card);
    renderSheet(true, card);
    expect(buttonByText(copy.save).disabled).toBe(false);
    expect(document.body.textContent).not.toContain(copy.saveError);

    await act(async () => {
      release?.(
        new Response("{}", {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );
      await Promise.resolve();
    });
  });

  it("leads to a new account when there is none", () => {
    renderSheet(true, null, []);
    const link = [...document.body.querySelectorAll("a")].find(
      (node) => node.textContent === copy.accountsLink,
    );
    expect(link?.getAttribute("href")).toBe("/accounts?create=1");
  });
});

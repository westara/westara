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
  { id: "a", name: "Sparkonto" },
  { id: "b", name: "Tagesgeld" },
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
    sharedCount: null,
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

function renderSheet(open: boolean, card: SavingsGoalCard | null) {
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
          pots={pots}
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

describe("SavingsGoalSheet", () => {
  it("seeds fields from the goal being edited", () => {
    renderSheet(true, goal());

    expect(inputByPlaceholder(copy.namePlaceholder).value).toBe("Alpha");
    expect(inputByAria("Amount · EUR").value).toBe(formatBudgetMoneyInput(10));
    expect(inputByAria(copy.date).value).toBe(
      formatIsoDateForLocaleInput("2027-04-01", formatLocale),
    );
    expect(
      document.body
        .querySelector("button[data-savings-goal-account][aria-pressed='true']")
        ?.textContent?.trim(),
    ).toBe("Sparkonto");
    expect(
      document.body.querySelector(
        "button[data-savings-goal-account][aria-pressed='true'] [data-testid='savings-goal-account-mark']",
      ),
    ).not.toBeNull();
    expect(
      buttonByText("Tagesgeld").querySelector(
        "[data-testid='savings-goal-account-mark']",
      ),
    ).toBeNull();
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
    expect(
      document.body
        .querySelector("button[data-savings-goal-account][aria-pressed='true']")
        ?.textContent?.trim(),
    ).toBe("Tagesgeld");
    expect(
      buttonByText("Tagesgeld").querySelector(
        "[data-testid='savings-goal-account-mark']",
      ),
    ).not.toBeNull();
    expect(
      buttonByText("Sparkonto").querySelector(
        "[data-testid='savings-goal-account-mark']",
      ),
    ).toBeNull();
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
});

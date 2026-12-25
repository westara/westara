/**
 * @vitest-environment happy-dom
 */
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { saveBalance } = vi.hoisted(() => ({ saveBalance: vi.fn() }));
vi.mock("@/lib/captain/budget/bank-import-fleet-cash-shared", () => ({
  applyBankImportFleetCashSnapshot: saveBalance,
}));

import { CashBalanceField } from "@/components/captain/accounts/cash-balance-field";
import { useCashBalanceEntry } from "@/hooks/use-cash-balance-entry";
import de from "@/messages/de.json";
import en from "@/messages/en.json";

const MESSAGES = {
  de: { accounts: de.accounts },
  en: { accounts: en.accounts },
};
type Locale = keyof typeof MESSAGES;

let root: Root;
let host: HTMLDivElement;

const onSavedSpy = vi.fn();

function Entry() {
  const entry = useCashBalanceEntry(onSavedSpy);
  return (
    <CashBalanceField
      entry={entry}
      label="Balance"
      onSubmit={() =>
        void entry.submit({ accountId: "acct", asOfDate: "2026-12-22" })
      }
    />
  );
}

const show = (locale: Locale) =>
  act(() =>
    root.render(
      <NextIntlClientProvider
        locale={locale}
        timeZone="Europe/Berlin"
        messages={MESSAGES[locale]}
      >
        <Entry />
      </NextIntlClientProvider>,
    ),
  );

function field(): HTMLInputElement {
  const input = host.querySelector("input");
  if (!input) throw new Error("no field");
  return input;
}

/** One change per key, as in the browser: the field tidies while typing. */
function typeKeys(text: string) {
  act(() => field().focus());
  for (const key of text) {
    act(() => {
      const input = field();
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )?.set?.call(input, input.value + key);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }
}

const submit = () =>
  act(async () => {
    host
      .querySelector("form")
      ?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  saveBalance.mockResolvedValue({ ok: true });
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

const AMOUNTS: [typed: string, saved: number, shown: string][] = [
  ["3.214", 3214, "3214,00"],
  ["1.250.000", 1_250_000, "1250000,00"],
  ["-3.214", -3214, "-3214,00"],
  ["-1.250.000", -1_250_000, "-1250000,00"],
  ["3214", 3214, "3214,00"],
  ["3214,80", 3214.8, "3214,80"],
  ["3.214,80", 3214.8, "3214,80"],
  ["3,214.80", 3214.8, "3214,80"],
  ["-312,40", -312.4, "-312,40"],
  ["-3.214,80", -3214.8, "-3214,80"],
  ["0", 0, "0,00"],
];

describe.each(["de", "en"] as const)("bank balance field (%s)", (locale) => {
  it.each(AMOUNTS)("saves %s with Enter", async (typed, saved) => {
    show(locale);
    typeKeys(typed);
    await submit();
    expect(host.querySelector("[role='alert']")).toBeNull();
    expect(saveBalance).toHaveBeenCalledTimes(1);
    expect(saveBalance.mock.calls[0]?.[0].balanceEur).toBe(saved);
  });

  it.each(AMOUNTS)(
    "shows and saves the same amount after leaving the field: %s",
    async (typed, saved, shown) => {
      show(locale);
      typeKeys(typed);
      act(() => field().blur());
      expect(field().value).toBe(shown);
      await submit();
      expect(saveBalance.mock.calls[0]?.[0].balanceEur).toBe(saved);
    },
  );

  it.each(["", "-", "1.250.00"])("does not save %j", async (typed) => {
    show(locale);
    typeKeys(typed);
    await submit();
    expect(saveBalance).not.toHaveBeenCalled();
    expect(host.querySelector("[role='alert']")).not.toBeNull();
  });
});

describe("bank balance field after a failed save", () => {
  it("forwards the server message to onSaved after POST /api/import/cash 200", async () => {
    saveBalance.mockResolvedValue({
      ok: true,
      balanceEur: 3214,
      asOfDate: "2026-12-22",
      message: "Bargeld-Saldo auf €3.214,00 aktualisiert",
    });
    show("de");
    typeKeys("3.214");
    await submit();
    expect(onSavedSpy).toHaveBeenCalledWith({
      accountId: "acct",
      asOfDate: "2026-12-22",
      amount: 3214,
      message: "Bargeld-Saldo auf €3.214,00 aktualisiert",
    });
  });

  it("keeps the error when only the format changes", async () => {
    saveBalance.mockResolvedValue({ ok: false, error: "No connection" });
    show("de");
    typeKeys("3.214");
    await submit();
    act(() => field().blur());
    expect(field().value).toBe("3214,00");
    expect(host.querySelector("[role='alert']")?.textContent).toBe(
      "No connection",
    );
  });
});

describe.each(["de", "en"] as const)(
  "bank balance placeholder (%s)",
  (locale) => {
    it("uses the same decimal comma as the value shown after leaving the field", () => {
      show(locale);
      expect(field().value).toBe("");
      expect(field().placeholder).toBe("0,00");
      typeKeys("0");
      act(() => field().blur());
      expect(field().value).toBe("0,00");
    });
  },
);

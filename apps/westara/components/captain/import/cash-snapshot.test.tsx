/**
 * @vitest-environment happy-dom
 */
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { send, toastSuccess, toastError } = vi.hoisted(() => ({
  send: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/import",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/api/captain-fetch-shared", async (load) => ({
  ...(await load<typeof import("@/lib/api/captain-fetch-shared")>()),
  captainFetchJson: send,
}));
vi.mock("@/lib/captain/toast/captain-toast", () => ({
  toast: {
    success: toastSuccess,
    error: toastError,
  },
}));

import { CashSnapshot } from "@/components/captain/import/cash-snapshot";
import de from "@/messages/de.json";

let root: Root;
let host: HTMLDivElement;

function field(): HTMLInputElement {
  const input = host.querySelector<HTMLInputElement>("#cash-balance-input");
  if (!input) throw new Error("no field");
  return input;
}

function type(text: string) {
  act(() => field().focus());
  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set?.call(field(), text);
    field().dispatchEvent(new Event("input", { bubbles: true }));
  });
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  send.mockResolvedValue({
    ok: true,
    result: { message: "Bargeld-Saldo auf €3.214,00 aktualisiert" },
  });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root.render(
      <NextIntlClientProvider
        locale="de"
        timeZone="Europe/Berlin"
        messages={de}
      >
        <CashSnapshot
          cashAccounts={[
            { id: "acct", name: "Girokonto", accountType: "bank_cash" },
            { id: "acct-2", name: "Tagesgeld", accountType: "bank_cash" },
          ]}
        />
      </NextIntlClientProvider>,
    ),
  );
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("CashSnapshot", () => {
  it.each([
    ["3.214", 3214],
    ["1.250.000", 1_250_000],
    ["-3.214", -3214],
    ["3214,80", 3214.8],
    ["-312,40", -312.4],
    ["0", 0],
  ])(
    "sends %s as money, before and after leaving the field",
    async (typed, amount) => {
      const save = () =>
        act(async () =>
          host
            .querySelector<HTMLButtonElement>(
              "[data-testid=cash-snapshot-save]",
            )
            ?.click(),
        );
      const sent = () => JSON.parse(send.mock.lastCall?.[1].body).balanceEur;
      type(typed);
      await save();
      expect(sent()).toBe(amount);
      act(() => field().blur());
      await save();
      expect(send).toHaveBeenCalledTimes(2);
      expect(sent()).toBe(amount);
    },
  );

  it("closes the account dropdown after picking an account", async () => {
    const trigger = host.querySelector<HTMLButtonElement>(
      "[data-testid=cash-account-select]",
    );
    expect(trigger).toBeTruthy();
    await act(async () => {
      trigger?.click();
    });
    expect(trigger?.getAttribute("aria-expanded")).toBe("true");
    const items = Array.from(
      document.querySelectorAll<HTMLElement>("[role=menuitemradio]"),
    );
    const second = items.find((el) => el.textContent?.includes("Tagesgeld"));
    expect(second).toBeTruthy();
    await act(async () => {
      second?.click();
    });
    expect(trigger?.getAttribute("aria-expanded")).toBe("false");
    expect(trigger?.textContent).toContain("Tagesgeld");
  });

  it("shows a success toast and status line after POST /api/import/cash 200", async () => {
    type("3214");
    await act(async () => {
      host
        .querySelector<HTMLButtonElement>("[data-testid=cash-snapshot-save]")
        ?.click();
    });
    expect(toastSuccess).toHaveBeenCalledWith(de.import.cash.savedTitle, {
      description: "Bargeld-Saldo auf €3.214,00 aktualisiert",
    });
    const status = host.querySelector<HTMLElement>("[role=status]");
    expect(status?.textContent).toContain(de.import.cash.savedMessage);
  });
});

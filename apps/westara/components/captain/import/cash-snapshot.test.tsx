/**
 * @vitest-environment happy-dom
 */
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { send } = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/import",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/api/captain-fetch-shared", async (load) => ({
  ...(await load<typeof import("@/lib/api/captain-fetch-shared")>()),
  captainFetchJson: send,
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
  send.mockResolvedValue({ ok: true });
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
});

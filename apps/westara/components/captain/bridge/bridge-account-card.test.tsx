/**
 * @vitest-environment happy-dom
 */
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BridgeAccountCard } from "@/components/captain/bridge/bridge-account-card";
import type { BridgeAccountCardModel } from "@/lib/captain/bridge/bridge-account-card-shared";
import { writeBridgeWealthAmountsHidden } from "@/lib/captain/bridge/bridge-wealth-privacy-shared";
import messages from "@/messages/de.json";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/hooks/use-base-currency", () => ({ useBaseCurrency: () => "EUR" }));

const model = {
  net: 12_000,
  groups: [
    {
      id: "investments",
      rows: [
        {
          id: "depot",
          label: "Depots",
          accountType: "brokerage",
          value: 1_000,
          count: 1,
        },
        {
          id: "bitcoin",
          label: "Bitcoin",
          accountType: "btc_wallet",
          value: 11_000,
          count: 3,
        },
      ],
    },
  ],
} as unknown as BridgeAccountCardModel;

let host: HTMLDivElement;
let root: Root;

function render(bitcoinWatchOnly: boolean) {
  act(() =>
    root.render(
      <NextIntlClientProvider locale="de" messages={messages}>
        <BridgeAccountCard model={model} bitcoinWatchOnly={bitcoinWatchOnly} />
      </NextIntlClientProvider>,
    ),
  );
}
const link = (slice: string) =>
  host.querySelector<HTMLAnchorElement>(`a[data-account-slice="${slice}"]`);
const help = () =>
  host.querySelector<HTMLButtonElement>(".bridge-account-card__help");

beforeEach(() => {
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  writeBridgeWealthAmountsHidden(false);
});

describe("BridgeAccountCard: where the watch-only Bitcoin comes from", () => {
  it("puts one ⓘ in the Bitcoin row, beside its link and not inside it", () => {
    render(true);
    expect(host.querySelectorAll(".bridge-account-card__help")).toHaveLength(1);
    expect(help()?.closest("li")).toBe(link("bitcoin")?.closest("li"));
    expect(help()?.closest("a")).toBeNull();
    expect(help()?.closest("[aria-hidden]")).toBeNull();
    expect(help()?.getAttribute("aria-label")).toBe(messages.notices.btc.title);
  });

  it("opens the sentence the banner used to say", async () => {
    render(true);
    await act(async () => help()?.click());
    expect(document.body.textContent).toContain(messages.notices.btc.sentence);
  });

  it("names the row in its link, without the amount while it is hidden", () => {
    render(true);
    expect(link("bitcoin")?.getAttribute("aria-label")).toMatch(
      /^Bitcoin, 3 .*11\.000/,
    );
    act(() => writeBridgeWealthAmountsHidden(true));
    expect(link("bitcoin")?.getAttribute("aria-label")).not.toContain("11.000");
  });

  it("keeps the plain row without a watch-only wallet", () => {
    render(false);
    expect(help()).toBeNull();
    expect(link("bitcoin")?.textContent).toContain("Bitcoin");
  });
});

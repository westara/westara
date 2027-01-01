/**
 * @vitest-environment happy-dom
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CashCreatedSheet } from "@/components/captain/cash/cash-created-sheet";
import messages from "@/messages/de.json";

const client = vi.hoisted(() => ({
  getCashOverviewClient: vi.fn(),
  getCashTapeClient: vi.fn(),
  undoCashWalletClient: vi.fn(),
  addCashOpeningClient: vi.fn(),
}));

vi.mock(
  "@/lib/captain/budget/budget-cash-wallet-client-shared",
  async (load) => ({ ...(await load<object>()), ...client }),
);
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  usePathname: () => "/household",
  useSearchParams: () => new URLSearchParams(),
}));

function overview(balance: number) {
  return {
    wallets: [
      { id: "w1", name: "Portemonnaie", balance, userId: "u1", memberName: "" },
    ],
    total: balance,
    open: [],
    setup: [],
    suggestions: [],
  };
}

let root: Root;
let host: HTMLDivElement;

async function show(undo = false) {
  const onOpenChange = vi.fn();
  const onChanged = vi.fn();
  await act(async () => {
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <NextIntlClientProvider
          locale="de"
          timeZone="Europe/Berlin"
          messages={messages}
        >
          <CashCreatedSheet
            created={{
              accountId: "w1",
              undo: undo ? ({ token: "synthetic" } as never) : null,
            }}
            actorUserId="u1"
            person={null}
            onOpenChange={onOpenChange}
            onChanged={onChanged}
          />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
  });
  return { onOpenChange, onChanged };
}

const text = () => document.body.textContent ?? "";

function control(label: string): HTMLElement | undefined {
  return [...document.body.querySelectorAll<HTMLElement>("button, a")].find(
    (node) => node.textContent?.trim() === label,
  );
}

const press = (label: string) =>
  act(async () => {
    const target = control(label);
    if (!target) throw new Error(`no control: ${label}`);
    target.click();
  });

describe("CashCreatedSheet", () => {
  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.clearAllMocks();
    client.getCashTapeClient.mockResolvedValue([]);
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  });

  it("names the wallet and its balance, and offers the first expense", async () => {
    client.getCashOverviewClient.mockResolvedValue(overview(120));
    client.getCashTapeClient.mockResolvedValue([
      {
        id: "o1",
        date: "2026-12-27",
        signed: 120,
        origin: "opening",
        ledgerEdit: { kind: "opening", amount: 120 },
      },
    ]);
    await show();
    expect(text()).toContain("Portemonnaie angelegt");
    expect(text()).toContain("Anfangsbestand");
    expect(text()).toContain("120,00");
    expect(control("Erste Ausgabe eintragen")).toBeDefined();
    expect(control("Portemonnaie öffnen")?.getAttribute("href")).toBe("/cash");
    expect(control("Rückgängig")).toBeUndefined();
  });

  it("asks for the opening balance when the wallet is empty", async () => {
    client.getCashOverviewClient.mockResolvedValue(overview(0));
    await show();
    expect(control("Erste Ausgabe eintragen")).toBeUndefined();
    await press("Anfangsbestand eintragen");
    expect(document.querySelector("[data-cash-ledger-sheet]")).not.toBeNull();
  });

  it("still confirms the wallet when the figures do not load", async () => {
    client.getCashOverviewClient.mockRejectedValue(new Error("offline"));
    await show();
    expect(text()).toContain("Portemonnaie angelegt");
    expect(control("Portemonnaie öffnen")).toBeDefined();
    expect(control("Anfangsbestand eintragen")).toBeUndefined();
  });

  it("takes the wallet back where that is possible", async () => {
    client.getCashOverviewClient.mockResolvedValue(overview(50));
    client.undoCashWalletClient.mockResolvedValue(undefined);
    const { onOpenChange, onChanged } = await show(true);
    await press("Rückgängig");
    expect(client.undoCashWalletClient).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onChanged).toHaveBeenCalledTimes(1);
  });
});

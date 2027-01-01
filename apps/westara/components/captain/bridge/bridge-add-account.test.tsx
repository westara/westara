/**
 * @vitest-environment happy-dom
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { refresh, balance, address } = vi.hoisted(() => ({
  address: { query: "" },
  refresh: vi.fn(),
  balance: { ok: true },
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/bridge/wealth",
  useRouter: () => ({ replace: () => {}, refresh }),
  useSearchParams: () => new URLSearchParams(address.query),
}));
vi.mock("@/providers/captain-focus-provider", () => ({
  useCaptainFocus: () => ({ focus: "unified" }),
}));

import {
  BridgeAddAccountProvider,
  useBridgeAddAccount,
} from "@/components/captain/bridge/bridge-add-account";

import { captainBarStatsQueryKey } from "@/lib/captain/bridge/bar-stats-query-shared";

const messages = JSON.parse(
  readFileSync(path.resolve(__dirname, "../../../messages/de.json"), "utf8"),
) as Record<string, unknown>;

let root: Root | null = null;
let queryClient: QueryClient;
let calls: { url: string; body: Record<string, unknown> }[] = [];

function Opener() {
  const open = useBridgeAddAccount();
  return (
    <button type="button" data-testid="opener" onClick={() => open?.()}>
      open
    </button>
  );
}

const byTestId = (id: string) =>
  document.querySelector<HTMLElement>(`[data-testid="${id}"]`);

function type(id: string, value: string) {
  const input = byTestId(id) as HTMLInputElement;
  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function submit() {
  await act(async () => {
    byTestId("account-form-sheet")
      ?.querySelector("form")
      ?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

beforeEach(() => {
  calls = [];
  balance.ok = true;
  refresh.mockClear();
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
    if (String(url).includes("/api/settings/accounts")) {
      return Response.json(
        { account: { id: "acc-1", name: "Giro", accountType: "bank_cash" } },
        { status: 201 },
      );
    }
    return balance.ok
      ? Response.json({ ok: true, result: { message: "ok" } })
      : Response.json({ error: "Nicht gespeichert" }, { status: 422 });
  });
  queryClient = new QueryClient();
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root?.render(
      <NextIntlClientProvider
        locale="de"
        messages={messages}
        timeZone="Europe/Berlin"
      >
        <QueryClientProvider client={queryClient}>
          <BridgeAddAccountProvider
            baseCurrency="EUR"
            showPortemonnaie
            portemonnaieTaken={false}
            portemonnaieSubjectIsViewer
          >
            <Opener />
          </BridgeAddAccountProvider>
        </QueryClientProvider>
      </NextIntlClientProvider>,
    ),
  );
  act(() => byTestId("opener")?.click());
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe("add an account on the dashboard", () => {
  it("starts in the name field, without the eyebrow", async () => {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    expect(document.activeElement).toBe(byTestId("account-name-input"));
    expect(document.body.textContent).not.toContain("Manuelles Konto");
  });

  it("saves name and balance in one go and refreshes the page", async () => {
    type("account-name-input", "Giro");
    type("account-balance-input", "2340,50");
    await submit();
    expect(calls.map((call) => call.url)).toEqual([
      expect.stringContaining("/api/settings/accounts"),
      expect.stringContaining("/api/import/cash"),
    ]);
    expect(calls[0]?.body).toMatchObject({
      name: "Giro",
      accountType: "bank_cash",
    });
    expect(calls[1]?.body).toMatchObject({
      accountId: "acc-1",
      balanceEur: 2340.5,
      notesKind: "snapshot",
    });
    expect(refresh).toHaveBeenCalled();
    expect(byTestId("account-form-sheet")).toBeNull();
  });

  it("lets the total in the top bar load again", async () => {
    const key = captainBarStatsQueryKey("de-DE");
    queryClient.setQueryData(key, { total: 0 });
    type("account-name-input", "Giro");
    type("account-balance-input", "2340,50");
    await submit();
    expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
  });

  it("keeps an overdraft negative", async () => {
    type("account-name-input", "Giro");
    type("account-balance-input", "-120,40");
    await submit();
    expect(calls[1]?.body).toMatchObject({ balanceEur: -120.4 });
  });

  it("creates nothing while the balance is not a number", async () => {
    type("account-name-input", "Giro");
    type("account-balance-input", "-");
    await submit();
    expect(calls).toEqual([]);
    expect(document.querySelector("[role='alert']")?.textContent).toContain(
      "Trag einen Betrag ein",
    );
  });

  it("works without a balance", async () => {
    type("account-name-input", "Giro");
    await submit();
    expect(calls).toHaveLength(1);
    expect(refresh).toHaveBeenCalled();
  });

  it("asks for the balance alone when only that was not saved", async () => {
    balance.ok = false;
    type("account-name-input", "Giro");
    type("account-balance-input", "2340,50");
    await submit();
    expect(calls).toHaveLength(2);
    expect(byTestId("account-form-sheet")).toBeNull();
    expect(byTestId("cash-balance-field")).not.toBeNull();
  });
});

describe("arriving from 'Add one account' on the first screens", () => {
  async function arrive(query: string) {
    address.query = query;
    window.history.replaceState(null, "", `/bridge/wealth?${query}`);
    act(() => root?.unmount());
    const host = document.createElement("div");
    document.body.replaceChildren(host);
    root = createRoot(host);
    await act(async () =>
      root?.render(
        <NextIntlClientProvider
          locale="de"
          messages={messages}
          timeZone="Europe/Berlin"
        >
          <QueryClientProvider client={queryClient}>
            <BridgeAddAccountProvider
              baseCurrency="EUR"
              showPortemonnaie
              portemonnaieTaken={false}
              portemonnaieSubjectIsViewer
            >
              <Opener />
            </BridgeAddAccountProvider>
          </QueryClientProvider>
        </NextIntlClientProvider>,
      ),
    );
  }

  afterEach(() => {
    address.query = "";
    window.history.replaceState(null, "", "/");
  });

  it("opens the form and drops only its own parameter from the address", async () => {
    await arrive("setup=1&from=onboarding&add=account");
    expect(byTestId("account-form-sheet")).toBeTruthy();
    expect(window.location.search).toBe("?setup=1&from=onboarding");
  });

  it.each(["setup=1&from=onboarding", "add=depot"])(
    "opens nothing for ?%s",
    async (query) => {
      await arrive(query);
      expect(byTestId("account-form-sheet")).toBeNull();
      expect(window.location.search).toBe(`?${query}`);
    },
  );
});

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

const { router, save } = vi.hoisted(() => ({
  router: { refresh: vi.fn() },
  save: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/captain/budget/bank-import-fleet-cash-shared", () => ({
  applyBankImportFleetCashSnapshot: save,
}));

import { BridgeBalanceCheck } from "@/components/captain/bridge/bridge-balance-check";
import { captainBarStatsQueryKey } from "@/lib/captain/bridge/bar-stats-query-shared";
import { setActivationStorageUserId } from "@/lib/captain/bridge/bridge-activation-client-shared";
import type { BridgeDueBalance } from "@/lib/captain/bridge/bridge-missing-balance-shared";
import { writeBridgeWealthAmountsHidden } from "@/lib/captain/bridge/bridge-wealth-privacy-shared";
import { writeFirstNetWorthRecord } from "@/lib/captain/bridge/first-net-worth-client-shared";
import type { FirstNetWorthFacts } from "@/lib/captain/bridge/first-net-worth-progress-shared";

const messages = JSON.parse(
  readFileSync(path.resolve(__dirname, "../../../messages/de.json"), "utf8"),
) as Record<string, unknown>;

const FACTS = { realTotalShown: true } as FirstNetWorthFacts;

const giro: BridgeDueBalance = {
  accountId: "giro",
  name: "Girokonto",
  balanceEur: 1250,
  asOfDate: "2026-11-25",
};
const savings: BridgeDueBalance = {
  accountId: "savings",
  name: "Sparkonto",
  balanceEur: 3000,
  asOfDate: "2026-11-28",
};

let root: Root;
let client: QueryClient;
let container: HTMLElement;

function render(due: BridgeDueBalance[]) {
  act(() =>
    root.render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="de" messages={messages}>
          <BridgeBalanceCheck due={due} facts={FACTS} />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    ),
  );
}
const get = <T extends HTMLElement>(id: string) =>
  document.querySelector<T>(`[data-testid="${id}"]`);
const text = (id: string) =>
  get(id)?.textContent?.replace(/[\u00a0\u202f\u2060]/g, " ");
const press = (id: string) => act(async () => get(id)?.click());
const fields = () => [
  ...document.querySelectorAll<HTMLInputElement>(
    '[data-testid="bridge-balance-check-field"]',
  ),
];
function type(input: HTMLInputElement | undefined, value: string) {
  act(() => {
    if (!input) throw new Error("no field");
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const submit = () =>
  act(async () =>
    get<HTMLFormElement>("bridge-balance-check-form")?.dispatchEvent(
      new Event("submit", { bubbles: true, cancelable: true }),
    ),
  );
const sent = () =>
  save.mock.calls.map(([input]) => [input.accountId, input.balanceEur]);

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-25T12:00:00Z"), toFake: ["Date"] });
  window.localStorage.clear();
  setActivationStorageUserId("me");
  writeBridgeWealthAmountsHidden(false);
  router.refresh.mockReset();
  client = new QueryClient();
  client.setQueryData(captainBarStatsQueryKey("de"), { totalAum: 1250 });
  save.mockReset();
  save.mockResolvedValue({ ok: true });
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  setActivationStorageUserId(null);
  vi.useRealTimers();
});

describe("BridgeBalanceCheck", () => {
  it("asks nothing when nothing is due", () => {
    render([]);
    expect(get("bridge-balance-check")).toBeNull();
  });

  it("confirms with one tap: same amount, today's date", async () => {
    render([giro]);
    expect(text("bridge-balance-check")).toContain(
      "Girokonto: 1.250,00 €, Stand 25. November",
    );
    await press("bridge-balance-check-main");
    expect(save).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        accountId: "giro",
        balanceEur: 1250,
        asOfDate: "2026-12-25",
        notesKind: "snapshot",
      }),
    );
    expect(router.refresh).toHaveBeenCalledOnce();
    // Else the big total stays on the old amount.
    expect(
      client.getQueryState(captainBarStatsQueryKey("de"))?.isInvalidated,
    ).toBe(true);
    expect(text("bridge-balance-checked")).toBe("Bestätigt, Stand heute");
    expect(document.activeElement).toBe(get("bridge-balance-checked"));
  });

  it("shows what changed since the last balance", async () => {
    render([giro]);
    await press("bridge-balance-check-change");
    expect(fields()[0]?.value).toBe("1250,00");
    type(fields()[0], "1570,50");
    await submit();
    expect(sent()).toEqual([["giro", 1570.5]]);
    expect(text("bridge-balance-checked")).toContain(
      "+320,50 € seit 25. November",
    );
  });

  it("goes through several accounts in one list", async () => {
    render([giro, savings]);
    expect(text("bridge-balance-check")).toContain(
      "2 Konten, der älteste Stand ist vom 25. November",
    );
    await press("bridge-balance-check-main");
    expect(save).not.toHaveBeenCalled();
    type(fields()[1], "2900");
    await submit();
    expect(sent()).toEqual([
      ["giro", 1250],
      ["savings", 2900],
    ]);
    expect(text("bridge-balance-checked")).toContain("100,00 € seit");
  });

  it("retries only the account that failed", async () => {
    render([giro, savings]);
    await press("bridge-balance-check-main");
    save
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({ ok: false, error: "Nicht gespeichert" });
    await submit();
    expect(document.querySelector('[role="alert"]')?.textContent).toBe(
      "Nicht gespeichert",
    );
    expect(get("bridge-balance-checked")).toBeNull();
    save.mockClear();
    await submit();
    expect(sent()).toEqual([["savings", 3000]]);
    expect(get("bridge-balance-checked")).not.toBeNull();
  });

  it("waits while the first total is being celebrated", () => {
    writeFirstNetWorthRecord("active");
    render([giro]);
    expect(get("bridge-balance-check")).toBeNull();
    act(() => writeFirstNetWorthRecord("celebrated"));
    expect(get("bridge-balance-check")).not.toBeNull();
  });

  it("refuses a new amount typed behind the old one", async () => {
    render([giro]);
    await press("bridge-balance-check-change");
    type(fields()[0], "1250,001570");
    await submit();
    expect(save).not.toHaveBeenCalled();
    expect(document.querySelector('[role="alert"]')).not.toBeNull();
  });

  it("selects the old amount, so typing replaces it", async () => {
    render([giro]);
    await press("bridge-balance-check-change");
    const field = fields()[0];
    act(() => field?.blur());
    await act(async () => {
      field?.focus();
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
    expect(field?.selectionStart).toBe(0);
    expect(field?.selectionEnd).toBe(field?.value.length);
  });

  it("does not save an empty amount as zero", async () => {
    render([giro]);
    await press("bridge-balance-check-change");
    type(fields()[0], "");
    await submit();
    expect(save).not.toHaveBeenCalled();
    expect(document.querySelector('[role="alert"]')).not.toBeNull();
  });

  it("keeps the question when confirming fails", async () => {
    save.mockResolvedValue({ ok: false, error: "Nicht gespeichert" });
    render([giro]);
    await press("bridge-balance-check-main");
    expect(text("bridge-balance-check")).toContain("Nicht gespeichert");
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it("never asks to confirm a hidden amount", async () => {
    writeBridgeWealthAmountsHidden(true);
    render([giro]);
    expect(text("bridge-balance-check")).not.toContain("1.250");
    await press("bridge-balance-check-main");
    expect(save).not.toHaveBeenCalled();
    expect(fields()).toHaveLength(1);
  });

  it("stays away for a month after 'skip', for this captain only", async () => {
    render([giro]);
    // Says what skipping does, also to a screen reader.
    expect(text("bridge-balance-check-later")).toBe(
      "Überspringen. Fragt in einem Monat wieder",
    );
    await press("bridge-balance-check-later");
    expect(get("bridge-balance-check")).toBeNull();
    act(() => setActivationStorageUserId("partner"));
    expect(get("bridge-balance-check")).not.toBeNull();
    act(() => setActivationStorageUserId("me"));
    expect(get("bridge-balance-check")).toBeNull();
    vi.setSystemTime(new Date("2027-01-24T12:00:00Z"));
    render([{ ...giro }]);
    expect(get("bridge-balance-check")).not.toBeNull();
  });
});

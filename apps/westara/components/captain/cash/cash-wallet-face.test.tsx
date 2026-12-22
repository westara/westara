/**
 * @vitest-environment happy-dom
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CashWalletFace } from "@/components/captain/cash/cash-wallet-face";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => `cash.${key}`,
}));
vi.mock("@/hooks/use-format-base-money", async () => {
  const { formatMoney } = await vi.importActual<
    typeof import("@/lib/captain/core/formatters")
  >("@/lib/captain/core/formatters");
  return {
    useFormatBaseMoney: () => ({
      money: (v: number) => formatMoney(v, "EUR", true, "de-DE"),
    }),
  };
});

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
});

async function render(balance: number, onSpend?: () => void) {
  await act(async () => {
    root.render(
      createElement(CashWalletFace, {
        balance,
        spendLabel: onSpend ? "Ausgabe" : undefined,
        onSpend,
      }),
    );
  });
}

describe("CashWalletFace", () => {
  it("above zero, the face is the spend button", async () => {
    const onSpend = vi.fn();
    await render(50, onSpend);
    const spend = host.querySelector("[data-cash-spend]");
    expect(spend?.tagName).toBe("BUTTON");
    expect(spend?.getAttribute("aria-label")).toBeNull();
    expect(spend?.textContent).toContain("Ausgabe");
    expect(spend?.textContent).toContain("→");
    expect(
      spend?.querySelector("[data-cash-spend-label]")?.className,
    ).toContain("justify-end");
    expect(spend?.innerHTML).toContain("text-[#D4AF6A]");
    expect(spend?.textContent).toContain("50,00");
    expect(host.querySelector(".captain-button-gold")).toBeNull();
    spend?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(onSpend).toHaveBeenCalledOnce();
  });

  it("at zero the face is not a button", async () => {
    await render(0, vi.fn());
    expect(host.querySelector("[data-cash-spend]")).toBeNull();
    expect(host.querySelector("[data-cash-wallet-face]")?.tagName).toBe("DIV");
  });
});

/**
 * @vitest-environment happy-dom
 */
import { NextIntlClientProvider } from "next-intl";
import { act, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  ContractPill,
  useContractPillText,
} from "@/components/captain/contracts/contract-pill";
import { ContractPriceNote } from "@/components/captain/contracts/contract-price-change";
import { ContractRhythmNote } from "@/components/captain/contracts/contract-rhythm-note";
import type { ContractPriceChange } from "@/lib/captain/contracts/contracts-price-change-shared";
import type { ContractRhythmFlag } from "@/lib/captain/contracts/contracts-rhythm-shared";
import messages from "@/messages/en.json";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const change: ContractPriceChange = {
  contractId: "school",
  from: 500,
  to: 450,
  direction: "lower",
  sinceIso: "2026-08-03",
  suggestionIds: ["autumn", "winter"],
};

function Label(
  props: Omit<
    Parameters<ReturnType<typeof useContractPillText>>[0],
    "currency"
  >,
) {
  const pill = useContractPillText()({ currency: "EUR", ...props });
  return pill ? <ContractPill pill={pill} /> : <b>none</b>;
}

const quarterly: ContractRhythmFlag = {
  kind: "cadence",
  cadence: "quarterly",
  debits: ["2026-10-01", "2026-07-01", "2026-04-01", "2026-01-02"],
};
const missing: ContractRhythmFlag = {
  kind: "missing",
  lastIso: "2026-09-15",
  dueIso: "2026-10-15",
};

describe("what the bookings say about a contract", () => {
  let host: HTMLElement;
  let root: Root;
  beforeEach(() => {
    host = document.body.appendChild(document.createElement("div"));
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });
  const render = (node: React.ReactNode) =>
    act(() =>
      root.render(
        <NextIntlClientProvider locale="en" messages={messages}>
          {node}
        </NextIntlClientProvider>,
      ),
    );
  const note = (props: Partial<ComponentProps<typeof ContractPriceNote>>) =>
    render(
      <ContractPriceNote
        currency="EUR"
        busy={false}
        onUpdate={vi.fn()}
        {...props}
      />,
    );
  const buttons = () => [...host.querySelectorAll("button")];

  it("names the direction and the new amount on the row", () => {
    render(<Label change={change} />);
    expect(host.textContent).toMatch(/^Lower price · .*450\.00/);
    render(<Label change={{ ...change, to: 550, direction: "higher" }} />);
    expect(host.textContent).toMatch(/^Higher price · .*550\.00/);
    render(<Label />);
    expect(host.textContent).toBe("none");
  });

  it("shows one pill, a new price before the rhythm", () => {
    render(<Label rhythm={quarterly} />);
    expect(host.textContent).toMatch(/^Looks quarterly/);
    render(<Label rhythm={missing} />);
    expect(host.textContent).toMatch(/^No debit since .*15.*Sep/);
    render(<Label change={change} rhythm={missing} />);
    expect(host.textContent).toMatch(/^Lower price/);
  });

  it("writes small text in the gold that is readable on a light page", () => {
    render(<Label change={change} />);
    const pill = host.querySelector("span");
    expect(pill?.className).toContain("text-[var(--gold-text)]");
    expect(pill?.className).not.toContain("--captain-gold");
  });

  it("says why, and sets the rhythm or the end on request", () => {
    const onSet = vi.fn();
    const rhythm = (flag: ContractRhythmFlag, cadence: "yearly" | "monthly") =>
      render(
        <ContractRhythmNote
          flag={flag}
          cadence={cadence}
          busy={false}
          onSet={onSet}
        />,
      );
    rhythm(quarterly, "yearly");
    expect(host.textContent).toMatch(/Yearly.*1\sOct.*2\sJan/);
    expect(buttons().map((b) => b.textContent)).toEqual(["Set to “Quarterly”"]);
    act(() => buttons()[0]?.click());
    expect(onSet).toHaveBeenLastCalledWith({ cadence: "quarterly" });
    rhythm(missing, "monthly");
    expect(buttons().map((b) => b.textContent)).toEqual(["Set to “Ended”"]);
    act(() => buttons()[0]?.click());
    expect(onSet).toHaveBeenLastCalledWith({ status: "ended" });
  });

  it("offers the update and a contract of its own", () => {
    const onUpdate = vi.fn();
    const onSeparate = vi.fn();
    note({ change, onUpdate, onSeparate });
    expect(host.textContent).toContain("Price changed");
    expect(buttons().map((button) => button.textContent)).toEqual([
      "Update price",
      "Separate contract",
    ]);
    act(() => buttons()[0]?.click());
    expect(onUpdate).toHaveBeenCalledWith(450);
    act(() => buttons()[1]?.click());
    expect(onSeparate).toHaveBeenCalledTimes(1);
  });

  it("only offers the update when the bookings are already linked", () => {
    note({ change: { ...change, suggestionIds: [] }, onSeparate: vi.fn() });
    expect(buttons().map((button) => button.textContent)).toEqual([
      "Update price",
    ]);
  });

  it("answers once while saving, and shows the price before", () => {
    note({ change, busy: true, onSeparate: vi.fn() });
    expect(buttons().every((button) => button.disabled)).toBe(true);
    note({ former: { amount: 124, untilIso: "2026-05-07" } });
    expect(host.textContent).toMatch(/Before: .*124\.00.* until /);
    expect(buttons()).toHaveLength(0);
    note({});
    expect(host.textContent).toBe("");
  });
});

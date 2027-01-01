/**
 * @vitest-environment happy-dom
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

import { CaptainSetupMenu } from "@/components/captain/captain-setup-menu";
import { buildActivationChecklist } from "@/lib/captain/bridge/bridge-activation-checklist-shared";
import { registerFirstBalanceAsk } from "@/lib/captain/bridge/first-balance-ask-client";
import type { FamilyWealthCopy } from "@/lib/captain/core/family-wealth-copy-keys";
import {
  emptyTrackingSnapshotFields,
  type FamilyWealthOnboardingSnapshot,
} from "@/lib/captain/core/family-wealth-onboarding-shared";

const copy = new Proxy(
  {},
  { get: (_target, key) => String(key) },
) as FamilyWealthCopy;

const model = buildActivationChecklist({
  snapshot: {
    ...emptyTrackingSnapshotFields(),
    hasPortfolio: false,
    hasHousehold: false,
    hasAnyAccount: false,
    hasPortfolioAccount: false,
    hasCashLinked: false,
    hasFamilyMember: false,
    hasBudgetPlan: false,
    householdName: null,
    suggestedHouseholdName: "",
    year: 2026,
    month: 12,
  } as FamilyWealthOnboardingSnapshot,
  focus: "unified",
});

let root: Root;
let host: HTMLDivElement;
const onNavigate = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", async () => new Response("{}"));
  onNavigate.mockClear();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root.render(
      createElement(CaptainSetupMenu, {
        model,
        copy,
        progressLabel: "0/4",
        onNavigate,
        onOpenOverview: () => {},
      }),
    ),
  );
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const step = (id: string) =>
  host.querySelector<HTMLElement>(
    `[data-testid="captain-setup-menu-step-${id}"]`,
  );

describe("CaptainSetupMenu", () => {
  it("leads from every later step to its own page", () => {
    expect(
      ["fetch-activity", "broker-holdings", "plan-budget"].map((id) =>
        step(id)?.getAttribute("href"),
      ),
    ).toEqual(["/budget/spend?import=1", "/import", "/budget"]);
  });

  it("asks for the first balance only while the page asks for it", () => {
    expect(host.textContent).toContain("activationStepAccountsCta");
    expect(host.textContent).not.toContain("activationFirstBalanceTitle");

    const focus = vi.fn();
    let leave = () => {};
    act(() => {
      leave = registerFirstBalanceAsk(focus);
    });
    expect(host.textContent).toContain("activationFirstBalanceTitle");
    expect(host.textContent).not.toContain("activationStepAccountsCta");
    act(() => step("setup-accounts")?.click());
    expect(onNavigate).toHaveBeenCalledTimes(1);
    act(() => vi.runAllTimers());
    expect(focus).toHaveBeenCalledTimes(1);

    act(() => leave());
    expect(host.textContent).toContain("activationStepAccountsCta");
  });
});

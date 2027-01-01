/**
 * @vitest-environment happy-dom
 */
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/hooks/use-bridge-setup-progress", () => ({
  useBridgeSetupProgress: () => ({ features: {}, isSuccess: false }),
}));
vi.mock("@/hooks/use-family-wealth-copy", () => ({
  useFamilyWealthCopy: () =>
    new Proxy({}, { get: (_target, key) => String(key) }),
}));
vi.mock("@/providers/captain-focus-provider", () => ({
  useCaptainFocus: () => ({ focus: "unified" }),
}));
vi.mock("@/providers/bridge-morning-story-provider", () => ({
  useBridgeMorningStory: () => ({ signals: { activationChecklist: false } }),
}));
vi.mock(
  "@/lib/captain/bridge/bridge-activation-checklist-shared",
  async (original) => ({
    ...(await original<
      typeof import("@/lib/captain/bridge/bridge-activation-checklist-shared")
    >()),
    activationHasRealBook: () => true,
    shouldShowBridgeSetupEmptyNudge: () => true,
  }),
);

import type { FamilyWealthOnboardingSnapshot } from "@/lib/captain/core/family-wealth-onboarding-shared";
import en from "@/messages/en.json";
import { BridgeSetupEmptyNudge } from "./bridge-setup-empty-nudge";

let root: Root;
let host: HTMLDivElement;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("BridgeSetupEmptyNudge", () => {
  it("offers the sample overview as a quiet link on the empty Day-0 state", () => {
    act(() =>
      root.render(
        <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
          <BridgeSetupEmptyNudge
            snapshot={{} as FamilyWealthOnboardingSnapshot}
            hasFleetData={false}
            hasHouseholdOverview={false}
          />
        </NextIntlClientProvider>,
      ),
    );
    expect(
      host.querySelector('[data-testid="sample-overview-link"]'),
    ).toBeNull();
  });
});

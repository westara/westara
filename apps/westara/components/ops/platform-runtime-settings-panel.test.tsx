/**
 * @vitest-environment happy-dom
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { OpsPlatformRuntimeSettingsPanel } from "@/components/ops/platform-runtime-settings-panel";
import { fetchOpsJson } from "@/lib/ops/ops-query-shared";
import { emptyPlatformRuntimeSettings } from "@/lib/ops/platform-runtime-settings-shared";

vi.mock("next-intl", () => ({
  useLocale: () => "en",
}));

vi.mock("@/lib/ops/ops-query-shared", () => ({
  fetchOpsJson: vi.fn(),
}));

const fetchMock = vi.mocked(fetchOpsJson);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

function payload(referralHardOff: boolean, ops: boolean | null = true) {
  const settings = emptyPlatformRuntimeSettings();
  settings.flags.referralRewardsEnabled = ops;
  return {
    settings,
    meta: { updatedAt: null, updatedBy: null, source: "defaults" as const },
    effective: {
      enablePlatformGrok: false,
      mcpConnectorEnabled: false,
      registrationEnabled: false,
      turnstileEnforced: false,
      turnstileConfigured: false,
      socialLoginEnabled: false,
      googleLoginEnabled: false,
      appleLoginEnabled: false,
      stripeSubscriptionsEnabled: false,
      referralRewardsEnabled: !referralHardOff && ops !== false,
      btcpayEnabled: false,
      saasTrialDays: 14,
      btcpayAmountProEur: null,
      btcpayAmountFamilyEur: null,
      btcpayPeriodDays: 30,
      btcpayRenewalLeadDays: 3,
      btcpayGraceDays: 3,
      btcWatchSyncEnabled: false,
      btcWatchCustomIndexerAllowed: false,
      btcWatchMaxAccountsPerUser: 2,
      btcWatchSyncBudgetMs: 1000,
      btcWatchEsploraPaceMs: 250,
      platformEsploraBaseUrl: "https://mempool.space/api",
      platformEsploraSource: "default" as const,
      platformEsploraIgnoredPriority: null,
      platformEsploraIgnoredMessage: null,
      xbtPlatformEsploraBaseUrl: "https://mempool.guide/api",
      xbtPlatformEsploraSource: "default" as const,
      xbtPlatformEsploraIgnoredPriority: null,
      xbtPlatformEsploraIgnoredMessage: null,
      envHardOff: {
        enablePlatformGrok: false,
        mcpConnector: false,
        stripeSubscriptions: false,
        referralRewards: referralHardOff,
        btcpay: false,
        registration: false,
        turnstile: false,
        socialLogin: false,
      },
    },
  };
}

async function render(node: ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  await act(async () => {
    root.render(createElement(QueryClientProvider, { client }, node));
  });
}

beforeEach(() => {
  fetchMock.mockReset();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

async function settleQuery() {
  await act(async () => {
    const pending = fetchMock.mock.results[0]?.value;
    if (pending && typeof pending.then === "function") await pending;
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

function referralLabel(): HTMLElement {
  const label = [...host.querySelectorAll("p")].find(
    (node) => node.textContent === "Referral rewards",
  );
  if (!(label instanceof HTMLElement)) {
    throw new Error("missing referral label");
  }
  return label;
}

function referralGroup(): HTMLElement {
  const id = referralLabel().id;
  const group = [...host.querySelectorAll("fieldset")].find(
    (node) => node.getAttribute("aria-labelledby") === id,
  );
  if (!(group instanceof HTMLElement)) {
    throw new Error("missing referral group");
  }
  return group;
}

describe("referral rewards Ops row", () => {
  it("shows the short help and a locked hard-off row without hiding Ops or effective", async () => {
    fetchMock.mockResolvedValue(payload(true));
    await render(
      createElement(OpsPlatformRuntimeSettingsPanel, {
        section: "billingStripe",
      }),
    );
    expect(fetchMock).toHaveBeenCalled();
    await settleQuery();

    const text = host.textContent ?? "";
    expect(text).toContain("Default on.");
    expect(text).toContain("Ops Off turns it off.");
    expect(text).toContain("Env false/0/no is a hard-off.");
    expect(text).toContain("Marketing /einladung reads");
    expect(text).toContain("REFERRAL_REWARDS_ENABLED");
    expect(text).not.toContain("set the env on marketing too");
    expect(referralLabel().getAttribute("title")).toBe(
      "REFERRAL_REWARDS_ENABLED hard-off in env",
    );
    expect(referralLabel().parentElement?.textContent).toContain("On (Ops)");
    expect(referralLabel().parentElement?.textContent).toContain(
      "Effective off",
    );
    expect(referralLabel().parentElement?.textContent).toContain(
      "Env hard-off",
    );

    const buttons = [...referralGroup().querySelectorAll("button")];
    const named = (name: string) =>
      buttons.find((button) => button.textContent?.trim() === name);
    expect(named("On")?.hasAttribute("disabled")).toBe(true);
    expect(named("Off")?.hasAttribute("disabled")).toBe(true);
    expect(named("Default")?.hasAttribute("disabled")).toBe(false);
    expect(named("On")?.getAttribute("aria-pressed")).toBe("true");
    expect(referralGroup().getAttribute("aria-busy")).toBeNull();
  });

  it("shows Effective on for the default and for Ops On", async () => {
    fetchMock.mockResolvedValueOnce(payload(false, null));
    await render(
      createElement(OpsPlatformRuntimeSettingsPanel, {
        section: "billingStripe",
      }),
    );
    await settleQuery();

    const named = (name: string) =>
      [...referralGroup().querySelectorAll("button")].find(
        (button) => button.textContent?.trim() === name,
      );
    expect(referralLabel().parentElement?.textContent).toContain("Default on");
    expect(referralLabel().parentElement?.textContent).toContain(
      "Effective on",
    );

    await act(async () => {
      named("On")?.click();
    });
    expect(referralLabel().parentElement?.textContent).toContain("On (Ops)");
    expect(referralLabel().parentElement?.textContent).toContain(
      "Effective on",
    );

    const save = [...host.querySelectorAll("button")].find(
      (button) => button.textContent?.trim() === "Save",
    );
    if (!(save instanceof HTMLButtonElement)) {
      throw new Error("missing save");
    }
    expect(save.disabled).toBe(false);
    fetchMock.mockResolvedValueOnce(payload(false, true));
    await act(async () => {
      save.click();
    });
    await act(async () => {
      const pending = fetchMock.mock.results.at(-1)?.value;
      if (pending && typeof pending.then === "function") await pending;
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect(referralLabel().parentElement?.textContent).toContain("On (Ops)");
    expect(referralLabel().parentElement?.textContent).toContain(
      "Effective on",
    );
    const body = fetchMock.mock.calls[1]?.[1]?.body;
    expect(typeof body).toBe("string");
    expect(JSON.parse(String(body))).toMatchObject({
      flags: { referralRewardsEnabled: true },
    });
  });
});

/**
 * @vitest-environment happy-dom
 */
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SovereignModeBanner } from "@/components/deployment/sovereign-mode-banner";
import type { DeploymentRuntime } from "@/lib/deployment/runtime-shared";
import enMessages from "@/messages/en.json";
import { DeploymentProvider } from "@/providers/deployment-provider";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/navigation", () => ({
  usePathname: () => "/overview",
}));

function makeRuntime(
  overrides: Partial<DeploymentRuntime> = {},
): DeploymentRuntime {
  return {
    mode: "sovereign",
    label: "Sovereign",
    registrationEnabled: false,
    googleLoginEnabled: false,
    appleLoginEnabled: false,
    passkeysEnabled: true,
    turnstileEnforced: false,
    donationsEnabled: false,
    subscriptionsEnabled: false,
    aiEnabledByDefault: false,
    showSovereignBanner: true,
    showUpgradePrompts: false,
    mcpConnectorEnabled: false,
    dataExportRestoreEnabled: true,
    emailDeliveryConfigured: false,
    saasPriceLabels: { pro: null, family: null },
    ...overrides,
  };
}

describe("SovereignModeBanner", () => {
  let root: Root | null = null;

  afterEach(() => {
    if (root) {
      act(() => root?.unmount());
      root = null;
    }
    document.body.innerHTML = "";
    window.localStorage.clear();
  });

  it("says it in one quiet line, without Start9 branding", () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    act(() => {
      root = createRoot(container);
      root.render(
        <NextIntlClientProvider locale="en" messages={enMessages}>
          <DeploymentProvider runtime={makeRuntime()}>
            <SovereignModeBanner />
          </DeploymentProvider>
        </NextIntlClientProvider>,
      );
    });

    const text = container.textContent ?? "";
    expect(text).toContain("Self-hosted mode");
    expect(text).toContain("Your books stay in your own database.");
    expect(text).not.toMatch(/Start9/i);
    // One short line: "own server" would only repeat the title.
    expect(text).not.toContain("Running on your own server");
    expect(container.innerHTML).not.toContain("amber");
  });

  it("renders nothing when showSovereignBanner is false", () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    act(() => {
      root = createRoot(container);
      root.render(
        <NextIntlClientProvider locale="en" messages={enMessages}>
          <DeploymentProvider
            runtime={makeRuntime({
              mode: "saas",
              showSovereignBanner: false,
            })}
          >
            <SovereignModeBanner />
          </DeploymentProvider>
        </NextIntlClientProvider>,
      );
    });

    expect(container.textContent).toBe("");
  });
});

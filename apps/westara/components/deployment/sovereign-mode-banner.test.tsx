/**
 * @vitest-environment happy-dom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SovereignModeBanner } from "@/components/deployment/sovereign-mode-banner";
import type { DeploymentRuntime } from "@/lib/deployment/runtime-shared";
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
    turnstileEnforced: false,
    donationsEnabled: false,
    subscriptionsEnabled: false,
    aiEnabledByDefault: false,
    showSovereignBanner: true,
    showUpgradePrompts: false,
    mcpConnectorEnabled: false,
    dataExportRestoreEnabled: false,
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

  it("renders generic self-hosted wording in sovereign mode without naming Start9", () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    act(() => {
      root = createRoot(container);
      root.render(
        <DeploymentProvider runtime={makeRuntime()}>
          <SovereignModeBanner />
        </DeploymentProvider>,
      );
    });

    const text = container.textContent ?? "";
    expect(text).toContain("Sovereign mode");
    expect(text).toContain("running privately on your own server");
    expect(text).not.toMatch(/Start9/i);
  });

  it("renders nothing when showSovereignBanner is false", () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    act(() => {
      root = createRoot(container);
      root.render(
        <DeploymentProvider
          runtime={makeRuntime({
            mode: "saas",
            showSovereignBanner: false,
          })}
        >
          <SovereignModeBanner />
        </DeploymentProvider>,
      );
    });

    expect(container.textContent).toBe("");
  });
});

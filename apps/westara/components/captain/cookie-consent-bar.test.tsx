/**
 * @vitest-environment happy-dom
 */
import { MARKETING_COOKIE_CONSENT_KEY } from "@captain/marketing-shared";
import { act, createElement } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CookieConsentBar } from "@/components/captain/cookie-consent-bar";
import { CAPTAIN_CONSENT_READY_ATTR } from "@/lib/captain/cookie-consent-bootstrap-script";
import type { DeploymentRuntime } from "@/lib/deployment/runtime-shared";
import { DeploymentProvider } from "@/providers/deployment-provider";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/navigation", () => ({
  usePathname: () => "/login",
}));

vi.mock("next-intl", () => ({
  useLocale: () => "de",
  useTranslations: () => (key: string) => key,
}));

vi.mock("@/hooks/use-captain-theme", () => ({
  useCaptainTheme: () => ({ preference: "system" }),
}));

describe("CookieConsentBar server render", () => {
  let root: Root | null = null;

  afterEach(() => {
    if (root) {
      act(() => root?.unmount());
      root = null;
    }
    document.body.innerHTML = "";
    window.localStorage.clear();
    document.documentElement.removeAttribute(CAPTAIN_CONSENT_READY_ATTR);
  });

  it("renders the banner with both choice buttons in server HTML", () => {
    const html = renderToString(createElement(CookieConsentBar));
    expect(html).toContain('data-testid="product-cookie-consent"');
    expect(html).toContain("captain-cookie-consent");
    expect(html).toContain('data-captain-consent-choice="essential"');
    expect(html).toContain('data-captain-consent-choice="all"');
    // Essential first, then all (button order unchanged).
    expect(html.indexOf('choice="essential"')).toBeLessThan(
      html.indexOf('choice="all"'),
    );
  });

  it("hydrates without mismatch, then hides for a stored choice", () => {
    const html = renderToString(createElement(CookieConsentBar));
    window.localStorage.setItem(MARKETING_COOKIE_CONSENT_KEY, "essential");
    const container = document.createElement("div");
    container.innerHTML = html;
    document.body.appendChild(container);

    const errors: unknown[] = [];
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation((...args) => errors.push(args));
    act(() => {
      root = hydrateRoot(container, createElement(CookieConsentBar), {
        onRecoverableError: (error) => errors.push(error),
      });
    });
    consoleError.mockRestore();

    expect(errors).toEqual([]);
    expect(
      container.querySelector('[data-testid="product-cookie-consent"]'),
    ).toBeNull();
    expect(
      document.documentElement.hasAttribute(CAPTAIN_CONSENT_READY_ATTR),
    ).toBe(true);
  });

  it("keeps the banner after hydration with no stored choice and React click writes once", () => {
    const html = renderToString(createElement(CookieConsentBar));
    const container = document.createElement("div");
    container.innerHTML = html;
    document.body.appendChild(container);
    act(() => {
      root = hydrateRoot(container, createElement(CookieConsentBar));
    });

    const events: unknown[] = [];
    const onChange = (event: Event) =>
      events.push((event as CustomEvent).detail);
    window.addEventListener("captain:product-cookie-consent-change", onChange);
    const allButton = container.querySelector<HTMLButtonElement>(
      '[data-captain-consent-choice="all"]',
    );
    expect(allButton).not.toBeNull();
    act(() => allButton?.click());
    window.removeEventListener(
      "captain:product-cookie-consent-change",
      onChange,
    );

    expect(window.localStorage.getItem(MARKETING_COOKIE_CONSENT_KEY)).toBe(
      "all",
    );
    expect(events).toEqual(["all"]);
    expect(
      container.querySelector('[data-testid="product-cookie-consent"]'),
    ).toBeNull();
  });

  it("renders nothing in sovereign mode", () => {
    const sovereignRuntime: DeploymentRuntime = {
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
    };

    const html = renderToString(
      <DeploymentProvider runtime={sovereignRuntime}>
        <CookieConsentBar />
      </DeploymentProvider>,
    );
    expect(html).toBe("");
  });
});

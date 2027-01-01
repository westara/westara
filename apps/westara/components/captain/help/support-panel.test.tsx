/**
 * @vitest-environment happy-dom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const navigation = vi.hoisted(() => ({
  router: { replace: vi.fn() },
  params: new URLSearchParams(),
}));
const copy = vi.hoisted(() => ({
  t: (key: string) => key,
  errors: { toastCaptainError: vi.fn(), localizeError: (m: string) => m },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => navigation.router,
  useSearchParams: () => navigation.params,
}));
vi.mock("next-intl", () => ({
  useTranslations: () => copy.t,
}));
vi.mock("@/hooks/use-app-legal-hrefs", () => ({
  useAppLegalPageHrefs: () => ({ imprintHref: "https://example.test/imprint" }),
}));
vi.mock("@/hooks/use-captain-error-toast", () => ({
  useCaptainErrorToast: () => copy.errors,
}));
vi.mock("@/hooks/use-format-locale", () => ({
  useFormatLocale: () => "en",
}));
vi.mock("@/components/captain/captain-loading-skeletons", () => ({
  SettingsContentSkeleton: () => null,
}));
vi.mock("@/components/captain/crypto-donation-panel", () => ({
  CryptoDonationPanel: () => <div id="crypto-panel" />,
}));

import { SupportPanel } from "@/components/captain/help/support-panel";
import type { SupportPanelSnapshot } from "@/lib/billing/billing-shared";

const unconfigured: SupportPanelSnapshot = {
  stripeDonationsEnabled: false,
  stripeConfigured: false,
  cryptoDonations: [],
  hasCryptoDonations: false,
  donationsAvailable: false,
  supporterTier: "none",
  supporterSince: null,
  isOwner: true,
  householdName: "Home",
};

let host: HTMLElement;
let root: Root;

async function renderWith(response: Response) {
  vi.stubGlobal("fetch", async () => response);
  await act(async () => {
    root.render(<SupportPanel />);
  });
}

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("SupportPanel", () => {
  it("shows the calm state when no donation method is configured", async () => {
    await renderWith(Response.json({ ok: true, snapshot: unconfigured }));
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(host.textContent).toContain("unconfigured.title");
    expect(host.querySelector("#support-card")).toBeNull();
    expect(host.querySelector("#crypto-panel")).toBeNull();
  });

  it("shows crypto without the card form when Stripe is off", async () => {
    await renderWith(
      Response.json({
        ok: true,
        snapshot: {
          ...unconfigured,
          hasCryptoDonations: true,
          donationsAvailable: true,
        },
      }),
    );
    expect(host.querySelector("#crypto-panel")).not.toBeNull();
    expect(host.textContent).not.toContain("unconfigured.title");
    expect(host.querySelector("#support-card")).toBeNull();
  });

  it("shows an error when the request fails", async () => {
    await renderWith(
      Response.json({ error: "No household found." }, { status: 404 }),
    );
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(
      "No household found.",
    );
  });
});

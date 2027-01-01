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

const runtime = vi.hoisted(() => ({
  mode: "saas",
  calmOnboardingEnabled: false,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/login",
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next-auth/react", () => ({
  useSession: () => ({ status: "unauthenticated", data: null }),
}));
vi.mock("@/components/auth/auth-stage-font", () => ({
  authStageDisplayFont: { variable: "" },
}));
vi.mock("@/components/captain/theme-toggle", () => ({
  ThemeToggle: () => null,
}));
vi.mock("@/hooks/use-captain-theme", () => ({
  useCaptainTheme: () => ({ preference: "system" }),
}));
vi.mock("@/hooks/use-deployment", () => ({
  useDeployment: () => runtime,
  useShowsWestaraLegal: () => true,
}));
vi.mock("@/providers/deployment-provider", () => ({
  useOptionalDeploymentRuntime: () => runtime,
}));

import { AuthStage } from "@/components/auth/auth-stage";
import de from "@/messages/de.json";
import en from "@/messages/en.json";

let root: Root;
let host: HTMLDivElement;

function renderStage(
  locale: "en" | "de",
  panelVariant: "signupOffer" | "aiClient" | "selfHosted" | "brand",
) {
  const messages = locale === "de" ? de : en;
  act(() =>
    root.render(
      <NextIntlClientProvider
        locale={locale}
        messages={messages}
        timeZone="Europe/Berlin"
      >
        <AuthStage panelVariant={panelVariant}>Form</AuthStage>
      </NextIntlClientProvider>,
    ),
  );
  const stage = host.querySelector(".auth-stage") as HTMLElement;
  const panel = stage.querySelector(".auth-stage__panel") as HTMLElement | null;
  return { stage, panel };
}

beforeEach(() => {
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("AuthStage selfHosted panel", () => {
  it.each(["en", "de"] as const)(
    "renders self-hosted timeline without cloud upsell or links (%s)",
    (locale) => {
      const { stage, panel } = renderStage(locale, "selfHosted");
      expect(panel).not.toBeNull();
      expect(panel?.getAttribute("aria-label")?.trim().length).toBeGreaterThan(
        0,
      );
      expect(panel?.querySelector(".auth-stage__timeline")).not.toBeNull();
      expect(stage.querySelector(".auth-stage__cloud")).toBeNull();
      expect(stage.querySelector('[class*="auth-stage__cloud"]')).toBeNull();
      expect(panel?.querySelectorAll("a")).toHaveLength(0);

      const plansLinks = Array.from(stage.querySelectorAll("a")).filter((a) =>
        a.getAttribute("href")?.includes("/plans"),
      );
      expect(plansLinks).toHaveLength(0);

      const text = stage.textContent ?? "";
      expect(text).not.toContain("Explore Westara Cloud");
      expect(text).not.toContain("Prefer not to run a server?");
      expect(text).not.toContain("Westara Cloud ansehen");
      expect(text).not.toContain("Lieber ohne eigenen Server?");
    },
  );

  it("shows trustLine on signupOffer and aiClient panels", () => {
    for (const variant of ["signupOffer", "aiClient"] as const) {
      const { stage } = renderStage("en", variant);
      expect(stage.querySelector(".auth-stage__trust")?.textContent).toContain(
        en.auth.stage.offer.trustLine,
      );
    }
  });
});

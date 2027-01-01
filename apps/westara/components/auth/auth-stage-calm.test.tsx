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
import en from "@/messages/en.json";

let root: Root;
let host: HTMLDivElement;

function show(calm: boolean) {
  runtime.calmOnboardingEnabled = calm;
  act(() =>
    root.render(
      <NextIntlClientProvider
        locale="en"
        messages={en}
        timeZone="Europe/Berlin"
      >
        <AuthStage>Form</AuthStage>
      </NextIntlClientProvider>,
    ),
  );
  return {
    stage: host.querySelector(".auth-stage") as HTMLElement,
    language: host.querySelector(
      'button[aria-haspopup="listbox"]',
    ) as HTMLElement,
  };
}

beforeEach(() => {
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("frame of the signed-out screens", () => {
  it("off: no calm layout and no globe", () => {
    const { stage, language } = show(false);
    expect(stage.dataset.calm).toBeUndefined();
    expect(language.querySelector("svg")).toBeNull();
    expect(language.textContent).toBe("EN");
  });

  it("on: calm layout, and a globe that adds nothing to the name", () => {
    const { stage, language } = show(true);
    expect(stage.dataset.calm).toBe("true");
    expect(language.querySelector("svg")?.getAttribute("aria-hidden")).toBe(
      "true",
    );
    expect(language.textContent).toBe("EN");
    expect(language.getAttribute("aria-label")).toContain("English");
  });

  it("keeps the legal links in the foot and no terms sentence there", () => {
    const foot = show(true).stage.querySelector(".auth-stage__foot");
    expect(foot?.querySelector(".auth-stage__legal--terms")).toBeNull();
    expect(foot?.querySelectorAll("a").length).toBeGreaterThan(2);
  });
});

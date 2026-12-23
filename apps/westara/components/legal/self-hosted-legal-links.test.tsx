/**
 * A self-hosted install is not run by Westara GbR, so it must not show the
 * GbR's imprint, privacy, terms or contract links. The hosted app keeps them.
 * Static markup only (no jsdom).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type ComponentProps, createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { deployment } = vi.hoisted(() => ({
  deployment: { runtime: null as { mode: string } | null },
}));

vi.mock("@/providers/deployment-provider", () => ({
  useOptionalDeploymentRuntime: () => deployment.runtime,
  useDeploymentContext: () => ({ runtime: deployment.runtime }),
}));

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) =>
    createElement("a", { href }, children),
}));

vi.mock("next/image", () => ({ default: () => null }));

vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: () => {
    const t = (key: string) => key;
    t.has = () => false;
    t.rich = (key: string) => key;
    return t;
  },
}));

vi.mock("@/hooks/use-captain-theme", () => ({
  useCaptainTheme: () => ({ preference: "system" }),
}));

vi.mock("@/hooks/use-auth-copy", () => ({
  useAuthCopy: () => ({
    pricing: { hrefForPage: () => "/plans" },
    site: {
      brandName: "Westara",
      footerCopyright: "© {year} Westara",
      footerHelp: "Help",
      footerSecurity: "Security",
    },
  }),
}));

vi.mock("@/hooks/use-captain-standalone-display", () => ({
  useCaptainStandaloneDisplay: () => false,
}));

vi.mock("@/components/auth/auth-stage-font", () => ({
  authStageDisplayFont: { variable: "" },
}));

vi.mock("@/components/auth/auth-flow-shell", () => ({
  AuthFlowUtilities: () => null,
}));

vi.mock("@/components/captain/captain-mark", () => ({
  CaptainMark: () => null,
}));

vi.mock("@/components/captain/cookie-consent-bar", () => ({
  ProductCookieSettingsButton: () => createElement("span", null, "Cookies"),
}));

import { AuthMarketingSiteFooter } from "@/components/auth/auth-marketing-site-footer";
import { AuthStage } from "@/components/auth/auth-stage";
import { CaptainLegalNav } from "@/components/captain/captain-legal-nav";
import { NotesConsentCheckbox } from "@/components/captain/notes-consent-checkbox";

const APP_ROOT = join(__dirname, "..", "..");
const LEGAL =
  /\/(?:[a-z]{2}\/)?(?:privacy|imprint|terms)\b|\/kuendigen|\/widerrufen|mailto:/;

function source(path: string): string {
  return readFileSync(join(APP_ROOT, path), "utf8");
}

const STAGE_PROPS: ComponentProps<typeof AuthStage> = {
  privacyHref: "https://www.westara.io/privacy",
  children: "form",
};

const SURFACES: [string, () => ReactNode][] = [
  ["account screens", () => createElement(AuthStage, STAGE_PROPS)],
  [
    "public page footer",
    () => createElement(AuthMarketingSiteFooter, { activePage: "contract" }),
  ],
  ["phone menu", () => createElement(CaptainLegalNav)],
  [
    "email notes checkbox",
    () =>
      createElement(NotesConsentCheckbox, {
        id: "notes",
        checked: false,
        onCheckedChange: () => undefined,
      }),
  ],
];

describe("Westara GbR's legal links", () => {
  beforeEach(() => {
    deployment.runtime = null;
  });

  it.each(SURFACES)("%s: absent on a self-hosted install", (_name, node) => {
    deployment.runtime = { mode: "sovereign" };
    expect(renderToStaticMarkup(node())).not.toMatch(LEGAL);
  });

  it.each(SURFACES)("%s: present in the hosted app", (_name, node) => {
    deployment.runtime = { mode: "saas" };
    expect(renderToStaticMarkup(node())).toMatch(LEGAL);
  });

  it.each(SURFACES)("%s: present when the mode is unknown", (_name, node) => {
    expect(renderToStaticMarkup(node())).toMatch(LEGAL);
  });

  it("the public page footer names no operator on a self-hosted install", () => {
    deployment.runtime = { mode: "sovereign" };
    const html = renderToStaticMarkup(createElement(AuthMarketingSiteFooter));
    expect(html).not.toContain("GbR");
    expect(html).toContain("Westara");
    expect(html).toContain("Help");
    expect(html).toContain("Security");
  });

  it("the page marks a self-hosted install for the error page", () => {
    expect(source("app/layout.tsx")).toContain(
      '"data-captain-deployment": "sovereign"',
    );
  });
});

describe("every place that links Westara GbR's legal pages asks first", () => {
  it.each([
    "components/auth/auth-stage.tsx",
    "components/auth/auth-marketing-site-footer.tsx",
    "components/auth/sign-up-screen.tsx",
    "components/captain/about/westara-about-surface.tsx",
    "components/captain/captain-legal-nav.tsx",
    "components/captain/notes-consent-checkbox.tsx",
    "components/captain/sidebar-user-menu.tsx",
  ])("%s", (path) => {
    expect(source(path)).toContain("useShowsWestaraLegal()");
  });

  it.each([
    "app/not-found.tsx",
    "app/(ops)/ops/layout.tsx",
    "app/(captain)/settings/connected-apps/authorize/page.tsx",
    "lib/email/email-legal-footer.ts",
  ])("%s", (path) => {
    expect(source(path)).toContain("isSovereign()");
  });
});

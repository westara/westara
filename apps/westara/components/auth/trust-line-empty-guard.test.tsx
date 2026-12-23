/**
 * Empty trust lines stay out of the markup.
 * Static markup only (no jsdom).
 */
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const { copy } = vi.hoisted(() => ({
  copy: {
    trustStrip: "",
    trustLine: "",
  },
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: ReactNode;
  }) => createElement("a", { href, ...rest }, children),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: () => undefined, push: () => undefined }),
  useSearchParams: () => ({ get: () => null }),
}));

vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: () => {
    const t = (key: string) => key;
    t.has = () => false;
    return t;
  },
}));

vi.mock("@/components/auth/auth-flow-shell", () => ({
  AuthFlowUtilities: () => null,
}));

vi.mock("@/components/auth/auth-site-chrome", () => ({
  AuthMarketingPageShell: ({ children }: { children: ReactNode }) =>
    createElement("div", null, children),
}));

vi.mock("@/components/auth/pricing-clarity-section", () => ({
  PricingClaritySection: () => null,
}));

vi.mock("@/components/legal/contract-action-links", () => ({
  ContractActionInlineLinks: () => null,
}));

vi.mock("@/hooks/use-marketing-legal-hrefs", () => ({
  useMarketingLegalHrefs: () => ({
    privacyHref: "/privacy",
    imprintHref: "/imprint",
    termsHref: "/terms",
  }),
}));

vi.mock("@/hooks/use-auth-copy", () => ({
  useAuthCopy: () => ({
    marketingBrand: { trustStrip: copy.trustStrip },
    pricing: {
      title: "Plans",
      subtitle: "Choose one",
      trialLine: "",
      trustLine: copy.trustLine,
    },
    plansPage: {
      eyebrow: "Pricing",
      blockers: [],
      faqTitle: "Questions",
      helpHref: "/help",
      helpLink: "Help",
      ctaFree: "Start",
    },
    freePlanLine: "Free",
    landing: { finalCta: { trustLine: "Behind your sign-in" } },
    site: {
      footerPrivacy: "Privacy",
      footerImprint: "Imprint",
      footerTerms: "Terms",
    },
  }),
}));

import { AuthMarketingPanel } from "@/components/auth/auth-marketing-panel";
import { PlansScreen } from "@/components/auth/plans-screen";

const TRUST_LINE = "inline-flex max-w-full items-center gap-1.5";
const PLANS_WRAP = "marketing-plans-enter--4";
const DESKTOP_TRUST = "hidden sm:mt-8 sm:block";

function plansHtml(): string {
  return renderToStaticMarkup(
    createElement(PlansScreen, { showSignUp: false }),
  );
}

describe("empty trust line guards", () => {
  it("hides the marketing panel line for an empty or blank strip", () => {
    for (const trustStrip of ["", " "]) {
      const html = renderToStaticMarkup(
        createElement(AuthMarketingPanel, {
          variant: "login",
          showBridgePreview: false,
          trustStrip,
        }),
      );
      expect(html).not.toContain(TRUST_LINE);
      expect(html).not.toContain('class="mt-4"');
    }
  });

  it("shows the marketing panel line when the strip has text", () => {
    const html = renderToStaticMarkup(
      createElement(AuthMarketingPanel, {
        variant: "login",
        showBridgePreview: false,
        trustStrip: "Behind your sign-in",
      }),
    );
    expect(html).toContain(TRUST_LINE);
    expect(html).toContain("Behind your sign-in");
  });

  it("falls back to the strip when the desktop footnote is empty", () => {
    const html = renderToStaticMarkup(
      createElement(AuthMarketingPanel, {
        variant: "auth",
        showBridgePreview: false,
        trustFootnote: "",
        trustStrip: "Behind your sign-in",
      }),
    );
    expect(html).toContain(DESKTOP_TRUST);
    expect(html).toContain(TRUST_LINE);
    expect(html).toContain("Behind your sign-in");
  });

  it("hides the plans pill for an empty or blank trust line", () => {
    for (const value of ["", " "]) {
      copy.trustLine = value;
      copy.trustStrip = "Brand strip fallback";
      const html = plansHtml();
      expect(html).not.toContain(TRUST_LINE);
      expect(html).not.toContain(PLANS_WRAP);
      expect(html).not.toContain("Brand strip fallback");
    }
  });

  it("shows the plans pill when the trust line has text", () => {
    copy.trustLine = "Behind your sign-in";
    copy.trustStrip = "";
    const html = plansHtml();
    expect(html).toContain(PLANS_WRAP);
    expect(html).toContain(TRUST_LINE);
    expect(html).toContain("Behind your sign-in");
  });
});

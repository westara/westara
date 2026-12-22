/**
 * Empty trust lines stay out of the markup.
 * Static markup only (no jsdom).
 */
import {
  type ComponentProps,
  createElement,
  type FormEvent,
  type ReactNode,
} from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const { copy } = vi.hoisted(() => ({
  copy: {
    trustStrip: "",
    trustWhisper: "",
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
    confirmSignIn: {
      title: "Confirm",
      description: "Check the link",
      invalidLink: "Invalid",
      backToLogin: "Back",
    },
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
    loginPage: { trustWhisper: copy.trustWhisper },
    site: {
      footerPrivacy: "Privacy",
      footerImprint: "Imprint",
      footerTerms: "Terms",
    },
    verifyEmail: {
      titlePending: "Check your email",
      missingEmail: "Missing",
      missingEmailHint: "Open the link again",
      backSignIn: "Sign in",
      goSignUp: "Sign up",
      steps: ["Open the email"],
      stepsLabel: "Steps",
    },
    authConversion: {
      signUpBrand: {
        aria: "Westara",
        eyebrow: "Start",
        headline: "Clarity",
        subtitle: "One view",
      },
      loginBrand: {
        aria: "Westara",
        eyebrow: "Back",
        headline: "Clarity",
        subtitle: "One view",
      },
    },
    form: { accountLabel: "Account" },
    login: { alreadyHaveAccount: "Have an account", sending: "Sending" },
  }),
}));

import { AuthMarketingPanel } from "@/components/auth/auth-marketing-panel";
import { ConfirmSignInScreen } from "@/components/auth/confirm-sign-in-screen";
import { LoginSignInForm } from "@/components/auth/login-sign-in-form";
import { PlansScreen } from "@/components/auth/plans-screen";
import { VerifyEmailScreen } from "@/components/auth/verify-email-screen";

const TRUST_LINE = "inline-flex max-w-full items-center gap-1.5";
const CONFIRM_WRAP = "flex justify-center pt-1";
const PLANS_WRAP = "marketing-plans-enter--4";
const WHISPER = "auth-login-trust-whisper";
const DESKTOP_TRUST = "hidden sm:mt-8 sm:block";

function confirmHtml(): string {
  return renderToStaticMarkup(createElement(ConfirmSignInScreen, {}));
}

function plansHtml(): string {
  return renderToStaticMarkup(
    createElement(PlansScreen, { showSignUp: false }),
  );
}

function loginHtml(trustWhisper: string): string {
  return renderToStaticMarkup(
    createElement(LoginSignInForm, {
      email: "",
      password: "",
      onEmailChange: () => undefined,
      onPasswordChange: () => undefined,
      showPassword: false,
      onToggleShowPassword: () => undefined,
      fieldErrors: {},
      submitting: false,
      onSubmit: (event: FormEvent) => event.preventDefault(),
      onForgotPassword: () => undefined,
      labels: {
        email: "Email",
        emailPlaceholder: "you@example.com",
        password: "Password",
        passwordPlaceholder: "Password",
        showPassword: "Show",
        hidePassword: "Hide",
        forgotPassword: "Forgot",
        submit: "Sign in",
        submitting: "Signing in",
        trustWhisper,
      },
      privacyLink: "/privacy",
      turnstile: {
        enabled: false,
        ready: true,
        fieldKey: 0,
        mode: "interaction-only",
        setToken: () => undefined,
        setExecute: () => undefined,
      } as unknown as ComponentProps<typeof LoginSignInForm>["turnstile"],
    }),
  );
}

function verifyHtml(): string {
  return renderToStaticMarkup(
    createElement(VerifyEmailScreen, { showSignUp: false }),
  );
}

describe("empty trust line guards", () => {
  it("hides the confirm sign-in line for an empty or blank strip", () => {
    for (const trustStrip of ["", " "]) {
      copy.trustStrip = trustStrip;
      const html = confirmHtml();
      expect(html).not.toContain(TRUST_LINE);
      expect(html).not.toContain(CONFIRM_WRAP);
    }
  });

  it("shows the confirm sign-in line when the strip has text", () => {
    copy.trustStrip = "Behind your sign-in";
    const html = confirmHtml();
    expect(html).toContain(TRUST_LINE);
    expect(html).toContain(CONFIRM_WRAP);
    expect(html).toContain("Behind your sign-in");
  });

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

  it("hides the login whisper for an empty or blank line", () => {
    for (const trustWhisper of ["", " "]) {
      const html = loginHtml(trustWhisper);
      expect(html).not.toContain(WHISPER);
    }
  });

  it("shows the login whisper when the line has text", () => {
    const html = loginHtml("Behind your sign-in");
    expect(html).toContain(WHISPER);
    expect(html).toContain("Behind your sign-in");
  });

  it("hides the verify-email whisper for an empty or blank line", () => {
    for (const trustWhisper of ["", " "]) {
      copy.trustWhisper = trustWhisper;
      const html = verifyHtml();
      expect(html).not.toContain(WHISPER);
    }
  });

  it("shows the verify-email whisper when the line has text", () => {
    copy.trustWhisper = "Behind your sign-in";
    const html = verifyHtml();
    expect(html).toContain(WHISPER);
    expect(html).toContain("Behind your sign-in");
  });
});

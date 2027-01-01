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

const page = vi.hoisted(() => ({
  query: "",
  calm: false,
  sent: null as { email: string } | null,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/sign-up",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(page.query),
}));
vi.mock("next-auth/react", () => ({
  useSession: () => ({ status: "unauthenticated" }),
  signIn: vi.fn(),
}));
vi.mock("@/components/auth/auth-stage-font", () => ({
  authStageDisplayFont: { variable: "" },
}));
vi.mock("@/components/auth/auth-flow-shell", () => ({
  AuthFlowUtilities: () => null,
}));
vi.mock("@/components/auth/oauth-buttons", () => ({
  OauthButtons: () => null,
}));
vi.mock("@/hooks/use-email-link", () => ({
  useEmailLink: () => ({
    turnstile: {},
    sent: page.sent,
    sending: false,
    error: "",
    setError: vi.fn(),
    send: vi.fn(),
  }),
}));
vi.mock("@/components/auth/turnstile-field", () => ({
  TurnstileField: () => null,
}));
vi.mock("@/components/auth/auth-inbox-step", () => ({
  AuthInboxStep: () => <div data-testid="inbox-step" />,
  AuthInboxOnCard: () => <div data-testid="inbox-on-card" />,
  EmailLinkCheck: () => null,
}));
vi.mock("@/hooks/use-deployment", () => ({
  useDeployment: () => ({
    mode: "saas",
    emailDeliveryConfigured: true,
    calmOnboardingEnabled: page.calm,
  }),
  useShowsWestaraLegal: () => true,
}));
vi.mock("@/hooks/use-captain-theme", () => ({
  useCaptainTheme: () => ({ preference: "system" }),
}));
vi.mock("@/lib/analytics/auth-conversion-funnel-client", () => ({
  trackAuthConversionEvent: () => undefined,
}));
vi.mock("@/lib/auth/auth-credentials-signin-client", () => ({
  warmCredentialsCsrf: () => undefined,
}));

import { SignUpScreen } from "@/components/auth/sign-up-screen";
import de from "@/messages/de.json";
import en from "@/messages/en.json";

let root: Root;
let host: HTMLDivElement;

beforeEach(() => {
  page.query = "";
  page.calm = false;
  page.sent = null;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function render(
  props: Parameters<typeof SignUpScreen>[0],
  locale: "en" | "de" = "en",
) {
  act(() =>
    root.render(
      <NextIntlClientProvider
        locale={locale}
        messages={locale === "de" ? de : en}
        timeZone="Europe/Berlin"
      >
        <SignUpScreen {...props} />
      </NextIntlClientProvider>,
    ),
  );
}

const phoneLine = () => host.querySelector(".auth-stage__lead--phone");
const familyNote = () => host.querySelector(".auth-stage__plan-note");

describe("sign-up offer", () => {
  it.each([
    ["en", en.auth.stage.offer.leadPhone],
    ["de", de.auth.stage.offer.leadPhone],
  ] as const)("has one short line for phones (%s)", (locale, line) => {
    render({ trialDays: 34 }, locale);
    expect(phoneLine()?.textContent).toBe(line);
    expect(familyNote()).toBeNull();
  });

  it("makes no offer to an invited captain, whatever the link says", () => {
    page.query = "plan=family";
    render({ trialDays: 34, householdInviteToken: "a".repeat(64) });
    expect(phoneLine()).toBeNull();
    expect(familyNote()).toBeNull();
  });

  it("makes no offer while there is no trial", () => {
    page.query = "plan=family";
    render({ trialDays: 0 });
    expect(phoneLine()).toBeNull();
    expect(familyNote()).toBeNull();
  });

  it.each([
    ["en", en.auth.stage.signUp.familyNote, /Solo.*Family/],
    ["de", de.auth.stage.signUp.familyNote, /Solo.*Famili/],
  ] as const)(
    "tells a Family visitor that the trial is Solo (%s)",
    (locale, note, plans) => {
      page.query = "plan=family";
      render({ trialDays: 34 }, locale);
      expect(familyNote()?.textContent).toBe(note);
      expect(note).toMatch(plans);
      expect(note).not.toMatch(/Family trial|Familien-Test|\bPlan\b/);
    },
  );

  it("stays quiet for a Solo link", () => {
    page.query = "plan=solo";
    render({ trialDays: 34 });
    expect(familyNote()).toBeNull();
  });
});

describe("terms sentence and code step", () => {
  const terms = () =>
    [...host.querySelectorAll("p")].filter((node) =>
      node.textContent?.startsWith("By creating an account"),
    );

  it("stays under the button while the Ops switch is off", () => {
    render({ trialDays: 34 });
    expect(terms()).toHaveLength(1);
    expect(terms()[0]?.className).toBe("auth-stage__fine");
    expect(host.querySelector(".auth-stage__legal-row")).toBeNull();
    expect(terms()[0]?.textContent).toMatch(/Terms.*\. How we handle data/);
  });

  it("stays under the button, on two rows, when it is on", () => {
    page.calm = true;
    render({ trialDays: 34 });
    expect(terms()).toHaveLength(1);
    expect(terms()[0]?.className).toBe("auth-stage__fine");
    expect(terms()[0]?.closest(".auth-stage__foot")).toBeNull();
    expect(terms()[0]?.closest(".auth-stage__body")).toBeTruthy();
    expect(terms()[0]?.querySelectorAll("a")).toHaveLength(2);
    expect(host.querySelector(".auth-stage__legal-row")?.textContent).toMatch(
      /^How we handle data/,
    );
  });

  it("opens the code field on the same card only when it is on", () => {
    page.sent = { email: "alex@example.com" };
    render({ trialDays: 34 });
    expect(host.querySelector('[data-testid="inbox-step"]')).toBeTruthy();
    expect(host.querySelector('[data-testid="inbox-on-card"]')).toBeNull();

    page.calm = true;
    render({ trialDays: 34 });
    expect(host.querySelector('[data-testid="inbox-on-card"]')).toBeTruthy();
    expect(host.querySelector('[data-testid="inbox-step"]')).toBeNull();
    expect(terms()).toHaveLength(1);
  });

  it("keeps the locked post-trial Free plan detail copy", () => {
    expect(de.auth.stage.offer.endBody).toBe("0\u00a0€, ohne Abo.");
    expect(en.auth.stage.offer.endBody).toBe("€0, no subscription.");
  });
});

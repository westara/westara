/**
 * Account menu and help menu with the Ops switch on and off, hosted and
 * self-hosted.
 *
 * @vitest-environment happy-dom
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const state = vi.hoisted(() => ({
  mode: "saas" as "saas" | "sovereign",
  calm: true,
  mobile: false,
  planId: "saas_pro",
  billingMode: "trial",
  download: vi.fn(),
  push: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/bridge/wealth",
  useRouter: () => ({ push: state.push, replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/hooks/use-deployment", () => ({
  useDeployment: () => ({
    mode: state.mode,
    calmOnboardingEnabled: state.calm,
  }),
  useIsSovereign: () => state.mode === "sovereign",
  useShowsWestaraLegal: () => state.mode === "saas",
}));
vi.mock("@/hooks/use-entitlements", () => ({
  useEntitlements: () => ({
    entitlements: { planId: state.planId, billingMode: state.billingMode },
  }),
}));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => state.mobile }));
vi.mock("@/hooks/use-data-export-download", () => ({
  useDataExportDownload: () => state.download,
}));
vi.mock("@/hooks/use-app-legal-hrefs", () => ({
  useAppLegalPageHrefs: () => ({
    privacyHref: "https://www.example.com/privacy",
    termsHref: "https://www.example.com/terms",
    imprintHref: "https://www.example.com/imprint",
  }),
}));
vi.mock("@/hooks/use-captain-avatar", () => ({
  clearAllCaptainAvatarQueries: vi.fn(),
  useCaptainAvatarImage: () => ({ data: null }),
}));
vi.mock("@/hooks/use-captain-nav", async () => {
  const icon = () => null;
  const item = (id: string, href: string) => ({
    id,
    href,
    label: id,
    icon,
    testId: `row-${id}`,
  });
  return {
    useCaptainNav: () => ({
      captainProfileMenuNavItems: [
        item("profile", "/settings/profile"),
        ...(state.mode === "saas"
          ? [item("billing", "/settings/billing")]
          : []),
        item("security", "/settings/security"),
        item("household", "/settings/household"),
      ],
    }),
  };
});
vi.mock("@/lib/captain/nav/captain-nav", async (original) => ({
  ...(await original<object>()),
  partitionCaptainProfileMenu: (items: unknown[]) => ({
    primary: items,
    connections: [],
    support: [],
    recommend: [],
  }),
}));
vi.mock("@/components/captain/feedback/feedback-context", () => ({
  useFeedbackSheet: () => ({ openFeedback: vi.fn() }),
}));
vi.mock("@/components/captain/captain-focus-toggle", () => ({
  CaptainFocusToggle: () => <div data-testid="focus-toggle" />,
}));
vi.mock("@/components/captain/theme-toggle", () => ({
  ThemeToggle: () => null,
}));
vi.mock("@/components/captain/captain-legal-nav", () => ({
  CaptainLegalNav: () => null,
}));
vi.mock("@/components/captain/about/account-connections-menu", () => ({
  AccountConnectionsMenu: () => null,
}));
vi.mock("@/components/captain/about/westara-about-surface", () => ({
  WestaraAboutSurface: () => null,
}));
vi.mock("@/components/captain/about/westara-changelog-sheet", () => ({
  WestaraChangelogSheet: () => null,
}));
vi.mock("@/components/captain/referral/recommend-menu-figure", () => ({
  clearAllReferralMenuFigureQueries: vi.fn(),
  RecommendMenuFigure: () => null,
}));

import { CalmHelpMenu } from "@/components/captain/calm/calm-help-menu";
import { CaptainSidebarUserMenu } from "@/components/captain/sidebar-user-menu";
import type { HouseholdChromeSnapshot } from "@/lib/household/household-chrome-shared";
import en from "@/messages/en.json";

const HOUSEHOLD: HouseholdChromeSnapshot = {
  householdId: "11111111-1111-4111-8111-111111111111",
  householdName: "Household of Alex",
  actorRole: "owner",
  isInvitedMember: false,
  memberCount: 1,
  showWelcome: false,
  showRoleWhisper: false,
};

let root: Root;
let host: HTMLDivElement;

const byTestId = (id: string) =>
  document.querySelector<HTMLElement>(`[data-testid="${id}"]`);

async function open(node: ReactNode, trigger: () => HTMLElement | null) {
  await act(async () =>
    root.render(
      <NextIntlClientProvider
        locale="en"
        messages={en}
        timeZone="Europe/Berlin"
      >
        <QueryClientProvider client={new QueryClient()}>
          {node}
        </QueryClientProvider>
      </NextIntlClientProvider>,
    ),
  );
  await act(async () => {
    trigger()?.click();
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

const openAccount = (household: Partial<HouseholdChromeSnapshot> = {}) =>
  open(
    <CaptainSidebarUserMenu
      userEmail="alex@example.com"
      userDisplayName="Alex"
      userId="user-1"
      householdChrome={{ ...HOUSEHOLD, ...household }}
      preferSheetOnMobile={state.mobile}
      surface={state.mobile ? "bar" : "rail"}
    />,
    () => host.querySelector("button"),
  );

const openHelp = () =>
  open(<CalmHelpMenu isCollapsed={false} />, () =>
    byTestId("sidebar-help-menu"),
  );

async function openMore() {
  await act(async () => {
    byTestId("calm-help-more")?.click();
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

beforeEach(() => {
  Object.assign(state, {
    mode: "saas",
    calm: true,
    mobile: false,
    planId: "saas_pro",
    billingMode: "trial",
  });
  state.download.mockReset();
  state.push.mockReset();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
});

describe.each([
  ["desktop panel", false],
  ["phone sheet", true],
])("household menu, %s", (_name, mobile) => {
  beforeEach(() => {
    state.mobile = mobile;
  });

  it("names household, plan and members, then upgrade, settings, invite", async () => {
    await openAccount();
    const text = document.body.textContent ?? "";
    // Solo household (one member): the header shows the captain's display name.
    expect(byTestId("captain-account-identity-name")?.textContent).toBe("Alex");
    expect(text).toContain("1 member");
    expect(text).not.toContain("1 members");
    expect(byTestId("calm-menu-upgrade")?.getAttribute("href")).toBe(
      "/settings/billing",
    );
    expect(byTestId("calm-menu-settings")?.getAttribute("href")).toBe(
      "/settings/profile",
    );
    expect(byTestId("calm-menu-invite")?.getAttribute("href")).toBe(
      "/settings/household",
    );
    expect(byTestId("calm-menu-email")?.textContent).toBe("alex@example.com");
    // Each destination once: nothing listed again further down.
    expect(byTestId("row-billing")).toBeNull();
    expect(byTestId("row-profile")).toBeNull();
    expect(byTestId("row-security")).toBeTruthy();
    expect(byTestId("captain-account-menu-sign-out")).toBeTruthy();
  });

  it("offers a partner no upgrade and no invite, and shows their role", async () => {
    await openAccount({
      actorRole: "viewer",
      isInvitedMember: true,
      memberCount: 2,
      showRoleWhisper: true,
    });
    expect(byTestId("calm-menu-upgrade")).toBeNull();
    expect(byTestId("calm-menu-invite")).toBeNull();
    expect(document.body.textContent).toContain("2 members");
    // Shared household (more than one member): the header keeps the household name.
    expect(byTestId("captain-account-identity-name")?.textContent).toBe(
      "Household of Alex",
    );
    expect(byTestId("household-role-whisper")?.textContent).toBeTruthy();
  });

  const householdRows = () =>
    Array.from(
      document.querySelectorAll<HTMLElement>('[data-testid="row-household"]'),
    );

  it.each([
    ["owner, 1 member", {}],
    ["owner, 2 members", { memberCount: 2, showRoleWhisper: true }],
    [
      "invited member, 1 member",
      { actorRole: "viewer", isInvitedMember: true },
    ],
    [
      "invited member, 2 members",
      {
        actorRole: "viewer",
        isInvitedMember: true,
        memberCount: 2,
        showRoleWhisper: true,
      },
    ],
  ] as const)(
    "keeps the household link to /settings/household (%s)",
    async (_case, household) => {
      await openAccount(household);
      const rows = householdRows();
      expect(rows).toHaveLength(1);
      expect(rows[0]?.getAttribute("href")).toBe("/settings/household");
      // The owner-only invite row stays beside it, never in its place.
      const owner = !("isInvitedMember" in household);
      expect(byTestId("calm-menu-invite") !== null).toBe(owner);
    },
  );

  it("self-hosted: no upgrade, no plan name, no billing link", async () => {
    state.mode = "sovereign";
    await openAccount();
    expect(byTestId("calm-menu-upgrade")).toBeNull();
    expect(document.querySelector('a[href*="billing"]')).toBeNull();
    expect(document.body.textContent).not.toMatch(/Solo|Family/);
    expect(byTestId("calm-menu-settings")).toBeTruthy();
  });

  it("is the menu of today while the switch is off", async () => {
    state.calm = false;
    await openAccount();
    for (const id of ["upgrade", "settings", "invite", "email"]) {
      expect(byTestId(`calm-menu-${id}`)).toBeNull();
    }
    expect(document.body.textContent).not.toContain("Household of Alex");
    for (const id of ["profile", "billing", "security", "household"]) {
      expect(byTestId(`row-${id}`)).toBeTruthy();
    }
  });
});

describe("help menu", () => {
  it("has help and contact first, the rest under More", async () => {
    await openHelp();
    expect(byTestId("calm-help-learn")).toBeTruthy();
    expect(byTestId("calm-help-contact")?.getAttribute("href")).toBe(
      "/settings/kontakt",
    );
    expect(byTestId("calm-help-export")).toBeNull();
    await openMore();
    expect(byTestId("calm-help-more-panel")?.textContent).toContain(
      en.household.export.download,
    );
    act(() => byTestId("calm-help-export")?.click());
    expect(state.download).toHaveBeenCalledTimes(1);
  });

  it("invents no status page and no shortcut list", async () => {
    await openHelp();
    await openMore();
    expect(document.body.textContent).not.toMatch(/status|shortcut/i);
  });

  it("self-hosted: reports to the project, without Westara's legal pages", async () => {
    state.mode = "sovereign";
    await openHelp();
    expect(byTestId("calm-help-contact")).toBeNull();
    expect(byTestId("calm-help-report-issue")).toBeTruthy();
    await openMore();
    expect(document.querySelector('a[href*="/privacy"]')).toBeNull();
    expect(document.querySelector('a[href*="/terms"]')).toBeNull();
    expect(byTestId("calm-help-export")).toBeTruthy();
  });
});

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const runtime = vi.hoisted(() => ({ mode: "saas", mcpConnectorEnabled: true }));
vi.mock("@/hooks/use-deployment", () => ({ useDeployment: () => runtime }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({}),
  usePathname: () => "/settings/profile",
}));
vi.mock("next-auth/react", () => ({
  useSession: () => ({ data: null, update: vi.fn() }),
}));
vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: () =>
    Object.assign((key: string) => key, {
      raw: (key: string) => key,
      rich: (key: string) => key,
      has: () => true,
    }),
}));
vi.mock("@/providers/captain-focus-provider", () => ({
  useCaptainFocus: () => ({ focus: "unified" }),
}));
// Each has its own data and its own tests; only the links matter here.
const nothing = vi.hoisted(() => () => null);
vi.mock("@/components/captain/language-toggle", () => ({
  LanguageToggle: nothing,
}));
vi.mock("@/components/captain/notes-consent-checkbox", () => ({
  NotesConsentCheckbox: nothing,
}));
vi.mock("@/components/captain/theme-toggle", () => ({ ThemeToggle: nothing }));
vi.mock("@/components/captain/timezone-select", () => ({
  TimezoneSelect: nothing,
}));
vi.mock("@/components/captain/profile-captain-focus-section", () => ({
  ProfileCaptainFocusSelect: nothing,
}));
vi.mock("@/components/captain/settings/data-export-restore-panel", () => ({
  DataExportRestorePanel: nothing,
}));
vi.mock("@/components/captain/settings/profile-avatar-card", () => ({
  ProfileAvatarCard: nothing,
}));
vi.mock("@/components/captain/settings/profile-bridge-home-select", () => ({
  ProfileBridgeHomeSelect: nothing,
}));
vi.mock("@/components/captain/settings/profile-currency-select", () => ({
  ProfileCurrencySelect: nothing,
}));
vi.mock("@/components/captain/settings/profile-data-danger-zone", () => ({
  ProfileDataDangerZone: nothing,
}));
vi.mock("@/components/captain/settings/profile-palette-select", () => ({
  ProfilePaletteSelect: nothing,
}));

import { ProfileSettings } from "@/components/captain/settings/profile-settings";
import { EMPTY_EMAIL_NOTES_CONSENT } from "@/lib/captain/comms/email-notes-consent-shared";

const page = () =>
  renderToStaticMarkup(
    createElement(ProfileSettings, {
      initial: {
        email: "a@example.com",
        displayName: "A",
        baseCurrency: "EUR",
        timezone: "Europe/Berlin",
        theme: "system",
        alertEmail: false,
        notesConsent: EMPTY_EMAIL_NOTES_CONSENT,
        captainFocus: "unified",
        hasPassword: true,
        memberSince: "2026-01-01T00:00:00Z",
        emailVerified: true,
      },
      twoFactor: { status: "disabled" } as never,
    }),
  );

beforeEach(() => {
  runtime.mcpConnectorEnabled = true;
});

describe("links at the end of the profile page", () => {
  it("lead to Connected apps while the AI connector is on", () => {
    expect(page()).toContain('href="/settings/connected-apps"');
  });

  it("leave it out while the connector is off, and keep the others", () => {
    runtime.mcpConnectorEnabled = false;
    const html = page();
    expect(html).not.toContain("/settings/connected-apps");
    expect(html).toContain('href="/settings/integrations"');
  });
});

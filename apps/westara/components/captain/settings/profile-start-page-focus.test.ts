import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const read = (rel: string) =>
  readFileSync(path.join(process.cwd(), rel), "utf8");

/**
 * The account menu changes the app focus while the settings stay mounted
 * (2026-12-27): a copy of the loaded profile kept offering Vermögen as the
 * start page after the switch to Haushalt.
 */
describe("settings follow the live app focus", () => {
  it("the profile reads the shell's focus, not its own copy", () => {
    const profile = read("components/captain/settings/profile-settings.tsx");
    expect(profile).toContain("const { focus } = useCaptainFocus();");
    expect(profile).toContain("initialFocus={focus}");
    expect(profile).toMatch(
      /\{hasBothBridgeDashboards\(focus\) \? \(\s*<ProfileSettingsRow\s*id="profile-start-page"/,
    );
    expect(profile).not.toContain("profile.captainFocus");
  });

  it("household focus does not offer the Sachwerte switch", () => {
    const household = read(
      "components/captain/settings/household-settings.tsx",
    );
    expect(household).toMatch(
      /shouldHideInvestmentNav\(focus\) \? null : \(\s*<ProfileSettingsGroup\s*id="household-illiquid"/,
    );
  });
});

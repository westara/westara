import { describe, expect, it } from "vitest";

import type { OpsCockpitAuthControls } from "@/lib/ops/ops-cockpit-shared";

import {
  authStripStatus,
  buildOpsAuthGateRows,
  buildOpsAuthTips,
  pickAuthNextAction,
  visibleOpsAuthFindings,
} from "./ops-auth-ops-shared";

function controls(
  overrides: Partial<{
    turnstile: Partial<OpsCockpitAuthControls["turnstile"]>;
    registration: Partial<OpsCockpitAuthControls["registration"]>;
    social: Partial<OpsCockpitAuthControls["social"]>;
    passkeys: OpsCockpitAuthControls["passkeys"];
    calmOnboarding: OpsCockpitAuthControls["calmOnboarding"];
  }> = {},
): OpsCockpitAuthControls {
  return {
    turnstile: {
      enforced: true,
      configured: true,
      envHardOff: false,
      ...overrides.turnstile,
    },
    registration: {
      open: false,
      envHardOff: false,
      ...overrides.registration,
    },
    social: {
      envHardOff: false,
      saas: true,
      googleEnabled: false,
      appleEnabled: false,
      googleSecrets: false,
      appleSecrets: false,
      preview: false,
      ...overrides.social,
    },
    passkeys: overrides.passkeys ?? { enabled: true },
    calmOnboarding: overrides.calmOnboarding ?? { enabled: true },
  };
}

describe("buildOpsAuthGateRows", () => {
  it("is invite-only with Challenge on", () => {
    const rows = buildOpsAuthGateRows(controls());
    expect(rows.map((row) => [row.label, row.value, row.status])).toEqual([
      ["Challenge", "On", "enabled"],
      ["Registration", "Invite-only", "idle"],
      ["Google", "Keys unset", "not_configured"],
      ["Apple", "Keys unset", "not_configured"],
      ["Passkeys", "On", "enabled"],
      ["New sign-up", "On", "enabled"],
    ]);
  });

  it("marks open registration without Challenge as the broken pair", () => {
    const rows = buildOpsAuthGateRows(
      controls({
        turnstile: { enforced: false, configured: true },
        registration: { open: true },
        social: { googleEnabled: true, googleSecrets: true },
      }),
    );
    expect(rows.map((row) => [row.id, row.value, row.status])).toEqual([
      ["turnstile", "Off", "error"],
      ["registration", "Open", "enabled"],
      ["google", "On", "enabled"],
      ["apple", "Keys unset", "not_configured"],
      ["passkeys", "On", "enabled"],
      ["calmOnboarding", "On", "enabled"],
    ]);
  });

  it("shows passkeys off as a choice, not as a problem", () => {
    const off = controls({ passkeys: { enabled: false } });
    expect(
      buildOpsAuthGateRows(off).find((row) => row.id === "passkeys"),
    ).toMatchObject({
      value: "Off",
      status: "disabled",
      checked: false,
      disabled: false,
    });
    expect(buildOpsAuthTips(off)).toEqual(buildOpsAuthTips(controls()));
  });

  it("shows the earlier sign-up as a choice, not as a problem", () => {
    const off = controls({ calmOnboarding: { enabled: false } });
    expect(
      buildOpsAuthGateRows(off).find((row) => row.id === "calmOnboarding"),
    ).toMatchObject({ value: "Off", status: "disabled", checked: false });
    expect(buildOpsAuthTips(off)).toEqual(buildOpsAuthTips(controls()));
  });

  it("shows keys unset in red when a provider is on", () => {
    const google = buildOpsAuthGateRows(
      controls({ social: { googleEnabled: true, googleSecrets: false } }),
    ).find((row) => row.id === "google");
    expect(google).toMatchObject({
      value: "Keys unset",
      status: "missing_required",
      checked: true,
      disabled: false,
    });
  });
});

describe("visibleOpsAuthFindings", () => {
  it("is empty when invite-only and Challenge is on", () => {
    expect(visibleOpsAuthFindings("ok", controls()).items).toEqual([]);
  });

  it("returns the open-registration finding once", () => {
    const { status, items } = visibleOpsAuthFindings(
      "warn",
      controls({
        turnstile: { enforced: false, configured: true },
        registration: { open: true },
      }),
    );
    expect(status).toBe("error");
    expect(items.map((item) => item.id)).toEqual(["reg-open-no-turnstile"]);
  });

  it("warns when Challenge is off and registration is invite-only", () => {
    const { items } = visibleOpsAuthFindings(
      "warn",
      controls({ turnstile: { enforced: false, configured: true } }),
    );
    expect(items.map((item) => item.id)).toEqual(["turnstile-off-login"]);
  });

  it("hides env-hard-off info while the page is quiet", () => {
    const found = visibleOpsAuthFindings(
      "ok",
      controls({ registration: { envHardOff: true } }),
    );
    expect(found.status).toBe("ok");
    expect(found.items).toEqual([]);
  });
});

describe("buildOpsAuthTips", () => {
  it("is quiet when invite-only and Turnstile on", () => {
    const tips = buildOpsAuthTips(controls());
    expect(pickAuthNextAction(tips)).toBeNull();
  });

  it("ranks Google on without secrets as next action", () => {
    const tips = buildOpsAuthTips(
      controls({
        social: { googleEnabled: true, googleSecrets: false },
      }),
    );
    expect(pickAuthNextAction(tips)?.id).toBe("google-on-no-secrets");
    expect(authStripStatus("ok", tips)).toBe("error");
  });

  it("treats open registration without Turnstile as action", () => {
    const tips = buildOpsAuthTips(
      controls({
        turnstile: { enforced: false, configured: true },
        registration: { open: true },
      }),
    );
    expect(pickAuthNextAction(tips)?.id).toBe("reg-open-no-turnstile");
  });

  it("warns when Preview would block an enabled provider", () => {
    const tips = buildOpsAuthTips(
      controls({
        social: {
          googleEnabled: true,
          googleSecrets: true,
          preview: true,
        },
      }),
    );
    expect(pickAuthNextAction(tips)?.id).toBe("preview-blocks-social");
  });
});

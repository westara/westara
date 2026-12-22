/**
 * Pure Ops starter-account seed policy (API + Activation card).
 * No secrets. Code default is off — empty Accounts for new tenants.
 */

import {
  DEFAULT_STARTER_SHELL_PRESET,
  DEFAULT_STARTER_SHELLS_MATCH_FOCUS,
  normalizeStarterShellPreset,
  type StarterShellPreset,
} from "@/lib/onboarding/starter-accounts-shared";

export const PLATFORM_ONBOARDING_SETTINGS_ID = "default";

export type PlatformOnboardingSettingsPublic = {
  starterShells: StarterShellPreset;
  matchFocus: boolean;
  updatedAt: string | null;
  updatedBy: string | null;
  source: "db" | "defaults";
};

export const STARTER_SHELL_PRESET_COPY: Record<
  StarterShellPreset,
  { label: string; description: string }
> = {
  off: {
    label: "Off",
    description: "Empty Accounts — captain creates or connects the first box",
  },
  minimal: {
    label: "Minimal",
    description: "One cash + one depot so import has a destination",
  },
  role_pack: {
    label: "Role pack",
    description: "Giro×2, savings, card, Depot×2, BTC wallet + exchange",
  },
};

export function emptyPlatformOnboardingSettings(): PlatformOnboardingSettingsPublic {
  return {
    starterShells: DEFAULT_STARTER_SHELL_PRESET,
    matchFocus: DEFAULT_STARTER_SHELLS_MATCH_FOCUS,
    updatedAt: null,
    updatedBy: null,
    source: "defaults",
  };
}

export function normalizeMatchFocus(raw: unknown): boolean {
  if (raw === false || raw === "false" || raw === 0 || raw === "0") {
    return false;
  }
  if (raw === true || raw === "true" || raw === 1 || raw === "1") {
    return true;
  }
  return DEFAULT_STARTER_SHELLS_MATCH_FOCUS;
}

export function normalizePlatformOnboardingSettings(
  input:
    | {
        starterShells?: unknown;
        matchFocus?: unknown;
      }
    | null
    | undefined,
): Pick<PlatformOnboardingSettingsPublic, "starterShells" | "matchFocus"> {
  return {
    starterShells: normalizeStarterShellPreset(
      input?.starterShells ?? DEFAULT_STARTER_SHELL_PRESET,
    ),
    matchFocus:
      input?.matchFocus == null
        ? DEFAULT_STARTER_SHELLS_MATCH_FOCUS
        : normalizeMatchFocus(input.matchFocus),
  };
}

export function platformOnboardingSettingsEqual(
  a: Pick<PlatformOnboardingSettingsPublic, "starterShells" | "matchFocus">,
  b: Pick<PlatformOnboardingSettingsPublic, "starterShells" | "matchFocus">,
): boolean {
  return a.starterShells === b.starterShells && a.matchFocus === b.matchFocus;
}

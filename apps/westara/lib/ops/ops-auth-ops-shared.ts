/**
 * Auth Ops findings and gate rows — live flags only, no secrets.
 * The page shows each finding once. Gate rows are the switches.
 */

import type { OpsCockpitAuthControls } from "@/lib/ops/ops-cockpit-shared";
import type { OpsStatusKey } from "@/lib/ops/ops-status-tone";
import type { OpsHealthStatus } from "@/lib/ops/platform-health-shared";

export type OpsAuthTip = {
  id: string;
  severity: "info" | "warn" | "action";
  title: string;
  detail: string;
};

export type OpsAuthGateId =
  | "turnstile"
  | "registration"
  | "google"
  | "apple"
  | "passkeys"
  | "calmOnboarding";

export type OpsAuthGateRow = {
  id: OpsAuthGateId;
  label: string;
  value: string;
  status: OpsStatusKey;
  checked: boolean;
  disabled: boolean;
};

export function pickAuthNextAction(
  tips: readonly OpsAuthTip[],
): OpsAuthTip | null {
  return (
    tips.find((t) => t.severity === "action") ??
    tips.find((t) => t.severity === "warn") ??
    null
  );
}

export function buildOpsAuthGateRows(
  controls: OpsCockpitAuthControls,
): OpsAuthGateRow[] {
  return [
    turnstileGate(controls),
    registrationGate(controls),
    socialGate(controls, "google"),
    socialGate(controls, "apple"),
    passkeysGate(controls),
    calmOnboardingGate(controls),
  ];
}

function turnstileGate(controls: OpsCockpitAuthControls): OpsAuthGateRow {
  const base = {
    id: "turnstile" as const,
    label: "Challenge",
  };
  if (controls.turnstile.envHardOff) {
    return {
      ...base,
      value: "Env hard-off",
      status: controls.registration.open ? "error" : "warn",
      checked: false,
      disabled: true,
    };
  }
  if (!controls.turnstile.configured) {
    return {
      ...base,
      value: "Keys unset",
      status: controls.registration.open ? "error" : "not_configured",
      checked: false,
      disabled: true,
    };
  }
  if (controls.turnstile.enforced) {
    return {
      ...base,
      value: "On",
      status: "enabled",
      checked: true,
      disabled: false,
    };
  }
  return {
    ...base,
    value: "Off",
    status: controls.registration.open ? "error" : "warn",
    checked: false,
    disabled: false,
  };
}

function registrationGate(controls: OpsCockpitAuthControls): OpsAuthGateRow {
  const base = {
    id: "registration" as const,
    label: "Registration",
  };
  if (controls.registration.envHardOff) {
    return {
      ...base,
      value: "Env hard-off",
      status: "disabled",
      checked: false,
      disabled: true,
    };
  }
  if (controls.registration.open) {
    return {
      ...base,
      value: "Open",
      status: "enabled",
      checked: true,
      disabled: false,
    };
  }
  return {
    ...base,
    value: "Invite-only",
    status: "idle",
    checked: false,
    disabled: false,
  };
}

function socialGate(
  controls: OpsCockpitAuthControls,
  id: "google" | "apple",
): OpsAuthGateRow {
  const enabled =
    id === "google"
      ? controls.social.googleEnabled
      : controls.social.appleEnabled;
  const secrets =
    id === "google"
      ? controls.social.googleSecrets
      : controls.social.appleSecrets;
  const base = {
    id,
    label: id === "google" ? "Google" : "Apple",
  };
  if (!controls.social.saas) {
    return {
      ...base,
      value: "SaaS only",
      status: "not_applicable",
      checked: false,
      disabled: true,
    };
  }
  if (controls.social.envHardOff) {
    return {
      ...base,
      value: "Env hard-off",
      status: "disabled",
      checked: false,
      disabled: true,
    };
  }
  if (!secrets) {
    return {
      ...base,
      value: "Keys unset",
      status: enabled ? "missing_required" : "not_configured",
      checked: enabled,
      disabled: false,
    };
  }
  if (enabled) {
    return {
      ...base,
      value: "On",
      status: "enabled",
      checked: true,
      disabled: false,
    };
  }
  return {
    ...base,
    value: "Off",
    status: "disabled",
    checked: false,
    disabled: false,
  };
}

function passkeysGate(controls: OpsCockpitAuthControls): OpsAuthGateRow {
  const { enabled } = controls.passkeys;
  return {
    id: "passkeys",
    label: "Passkeys",
    value: enabled ? "On" : "Off",
    status: enabled ? "enabled" : "disabled",
    checked: enabled,
    disabled: false,
  };
}

function calmOnboardingGate(controls: OpsCockpitAuthControls): OpsAuthGateRow {
  const { enabled } = controls.calmOnboarding;
  return {
    id: "calmOnboarding",
    label: "New sign-up",
    value: enabled ? "On" : "Off",
    status: enabled ? "enabled" : "disabled",
    checked: enabled,
    disabled: false,
  };
}

export function buildOpsAuthTips(
  controls: OpsCockpitAuthControls,
): OpsAuthTip[] {
  const tips: OpsAuthTip[] = [];

  if (controls.social.googleEnabled && !controls.social.googleSecrets) {
    tips.push({
      id: "google-on-no-secrets",
      severity: "action",
      title: "Google is on but secrets are unset",
      detail:
        "Continue with Google will fail. Set GOOGLE_CLIENT_ID / SECRET on Production (never Preview), redeploy, or turn Google off on this page.",
    });
  }

  if (controls.social.appleEnabled && !controls.social.appleSecrets) {
    tips.push({
      id: "apple-on-no-secrets",
      severity: "action",
      title: "Apple is on but secrets are unset",
      detail:
        "Continue with Apple will fail. Set APPLE_* on Production, redeploy, or turn Apple off on this page.",
    });
  }

  if (controls.registration.open && !controls.turnstile.enforced) {
    tips.push({
      id: "reg-open-no-turnstile",
      severity: "action",
      title: "Registration is open without a bot check",
      detail: controls.turnstile.envHardOff
        ? "TURNSTILE_ENABLED=false is a deploy hard-off. Close registration until Challenge can run."
        : "Turn Challenge on, or close registration. Open sign-up without Turnstile is a bot farm.",
    });
  }

  if (
    controls.social.preview &&
    (controls.social.googleEnabled || controls.social.appleEnabled)
  ) {
    tips.push({
      id: "preview-blocks-social",
      severity: "warn",
      title: "Vercel Preview is blocking providers",
      detail:
        "Production client IDs never register on *.vercel.app. Smoke social on app.westara.io, not Preview.",
    });
  }

  if (
    !controls.turnstile.enforced &&
    !controls.registration.open &&
    !controls.turnstile.envHardOff &&
    controls.turnstile.configured
  ) {
    tips.push({
      id: "turnstile-off-login",
      severity: "warn",
      title: "Login has no bot check",
      detail:
        "Turn Challenge on. Login and magic link have no bot check. Registration is invite-only.",
    });
  }

  if (controls.turnstile.envHardOff && !controls.registration.open) {
    tips.push({
      id: "turnstile-env-off",
      severity: "warn",
      title: "Turnstile is env hard-off",
      detail:
        "Ops cannot re-enable Challenge. Redeploy with TURNSTILE_ENABLED. Registration is invite-only.",
    });
  }

  if (controls.registration.envHardOff) {
    tips.push({
      id: "registration-env-off",
      severity: "info",
      title: "Registration is env hard-off",
      detail:
        "Invite-only until REGISTRATION_ENABLED is true on this deployment.",
    });
  }

  if (controls.social.envHardOff) {
    tips.push({
      id: "social-env-off",
      severity: "info",
      title: "Social login is env hard-off",
      detail: "SOCIAL_LOGIN_ENABLED=false. Ops switches cannot override.",
    });
  }

  const rank = { action: 0, warn: 1, info: 2 };
  return tips.sort((a, b) => {
    const d = rank[a.severity] - rank[b.severity];
    if (d !== 0) return d;
    return a.id.localeCompare(b.id);
  });
}

export function authStripStatus(
  tileStatus: OpsHealthStatus,
  tips: readonly OpsAuthTip[],
): OpsHealthStatus {
  if (tips.some((t) => t.severity === "action")) return "error";
  if (tips.some((t) => t.severity === "warn")) return "warn";
  return tileStatus;
}

/** Findings to render once. Info stays off the alert when the page is quiet. */
export function visibleOpsAuthFindings(
  tileStatus: OpsHealthStatus,
  controls: OpsCockpitAuthControls,
): { status: OpsHealthStatus; items: OpsAuthTip[] } {
  const tips = buildOpsAuthTips(controls);
  const status = authStripStatus(tileStatus, tips);
  const actionable = tips.filter((tip) => tip.severity !== "info");
  if (actionable.length > 0) return { status, items: actionable };
  if (status === "ok") return { status, items: [] };
  return {
    status,
    items: tips.filter((tip) => tip.severity === "info"),
  };
}

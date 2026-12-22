/**
 * Single Ops status → tone map.
 * Green (`ok`) is only for a check that actually succeeded.
 * Callers pass a key. They do not pass a colour.
 */

export const OPS_STATUS_TONES = ["ok", "warn", "error", "off"] as const;

export type OpsStatusTone = (typeof OPS_STATUS_TONES)[number];

/**
 * green = confirmed OK / running / installed
 * orange = not OK, not vital
 * red = broken and vital
 * grey = off by design, or not checked yet
 */
export const opsStatusTone = {
  ok: "ok",
  connected: "ok",
  live: "ok",
  set: "ok",
  enabled: "ok",
  running: "ok",
  installed: "ok",
  done: "ok",
  passed: "ok",
  resolved: "ok",
  confirmed: "ok",
  success: "ok",
  active: "ok",
  healthy: "ok",
  paid: "ok",

  warn: "warn",
  degraded: "warn",
  stale: "warn",
  partial: "warn",
  pending: "warn",
  open: "warn",
  expiring: "warn",
  rate_limited: "warn",
  test_mode: "warn",
  optional_missing: "warn",
  draft: "warn",
  scheduled: "warn",
  new: "warn",
  priority: "warn",

  error: "error",
  failed: "error",
  failing: "error",
  down: "error",
  missing_required: "error",
  revoked: "error",
  invalid: "error",
  mismatch: "error",

  off: "off",
  disabled: "off",
  skipped: "off",
  not_configured: "off",
  not_applicable: "off",
  unknown: "off",
  not_probed: "off",
  idle: "off",
  ended: "off",
  archived: "off",
  triaged: "off",
  wont_fix: "off",
  dismissed: "off",
  not_registered: "off",
  complimentary: "off",
} as const satisfies Record<string, OpsStatusTone>;

export type OpsStatusKey = keyof typeof opsStatusTone;

const OPS_STATUS_KEY_SET: ReadonlySet<string> = new Set(
  Object.keys(opsStatusTone),
);

export function isOpsStatusKey(value: string): value is OpsStatusKey {
  return OPS_STATUS_KEY_SET.has(value);
}

/** Unknown keys are grey. Never a green default. */
export function resolveOpsStatusTone(status: string): OpsStatusTone {
  if (isOpsStatusKey(status)) return opsStatusTone[status];
  return "off";
}

/** Captain pill tokens. `off` is the muted grey pill, not emerald. */
export function opsToneToCaptainTone(
  tone: OpsStatusTone,
): "ok" | "warn" | "error" | "idle" {
  if (tone === "off") return "idle";
  return tone;
}

type UnconfirmedOkRule = {
  test: RegExp;
  status: OpsStatusKey;
  label: string;
};

/**
 * Health rollups only have ok/warn/error. Some `ok` values mean
 * "off" or "not loaded". Those must not use the green key.
 */
const UNCONFIRMED_OK_RULES: readonly UnconfirmedOkRule[] = [
  { test: /^not reported\b/i, status: "unknown", label: "Not reported" },
  { test: /health unknown/i, status: "unknown", label: "Unknown" },
  {
    test: /import health not loaded/i,
    status: "unknown",
    label: "Not loaded",
  },
  {
    test: /probes not loaded|runtime not probed|not probed/i,
    status: "not_probed",
    label: "Not probed",
  },
  { test: /^sync off\b/i, status: "disabled", label: "Off" },
  { test: /^connect off\b/i, status: "disabled", label: "Off" },
  {
    test: /subscriptions standby/i,
    status: "disabled",
    label: "Standby",
  },
  { test: /new connects off/i, status: "partial", label: "Partial" },
  { test: /not published/i, status: "optional_missing", label: "Partial" },
  {
    test: /sentry_org|token optional/i,
    status: "optional_missing",
    label: "Partial",
  },
];

export function opsHealthPill(
  status: "ok" | "warn" | "error",
  detail?: string | null,
  labels?: { ok?: string; warn?: string; error?: string },
): { status: OpsStatusKey; label: string } {
  const text = detail?.trim() ?? "";
  if (status !== "error" && /^not configured\b/i.test(text)) {
    return { status: "not_configured", label: "Not configured" };
  }
  if (status === "error") {
    return { status: "error", label: labels?.error ?? "Error" };
  }
  if (status === "warn") {
    return { status: "warn", label: labels?.warn ?? "Warn" };
  }
  for (const rule of UNCONFIRMED_OK_RULES) {
    if (rule.test.test(text)) {
      return { status: rule.status, label: rule.label };
    }
  }
  return { status: "ok", label: labels?.ok ?? "OK" };
}

/** xAI team assertion → pill key. Match is the only green. */
export function opsXaiTeamPillKey(
  status: "ok" | "mismatch" | "not_set" | "expected_unset",
): OpsStatusKey {
  if (status === "ok") return "ok";
  if (status === "mismatch") return "mismatch";
  if (status === "not_set") return "missing_required";
  return "unknown";
}

/** Live-connect posture. Off is grey. Live is the only green. */
export function opsLiveConnectPillKey(
  state:
    | "not_registered"
    | "secrets_missing"
    | "off"
    | "connects_off_sync_on"
    | "connects_on_sync_off"
    | "live",
): OpsStatusKey {
  if (state === "live") return "live";
  if (state === "secrets_missing") return "missing_required";
  if (state === "not_registered" || state === "off") return state;
  return "partial";
}

export function opsProbePillKey(
  status: "ok" | "failed" | "skipped" | "rate_limited",
): OpsStatusKey {
  if (status === "ok") return "ok";
  if (status === "failed") return "failed";
  if (status === "skipped") return "skipped";
  return "rate_limited";
}

export function opsInvoicePillKey(status: string): OpsStatusKey {
  if (status === "PAID") return "paid";
  if (status === "FAILED") return "failed";
  if (status === "INVALID") return "invalid";
  if (status === "PENDING") return "pending";
  if (status === "WILL_NEVER_BE_CHARGED") return "not_applicable";
  return "unknown";
}

export function opsFeedbackPillKey(
  status: "new" | "triaged" | "resolved" | "wont_fix",
): OpsStatusKey {
  return status;
}

export function opsGtmPillKey(status: string): OpsStatusKey {
  if (isOpsStatusKey(status)) return status;
  return "unknown";
}

/** Cron history row. Unknown is grey, never orange or green. */
export function opsJobHistoryPill(outcome: "success" | "failure" | "unknown"): {
  status: OpsStatusKey;
  label: string;
} {
  if (outcome === "success") return { status: "success", label: "OK" };
  if (outcome === "failure") return { status: "failed", label: "Failed" };
  return { status: "unknown", label: "Unknown" };
}

/**
 * Jobs grid row. A missing record, a skip, or an unknown outcome
 * is not a confirmed OK.
 */
export function opsJobRowPill(job: {
  status: "ok" | "warn" | "error";
  recorded: boolean;
  lastRunOutcome: "success" | "failure" | "unknown";
  lastSkipped?: boolean;
}): { status: OpsStatusKey; label: string } {
  if (job.lastRunOutcome === "failure") {
    return { status: "failed", label: "Failed" };
  }
  if (job.status === "error") return { status: "error", label: "Error" };
  if (!job.recorded) return { status: "unknown", label: "Not recorded" };
  if (job.lastSkipped) return { status: "skipped", label: "Skip" };
  if (job.lastRunOutcome === "unknown") {
    return { status: "unknown", label: "Unknown" };
  }
  if (job.status === "warn") return { status: "warn", label: "Warn" };
  return { status: "ok", label: "OK" };
}

/** Issue level. Only error/fatal are red. Other levels are not green. */
export function opsSentryLevelPillKey(level: string): OpsStatusKey {
  const value = level.trim().toLowerCase();
  if (value === "fatal" || value === "error") return "error";
  if (value === "warning" || value === "warn") return "warn";
  return "unknown";
}

/** ZDR header probe. A failed read is "Not checked", which is grey. */
export function opsZdrPillKey(label: string): OpsStatusKey {
  if (label === "ZDR on") return "ok";
  if (label === "ZDR off") return "error";
  if (label === "No header") return "warn";
  return "unknown";
}

/** Prepaid top-up word. Anything not a known success stays off green. */
export function opsTopupPillKey(status: string): OpsStatusKey {
  const value = status.trim().toUpperCase();
  if (value === "SUCCEEDED" || value === "SUCCESS") return "success";
  if (
    value.includes("FAIL") ||
    value === "INVALID" ||
    value === "INVALID_STATUS" ||
    value === "CANCELED" ||
    value === "CANCELLED"
  ) {
    return "failed";
  }
  if (
    value.includes("PEND") ||
    value.includes("PROCESS") ||
    value.includes("REQUIR")
  ) {
    return "pending";
  }
  return "unknown";
}

/** Staff MFA. Enabled is the only green. Not set up is orange, not red. */
export function opsStaffMfaPillKey(
  status: "enabled" | "pending" | "disabled",
): OpsStatusKey {
  if (status === "enabled") return "enabled";
  if (status === "pending") return "pending";
  return "warn";
}

/** Infra probe. Skipped / not set is grey. OK is a completed probe. */
export function opsInfraProbePillKey(
  status: "ok" | "warn" | "error" | "skipped",
): OpsStatusKey {
  if (status === "ok") return "ok";
  if (status === "warn") return "warn";
  if (status === "error") return "error";
  return "not_configured";
}

/**
 * Cockpit chip. Opt-in providers without secrets are not configured,
 * not a missing required key.
 */
export function opsLiveConnectChipKey(input: {
  state: Parameters<typeof opsLiveConnectPillKey>[0];
  defaultOnWhenReady: boolean;
}): OpsStatusKey {
  if (input.state === "secrets_missing" && !input.defaultOnWhenReady) {
    return "not_configured";
  }
  return opsLiveConnectPillKey(input.state);
}

const UNCONFIRMED_ROLLUP_KEYS: ReadonlySet<OpsStatusKey> = new Set([
  "unknown",
  "not_probed",
]);

/**
 * Overall OK is green only when every part's display pill is a
 * confirmed check. Not-reported / not-loaded parts stay grey.
 * Intentional off (sync off, standby) does not flip the rollup.
 */
export function opsCockpitRollupPill(
  overall: "ok" | "warn" | "error",
  parts: readonly { status: "ok" | "warn" | "error"; detail?: string | null }[],
  labels?: { ok?: string; warn?: string; error?: string },
): { status: OpsStatusKey; label: string } {
  if (overall === "error") {
    return { status: "error", label: labels?.error ?? "Error" };
  }
  if (overall === "warn") {
    return { status: "warn", label: labels?.warn ?? "Warn" };
  }
  for (const part of parts) {
    const pill = opsHealthPill(part.status, part.detail);
    if (UNCONFIRMED_ROLLUP_KEYS.has(pill.status)) {
      return { status: "unknown", label: "Unchecked" };
    }
  }
  return { status: "ok", label: labels?.ok ?? "OK" };
}

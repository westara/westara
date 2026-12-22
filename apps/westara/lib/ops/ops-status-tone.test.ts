import { describe, expect, it } from "vitest";

import { captainStatusPillToneClass } from "@/lib/captain/core/status-pill-shared";

import {
  opsCockpitRollupPill,
  opsFeedbackPillKey,
  opsGtmPillKey,
  opsHealthPill,
  opsInfraProbePillKey,
  opsInvoicePillKey,
  opsJobHistoryPill,
  opsJobRowPill,
  opsLiveConnectChipKey,
  opsLiveConnectPillKey,
  opsProbePillKey,
  opsSentryLevelPillKey,
  opsStaffMfaPillKey,
  opsStatusTone,
  opsToneToCaptainTone,
  opsTopupPillKey,
  opsXaiTeamPillKey,
  opsZdrPillKey,
  resolveOpsStatusTone,
} from "./ops-status-tone";

describe("opsStatusTone", () => {
  it("uses four tones only", () => {
    const tones = new Set(Object.values(opsStatusTone));
    expect([...tones].sort()).toEqual(["error", "off", "ok", "warn"]);
  });

  it("keeps green for confirmed OK keys only", () => {
    for (const key of [
      "ok",
      "connected",
      "live",
      "set",
      "enabled",
      "running",
      "installed",
      "done",
      "passed",
      "resolved",
      "confirmed",
      "success",
      "paid",
    ] as const) {
      expect(opsStatusTone[key]).toBe("ok");
    }
  });

  it("never maps unknown, off, or unchecked keys to green", () => {
    for (const key of [
      "unknown",
      "not_probed",
      "disabled",
      "skipped",
      "off",
      "not_configured",
      "not_applicable",
      "not_registered",
      "ended",
      "archived",
      "triaged",
      "wont_fix",
    ] as const) {
      expect(opsStatusTone[key]).toBe("off");
    }
  });

  it("maps vital failures to red and soft problems to orange", () => {
    expect(opsStatusTone.missing_required).toBe("error");
    expect(opsStatusTone.failed).toBe("error");
    expect(opsStatusTone.down).toBe("error");
    expect(opsStatusTone.mismatch).toBe("error");
    expect(opsStatusTone.optional_missing).toBe("warn");
    expect(opsStatusTone.stale).toBe("warn");
    expect(opsStatusTone.degraded).toBe("warn");
    expect(opsStatusTone.rate_limited).toBe("warn");
    expect(opsStatusTone.partial).toBe("warn");
  });

  it("resolves an unknown key to grey, not green", () => {
    expect(resolveOpsStatusTone("ok")).toBe("ok");
    expect(resolveOpsStatusTone("not-a-status")).toBe("off");
    expect(resolveOpsStatusTone("")).toBe("off");
  });

  it("paints ok emerald and off as the muted pill", () => {
    expect(
      captainStatusPillToneClass(opsToneToCaptainTone(opsStatusTone.ok)),
    ).toContain("emerald");
    expect(
      captainStatusPillToneClass(opsToneToCaptainTone(opsStatusTone.warn)),
    ).toContain("amber");
    expect(
      captainStatusPillToneClass(opsToneToCaptainTone(opsStatusTone.error)),
    ).toContain("red");
    expect(
      captainStatusPillToneClass(opsToneToCaptainTone(opsStatusTone.unknown)),
    ).toContain("muted");
    expect(
      captainStatusPillToneClass(opsToneToCaptainTone(opsStatusTone.off)),
    ).not.toContain("emerald");
  });
});

describe("opsHealthPill", () => {
  it("keeps a confirmed ok on the green key", () => {
    expect(opsHealthPill("ok", "Connected · migrations ok")).toEqual({
      status: "ok",
      label: "OK",
    });
  });

  it("does not use green for off, unloaded, or unchecked details", () => {
    expect(opsHealthPill("ok", "Sync off · flag false").status).toBe(
      "disabled",
    );
    expect(opsHealthPill("ok", "Connect off").status).toBe("disabled");
    expect(opsHealthPill("ok", "Not reported").status).toBe("unknown");
    expect(opsHealthPill("ok", "Database health unknown").status).toBe(
      "unknown",
    );
    expect(opsHealthPill("ok", "Import health not loaded").status).toBe(
      "unknown",
    );
    expect(opsHealthPill("ok", "Probes not loaded").status).toBe("not_probed");
    expect(opsHealthPill("ok", "Runtime not probed this load").status).toBe(
      "not_probed",
    );
    expect(opsHealthPill("ok", "Card set · subscriptions standby").status).toBe(
      "disabled",
    );
    expect(opsHealthPill("ok", "Sync on · new connects off").status).toBe(
      "partial",
    );
    expect(
      opsHealthPill("ok", "Public pages OK · Phone not published").status,
    ).toBe("optional_missing");
    expect(
      opsHealthPill("ok", "DSN set · add SENTRY_ORG for deep links").status,
    ).toBe("optional_missing");
    expect(opsHealthPill("warn", "Not configured — no aggregator")).toEqual({
      status: "not_configured",
      label: "Not configured",
    });
  });

  it("does not repaint a real error as grey", () => {
    expect(opsHealthPill("error", "Not probed").status).toBe("error");
  });
});

describe("ops status key pickers", () => {
  it("maps live connect, probes, invoices, feedback, gtm, and xAI team", () => {
    expect(opsLiveConnectPillKey("live")).toBe("live");
    expect(opsLiveConnectPillKey("off")).toBe("off");
    expect(opsLiveConnectPillKey("not_registered")).toBe("not_registered");
    expect(opsLiveConnectPillKey("secrets_missing")).toBe("missing_required");
    expect(opsLiveConnectPillKey("connects_off_sync_on")).toBe("partial");
    expect(opsStatusTone[opsLiveConnectPillKey("off")]).toBe("off");

    expect(opsProbePillKey("ok")).toBe("ok");
    expect(opsProbePillKey("skipped")).toBe("skipped");
    expect(opsProbePillKey("failed")).toBe("failed");
    expect(opsProbePillKey("rate_limited")).toBe("rate_limited");

    expect(opsInvoicePillKey("PAID")).toBe("paid");
    expect(opsInvoicePillKey("WILL_NEVER_BE_CHARGED")).toBe("not_applicable");
    expect(opsInvoicePillKey("NOPE")).toBe("unknown");

    expect(opsFeedbackPillKey("resolved")).toBe("resolved");
    expect(opsFeedbackPillKey("wont_fix")).toBe("wont_fix");
    expect(opsStatusTone[opsFeedbackPillKey("new")]).toBe("warn");

    expect(opsGtmPillKey("live")).toBe("live");
    expect(opsGtmPillKey("ended")).toBe("ended");
    expect(opsGtmPillKey("nope")).toBe("unknown");
    expect(opsStatusTone[opsGtmPillKey("nope")]).toBe("off");

    expect(opsXaiTeamPillKey("ok")).toBe("ok");
    expect(opsXaiTeamPillKey("mismatch")).toBe("mismatch");
    expect(opsXaiTeamPillKey("not_set")).toBe("missing_required");
    expect(opsXaiTeamPillKey("expected_unset")).toBe("unknown");
    expect(opsStatusTone[opsXaiTeamPillKey("expected_unset")]).toBe("off");
  });

  it("keeps job unknowns, sentry info, and unread ZDR off green", () => {
    expect(opsJobHistoryPill("unknown")).toEqual({
      status: "unknown",
      label: "Unknown",
    });
    expect(opsStatusTone[opsJobHistoryPill("success").status]).toBe("ok");
    expect(opsStatusTone[opsJobHistoryPill("failure").status]).toBe("error");

    expect(
      opsJobRowPill({
        status: "ok",
        recorded: false,
        lastRunOutcome: "unknown",
      }).status,
    ).toBe("unknown");
    expect(
      opsJobRowPill({
        status: "ok",
        recorded: true,
        lastRunOutcome: "success",
        lastSkipped: true,
      }).status,
    ).toBe("skipped");
    expect(
      opsStatusTone[
        opsJobRowPill({
          status: "ok",
          recorded: true,
          lastRunOutcome: "success",
        }).status
      ],
    ).toBe("ok");

    expect(opsSentryLevelPillKey("info")).toBe("unknown");
    expect(opsSentryLevelPillKey("debug")).toBe("unknown");
    expect(opsSentryLevelPillKey("warning")).toBe("warn");
    expect(opsSentryLevelPillKey("fatal")).toBe("error");
    expect(opsStatusTone[opsSentryLevelPillKey("info")]).toBe("off");

    expect(opsZdrPillKey("ZDR on")).toBe("ok");
    expect(opsZdrPillKey("ZDR off")).toBe("error");
    expect(opsZdrPillKey("Not checked")).toBe("unknown");
    expect(opsStatusTone[opsZdrPillKey("Not checked")]).toBe("off");

    expect(opsTopupPillKey("PROCESSING")).toBe("pending");
    expect(opsTopupPillKey("WHATEVER")).toBe("unknown");
    expect(opsStatusTone[opsTopupPillKey("WHATEVER")]).toBe("off");

    expect(opsStaffMfaPillKey("enabled")).toBe("enabled");
    expect(opsStaffMfaPillKey("disabled")).toBe("warn");
    expect(opsInfraProbePillKey("skipped")).toBe("not_configured");
    expect(opsInfraProbePillKey("ok")).toBe("ok");

    expect(
      opsLiveConnectChipKey({
        state: "secrets_missing",
        defaultOnWhenReady: false,
      }),
    ).toBe("not_configured");
    expect(
      opsStatusTone[
        opsLiveConnectChipKey({
          state: "off",
          defaultOnWhenReady: true,
        })
      ],
    ).toBe("off");
  });

  it("does not paint an unchecked cockpit rollup green", () => {
    expect(
      opsCockpitRollupPill("ok", [
        { status: "ok", detail: "Connected · migrations ok" },
        { status: "ok", detail: "Not reported" },
      ]),
    ).toEqual({ status: "unknown", label: "Unchecked" });
    expect(
      opsCockpitRollupPill("ok", [
        { status: "ok", detail: "Sync off · flag false" },
      ]).status,
    ).toBe("ok");
    expect(opsCockpitRollupPill("error", []).status).toBe("error");
  });
});

import { describe, expect, it } from "vitest";

import {
  cronActionForPath,
  cronRunOutcome,
  formatCronRunDetail,
  jobStatusFromAgeMinutes,
  sanitizeCronError,
} from "@/lib/cron/cron-run-audit-shared";

describe("cronActionForPath", () => {
  it("maps known cron paths to cron.* actions", () => {
    expect(cronActionForPath("/api/prices/refresh")).toBe("cron.price_refresh");
    expect(cronActionForPath("/api/fleet/reconcile")).toBe(
      "cron.fleet_reconcile",
    );
    expect(cronActionForPath("/api/bank-ais/cron-sync")).toBe(
      "cron.bank_ais_sync",
    );
    expect(cronActionForPath("/api/bank-ais/cron-disconnect")).toBe(
      "cron.bank_ais_disconnect",
    );
    expect(cronActionForPath("/api/watchlist/pulse-cron")).toBe(
      "cron.watchlist_pulse",
    );
    expect(cronActionForPath("/api/btc-watch/sync-cron")).toBe(
      "cron.btc_watch_sync",
    );
    expect(cronActionForPath("/api/etoro-connect/sync-cron")).toBe(
      "cron.etoro_connect_sync",
    );
    expect(cronActionForPath("/api/wealthapi-connect/sync-cron")).toBe(
      "cron.wealthapi_connect_sync",
    );
    expect(cronActionForPath("/api/ibkr-connect/sync-cron")).toBe(
      "cron.ibkr_connect_sync",
    );
    expect(cronActionForPath("/api/billing/btcpay/lifecycle-cron")).toBe(
      "cron.btcpay_lifecycle",
    );
    expect(cronActionForPath("/api/billing/signup-trial/expire-cron")).toBe(
      "cron.signup_trial_expire",
    );
    expect(cronActionForPath("/api/referral/settle-cron")).toBe(
      "cron.referral_reward_settle",
    );
    expect(cronActionForPath("/api/auth/sessions-cleanup-cron")).toBe(
      "cron.sessions_cleanup",
    );
    expect(cronActionForPath("/api/feedback/purge-cron")).toBe(
      "cron.feedback_purge",
    );
    expect(cronActionForPath("/api/ops/support/waiting-close-cron")).toBe(
      "cron.support_waiting_close",
    );
    expect(cronActionForPath("/api/ops/support/purge-cron")).toBe(
      "cron.support_purge",
    );
    expect(cronActionForPath("/api/comms/notes-consent-purge-cron")).toBe(
      "cron.notes_consent_purge",
    );
    expect(cronActionForPath("/api/auth/signup-attribution-purge-cron")).toBe(
      "cron.signup_attribution_purge",
    );
    expect(cronActionForPath("/api/billing/btcpay/renewal-cron")).toBeNull();
    expect(cronActionForPath("/api/unknown")).toBeNull();
  });
});

describe("formatCronRunDetail", () => {
  it("formats success metadata", () => {
    expect(
      formatCronRunDetail({
        ok: true,
        durationMs: 1200,
        fleets: 3,
        holdingsUpdated: 42,
      }),
    ).toBe("1200ms · 3 fleet(s) · 42 holdings updated");
  });

  it("formats a generic disabled skip (BTC watch or eToro)", () => {
    expect(
      formatCronRunDetail({
        ok: true,
        skipped: true,
        reason: "disabled",
      }),
    ).toBe("Skipped — sync disabled");
  });

  it("formats a generic not-configured skip", () => {
    expect(
      formatCronRunDetail({
        ok: true,
        skipped: true,
        reason: "not_configured",
      }),
    ).toBe("Skipped — not configured");
  });

  it("formats a clock off-hours skip", () => {
    expect(
      formatCronRunDetail({
        ok: true,
        skipped: true,
        reason: "off_hours_clock",
      }),
    ).toBe("Skipped — off-hours");
  });

  it("formats price refresh off-hours skip", () => {
    expect(
      formatCronRunDetail({
        ok: true,
        skipped: true,
        reason: "off_hours_fresh",
        newestMarkAgeMs: 10 * 60_000,
        maxAgeMs: 25 * 60_000,
      }),
    ).toBe("Skipped — off-hours cache fresh (10m < 25m)");
  });

  it("formats AIS sync counts", () => {
    expect(
      formatCronRunDetail({
        ok: true,
        durationMs: 800,
        due: 3,
        synced: 2,
        failed: 1,
      }),
    ).toBe("800ms · 2 synced · 1 failed · 3 due");
  });

  it("formats retention purge counts", () => {
    expect(
      formatCronRunDetail({
        ok: true,
        durationMs: 40,
        deleted: 3,
        auditDeleted: 2,
      }),
    ).toBe("40ms · 3 deleted · 2 audit rows");
  });

  it("formats failure metadata", () => {
    expect(formatCronRunDetail({ ok: false, error: "timeout" })).toBe(
      "Failed — timeout",
    );
  });

  it("formats fleet reconcile per-user failures", () => {
    expect(
      formatCronRunDetail({
        ok: true,
        usersScanned: 4,
        mismatchesFound: 1,
        healed: 1,
        usersFailed: 1,
      }),
    ).toBe("4 users · 1 mismatches · 1 healed · 1 users failed");
  });
});

describe("sanitizeCronError", () => {
  it("strips stack-like messages", () => {
    expect(sanitizeCronError(new Error("at Module.run"))).toBe(
      "Cron job failed",
    );
  });

  it("prefixes a SQLSTATE from the cause and drops the connection string", () => {
    const wrapped = new Error("Failed query: select 1");
    wrapped.cause = Object.assign(
      new Error(
        "password authentication failed postgresql://neondb_owner:secret@ep-example.neon.tech/neondb",
      ),
      { code: "28P01" },
    );
    const text = sanitizeCronError(wrapped);
    expect(text.startsWith("28P01: Failed query: select 1")).toBe(true);
    expect(text).not.toMatch(/secret|neon\.tech/);
  });
});

describe("cronRunOutcome", () => {
  it("detects failure metadata", () => {
    expect(cronRunOutcome({ ok: false, error: "timeout" })).toBe("failure");
    expect(cronRunOutcome({ ok: true })).toBe("success");
  });
});

describe("jobStatusFromAgeMinutes", () => {
  it("returns warn when no run is recorded", () => {
    expect(jobStatusFromAgeMinutes(null, 60)).toBe("warn");
  });

  it("returns ok for recent runs", () => {
    expect(jobStatusFromAgeMinutes(10, 60)).toBe("ok");
  });
});

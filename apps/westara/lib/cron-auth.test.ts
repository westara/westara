import { describe, expect, it } from "vitest";
import { CRON_PATHS, isCronAuthorized } from "./cron-auth";

describe("isCronAuthorized", () => {
  it("returns false without CRON_SECRET", () => {
    const prev = process.env.CRON_SECRET;
    delete process.env.CRON_SECRET;
    try {
      const request = new Request("http://localhost/api/prices/refresh", {
        headers: { authorization: "Bearer test" },
      });
      expect(isCronAuthorized(request)).toBe(false);
    } finally {
      if (prev !== undefined) process.env.CRON_SECRET = prev;
    }
  });

  it("returns true when bearer matches CRON_SECRET", () => {
    const prev = process.env.CRON_SECRET;
    process.env.CRON_SECRET = "cron-test-secret";
    try {
      const request = new Request("http://localhost/api/prices/refresh", {
        headers: { authorization: "Bearer cron-test-secret" },
      });
      expect(isCronAuthorized(request)).toBe(true);
    } finally {
      if (prev !== undefined) process.env.CRON_SECRET = prev;
      else delete process.env.CRON_SECRET;
    }
  });

  it("returns false for wrong bearer", () => {
    const prev = process.env.CRON_SECRET;
    process.env.CRON_SECRET = "cron-test-secret";
    try {
      const request = new Request("http://localhost/api/prices/refresh", {
        headers: { authorization: "Bearer wrong" },
      });
      expect(isCronAuthorized(request)).toBe(false);
    } finally {
      if (prev !== undefined) process.env.CRON_SECRET = prev;
      else delete process.env.CRON_SECRET;
    }
  });
});

describe("CRON_PATHS", () => {
  it("includes all scheduled cron endpoints", () => {
    expect(CRON_PATHS.has("/api/prices/refresh")).toBe(true);
    expect(CRON_PATHS.has("/api/alerts/check")).toBe(true);
    expect(CRON_PATHS.has("/api/momentum/compute")).toBe(true);
    expect(CRON_PATHS.has("/api/momentum/backfill")).toBe(true);
    expect(CRON_PATHS.has("/api/fleet/reconcile")).toBe(true);
    expect(CRON_PATHS.has("/api/bank-ais/cron-sync")).toBe(true);
    expect(CRON_PATHS.has("/api/bank-ais/cron-disconnect")).toBe(true);
    expect(CRON_PATHS.has("/api/watchlist/pulse-cron")).toBe(true);
    expect(CRON_PATHS.has("/api/btc-watch/sync-cron")).toBe(true);
    expect(CRON_PATHS.has("/api/etoro-connect/sync-cron")).toBe(true);
    expect(CRON_PATHS.has("/api/wealthapi-connect/sync-cron")).toBe(true);
    expect(CRON_PATHS.has("/api/ibkr-connect/sync-cron")).toBe(true);
    expect(CRON_PATHS.has("/api/billing/btcpay/lifecycle-cron")).toBe(true);
    expect(CRON_PATHS.has("/api/billing/signup-trial/expire-cron")).toBe(true);
    expect(CRON_PATHS.has("/api/referral/settle-cron")).toBe(true);
    expect(CRON_PATHS.has("/api/auth/sessions-cleanup-cron")).toBe(true);
    expect(CRON_PATHS.has("/api/feedback/purge-cron")).toBe(true);
    expect(CRON_PATHS.has("/api/ops/support/waiting-close-cron")).toBe(true);
    expect(CRON_PATHS.has("/api/ops/support/purge-cron")).toBe(true);
    expect(CRON_PATHS.has("/api/comms/notes-consent-purge-cron")).toBe(true);
    expect(CRON_PATHS.has("/api/auth/signup-attribution-purge-cron")).toBe(
      true,
    );
  });
});

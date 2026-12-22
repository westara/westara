import { describe, expect, it } from "vitest";

import {
  formatOpsEuNumber,
  formatOpsEuropeanWhen,
  formatOpsStaffAgo,
  opsBtcBucketHint,
  opsBtcBucketLabel,
  opsBtcFindingCopy,
  opsBtcIndexerCopy,
  opsBtcWatchPageStatus,
  opsStaffLocale,
} from "@/lib/ops/ops-btc-indexer-shared";
import type { OpsBtcWatchPlatformSummary } from "@/lib/ops/platform-health-shared";
import { buildOpsBtcWatchTips } from "@/lib/ops/platform-health-shared";

const healthy: OpsBtcWatchPlatformSummary = {
  syncEnabled: true,
  customEsploraUrlConfigured: false,
  platformIndexerSource: "default",
  platformIndexerHost: "mempool.space",
  xbtIndexerSource: "default",
  xbtIndexerHost: "mempool.guide",
  encryptionConfigured: true,
  customIndexerAllowed: false,
  connectionCount: 2,
  activeCount: 2,
  errorCount: 0,
  disconnectedCount: 0,
  partialCount: 0,
  staleActiveCount: 0,
  userCount: 1,
  customIndexerConnectionCount: 0,
  esploraTipHeight: 900_000,
  esploraProbeOk: true,
  xbtEsploraTipHeight: 120_000,
  xbtEsploraProbeOk: true,
  topErrorBuckets: [],
  leaseInFlightCount: 0,
  neverSuccessCount: 0,
  lastSuccessAt: "2026-10-24T08:00:00.000Z",
  status: "ok",
  detail: "2 active",
};

describe("ops staff locale", () => {
  it("keeps ops on German or English", () => {
    expect(opsStaffLocale("de")).toBe("de");
    expect(opsStaffLocale("de-DE")).toBe("de");
    expect(opsStaffLocale("en")).toBe("en");
    expect(opsStaffLocale("es")).toBe("en");
    expect(opsStaffLocale(null)).toBe("en");
  });
});

describe("opsBtcWatchPageStatus", () => {
  it("stays quiet when the indexer is healthy, including a partial queue", () => {
    expect(opsBtcWatchPageStatus(healthy)).toBe("ok");
    expect(opsBtcWatchPageStatus({ ...healthy, partialCount: 2 })).toBe("ok");
  });

  it("is an error only when encryption is missing", () => {
    expect(
      opsBtcWatchPageStatus({
        ...healthy,
        encryptionConfigured: false,
        status: "error",
        detail: "Encrypt missing",
      }),
    ).toBe("error");
  });

  it("warns when the BLAKE2b indexer is down", () => {
    expect(
      opsBtcWatchPageStatus({
        ...healthy,
        xbtEsploraProbeOk: false,
        xbtEsploraTipHeight: null,
        status: "warn",
        detail: "Bitcoin XBT indexer down",
      }),
    ).toBe("warn");
    expect(opsBtcIndexerCopy("en").xbtEsploraLabel).toMatch(/Bitcoin XBT/);
    expect(opsBtcIndexerCopy("en").probeXbt).toBe("Bitcoin XBT");
    expect(opsBtcIndexerCopy("de").probeXbt).toBe("Bitcoin XBT");
    expect(opsBtcIndexerCopy("de").xbtHint).toMatch(/BLAKE2b/);
  });

  it("warns when the indexer is down or an override was ignored", () => {
    expect(
      opsBtcWatchPageStatus({
        ...healthy,
        esploraProbeOk: false,
        esploraTipHeight: null,
        status: "warn",
        detail: "Indexer down",
      }),
    ).toBe("warn");
    expect(
      opsBtcWatchPageStatus({
        ...healthy,
        platformIndexerIgnoredPriority: "ops",
        platformIndexerIgnoredMessage: "SSRF",
      }),
    ).toBe("warn");
  });

  it("stays ok when sync is off and does not invent an indexer outage", () => {
    expect(
      opsBtcWatchPageStatus({
        ...healthy,
        syncEnabled: false,
        esploraProbeOk: false,
        esploraTipHeight: null,
        status: "ok",
        detail: "Sync off",
      }),
    ).toBe("ok");
  });
});

describe("ops BTC indexer copy", () => {
  it("formats counts and dates the European way for both languages", () => {
    expect(formatOpsEuNumber(900_000)).toBe("900.000");
    expect(formatOpsEuropeanWhen("2026-10-24T12:00:00.000Z")).toMatch(
      /\d{2}\.\d{2}\.\d{4}/,
    );
  });

  it("says how long ago in the staff language", () => {
    const now = Date.parse("2026-10-24T08:10:00.000Z");
    expect(formatOpsStaffAgo("2026-10-24T08:00:00.000Z", "en", now)).toBe(
      "10m ago",
    );
    expect(formatOpsStaffAgo("2026-10-24T08:00:00.000Z", "de", now)).toBe(
      "vor 10 Min.",
    );
  });

  it("gives a German remedy for a missing key and an English bucket hint", () => {
    const summary = {
      ...healthy,
      encryptionConfigured: false,
      status: "error" as const,
      detail: "Encrypt missing",
    };
    const tip = buildOpsBtcWatchTips(summary).find(
      (row) => row.id === "encrypt-missing",
    );
    if (!tip) throw new Error("expected encrypt-missing");
    expect(opsBtcFindingCopy(tip, summary, "de").title).toMatch(/Schlüssel/);
    expect(opsBtcFindingCopy(tip, summary, "en").detail).toMatch(
      /INTEGRATION_SECRETS_KEY/,
    );
    expect(opsBtcBucketHint("sync_budget", "de")).toMatch(/Budget/);
    expect(opsBtcBucketLabel("sync_budget", "de")).toBe("Sync-Budget");
    expect(opsBtcIndexerCopy("de").controlsTitle).toBe("Steuerung");
    expect(opsBtcIndexerCopy("en").noAction).toBe("No action");
    expect(opsBtcIndexerCopy("en").failover).toHaveLength(
      opsBtcIndexerCopy("de").failover.length,
    );
  });
});

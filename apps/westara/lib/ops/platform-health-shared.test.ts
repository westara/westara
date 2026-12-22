import { describe, expect, it } from "vitest";

import {
  bucketBtcWatchLastError,
  buildOpsBtcWatchOperatorGuidance,
  buildOpsBtcWatchPlatformDetail,
  buildOpsBtcWatchTips,
  buildOpsOpenBankingGuidance,
  buildOpsOpenBankingStatusPills,
  deriveOverallHealthStatus,
  findOpsBankAisCronJob,
  formatOpenBankingPlatformDetail,
  type OpsOpenBankingPlatformSummary,
  openBankingPlatformStatus,
  pickBtcWatchNextAction,
} from "@/lib/ops/platform-health-shared";

describe("deriveOverallHealthStatus", () => {
  it("returns ok when healthy", () => {
    expect(
      deriveOverallHealthStatus({
        dbOk: true,
        migrationsOk: true,
        schemaOk: true,
        envOk: true,
        priceCacheStale: false,
      }),
    ).toBe("ok");
  });

  it("returns warn when price cache is stale", () => {
    expect(
      deriveOverallHealthStatus({
        dbOk: true,
        migrationsOk: true,
        schemaOk: true,
        envOk: true,
        priceCacheStale: true,
      }),
    ).toBe("warn");
  });

  it("returns error when db is down", () => {
    expect(
      deriveOverallHealthStatus({
        dbOk: false,
        migrationsOk: true,
        schemaOk: true,
        envOk: true,
        priceCacheStale: false,
      }),
    ).toBe("error");
  });

  it("returns warn when xAI billing is critical", () => {
    expect(
      deriveOverallHealthStatus({
        dbOk: true,
        migrationsOk: true,
        schemaOk: true,
        envOk: true,
        priceCacheStale: false,
        xaiBillingStatus: "critical",
      }),
    ).toBe("warn");
  });

  it("elevates eToro encrypt/migration to error", () => {
    expect(
      deriveOverallHealthStatus({
        dbOk: true,
        migrationsOk: true,
        schemaOk: true,
        envOk: true,
        priceCacheStale: false,
        etoroConnectStatus: "error",
      }),
    ).toBe("error");
    expect(
      deriveOverallHealthStatus({
        dbOk: true,
        migrationsOk: true,
        schemaOk: true,
        envOk: true,
        priceCacheStale: false,
        etoroConnectStatus: "warn",
      }),
    ).toBe("warn");
  });

  it("returns warn when open banking needs attention", () => {
    expect(
      deriveOverallHealthStatus({
        dbOk: true,
        migrationsOk: true,
        schemaOk: true,
        envOk: true,
        priceCacheStale: false,
        openBankingStatus: "warn",
      }),
    ).toBe("warn");
  });

  it("returns warn when market data is not provisioned or partial", () => {
    expect(
      deriveOverallHealthStatus({
        dbOk: true,
        migrationsOk: true,
        schemaOk: true,
        envOk: true,
        priceCacheStale: false,
        marketDataReadiness: "not_provisioned",
      }),
    ).toBe("warn");
    expect(
      deriveOverallHealthStatus({
        dbOk: true,
        migrationsOk: true,
        schemaOk: true,
        envOk: true,
        priceCacheStale: false,
        marketDataReadiness: "partial",
      }),
    ).toBe("warn");
  });

  it("stays ok when market data is live", () => {
    expect(
      deriveOverallHealthStatus({
        dbOk: true,
        migrationsOk: true,
        schemaOk: true,
        envOk: true,
        priceCacheStale: false,
        marketDataReadiness: "live",
      }),
    ).toBe("ok");
  });

  it("returns error when public legal surface fails hard", () => {
    expect(
      deriveOverallHealthStatus({
        dbOk: true,
        migrationsOk: true,
        schemaOk: true,
        envOk: true,
        priceCacheStale: false,
        legalStatus: "error",
      }),
    ).toBe("error");
  });

  it("returns warn when legal surface is degraded", () => {
    expect(
      deriveOverallHealthStatus({
        dbOk: true,
        migrationsOk: true,
        schemaOk: true,
        envOk: true,
        priceCacheStale: false,
        legalStatus: "warn",
      }),
    ).toBe("warn");
  });
});

describe("buildOpsBtcWatchPlatformDetail", () => {
  const base = {
    syncEnabled: true,
    customEsploraUrlConfigured: false,
    platformIndexerSource: "default" as const,
    platformIndexerHost: "mempool.space",
    xbtIndexerSource: "default" as const,
    xbtIndexerHost: "mempool.guide",
    encryptionConfigured: true,
    customIndexerAllowed: true,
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
    topErrorBuckets: [] as { label: string; count: number }[],
    leaseInFlightCount: 0,
    neverSuccessCount: 0,
    lastSuccessAt: null,
  };

  it("errors when encryption missing", () => {
    const { status } = buildOpsBtcWatchPlatformDetail({
      ...base,
      encryptionConfigured: false,
    });
    expect(status).toBe("error");
  });

  it("warns when indexer probe fails", () => {
    const { status } = buildOpsBtcWatchPlatformDetail({
      ...base,
      esploraProbeOk: false,
      esploraTipHeight: null,
    });
    expect(status).toBe("warn");
  });

  it("warns when the BLAKE2b indexer probe fails and Bitcoin is up", () => {
    const { status, detail } = buildOpsBtcWatchPlatformDetail({
      ...base,
      xbtEsploraProbeOk: false,
      xbtEsploraTipHeight: null,
    });
    expect(status).toBe("warn");
    expect(detail).toMatch(/Bitcoin XBT/);
    expect(detail).toContain("mempool.guide");
  });

  it("stays ok for partial/stale/never-ok when Esplora is up (tenant queue only)", () => {
    const partial = buildOpsBtcWatchPlatformDetail({
      ...base,
      partialCount: 2,
    });
    expect(partial.status).toBe("ok");
    expect(partial.detail).toMatch(/2 partial/);

    const stale = buildOpsBtcWatchPlatformDetail({
      ...base,
      staleActiveCount: 1,
    });
    expect(stale.status).toBe("ok");
    expect(stale.detail).toMatch(/1 stale/);

    const neverOk = buildOpsBtcWatchPlatformDetail({
      ...base,
      neverSuccessCount: 1,
    });
    expect(neverOk.status).toBe("ok");
    expect(neverOk.detail).toMatch(/1 never-ok/);
  });

  it("warns on hard connection errors when indexer is up", () => {
    expect(
      buildOpsBtcWatchPlatformDetail({ ...base, errorCount: 1 }).status,
    ).toBe("warn");
  });

  it("ok when ready with connections", () => {
    const { status, detail } = buildOpsBtcWatchPlatformDetail(base);
    expect(status).toBe("ok");
    expect(detail).toContain("active");
    // last success is a separate field — not duplicated into detail
    expect(detail).not.toMatch(/last success/i);
  });
});

describe("buildOpsBtcWatchOperatorGuidance", () => {
  const healthy = {
    ...{
      syncEnabled: true,
      customEsploraUrlConfigured: false,
      platformIndexerSource: "default" as const,
      platformIndexerHost: "mempool.space",
      xbtIndexerSource: "default" as const,
      xbtIndexerHost: "mempool.guide",
      encryptionConfigured: true,
      customIndexerAllowed: true,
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
      topErrorBuckets: [] as { label: string; count: number }[],
      leaseInFlightCount: 0,
      neverSuccessCount: 0,
      lastSuccessAt: null as string | null,
    },
    status: "ok" as const,
    detail: "2 active",
  };

  it("returns null when healthy", () => {
    expect(buildOpsBtcWatchOperatorGuidance(healthy)).toBeNull();
  });

  it("explains partial as likely self-healing even when Cockpit status is ok", () => {
    const g = buildOpsBtcWatchOperatorGuidance({
      ...healthy,
      status: "ok",
      detail: "1 partial",
      partialCount: 1,
    });
    expect(g?.selfHealingLikely).toBe(true);
    expect(g?.headline).toMatch(/partial/i);
    expect(g?.steps.some((s) => /hourly cron/i.test(s))).toBe(true);
  });

  it("prioritizes indexer down", () => {
    const g = buildOpsBtcWatchOperatorGuidance({
      ...healthy,
      status: "warn",
      detail: "Indexer down",
      esploraProbeOk: false,
      esploraTipHeight: null,
    });
    expect(g?.selfHealingLikely).toBe(false);
    expect(g?.headline).toMatch(/indexer/i);
    expect(g?.steps.some((s) => /BTC_ESPLORA_URL|mempool/i.test(s))).toBe(true);
  });

  it("points hard errors at captain reconnect", () => {
    const g = buildOpsBtcWatchOperatorGuidance({
      ...healthy,
      status: "warn",
      detail: "1 error",
      errorCount: 1,
      topErrorBuckets: [{ label: "indexer", count: 1 }],
    });
    expect(g?.steps.some((s) => /Accounts → BTC wallet/i.test(s))).toBe(true);
    expect(g?.steps.some((s) => /no impersonation|cannot open/i.test(s))).toBe(
      true,
    );
  });

  it("ranks encrypt missing as next on the decision strip", () => {
    expect(
      pickBtcWatchNextAction(
        buildOpsBtcWatchTips({ ...healthy, encryptionConfigured: false }),
      )?.id,
    ).toBe("encrypt-missing");
  });

  it("is quiet on the strip when indexer and encrypt are healthy", () => {
    expect(pickBtcWatchNextAction(buildOpsBtcWatchTips(healthy))).toBeNull();
  });

  it("does not flag a Bitcoin XBT tip of 979623 against the Bitcoin BTC height", () => {
    const tips = buildOpsBtcWatchTips({
      ...healthy,
      esploraTipHeight: 921_000,
      xbtEsploraTipHeight: 979_623,
      xbtEsploraTipTime: "2026-10-29T12:00:00.000Z",
    });
    const text = tips.map((tip) => `${tip.title} ${tip.detail}`).join("\n");
    expect(text).not.toMatch(/979/);
    expect(text).not.toMatch(/wrong|mismatch|behind bitcoin/i);
  });

  it("warns on an unreachable indexer and does not probe that finding when sync is off", () => {
    const down = buildOpsBtcWatchTips({
      ...healthy,
      status: "warn",
      detail: "Indexer down",
      esploraProbeOk: false,
      esploraTipHeight: null,
    });
    expect(down.find((tip) => tip.id === "indexer-unreachable")?.severity).toBe(
      "warn",
    );
    expect(
      buildOpsBtcWatchTips({
        ...healthy,
        syncEnabled: false,
        esploraProbeOk: false,
        esploraTipHeight: null,
      }).some((tip) => tip.id === "indexer-unreachable"),
    ).toBe(false);
  });
});

describe("bucketBtcWatchLastError", () => {
  it("buckets partial and indexer codes", () => {
    expect(
      bucketBtcWatchLastError(
        "Large wallet — history sync continuing on next run",
      ),
    ).toBe("partial_sync");
    expect(bucketBtcWatchLastError("INDEXER_UNRELIABLE")).toBe("indexer");
    expect(bucketBtcWatchLastError(null)).toBeNull();
  });
});

describe("openBankingPlatformStatus", () => {
  const base: OpsOpenBankingPlatformSummary = {
    configured: true,
    connectionCount: 5,
    linkedCount: 4,
    expiredCount: 0,
    errorCount: 0,
    pendingCount: 1,
    revokedCount: 0,
    reauthSoonCount: 0,
    staleBookingCount: 0,
    userCount: 3,
  };

  it("warns when not configured (never quiet green)", () => {
    expect(openBankingPlatformStatus({ ...base, configured: false })).toBe(
      "warn",
    );
  });

  it("is ok when configured and links healthy", () => {
    expect(openBankingPlatformStatus(base)).toBe("ok");
  });

  it("warns on errors or mass expiry", () => {
    expect(openBankingPlatformStatus({ ...base, errorCount: 1 })).toBe("warn");
    expect(
      openBankingPlatformStatus({
        ...base,
        linkedCount: 0,
        expiredCount: 2,
        connectionCount: 2,
      }),
    ).toBe("warn");
    expect(openBankingPlatformStatus({ ...base, expiredCount: 3 })).toBe(
      "warn",
    );
    expect(openBankingPlatformStatus({ ...base, addScopeMissCount: 1 })).toBe(
      "warn",
    );
    expect(openBankingPlatformStatus({ ...base, reauthSoonCount: 3 })).toBe(
      "warn",
    );
  });

  it("stays ok when the only signal is stale bookings", () => {
    expect(
      openBankingPlatformStatus({
        ...base,
        pendingCount: 0,
        staleBookingCount: 9,
      }),
    ).toBe("ok");
    expect(
      openBankingPlatformStatus({
        ...base,
        pendingCount: 0,
        staleBookingCount: 0,
        staleBookingScanTruncated: true,
      }),
    ).toBe("ok");
  });
});

describe("formatOpenBankingPlatformDetail", () => {
  it("explains unset secrets", () => {
    expect(
      formatOpenBankingPlatformDetail({
        configured: false,
        connectionCount: 0,
        linkedCount: 0,
        expiredCount: 0,
        errorCount: 0,
        pendingCount: 0,
        revokedCount: 0,
        reauthSoonCount: 0,
        staleBookingCount: 0,
        userCount: 0,
      }),
    ).toMatch(/not configured/i);
  });

  it("includes login and kind counts when present", () => {
    expect(
      formatOpenBankingPlatformDetail({
        configured: true,
        connectionCount: 5,
        linkedCount: 4,
        expiredCount: 0,
        errorCount: 0,
        pendingCount: 1,
        revokedCount: 0,
        reauthSoonCount: 0,
        staleBookingCount: 0,
        userCount: 3,
        loginCount: 4,
        kindCounts: [
          { kind: "cash", label: "Cash", count: 3 },
          { kind: "depot", label: "Depot", count: 1 },
        ],
      }),
    ).toMatch(/4 logins · Cash 3 · Depot 1/);
  });

  it("appends reauth soon when present", () => {
    expect(
      formatOpenBankingPlatformDetail({
        configured: true,
        connectionCount: 5,
        linkedCount: 4,
        expiredCount: 0,
        errorCount: 0,
        pendingCount: 1,
        revokedCount: 0,
        reauthSoonCount: 2,
        staleBookingCount: 0,
        userCount: 3,
      }),
    ).toMatch(/2 reauth soon/);
  });

  it("still names a capped stale Holen scan in the detail line", () => {
    expect(
      formatOpenBankingPlatformDetail({
        configured: true,
        connectionCount: 5,
        linkedCount: 4,
        expiredCount: 0,
        errorCount: 0,
        pendingCount: 0,
        revokedCount: 0,
        reauthSoonCount: 0,
        staleBookingCount: 0,
        staleBookingScanTruncated: true,
        userCount: 3,
      }),
    ).toMatch(/stale scan capped/);
    expect(
      formatOpenBankingPlatformDetail({
        configured: true,
        connectionCount: 5,
        linkedCount: 4,
        expiredCount: 0,
        errorCount: 0,
        pendingCount: 0,
        revokedCount: 0,
        reauthSoonCount: 0,
        staleBookingCount: 10,
        staleBookingScanTruncated: true,
        userCount: 3,
      }),
    ).toMatch(/10\+ stale bookings/);
  });
});

describe("findOpsBankAisCronJob", () => {
  it("picks the AIS cron by path", () => {
    const job = findOpsBankAisCronJob([
      {
        jobId: "other",
        label: "Other",
        cronPath: "/api/prices/refresh",
        lastRunAt: null,
        status: "ok",
        detail: "ok",
        recorded: true,
        lastRunOutcome: "success",
        recentRuns: [],
      },
      {
        jobId: "ais",
        label: "Open Banking AIS sync",
        cronPath: "/api/bank-ais/cron-sync",
        lastRunAt: "2026-08-13T06:00:00.000Z",
        status: "ok",
        detail: "Skipped — secrets not set",
        recorded: true,
        lastRunOutcome: "success",
        recentRuns: [],
      },
    ]);
    expect(job?.jobId).toBe("ais");
  });
});

describe("buildOpsOpenBankingGuidance", () => {
  it("leads with secrets when unset", () => {
    const lines = buildOpsOpenBankingGuidance({
      configured: false,
      connectionCount: 0,
      linkedCount: 0,
      expiredCount: 0,
      errorCount: 0,
      pendingCount: 0,
      revokedCount: 0,
      reauthSoonCount: 0,
      staleBookingCount: 0,
      userCount: 0,
    });
    expect(lines[0]).toMatch(/no aggregator/i);
    expect(
      buildOpsOpenBankingGuidance({
        configured: false,
        secretsProvider: "finapi",
        connectionCount: 0,
        linkedCount: 0,
        expiredCount: 0,
        errorCount: 0,
        pendingCount: 0,
        revokedCount: 0,
        reauthSoonCount: 0,
        staleBookingCount: 0,
        userCount: 0,
      })[0],
    ).toMatch(/finAPI credentials/i);
  });

  it("stays empty when the aggregator is wired — incidents live on households", () => {
    expect(
      buildOpsOpenBankingGuidance({
        configured: true,
        connectionCount: 16,
        linkedCount: 15,
        expiredCount: 0,
        errorCount: 1,
        pendingCount: 0,
        revokedCount: 0,
        reauthSoonCount: 1,
        staleBookingCount: 2,
        userCount: 1,
      }),
    ).toEqual([]);
  });
});

describe("buildOpsOpenBankingStatusPills", () => {
  it("skips zeros and revoked leftovers", () => {
    expect(
      buildOpsOpenBankingStatusPills({
        configured: true,
        connectionCount: 55,
        linkedCount: 15,
        expiredCount: 0,
        errorCount: 0,
        pendingCount: 0,
        revokedCount: 40,
        reauthSoonCount: 0,
        staleBookingCount: 10,
        userCount: 1,
      }),
    ).toEqual([
      { label: "1 user", tone: "default" },
      { label: "15 linked", tone: "default" },
      { label: "10 stale bookings", tone: "default" },
    ]);
  });

  it("warns when a leftover type needs another form", () => {
    expect(
      buildOpsOpenBankingStatusPills({
        configured: true,
        connectionCount: 7,
        linkedCount: 7,
        expiredCount: 0,
        errorCount: 0,
        pendingCount: 0,
        revokedCount: 0,
        reauthSoonCount: 0,
        staleBookingCount: 0,
        addScopeMissCount: 1,
        userCount: 1,
      }),
    ).toEqual(
      expect.arrayContaining([{ label: "1 extra type form", tone: "warn" }]),
    );
  });

  it("suffixes a plus when the stale Holen scan was capped", () => {
    expect(
      buildOpsOpenBankingStatusPills({
        configured: true,
        connectionCount: 55,
        linkedCount: 15,
        expiredCount: 0,
        errorCount: 0,
        pendingCount: 0,
        revokedCount: 40,
        reauthSoonCount: 0,
        staleBookingCount: 10,
        staleBookingScanTruncated: true,
        userCount: 1,
      }),
    ).toEqual([
      { label: "1 user", tone: "default" },
      { label: "15 linked", tone: "default" },
      { label: "10+ stale bookings", tone: "default" },
    ]);
    expect(
      buildOpsOpenBankingStatusPills({
        configured: true,
        connectionCount: 55,
        linkedCount: 15,
        expiredCount: 0,
        errorCount: 0,
        pendingCount: 0,
        revokedCount: 40,
        reauthSoonCount: 0,
        staleBookingCount: 0,
        staleBookingScanTruncated: true,
        userCount: 1,
      }).at(-1),
    ).toEqual({ label: "stale scan capped", tone: "default" });
  });
});

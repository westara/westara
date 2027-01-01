import { WESTARA_PRODUCT_VERSION } from "@captain/brand-shared";
import { describe, expect, it } from "vitest";
import {
  buildOpsNavSignals,
  opsFeedbackNavSignal,
} from "@/lib/ops/ops-cockpit-nav-shared";
import {
  buildAttentionItems,
  buildBillingPulse,
  buildCockpitShortcuts,
  buildStackStatusCounts,
  buildStackTiles,
  cockpitFreshness,
  deriveCockpitOverallStatus,
  jobsAggregateDetail,
  jobsAreQuiet,
  overallStatusLabel,
  overallStatusSummary,
  sectionsFromPermissions,
  sortStackTilesForDisplay,
} from "@/lib/ops/ops-cockpit-shared";

import type { OpsPlatformHealthReport } from "@/lib/ops/platform-health-shared";

function baseReport(
  overrides: Partial<OpsPlatformHealthReport> = {},
): OpsPlatformHealthReport {
  return {
    generatedAt: "2026-07-16T12:00:00.000Z",
    overallStatus: "ok",
    db: "ok",
    migrationsOk: true,
    schemaOk: true,
    envOk: true,
    priceCacheAgeMinutes: 5,
    priceCacheStale: false,
    databaseRole: "captain_app",
    version: "abc1234",
    release: WESTARA_PRODUCT_VERSION,
    reconciliation: null,
    lastHoldingsRebuildAt: null,
    auth: {
      turnstileConfigured: true,
      turnstileEnforced: true,
      turnstileEnvHardOff: false,
      registrationOpen: false,
      registrationEnvHardOff: false,
      socialEnabled: false,
      socialConfigured: false,
      socialEnvHardOff: false,
      socialSaas: true,
      googleEnabled: false,
      appleEnabled: false,
      googleSecretsPresent: false,
      appleSecretsPresent: false,
      vercelPreview: false,
      passkeysEnabled: true,
      calmOnboardingEnabled: false,
      status: "ok",
      detail: "Turnstile on · registration closed (invite-only) · social off",
    },
    jobs: [
      {
        jobId: "price_refresh",
        label: "Price refresh",
        cronPath: "/api/prices/refresh",
        lastRunAt: "2026-07-16T11:50:00.000Z",
        status: "ok",
        detail: "ok",
        recorded: true,
        lastRunOutcome: "success",
        recentRuns: [],
      },
    ],
    openBanking: {
      configured: true,
      connectionCount: 2,
      linkedCount: 2,
      expiredCount: 0,
      errorCount: 0,
      pendingCount: 0,
      revokedCount: 0,
      reauthSoonCount: 0,
      staleBookingCount: 0,
      userCount: 1,
    },
    btcWatch: {
      syncEnabled: true,
      customEsploraUrlConfigured: false,
      platformIndexerSource: "default",
      platformIndexerHost: "mempool.space",
      xbtIndexerSource: "default",
      xbtIndexerHost: "mempool.guide",
      encryptionConfigured: true,
      customIndexerAllowed: true,
      connectionCount: 0,
      activeCount: 0,
      errorCount: 0,
      disconnectedCount: 0,
      partialCount: 0,
      staleActiveCount: 0,
      userCount: 0,
      customIndexerConnectionCount: 0,
      esploraTipHeight: 900_000,
      esploraProbeOk: true,
      xbtEsploraTipHeight: 120_000,
      xbtEsploraProbeOk: true,
      topErrorBuckets: [],
      leaseInFlightCount: 0,
      neverSuccessCount: 0,
      lastSuccessAt: null,
      status: "ok",
      detail: "Ready · no connections yet",
    },
    etoroConnect: {
      connectEnabled: true,
      encryptionConfigured: true,
      migrationRequired: false,
      connectionCount: 0,
      activeCount: 0,
      errorCount: 0,
      disconnectedCount: 0,
      partialCount: 0,
      staleActiveCount: 0,
      neverSyncedCount: 0,
      userCount: 0,
      leaseInFlightCount: 0,
      lastSyncedAt: null,
      topErrorBuckets: [],
      status: "ok",
      detail: "Ready · no connections",
    },
    aiUsage: {
      windowDays: 7,
      households: 3,
      messages: 10,
      estimatedCredits: 1,
      failures: 0,
      failureRate: 0,
      topErrorKinds: [],
    },
    xai: {
      xaiApiKeyConfigured: true,
      xaiModelDefault: "grok-4",
      modelRoutingHasOverrides: false,
      platformGrokEnabled: true,
      integrationSecretsKeyConfigured: true,
      managementKeyConfigured: true,
      teamIdConfigured: true,
      deploymentMode: "saas",
      platformReadiness: "live_included",
      includedPlansCanUsePlatform: true,
    },
    marketData: {
      readiness: "live",
      stocksReady: true,
      paidEquityConfigured: true,
      bitcoinReady: true,
      polygonConfigured: true,
      fundamentalsReady: true,
      roicConfigured: false,
      captainKeysBlocked: true,
      cacheSourcesSummary: "polygon_last×10 · coingecko×1",
    },
    legal: {
      generatedAt: "2026-07-16T12:00:00.000Z",
      status: "ok",
      detail: "Legal surface complete (identity + public pages)",
      operator: {
        serviceName: "Westara",
        operatorName: "Nina Beispiel und Max Beispiel GbR",
        legalForm: "GbR",
        partners: ["Nina Beispiel", "Max Beispiel"],
        addressLines: [
          "Mittelweg 26",
          "60318 Frankfurt am Main",
          "Deutschland",
        ],
        email: "early-access@westara.io",
        phone: null,
        vatId: null,
        jurisdiction: "Recht der Bundesrepublik Deutschland",
        policyVersion: "2026-07-28",
        source: "defaults",
      },
      links: {
        marketingOrigin: "https://www.westara.io",
        privacyHref: "https://www.westara.io/privacy",
        imprintHref: "https://www.westara.io/imprint",
        termsHref: "https://www.westara.io/terms",
        plansHref: "https://www.westara.io/plans",
      },
      checks: [],
      probes: [],
      playbook: [],
    },
    xaiBilling: {
      status: "healthy",
      statusMessage: "Prepaid healthy",
      managementConfigured: true,
      teamIdMasked: "team-…abcd",
      prepaidRemainingCents: 10_000,
      cycleSpendCents: 100,
      effectiveLimitCents: null,
      spend7dUsd: 12,
    },
    ...overrides,
  };
}

describe("sectionsFromPermissions", () => {
  it("maps permissions to cockpit sections", () => {
    expect(
      sectionsFromPermissions(["ops:access", "tenant:search", "feedback:view"]),
    ).toEqual({
      platform: false,
      tenants: true,
      support: false,
      feedback: true,
      contracts: false,
      billing: false,
      ai: false,
      audit: false,
      staff: false,
    });
  });
});

const sentryOk = {
  status: "ok" as const,
  detail: "DSN + deep links + Issues API ready",
};

const logoOk = {
  status: "ok" as const,
  detail: "Secret set · 2 ready · 0 missing",
};

describe("buildStackTiles + overall", () => {
  it("builds healthy stack tiles", () => {
    const tiles = buildStackTiles({
      report: baseReport(),
      sentry: sentryOk,
      merchantLogos: logoOk,
    });
    expect(tiles.map((t) => t.id)).toEqual([
      "database",
      "auth",
      "prices",
      "merchant-logos",
      "jobs",
      "import",
      "ai",
      "banking",
      "btc-watch",
      "etoro-connect",
      "errors",
      "legal",
    ]);
    // Import tile defaults to ok when no importHealth snapshot is passed.
    expect(tiles.every((t) => t.status === "ok")).toBe(true);
    expect(tiles.find((t) => t.id === "auth")?.detail).toMatch(/Turnstile/i);
  });

  it("surfaces Sentry posture on the errors tile", () => {
    const missing = buildStackTiles({
      report: baseReport(),
      sentry: {
        status: "warn",
        detail: "DSN unset — errors only in Vercel logs",
      },
    });
    expect(missing.find((t) => t.id === "errors")?.status).toBe("warn");
    expect(missing.find((t) => t.id === "errors")?.detail).toMatch(
      /DSN unset/i,
    );

    const defaulted = buildStackTiles({ report: baseReport() });
    expect(defaulted.find((t) => t.id === "errors")?.status).toBe("warn");
  });

  it("warns when Logo.dev posture is omitted and links the tile", () => {
    const tiles = buildStackTiles({
      report: baseReport(),
      sentry: sentryOk,
      merchantLogos: logoOk,
    });
    expect(tiles.find((t) => t.id === "merchant-logos")).toMatchObject({
      status: "ok",
      href: "/ops/logos",
      label: "Merchant marks",
    });

    const missing = buildStackTiles({ report: baseReport(), sentry: sentryOk });
    expect(missing.find((t) => t.id === "merchant-logos")?.status).toBe("warn");
    expect(missing.find((t) => t.id === "merchant-logos")?.detail).toMatch(
      /not loaded/i,
    );
  });

  it("flags stale price cache", () => {
    const tiles = buildStackTiles({
      report: baseReport({ priceCacheStale: true, priceCacheAgeMinutes: 45 }),
      sentry: sentryOk,
    });
    expect(tiles.find((t) => t.id === "prices")?.status).toBe("warn");
  });

  it("folds rails config into Payment infra tile (no dual /ops/infra tiles)", () => {
    const billing = buildBillingPulse({
      stripeConfigured: true,
      subscriptionsEnabled: true,
      webhookSecretConfigured: true,
      lastWebhookProcessedAt: "2026-07-16T10:00:00.000Z",
      btcpayConfigured: true,
      btcpayWebhookConfigured: true,
      btcpayAmountsConfigured: true,
    });
    const tiles = buildStackTiles({
      report: baseReport(),
      billing,
      paymentInfra: {
        status: "ok",
        detail: "All targets reachable",
      },
    });
    expect(tiles.filter((t) => t.id === "payment-infra")).toHaveLength(1);
    expect(tiles.some((t) => t.id === "billing")).toBe(false);
    const tile = tiles.find((t) => t.id === "payment-infra");
    expect(tile?.label).toBe("Payment infra");
    expect(tile?.href).toBe("/ops/infra");
    expect(tile?.status).toBe("ok");
  });

  it("elevates Payment infra when rails config is warn and deep-links Stripe tab", () => {
    const billing = buildBillingPulse({
      stripeConfigured: true,
      subscriptionsEnabled: true,
      webhookSecretConfigured: false,
      lastWebhookProcessedAt: null,
    });
    const tiles = buildStackTiles({
      report: baseReport(),
      billing,
      paymentInfra: { status: "ok", detail: "Hosts ok" },
    });
    const tile = tiles.find((t) => t.id === "payment-infra");
    expect(tile?.status).toBe("warn");
    expect(tile?.detail).toMatch(/webhook|rail|Card|Stripe/i);
    expect(tile?.href).toBe("/ops/infra");
  });

  it("deep-links Bitcoin tab when only host probes are degraded", () => {
    const billing = buildBillingPulse({
      stripeConfigured: true,
      subscriptionsEnabled: true,
      webhookSecretConfigured: true,
      lastWebhookProcessedAt: "2026-07-16T10:00:00.000Z",
      btcpayConfigured: true,
      btcpayWebhookConfigured: true,
      btcpayAmountsConfigured: true,
    });
    const tiles = buildStackTiles({
      report: baseReport(),
      billing,
      paymentInfra: {
        status: "error",
        detail: "BTCPay Server unreachable",
      },
    });
    const tile = tiles.find((t) => t.id === "payment-infra");
    expect(tile?.href).toBe("/ops/infra?tab=bitcoin");
  });

  it("includes payment infra tile when provided", () => {
    const tiles = buildStackTiles({
      report: baseReport(),
      sentry: sentryOk,
      paymentInfra: {
        status: "error",
        detail: "BTCPay Server unreachable",
      },
    });
    const tile = tiles.find((t) => t.id === "payment-infra");
    expect(tile?.status).toBe("error");
    expect(tile?.href).toBe("/ops/infra?tab=bitcoin");
    expect(tile?.detail).toMatch(/BTCPay/i);
  });
});

describe("buildAttentionItems", () => {
  it("surfaces failed jobs and feedback queue", () => {
    const report = baseReport({
      jobs: [
        {
          jobId: "alerts",
          label: "Alert evaluation",
          cronPath: "/api/alerts/check",
          lastRunAt: "2026-07-16T06:00:00.000Z",
          status: "error",
          detail: "failed",
          recorded: true,
          lastRunOutcome: "failure",
          recentRuns: [],
        },
      ],
      priceCacheStale: true,
      priceCacheAgeMinutes: 40,
    });
    const stack = buildStackTiles({ report });
    const attention = buildAttentionItems({
      stack,
      jobs: report.jobs,
      feedback: { newCount: 3, triagedCount: 1, totalOpen: 4, contactNew: 0 },
    });
    expect(attention.some((a) => a.id.startsWith("job-"))).toBe(true);
    expect(attention.some((a) => a.id === "feedback-new")).toBe(true);
    expect(attention[0]?.severity).toBe("error");
  });

  it("links Database tile attention to /ops/neon", () => {
    const stack = buildStackTiles({
      report: baseReport({ envOk: false }),
    });
    const attention = buildAttentionItems({
      stack,
      jobs: null,
      feedback: null,
    });
    const db = attention.find((a) => a.id === "tile-database");
    expect(db).toBeDefined();
    expect(db?.href).toBe("/ops/neon");
    expect(db?.cta).toBe("Open Database");
    expect(db?.title).toBe("Database");
  });
});

describe("deriveCockpitOverallStatus", () => {
  it("elevates when stack is warn", () => {
    const stack = buildStackTiles({
      report: baseReport({ priceCacheStale: true }),
    });
    expect(deriveCockpitOverallStatus({ stack, attention: [] })).toBe("warn");
  });

  it("stays ok when only queue nudges (severity ok)", () => {
    expect(
      deriveCockpitOverallStatus({
        stack: buildStackTiles({
          report: baseReport(),
          sentry: sentryOk,
          merchantLogos: logoOk,
        }),
        attention: [
          {
            id: "feedback-new",
            severity: "ok",
            title: "Feedback",
            detail: "1 new",
            href: "/ops/feedback",
            cta: "Open",
          },
        ],
      }),
    ).toBe("ok");
  });
});

describe("labels and shortcuts", () => {
  it("labels overall status", () => {
    expect(overallStatusLabel("ok")).toBe("All systems normal");
    expect(overallStatusLabel("error")).toBe("Critical");
  });

  it("summarizes support workspace without platform", () => {
    expect(
      overallStatusSummary({
        status: "ok",
        attention: [],
        hasPlatform: false,
      }),
    ).toMatch(/Work queues/);
  });

  it("builds role-shaped shortcuts", () => {
    const shortcuts = buildCockpitShortcuts({
      platform: true,
      tenants: true,
      feedback: true,
      support: false,
      contracts: false,
      billing: false,
      ai: false,
      audit: true,
      staff: false,
    });
    expect(shortcuts.map((s) => s.href)).toEqual([
      "/ops/search",
      "/ops/feedback",
      "/ops/auth",
      "/ops/market-data",
      "/ops/logos",
      "/ops/btc",
      "/ops/connect",
      "/ops/infra",
      "/ops/audit",
    ]);
  });
});

describe("buildBillingPulse", () => {
  it("stays ok on standby when subscriptions are disabled", () => {
    const pulse = buildBillingPulse({
      stripeConfigured: false,
      subscriptionsEnabled: false,
      webhookSecretConfigured: false,
      lastWebhookProcessedAt: null,
    });
    expect(pulse.status).toBe("ok");
    expect(pulse.detail).toMatch(/standby/i);
  });

  it("warns when subscriptions are on but no rail is ready", () => {
    const pulse = buildBillingPulse({
      stripeConfigured: false,
      subscriptionsEnabled: true,
      webhookSecretConfigured: false,
      lastWebhookProcessedAt: null,
      btcpayConfigured: false,
    });
    expect(pulse.status).toBe("warn");
    expect(pulse.detail).toMatch(/no payment rail/i);
  });

  it("marks bitcoin-only as ready", () => {
    const pulse = buildBillingPulse({
      stripeConfigured: false,
      subscriptionsEnabled: true,
      webhookSecretConfigured: false,
      lastWebhookProcessedAt: null,
      btcpayConfigured: true,
      btcpayWebhookConfigured: true,
      btcpayAmountsConfigured: true,
      lastBtcpayWebhookProcessedAt: "2026-07-16T10:00:00.000Z",
    });
    expect(pulse.btcpayReady).toBe(true);
    expect(pulse.stripeReady).toBe(false);
    expect(pulse.status).toBe("ok");
    expect(pulse.detail).toMatch(/Bitcoin/i);
  });
});

describe("jobsAreQuiet + sortStackTilesForDisplay", () => {
  it("treats healthy jobs as quiet", () => {
    expect(jobsAreQuiet(baseReport().jobs)).toBe(true);
  });

  it("names unrecorded jobs before generic stale", () => {
    expect(
      jobsAggregateDetail([
        {
          jobId: "trial",
          label: "Signup trial → Free",
          cronPath: "/api/billing/signup-trial/expire-cron",
          lastRunAt: null,
          status: "warn",
          detail: "No cron run recorded yet",
          recorded: false,
          lastRunOutcome: "unknown",
          recentRuns: [],
        },
        {
          jobId: "alerts",
          label: "Alerts",
          cronPath: "/api/alerts/check",
          lastRunAt: "2026-07-16T11:50:00.000Z",
          status: "ok",
          detail: "ok",
          recorded: true,
          lastRunOutcome: "success",
          recentRuns: [],
        },
      ]),
    ).toBe("1 recorded · 1 not recorded");
  });

  it("is not quiet when a job failed", () => {
    expect(
      jobsAreQuiet([
        {
          jobId: "x",
          label: "X",
          cronPath: null,
          lastRunAt: null,
          status: "error",
          detail: "fail",
          recorded: true,
          lastRunOutcome: "failure",
          recentRuns: [],
        },
      ]),
    ).toBe(false);
  });

  it("sorts degraded tiles first", () => {
    const tiles = buildStackTiles({
      report: baseReport({ priceCacheStale: true, priceCacheAgeMinutes: 40 }),
    });
    const sorted = sortStackTilesForDisplay(tiles);
    expect(sorted[0]?.id).toBe("prices");
  });

  it("uses cockpit anchors and dedicated domain pages", () => {
    const tiles = buildStackTiles({ report: baseReport() });
    expect(tiles.find((t) => t.id === "jobs")?.href).toBe("/ops#jobs");
    expect(tiles.find((t) => t.id === "database")?.href).toBe("/ops/neon");
    expect(tiles.find((t) => t.id === "database")?.label).toBe("Database");
    expect(tiles.find((t) => t.id === "auth")?.href).toBe("/ops/auth");
    expect(tiles.find((t) => t.id === "auth")?.auth).toEqual({
      turnstile: {
        enforced: true,
        configured: true,
        envHardOff: false,
      },
      registration: { open: false, envHardOff: false },
      social: {
        envHardOff: false,
        saas: true,
        googleEnabled: false,
        appleEnabled: false,
        googleSecrets: false,
        appleSecrets: false,
        preview: false,
      },
      passkeys: { enabled: true },
      calmOnboarding: { enabled: false },
    });
    expect(tiles.find((t) => t.id === "banking")?.href).toBe("/ops/connect");
    expect(tiles.find((t) => t.id === "prices")?.href).toBe("/ops/market-data");
    expect(tiles.find((t) => t.id === "merchant-logos")?.href).toBe(
      "/ops/logos",
    );
    expect(tiles.find((t) => t.id === "btc-watch")?.href).toBe("/ops/btc");
    expect(tiles.find((t) => t.id === "etoro-connect")?.href).toBe(
      "/ops/connect?tab=brokers",
    );
    expect(tiles.find((t) => t.id === "errors")?.href).toBe("/ops/sentry");
  });

  it("folds runtime health into Database tile detail", () => {
    const tile = buildStackTiles({ report: baseReport() }).find(
      (t) => t.id === "database",
    );
    expect(tile?.status).toBe("ok");
    expect(tile?.label).toBe("Database");
    expect(tile?.href).toBe("/ops/neon");
    expect(tile?.detail).toContain("Connected");
    expect(tile?.detail).toContain("env ok");
    expect(tile?.detail).toContain("role captain_app");
    expect(tile?.detail).toContain("cache 5m");
    // Full one-liner shape used on Cockpit + /ops/neon health card
    expect(tile?.detail).toMatch(
      /Connected · migrations ok · schema ok · env ok · role captain_app · cache \d+m/,
    );

    const bad = buildStackTiles({
      report: baseReport({
        envOk: false,
        migrationsOk: false,
        priceCacheStale: true,
        priceCacheAgeMinutes: 40,
      }),
    }).find((t) => t.id === "database");
    expect(bad?.status).toBe("error");
    expect(bad?.detail).toContain("env issues");
    expect(bad?.detail).toContain("migrations pending");
    expect(bad?.detail).toContain("cache stale 40m");
  });

  it("warns Open Banking when not reported and appends BTC last success", () => {
    const missingBank = buildStackTiles({
      report: baseReport({ openBanking: null }),
    }).find((t) => t.id === "banking");
    expect(missingBank?.status).toBe("warn");
    expect(missingBank?.detail).toMatch(/not reported/i);

    const baseBtcWatch = baseReport().btcWatch;
    if (!baseBtcWatch) {
      throw new Error("baseReport fixture must include btcWatch");
    }
    const btc = buildStackTiles({
      report: baseReport({
        btcWatch: {
          ...baseBtcWatch,
          connectionCount: 1,
          activeCount: 1,
          userCount: 1,
          detail: "1 user · 1 active · tip 900000",
          lastSuccessAt: "2026-07-16T11:00:00.000Z",
        },
      }),
    }).find((t) => t.id === "btc-watch");
    expect(btc?.detail).toMatch(/last success/i);
  });
});

describe("buildStackStatusCounts + cockpitFreshness", () => {
  it("counts stack statuses", () => {
    const tiles = buildStackTiles({
      report: baseReport({ priceCacheStale: true, priceCacheAgeMinutes: 40 }),
    });
    const counts = buildStackStatusCounts(tiles);
    expect(counts.total).toBe(tiles.length);
    expect(counts.warn).toBeGreaterThanOrEqual(1);
  });

  it("classifies freshness bands", () => {
    const now = Date.parse("2026-07-16T12:00:00.000Z");
    expect(cockpitFreshness("2026-07-16T11:59:30.000Z", now)).toBe("live");
    expect(cockpitFreshness("2026-07-16T11:50:00.000Z", now)).toBe("recent");
    expect(cockpitFreshness("2026-07-16T11:00:00.000Z", now)).toBe("stale");
  });
});

describe("buildOpsNavSignals", () => {
  it("signals new feedback and degraded platform", () => {
    const report = {
      generatedAt: "2026-07-16T12:00:00.000Z",
      version: "x",
      release: WESTARA_PRODUCT_VERSION,
      overallStatus: "warn" as const,
      overallLabel: "Attention needed",
      overallSummary: "x",
      sections: {
        platform: true,
        tenants: true,
        support: false,
        feedback: true,
        contracts: false,
        billing: false,
        ai: true,
        audit: false,
        staff: false,
      },
      stack: buildStackTiles({
        report: baseReport({ priceCacheStale: true, priceCacheAgeMinutes: 40 }),
      }),
      jobs: null,
      attention: [],
      tenants: null,
      feedback: { newCount: 4, triagedCount: 1, totalOpen: 5, contactNew: 0 },
      billing: null,
      earlyAccess: null,
      reconciliation: null,
      importHealth: null,
      connectors: null,
    };
    // overall from report is warn
    const signals = buildOpsNavSignals(report);
    expect(signals.some((s) => s.href === "/ops" && s.status === "warn")).toBe(
      true,
    );
    expect(
      signals.some((s) => s.href === "/ops/market-data" && s.status === "warn"),
    ).toBe(true);
    expect(
      signals.some((s) => s.href === "/ops/feedback" && s.count === 4),
    ).toBe(true);
    expect(
      signals.filter((s) => s.href.startsWith("/ops/feedback")),
    ).toHaveLength(1);
  });

  it("badges new captain notes and new website messages as one count", () => {
    const sections = {
      platform: false,
      tenants: false,
      support: false,
      feedback: true,
      contracts: false,
      billing: false,
      ai: false,
      audit: false,
      staff: false,
    };
    expect(
      opsFeedbackNavSignal({
        sections,
        feedback: { newCount: 4, triagedCount: 2, totalOpen: 6, contactNew: 3 },
      }),
    ).toEqual({
      href: "/ops/feedback",
      count: 7,
      label: "4 new feedback, 3 new contact",
    });
    expect(
      opsFeedbackNavSignal({
        sections,
        feedback: { newCount: 0, triagedCount: 5, totalOpen: 5, contactNew: 2 },
      }),
    ).toEqual({
      href: "/ops/feedback",
      count: 2,
      label: "2 new contact",
    });
    expect(
      opsFeedbackNavSignal({
        sections,
        feedback: { newCount: 0, triagedCount: 5, totalOpen: 5, contactNew: 0 },
      }),
    ).toBeNull();
  });

  it("counts open merchant marks and keeps a quiet queue off the nav", () => {
    const withOpen = buildStackTiles({
      report: baseReport(),
      sentry: sentryOk,
      merchantLogos: {
        status: "ok",
        detail: "Secret set",
        openCount: 3,
      },
    });
    const openSignals = buildOpsNavSignals({
      generatedAt: "2026-07-16T12:00:00.000Z",
      version: "x",
      release: WESTARA_PRODUCT_VERSION,
      overallStatus: "ok",
      overallLabel: "All systems normal",
      overallSummary: "x",
      sections: {
        platform: true,
        tenants: false,
        support: false,
        feedback: false,
        contracts: false,
        billing: false,
        ai: false,
        audit: false,
        staff: false,
      },
      stack: withOpen,
      jobs: null,
      attention: [],
      tenants: null,
      feedback: null,
      billing: null,
      earlyAccess: null,
      reconciliation: null,
      importHealth: null,
      connectors: null,
    });
    expect(openSignals.find((s) => s.href === "/ops/logos")).toEqual({
      href: "/ops/logos",
      count: 3,
      label: "3 open",
    });

    const quiet = buildStackTiles({
      report: baseReport(),
      sentry: sentryOk,
      merchantLogos: { status: "ok", detail: "Secret set", openCount: 0 },
    });
    expect(
      buildOpsNavSignals({
        generatedAt: "2026-07-16T12:00:00.000Z",
        version: "x",
        release: WESTARA_PRODUCT_VERSION,
        overallStatus: "ok",
        overallLabel: "All systems normal",
        overallSummary: "x",
        sections: {
          platform: true,
          tenants: false,
          feedback: false,
          support: false,
          contracts: false,
          billing: false,
          ai: false,
          audit: false,
          staff: false,
        },
        stack: quiet,
        jobs: null,
        attention: [],
        tenants: null,
        feedback: null,
        billing: null,
        earlyAccess: null,
        reconciliation: null,
        importHealth: null,
        connectors: null,
      }).some((s) => s.href === "/ops/logos"),
    ).toBe(false);
  });

  it("returns empty without report", () => {
    expect(buildOpsNavSignals(null)).toEqual([]);
  });

  it("deep-links Payment infra signal to Bitcoin tab when hosts degrade", () => {
    const stack = buildStackTiles({
      report: baseReport(),
      paymentInfra: {
        status: "error",
        detail: "BTCPay Server unreachable",
      },
    });
    const report = {
      generatedAt: "2026-07-16T12:00:00.000Z",
      version: "x",
      release: WESTARA_PRODUCT_VERSION,
      overallStatus: "error" as const,
      overallLabel: "Critical",
      overallSummary: "x",
      sections: {
        platform: true,
        tenants: false,
        support: false,
        feedback: false,
        contracts: false,
        billing: false,
        ai: false,
        audit: false,
        staff: false,
      },
      stack,
      jobs: null,
      attention: [],
      tenants: null,
      feedback: null,
      billing: null,
      earlyAccess: null,
      reconciliation: null,
      importHealth: null,
      connectors: null,
    };
    const signals = buildOpsNavSignals(report);
    expect(
      signals.some(
        (s) =>
          s.href === "/ops/infra?tab=bitcoin" && s.label.includes("Payment"),
      ),
    ).toBe(true);
  });

  it("signals Support tickets and Contracts SLA in sidebar and attention", () => {
    const attention = buildAttentionItems({
      stack: null,
      jobs: null,
      feedback: null,
      support: {
        ticketsDue: 2,
        ticketsOpen: 4,
        ticketsUrgent: 1,
        ticketsPrivacy: 1,
      },
      contracts: {
        pendingReview: 3,
        slaOverdue: 1,
        refundDue: 2,
      },
    });
    expect(attention.map((item) => item.id)).toEqual([
      "contracts-overdue",
      "support-urgent",
      "support-due",
      "support-privacy",
    ]);
    expect(attention[0]?.severity).toBe("error");
    expect(attention[1]?.severity).toBe("error");

    const signals = buildOpsNavSignals({
      generatedAt: "2026-07-16T12:00:00.000Z",
      version: "x",
      release: WESTARA_PRODUCT_VERSION,
      overallStatus: "error",
      overallLabel: "Critical",
      overallSummary: "x",
      sections: {
        platform: false,
        tenants: false,
        support: true,
        feedback: false,
        contracts: true,
        billing: false,
        ai: false,
        audit: false,
        staff: false,
      },
      stack: null,
      jobs: null,
      attention,
      tenants: null,
      support: {
        ticketsDue: 2,
        ticketsOpen: 4,
        ticketsUrgent: 1,
        ticketsPrivacy: 0,
      },
      feedback: null,
      contracts: {
        pendingReview: 3,
        slaOverdue: 1,
        refundDue: 1,
      },
      billing: null,
      earlyAccess: null,
      reconciliation: null,
      importHealth: null,
      connectors: null,
    });
    expect(signals.find((s) => s.href === "/ops/support")).toEqual({
      href: "/ops/support",
      count: 2,
      status: "error",
      label: "1 S0–S1, 4 open",
    });
    expect(signals.find((s) => s.href === "/ops/contracts")).toEqual({
      href: "/ops/contracts",
      count: 3,
      status: "error",
      label: "1 SLA overdue",
    });
  });
});

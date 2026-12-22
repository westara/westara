import { describe, expect, it } from "vitest";
import type { OpsEtoroConnectPlatformSummary } from "@/lib/ops/etoro-connect-ops-shared";
import { buildOpsLiveConnectEffectiveRow } from "@/lib/ops/live-connect-ops-shared";
import type { OpsOpenBankingPlatformSummary } from "@/lib/ops/platform-health-shared";

import { buildOpsConnectDecision } from "./ops-connect-shared";

function banking(
  overrides: Partial<OpsOpenBankingPlatformSummary> = {},
): OpsOpenBankingPlatformSummary {
  return {
    configured: true,
    secretsProvider: "finapi",
    connectionCount: 2,
    linkedCount: 2,
    expiredCount: 0,
    errorCount: 0,
    pendingCount: 0,
    revokedCount: 0,
    reauthSoonCount: 0,
    staleBookingCount: 0,
    userCount: 1,
    ...overrides,
  };
}

function etoro(
  overrides: Partial<OpsEtoroConnectPlatformSummary> = {},
): OpsEtoroConnectPlatformSummary {
  return {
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
    ...overrides,
  };
}

describe("buildOpsConnectDecision", () => {
  it("is quiet when both rails are healthy", () => {
    const d = buildOpsConnectDecision({
      banking: banking(),
      etoro: etoro(),
    });
    expect(d.status).toBe("ok");
    expect(d.headline).toBe("Connect quiet");
    expect(d.next).toBeNull();
  });

  it("ranks encrypt-missing as next action", () => {
    const d = buildOpsConnectDecision({
      banking: banking(),
      etoro: etoro({
        encryptionConfigured: false,
        connectEnabled: true,
        status: "error",
        detail: "Encrypt missing",
      }),
    });
    expect(d.next?.id).toBe("encrypt-missing");
    expect(d.next?.href).toBe("/ops/connect?tab=brokers");
  });

  it("points AIS incidents at Banks", () => {
    const d = buildOpsConnectDecision({
      banking: banking({ errorCount: 2 }),
      etoro: etoro(),
    });
    expect(d.next?.id).toBe("ais-errors");
    expect(d.next?.href).toBe("/ops/connect");
  });

  it("counts incomplete forms as needing a captain, as connections not households", () => {
    const d = buildOpsConnectDecision({
      banking: banking({ pendingCount: 3, errorCount: 0 }),
      etoro: etoro(),
    });
    expect(d.next?.id).toBe("needs-captain");
    expect(d.next?.title).toMatch(/3 connections need a captain/);
    expect(d.detail).toMatch(/3 connections need a captain/);
  });

  it("does not warn when stale bookings are the only signal", () => {
    const d = buildOpsConnectDecision({
      banking: banking({ staleBookingCount: 9, linkedCount: 40 }),
      etoro: etoro(),
    });
    expect(d.status).toBe("ok");
    expect(d.headline).toBe("Connect quiet");
    expect(d.tips.some((t) => t.id === "needs-captain")).toBe(false);
    expect(d.detail).not.toMatch(/need a captain/);
  });

  it("keeps needs-captain when live errors are also present", () => {
    const d = buildOpsConnectDecision({
      banking: banking({ errorCount: 1, pendingCount: 2 }),
      etoro: etoro(),
    });
    expect(d.next?.id).toBe("ais-errors");
    expect(d.tips.some((t) => t.id === "needs-captain")).toBe(true);
  });

  it("does not treat a missing broker report as quiet", () => {
    const d = buildOpsConnectDecision({
      banking: banking(),
      etoro: null,
    });
    expect(d.status).toBe("warn");
    expect(d.headline).not.toBe("Connect quiet");
    expect(d.next?.id).toBe("etoro-unavailable");
  });

  it("does not promote unconfigured AIS info — it is warn Next", () => {
    const d = buildOpsConnectDecision({
      banking: banking({ configured: false, secretsProvider: null }),
      etoro: etoro({ connectEnabled: false, status: "ok" }),
    });
    expect(d.next?.id).toBe("ais-unconfigured");
    expect(d.next?.severity).toBe("warn");
  });

  it("warns when finAPI secrets are missing on a default-on adapter", () => {
    const d = buildOpsConnectDecision({
      banking: banking({ configured: false, secretsProvider: null }),
      etoro: etoro({ connectEnabled: false, status: "ok" }),
      connectors: [
        buildOpsLiveConnectEffectiveRow({
          id: "finapi",
          secretsPresent: false,
          envHardOff: false,
          db: { newConnects: null, sync: null },
          newConnects: false,
          sync: false,
        }),
      ],
    });
    expect(d.tips.some((t) => t.id === "ais-secrets-missing")).toBe(true);
  });
});

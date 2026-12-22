import { describe, expect, it } from "vitest";

import {
  bitcoinTlsVerifyPosture,
  buildInfraHealthReport,
  buildSkippedInfraTarget,
  deriveInfraOverallStatus,
  formatInfraOverallDetail,
  infraHealthProbeAuditMetadata,
  infraProbeStatusToOpsHealth,
  isBlockedProbeHostname,
  normalizeOpsInfraCaPem,
  normalizeProbeBaseUrl,
  OPS_INFRA_TARGET_META,
  type OpsInfraTargetResult,
  parseOpsInfraPageTab,
  safeDisplayHostFromUrl,
  safeDisplayHostPort,
} from "./infra-health-shared";

function target(
  partial: Partial<OpsInfraTargetResult> &
    Pick<OpsInfraTargetResult, "id" | "status">,
): OpsInfraTargetResult {
  const meta = OPS_INFRA_TARGET_META[partial.id];
  return {
    label: meta.label,
    priority: meta.priority,
    kind: meta.kind,
    displayHost: null,
    latencyMs: null,
    lastCheckedAt: null,
    detail: "",
    ...partial,
  };
}

describe("parseOpsInfraPageTab", () => {
  it("defaults to stripe; accepts bitcoin aliases", () => {
    expect(parseOpsInfraPageTab(null)).toBe("stripe");
    expect(parseOpsInfraPageTab("stripe")).toBe("stripe");
    expect(parseOpsInfraPageTab("bitcoin")).toBe("bitcoin");
    expect(parseOpsInfraPageTab("btcpay")).toBe("bitcoin");
    expect(parseOpsInfraPageTab("nope")).toBe("stripe");
  });
});

describe("deriveInfraOverallStatus", () => {
  it("returns ok when all targets skipped", () => {
    expect(
      deriveInfraOverallStatus([{ status: "skipped" }, { status: "skipped" }]),
    ).toBe("ok");
  });

  it("returns ok when all active targets ok", () => {
    expect(
      deriveInfraOverallStatus([{ status: "ok" }, { status: "skipped" }]),
    ).toBe("ok");
  });

  it("prefers error over warn", () => {
    expect(
      deriveInfraOverallStatus([
        { status: "warn" },
        { status: "error" },
        { status: "ok" },
      ]),
    ).toBe("error");
  });

  it("returns warn when only warn present", () => {
    expect(
      deriveInfraOverallStatus([{ status: "warn" }, { status: "skipped" }]),
    ).toBe("warn");
  });
});

describe("formatInfraOverallDetail", () => {
  it("describes unconfigured stack", () => {
    expect(
      formatInfraOverallDetail([
        target({ id: "btcpay", status: "skipped" }),
        target({ id: "starttunnel", status: "skipped" }),
        target({ id: "electrs", status: "skipped" }),
      ]),
    ).toMatch(/No payment infra/i);
  });

  it("names unreachable systems", () => {
    expect(
      formatInfraOverallDetail([
        target({ id: "btcpay", status: "error", label: "BTCPay Server" }),
      ]),
    ).toMatch(/BTCPay Server unreachable/i);
  });

  it("lists healthy targets with latency", () => {
    const detail = formatInfraOverallDetail([
      target({ id: "btcpay", status: "ok", latencyMs: 120 }),
      target({ id: "starttunnel", status: "ok", latencyMs: 40 }),
    ]);
    expect(detail).toContain("BTCPay");
    expect(detail).toContain("120ms");
    expect(detail).toContain("StartTunnel");
  });
});

describe("buildSkippedInfraTarget", () => {
  it("marks status skipped with catalog meta", () => {
    const row = buildSkippedInfraTarget("electrs", "Host not set");
    expect(row.status).toBe("skipped");
    expect(row.id).toBe("electrs");
    expect(row.kind).toBe("tcp_tls");
    expect(row.priority).toBe("medium");
    expect(row.latencyMs).toBeNull();
  });
});

describe("normalizeOpsInfraCaPem", () => {
  it("accepts PEM with real newlines", () => {
    const pem = "-----BEGIN CERTIFICATE-----\nABC\n-----END CERTIFICATE-----\n";
    expect(normalizeOpsInfraCaPem(pem)).toBe(pem);
  });

  it("expands escaped newlines from env", () => {
    const raw = "-----BEGIN CERTIFICATE-----\\nABC\\n-----END CERTIFICATE-----";
    expect(normalizeOpsInfraCaPem(raw)).toContain("\nABC\n");
    expect(normalizeOpsInfraCaPem(raw)).toContain("BEGIN CERTIFICATE");
  });

  it("rejects private keys and empty", () => {
    expect(normalizeOpsInfraCaPem("")).toBeNull();
    expect(
      normalizeOpsInfraCaPem(
        "-----BEGIN PRIVATE KEY-----\nABC\n-----END PRIVATE KEY-----",
      ),
    ).toBeNull();
  });
});

describe("normalizeProbeBaseUrl", () => {
  it("adds https for bare host:port", () => {
    expect(normalizeProbeBaseUrl("203.0.113.86:8443")).toBe(
      "https://203.0.113.86:8443",
    );
  });

  it("preserves existing scheme and strips trailing slash", () => {
    expect(normalizeProbeBaseUrl("https://pay.westara.io/")).toBe(
      "https://pay.westara.io",
    );
  });

  it("returns null for empty", () => {
    expect(normalizeProbeBaseUrl("  ")).toBeNull();
  });
});

describe("isBlockedProbeHostname", () => {
  it("blocks loopback and cloud metadata", () => {
    expect(isBlockedProbeHostname("localhost")).toBe(true);
    expect(isBlockedProbeHostname("127.0.0.1")).toBe(true);
    expect(isBlockedProbeHostname("169.254.169.254")).toBe(true);
    expect(isBlockedProbeHostname("metadata.google.internal")).toBe(true);
  });

  it("allows public payment hosts", () => {
    expect(isBlockedProbeHostname("pay.westara.io")).toBe(false);
    expect(isBlockedProbeHostname("203.0.113.86")).toBe(false);
  });
});

describe("safeDisplayHostFromUrl", () => {
  it("strips credentials and path", () => {
    expect(
      safeDisplayHostFromUrl("https://user:secret@pay.westara.io/admin"),
    ).toBe("pay.westara.io");
  });

  it("keeps non-default ports", () => {
    expect(safeDisplayHostFromUrl("https://203.0.113.86:8443/")).toBe(
      "203.0.113.86:8443",
    );
  });

  it("returns null for empty", () => {
    expect(safeDisplayHostFromUrl("")).toBeNull();
    expect(safeDisplayHostFromUrl(null)).toBeNull();
  });
});

describe("safeDisplayHostPort", () => {
  it("joins host and port", () => {
    expect(safeDisplayHostPort("203.0.113.86", 50002)).toBe(
      "203.0.113.86:50002",
    );
  });

  it("rejects slash-shaped hosts via URL parse", () => {
    expect(safeDisplayHostPort("evil.com/path", 50002)).toBe("evil.com");
  });
});

describe("bitcoinTlsVerifyPosture", () => {
  it("stays quiet when local dev skips certificate checks", () => {
    expect(
      bitcoinTlsVerifyPosture({
        tlsInsecure: true,
        nodeEnv: "development",
      }),
    ).toEqual({
      finding: null,
      elevatesHost: false,
      snapshotNote: "TLS verify off (local)",
    });
  });

  it("warns when a deployed runtime skips certificate checks", () => {
    const posture = bitcoinTlsVerifyPosture({
      tlsInsecure: true,
      nodeEnv: "production",
    });
    expect(posture.elevatesHost).toBe(true);
    expect(posture.snapshotNote).toBeNull();
    expect(posture.finding).toEqual({
      id: "tls-insecure",
      title: "TLS verify is off",
      detail:
        "Set OPS_INFRA_CA_PEM and clear OPS_INFRA_TLS_INSECURE. Probes are not checking the certificate.",
    });
  });

  it("warns when the runtime is unset or a test process", () => {
    expect(
      bitcoinTlsVerifyPosture({ tlsInsecure: true, nodeEnv: undefined })
        .elevatesHost,
    ).toBe(true);
    expect(
      bitcoinTlsVerifyPosture({ tlsInsecure: true, nodeEnv: "test" })
        .elevatesHost,
    ).toBe(true);
  });

  it("stays quiet when verification is on", () => {
    const quiet = {
      finding: null,
      elevatesHost: false,
      snapshotNote: null,
    };
    expect(
      bitcoinTlsVerifyPosture({ tlsInsecure: false, nodeEnv: "development" }),
    ).toEqual(quiet);
    expect(
      bitcoinTlsVerifyPosture({ tlsInsecure: false, nodeEnv: "production" }),
    ).toEqual(quiet);
  });
});

describe("infraProbeStatusToOpsHealth", () => {
  it("maps skipped to ok for cockpit tiles", () => {
    expect(infraProbeStatusToOpsHealth("skipped")).toBe("ok");
    expect(infraProbeStatusToOpsHealth("ok")).toBe("ok");
    expect(infraProbeStatusToOpsHealth("error")).toBe("error");
  });
});

describe("buildInfraHealthReport + audit metadata", () => {
  it("builds report without secrets", () => {
    const report = buildInfraHealthReport({
      generatedAt: "2026-08-09T12:00:00.000Z",
      tlsInsecure: false,
      customCa: true,
      targets: [
        target({
          id: "btcpay",
          status: "ok",
          latencyMs: 90,
          displayHost: "pay.westara.io",
          detail: "HTTPS 200 · /api/v1/health",
        }),
        buildSkippedInfraTarget("starttunnel", "URL not set"),
        buildSkippedInfraTarget("electrs", "Host not set"),
      ],
    });
    expect(report.status).toBe("ok");
    expect(report.anyProbed).toBe(true);
    expect(report.detail).toContain("BTCPay");

    const meta = infraHealthProbeAuditMetadata(report);
    expect(meta.status).toBe("ok");
    expect(JSON.stringify(meta)).not.toMatch(/secret|token|password/i);
    expect(meta.targets).toEqual([
      { id: "btcpay", status: "ok", latencyMs: 90 },
      { id: "starttunnel", status: "skipped", latencyMs: null },
      { id: "electrs", status: "skipped", latencyMs: null },
    ]);
  });
});

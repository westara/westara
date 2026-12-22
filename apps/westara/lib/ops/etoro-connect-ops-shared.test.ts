import { describe, expect, it } from "vitest";

import {
  bucketEtoroConnectLastError,
  buildOpsEtoroConnectOperatorGuidance,
  buildOpsEtoroConnectPlatformDetail,
  type OpsEtoroConnectPlatformSummary,
} from "@/lib/ops/etoro-connect-ops-shared";

function base(
  over: Partial<Omit<OpsEtoroConnectPlatformSummary, "status" | "detail">> = {},
): Omit<OpsEtoroConnectPlatformSummary, "status" | "detail"> {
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
    ...over,
  };
}

describe("bucketEtoroConnectLastError", () => {
  it("never surfaces machine codes or hex", () => {
    expect(bucketEtoroConnectLastError(null)).toBeNull();
    expect(bucketEtoroConnectLastError("PARTIAL")).toBe("partial_sync");
    expect(bucketEtoroConnectLastError("ETORO_HTTP_429")).toBe("rate_limit");
    expect(bucketEtoroConnectLastError("WRITE_KEY_REJECTED")).toBe("keys");
    expect(bucketEtoroConnectLastError("ENCRYPTION_REQUIRED")).toBe(
      "encryption",
    );
    expect(bucketEtoroConnectLastError("SYNC_IN_PROGRESS")).toBe("sync_busy");
    expect(bucketEtoroConnectLastError("SOME_NEW_CODE")).toBe("other");
    expect(bucketEtoroConnectLastError("SOME_NEW_CODE")).not.toBe(
      "SOME_NEW_CODE",
    );
    expect(bucketEtoroConnectLastError("deadbeefcafebabe")).not.toMatch(
      /deadbeef/i,
    );
  });
});

describe("buildOpsEtoroConnectPlatformDetail", () => {
  it("treats env-off as healthy", () => {
    expect(
      buildOpsEtoroConnectPlatformDetail(base({ connectEnabled: false })),
    ).toEqual({
      status: "ok",
      detail: "Connect off",
    });
  });

  it("keeps sync-only as healthy", () => {
    expect(
      buildOpsEtoroConnectPlatformDetail(
        base({ connectEnabled: false, syncEnabled: true }),
      ),
    ).toEqual({
      status: "ok",
      detail: "Sync on · new connects off",
    });
  });

  it("errors when enabled without encryption or migration", () => {
    expect(
      buildOpsEtoroConnectPlatformDetail(base({ encryptionConfigured: false })),
    ).toMatchObject({ status: "error" });
    expect(
      buildOpsEtoroConnectPlatformDetail(base({ migrationRequired: true })),
    ).toMatchObject({ status: "error" });
  });

  it("warns on hard connection errors only", () => {
    expect(
      buildOpsEtoroConnectPlatformDetail(
        base({
          connectionCount: 3,
          activeCount: 2,
          errorCount: 1,
          userCount: 2,
          partialCount: 1,
        }),
      ),
    ).toMatchObject({ status: "warn" });
    expect(
      buildOpsEtoroConnectPlatformDetail(
        base({
          connectionCount: 2,
          activeCount: 2,
          userCount: 1,
          partialCount: 1,
          staleActiveCount: 1,
        }),
      ),
    ).toMatchObject({ status: "ok" });
  });
});

describe("buildOpsEtoroConnectOperatorGuidance", () => {
  it("is null when off or fully healthy", () => {
    const off: OpsEtoroConnectPlatformSummary = {
      ...base({ connectEnabled: false }),
      status: "ok",
      detail: "off",
    };
    expect(buildOpsEtoroConnectOperatorGuidance(off)).toBeNull();
    const ok: OpsEtoroConnectPlatformSummary = {
      ...base({ connectionCount: 1, activeCount: 1, userCount: 1 }),
      status: "ok",
      detail: "ok",
    };
    expect(buildOpsEtoroConnectOperatorGuidance(ok)).toBeNull();
  });

  it("marks partial-only as likely self-healing", () => {
    const g = buildOpsEtoroConnectOperatorGuidance({
      ...base({ connectionCount: 1, activeCount: 1, partialCount: 1 }),
      status: "ok",
      detail: "partial",
    });
    expect(g?.selfHealingLikely).toBe(true);
  });
});

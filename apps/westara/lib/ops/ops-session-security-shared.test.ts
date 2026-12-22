import { describe, expect, it } from "vitest";

import {
  approximateSessionPlace,
  countActiveSessions,
  OPS_SESSION_REASON_MIN,
  parseOpsSessionReason,
  readSessionCleanupHealth,
} from "@/lib/ops/ops-session-security-shared";

describe("parseOpsSessionReason", () => {
  it("rejects a reason shorter than 10 characters", () => {
    expect(parseOpsSessionReason("zu kurz").ok).toBe(false);
    expect(OPS_SESSION_REASON_MIN).toBe(10);
  });

  it("accepts a trimmed security-case reason", () => {
    const parsed = parseOpsSessionReason("  Konto gemeldet, bitte prüfen  ");
    expect(parsed).toEqual({
      ok: true,
      reason: "Konto gemeldet, bitte prüfen",
    });
  });
});

describe("approximateSessionPlace", () => {
  it("shows city and country, or the unknown label", () => {
    expect(approximateSessionPlace("Berlin", "DE")).toBe("Berlin, DE");
    expect(approximateSessionPlace(null, null)).toBe("Unbekannter Ort");
    expect(approximateSessionPlace("  ", "FR")).toBe("FR");
  });
});

describe("session counts and cleanup health", () => {
  it("counts only rows that are not revoked", () => {
    expect(
      countActiveSessions([
        { revokedAt: null },
        { revokedAt: "2026-10-01T00:00:00.000Z" },
        { revokedAt: null },
      ]),
    ).toBe(2);
  });

  it("reads how many rows the 30-day cleanup removed", () => {
    expect(
      readSessionCleanupHealth({
        createdAt: "2026-10-04T04:30:00.000Z",
        metadata: { ok: true, sessionsDeleted: 14 },
      }),
    ).toEqual({
      cleanupLastRunAt: "2026-10-04T04:30:00.000Z",
      cleanupSessionsRemoved: 14,
      cleanupOk: true,
    });
    expect(
      readSessionCleanupHealth({ createdAt: null, metadata: null }),
    ).toEqual({
      cleanupLastRunAt: null,
      cleanupSessionsRemoved: null,
      cleanupOk: null,
    });
  });
});

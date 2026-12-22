import { describe, expect, it } from "vitest";

import {
  mapBtcWatchConnectError,
  normalizeBtcWatchConnectErrorCode,
} from "@/lib/captain/btc-watch/btc-watch-connect-error-shared";

describe("normalizeBtcWatchConnectErrorCode", () => {
  it("keeps pure machine codes", () => {
    expect(normalizeBtcWatchConnectErrorCode("INVALID_CHECKSUM")).toBe(
      "INVALID_CHECKSUM",
    );
  });

  it("extracts a machine code from a longer message", () => {
    expect(
      normalizeBtcWatchConnectErrorCode(
        "Failed query: something INVALID_CHECKSUM nested",
      ),
    ).toBe("INVALID_CHECKSUM");
  });
});

describe("mapBtcWatchConnectError", () => {
  it("maps garbage-key style parse codes to 400", () => {
    for (const code of [
      "EMPTY",
      "INVALID_CHECKSUM",
      "INVALID_LENGTH",
      "UNKNOWN_PREFIX",
    ] as const) {
      expect(mapBtcWatchConnectError(code).status).toBe(400);
    }
  });

  it("maps missing encryption to 503", () => {
    expect(mapBtcWatchConnectError("ENCRYPTION_REQUIRED").status).toBe(503);
    expect(mapBtcWatchConnectError("ENCRYPT_FAILED").status).toBe(503);
  });

  it("maps migration lag Postgres text to 503", () => {
    const mapped = mapBtcWatchConnectError(
      'relation "btc_watch_connections" does not exist',
    );
    expect(mapped.status).toBe(503);
    expect(mapped.error).toMatch(/migrations/i);
  });

  it("does not treat invalid zpub as a generic 500", () => {
    expect(mapBtcWatchConnectError("INVALID_CHECKSUM")).toEqual({
      status: 400,
      error: "Invalid Bitcoin extended public key.",
    });
  });
});

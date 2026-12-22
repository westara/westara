import { describe, expect, it } from "vitest";

import {
  btcWatchErrorCode,
  shortBtcWatchRunId,
} from "@/lib/captain/btc-watch/btc-watch-observability-shared";

describe("btcWatchErrorCode", () => {
  it("maps known codes", () => {
    expect(btcWatchErrorCode("STALE_CONNECTION")).toBe("STALE_CONNECTION");
    expect(btcWatchErrorCode("INDEXER_UNRELIABLE")).toBe("INDEXER_UNRELIABLE");
    expect(btcWatchErrorCode("ENCRYPTION_REQUIRED")).toBe("ENCRYPTION");
  });

  it("falls back for free text", () => {
    expect(btcWatchErrorCode("something broke")).toBe("SYNC_FAILED");
  });
});

describe("shortBtcWatchRunId", () => {
  it("returns 12 hex-ish chars", () => {
    expect(shortBtcWatchRunId("a1b2c3d4-e5f6-7890-abcd-ef1234567890")).toBe(
      "a1b2c3d4e5f6",
    );
  });
});

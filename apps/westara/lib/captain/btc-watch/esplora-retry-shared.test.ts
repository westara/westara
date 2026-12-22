import { describe, expect, it } from "vitest";

import {
  esploraRetryDelayMs,
  esploraTransportRetryLimit,
  isEsploraTransientStatus,
} from "./esplora-retry-shared";

describe("esplora-retry-shared", () => {
  it("treats 429 and 503 as transient", () => {
    expect(isEsploraTransientStatus(429)).toBe(true);
    expect(isEsploraTransientStatus(503)).toBe(true);
    expect(isEsploraTransientStatus(500)).toBe(false);
    expect(isEsploraTransientStatus(404)).toBe(false);
  });

  it("honors Retry-After seconds", () => {
    expect(esploraRetryDelayMs(0, "2")).toBe(2000);
    expect(esploraRetryDelayMs(0, "999")).toBe(30_000);
  });

  it("hops a platform list after one abort and keeps retries on one host", () => {
    expect(esploraTransportRetryLimit(true)).toBe(0);
    expect(esploraTransportRetryLimit(false)).toBe(3);
  });

  it("exponential backoff without header", () => {
    expect(esploraRetryDelayMs(0, null)).toBe(900);
    expect(esploraRetryDelayMs(1, undefined)).toBe(1800);
    expect(esploraRetryDelayMs(2, "")).toBe(3600);
    expect(esploraRetryDelayMs(10, null)).toBe(8_000);
  });
});

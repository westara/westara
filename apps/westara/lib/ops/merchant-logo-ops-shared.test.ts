import { describe, expect, it } from "vitest";

import { deriveMerchantLogoOpsReport } from "@/lib/ops/merchant-logo-ops-shared";

const now = "2026-10-12T08:00:00.000Z";

describe("deriveMerchantLogoOpsReport", () => {
  it("warns when the secret is unset", () => {
    const report = deriveMerchantLogoOpsReport({
      generatedAt: now,
      secretConfigured: false,
      transactionConfigured: false,
      cacheAvailable: true,
      readyCount: 3,
      missingCount: 1,
      otherCount: 0,
      lastFetchedAt: now,
    });
    expect(report.status).toBe("warn");
    expect(report.detail).toMatch(/secret unset/i);
    expect(report.detail).toMatch(/category icon/i);
    expect(report).not.toHaveProperty("secret");
  });

  it("stays ok when the secret is set and the cache is empty", () => {
    const report = deriveMerchantLogoOpsReport({
      generatedAt: now,
      secretConfigured: true,
      transactionConfigured: true,
      cacheAvailable: true,
      readyCount: 0,
      missingCount: 0,
      otherCount: 0,
      lastFetchedAt: null,
    });
    expect(report.status).toBe("ok");
    expect(report.detail).toMatch(/cache empty/i);
    expect(report.detail).toMatch(/category icon/i);
  });

  it("counts ready and missing without treating a miss as a fault", () => {
    const report = deriveMerchantLogoOpsReport({
      generatedAt: now,
      secretConfigured: true,
      transactionConfigured: true,
      cacheAvailable: true,
      readyCount: 4,
      missingCount: 2,
      otherCount: 0,
      lastFetchedAt: now,
    });
    expect(report.status).toBe("ok");
    expect(report.detail).toBe("Secret set · 4 ready · 2 missing");
    expect(report.lastFetchedAt).toBe(now);
  });

  it("warns on an unexpected cache status", () => {
    const report = deriveMerchantLogoOpsReport({
      generatedAt: now,
      secretConfigured: true,
      transactionConfigured: true,
      cacheAvailable: true,
      readyCount: 1,
      missingCount: 0,
      otherCount: 2,
      lastFetchedAt: now,
    });
    expect(report.status).toBe("warn");
    expect(report.detail).toMatch(/2 other/);
  });

  it("warns when the cache cannot be read and drops the timestamp", () => {
    const report = deriveMerchantLogoOpsReport({
      generatedAt: now,
      secretConfigured: true,
      transactionConfigured: true,
      cacheAvailable: false,
      readyCount: 9,
      missingCount: 9,
      otherCount: 0,
      lastFetchedAt: now,
    });
    expect(report.status).toBe("warn");
    expect(report.detail).toMatch(/cache unread/i);
    expect(report.lastFetchedAt).toBeNull();
  });

  it("keeps an open queue off the health status", () => {
    const report = deriveMerchantLogoOpsReport({
      generatedAt: now,
      secretConfigured: true,
      transactionConfigured: true,
      cacheAvailable: true,
      readyCount: 4,
      missingCount: 2,
      otherCount: 0,
      lastFetchedAt: now,
      openCount: 6,
    });
    expect(report.status).toBe("ok");
    expect(report.openCount).toBe(6);
    expect(report.detail).toBe("Secret set · 4 ready · 2 missing");
  });

  it("warns when the image secret is set and the Transaction key is not", () => {
    const report = deriveMerchantLogoOpsReport({
      generatedAt: now,
      secretConfigured: true,
      transactionConfigured: false,
      cacheAvailable: true,
      readyCount: 4,
      missingCount: 2,
      otherCount: 0,
      lastFetchedAt: now,
    });
    expect(report.status).toBe("warn");
    expect(report.detail).toMatch(/transaction key unset/i);
    expect(report.detail).toMatch(/category icon/i);
  });
});

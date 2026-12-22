import { describe, expect, it } from "vitest";

import {
  AIS_CASH_EARLIER_CARD_DAYS,
  AIS_HOLEN_FIRST_DAYS,
  AIS_HOLEN_FRESH_WEBFORM_MS,
  AIS_HOLEN_REPEAT_DAYS,
  AIS_HOLEN_SYNC_BATCH_MAX,
  aisCashEarlierLookbackDays,
  aisEarlierBookingsFound,
  aisHolenBookingGapDays,
  aisHolenCashFetchPlan,
  aisHolenLookbackDays,
  aisHolenLooksStale,
  aisHolenPullVendorData,
  aisHolenRemoteCountsTowardStaleBookings,
  aisHolenShouldRetrySilentRefresh,
  aisHolenShouldSkipGrok,
  aisHolenShouldSkipSilentRefresh,
  aisHolenShouldSkipVendorReadyWait,
  aisHolenShouldStampLastSyncedAt,
  aisHolenStaleEligibleSince,
  aisHolenVendorRefreshForStamp,
  chunkBankAisHolenSyncIds,
  mapWithConcurrency,
  resolveBankAisSyncConnectionIds,
  tallyStaleAisHolenRemotes,
} from "@/lib/captain/bank-ais/bank-ais-holen-shared";

describe("aisHolenLookbackDays", () => {
  it("uses 90 days for the first Holen and every later one", () => {
    expect(aisHolenLookbackDays(false)).toBe(90);
    expect(aisHolenLookbackDays(true)).toBe(90);
    expect(AIS_HOLEN_FIRST_DAYS).toBe(AIS_HOLEN_REPEAT_DAYS);
  });
});

describe("aisCashEarlierLookbackDays", () => {
  const september = new Date("2026-09-22T12:00:00.000Z");
  const january = new Date("2026-01-15T12:00:00.000Z");

  it("asks a card for about three years and other cash for this year", () => {
    expect(aisCashEarlierLookbackDays("card", september)).toBe(
      AIS_CASH_EARLIER_CARD_DAYS,
    );
    expect(aisCashEarlierLookbackDays("cash", september)).toBeGreaterThan(90);
    expect(aisCashEarlierLookbackDays("bausparen", september)).toBe(
      aisCashEarlierLookbackDays("cash", september),
    );
    expect(aisCashEarlierLookbackDays("cash", january)).toBeNull();
    expect(aisCashEarlierLookbackDays("depot", september)).toBeNull();
    expect(aisCashEarlierLookbackDays("loan", september)).toBeNull();
  });

  it("forces a captain refresh and notices bookings older than 90 days", () => {
    expect(
      aisHolenCashFetchPlan({
        earlierBookings: true,
        remoteKind: "card",
        hasPriorAisBookings: true,
        freshEnoughToSkip: true,
        now: september,
      }),
    ).toEqual({
      days: AIS_CASH_EARLIER_CARD_DAYS,
      skipRefresh: false,
      earlier: true,
    });
    expect(
      aisHolenCashFetchPlan({
        hasPriorAisBookings: false,
        freshEnoughToSkip: true,
        now: september,
      }),
    ).toEqual({ days: 90, skipRefresh: true, earlier: false });
    expect(
      aisEarlierBookingsFound(["2026-09-01", "2026-01-02"], september),
    ).toBe(true);
    expect(aisEarlierBookingsFound(["2026-09-01"], september)).toBe(false);
    expect(() =>
      aisHolenCashFetchPlan({
        earlierBookings: true,
        remoteKind: "depot",
        hasPriorAisBookings: true,
        freshEnoughToSkip: false,
      }),
    ).toThrow("BANK_AIS_EARLIER_UNSUPPORTED");
  });
});

describe("aisHolenPullVendorData", () => {
  it("refreshes the vendor cache before reading transactions", async () => {
    const order: string[] = [];
    const { data, refreshed, vendorRefresh } = await aisHolenPullVendorData({
      vendorRef: "3000004",
      refresh: async (ref) => {
        order.push(`refresh:${ref}`);
        return "updated";
      },
      fetch: async () => {
        order.push("fetch");
        return 3;
      },
    });
    expect(order).toEqual(["refresh:3000004", "fetch"]);
    expect(data).toBe(3);
    expect(refreshed).toBe(true);
    expect(vendorRefresh).toBe("updated");
  });

  it("still fetches when there is no refresh hook", async () => {
    const { data, refreshed, vendorRefresh } = await aisHolenPullVendorData({
      vendorRef: "3000004",
      fetch: async () => ["ok"],
    });
    expect(data).toEqual(["ok"]);
    expect(refreshed).toBe(false);
    expect(vendorRefresh).toBeNull();
  });

  it("keeps an unchanged pull so lastSyncedAt can stay unset", async () => {
    const { vendorRefresh } = await aisHolenPullVendorData({
      vendorRef: "3000004",
      refresh: async () => "unchanged",
      fetch: async () => [],
    });
    expect(vendorRefresh).toBe("unchanged");
    expect(aisHolenShouldStampLastSyncedAt(vendorRefresh)).toBe(false);
  });
});

describe("aisHolenShouldStampLastSyncedAt", () => {
  it("stamps only after the vendor talked or asked for SCA", () => {
    expect(aisHolenShouldStampLastSyncedAt("updated")).toBe(true);
    expect(aisHolenShouldStampLastSyncedAt("sca")).toBe(true);
    expect(aisHolenShouldStampLastSyncedAt("unchanged")).toBe(false);
    expect(aisHolenShouldStampLastSyncedAt(null)).toBe(false);
  });
});

describe("aisHolenShouldSkipVendorReadyWait", () => {
  it("skips only when the remote is already linked with a vendor account", () => {
    expect(
      aisHolenShouldSkipVendorReadyWait({
        status: "linked",
        providerAccountId: "PA:1",
      }),
    ).toBe(true);
    expect(
      aisHolenShouldSkipVendorReadyWait({
        status: "pending",
        providerAccountId: "PA:1",
      }),
    ).toBe(false);
    expect(
      aisHolenShouldSkipVendorReadyWait({
        status: "linked",
        providerAccountId: "  ",
      }),
    ).toBe(false);
  });
});

describe("aisHolenShouldSkipSilentRefresh", () => {
  const now = new Date("2026-09-08T13:00:12.000Z");

  it("skips first Holen when the Web Form just completed", () => {
    expect(
      aisHolenShouldSkipSilentRefresh({
        lastSyncedAt: null,
        createdAt: "2026-09-08T12:57:56.000Z",
        updatedAt: "2026-09-08T12:59:48.000Z",
        now,
      }),
    ).toBe(true);
  });

  it("pulls again after a successful Holen or when the form is stale", () => {
    expect(
      aisHolenShouldSkipSilentRefresh({
        lastSyncedAt: "2026-09-08T13:00:51.000Z",
        createdAt: "2026-09-08T12:57:56.000Z",
        updatedAt: "2026-09-08T13:00:51.000Z",
        now,
      }),
    ).toBe(false);
    expect(
      aisHolenShouldSkipSilentRefresh({
        lastSyncedAt: null,
        createdAt: new Date(now.getTime() - AIS_HOLEN_FRESH_WEBFORM_MS - 1),
        now,
      }),
    ).toBe(false);
  });

  it("skips when the vendor cache was just filled, even after an earlier Holen", () => {
    expect(
      aisHolenShouldSkipSilentRefresh({
        lastSyncedAt: "2026-08-01T00:00:00.000Z",
        createdAt: "2026-01-01T00:00:00.000Z",
        vendorCacheReadyAt: new Date(now.getTime() - 2 * 60 * 1000),
        now,
      }),
    ).toBe(true);
    expect(
      aisHolenShouldSkipSilentRefresh({
        lastSyncedAt: null,
        createdAt: "2026-01-01T00:00:00.000Z",
        vendorCacheReadyAt: new Date(
          now.getTime() - AIS_HOLEN_FRESH_WEBFORM_MS - 1,
        ),
        now,
      }),
    ).toBe(false);
  });

  it("does not skip when Zuweisen bumps updatedAt long after connect", () => {
    expect(
      aisHolenShouldSkipSilentRefresh({
        lastSyncedAt: null,
        createdAt: new Date(now.getTime() - 20 * 60 * 60 * 1000),
        updatedAt: now,
        now,
      }),
    ).toBe(false);
  });
});

describe("aisHolenVendorRefreshForStamp", () => {
  it("treats a skipped first-Holen pull as a successful snapshot read", () => {
    expect(
      aisHolenVendorRefreshForStamp({
        skippedSilentRefresh: true,
        vendorRefresh: null,
        fetchedRowCount: 12,
      }),
    ).toBe("updated");
    expect(
      aisHolenVendorRefreshForStamp({
        skippedSilentRefresh: false,
        vendorRefresh: "unchanged",
      }),
    ).toBe("unchanged");
  });

  it("does not stamp a skipped pull that returned no bookings", () => {
    expect(
      aisHolenVendorRefreshForStamp({
        skippedSilentRefresh: true,
        vendorRefresh: null,
        fetchedRowCount: 0,
      }),
    ).toBeNull();
  });
});

describe("aisHolenShouldRetrySilentRefresh", () => {
  it("retries only when a skipped GET was empty", () => {
    expect(
      aisHolenShouldRetrySilentRefresh({
        skippedSilentRefresh: true,
        fetchedRowCount: 0,
      }),
    ).toBe(true);
    expect(
      aisHolenShouldRetrySilentRefresh({
        skippedSilentRefresh: true,
        fetchedRowCount: 4,
      }),
    ).toBe(false);
    expect(
      aisHolenShouldRetrySilentRefresh({
        skippedSilentRefresh: false,
        fetchedRowCount: 0,
      }),
    ).toBe(false);
  });
});

describe("aisHolenShouldSkipGrok", () => {
  it("stops starting Grok once the isolate budget is spent", () => {
    expect(aisHolenShouldSkipGrok(1000, 1000)).toBe(true);
    expect(aisHolenShouldSkipGrok(1000, 999)).toBe(false);
    expect(aisHolenShouldSkipGrok(null)).toBe(false);
  });
});

describe("resolveBankAisSyncConnectionIds", () => {
  it("prefers the batch list and de-dupes", () => {
    expect(
      resolveBankAisSyncConnectionIds({
        connectionId: "a",
        connectionIds: ["b", "b", " c "],
      }),
    ).toEqual(["b", "c"]);
    expect(resolveBankAisSyncConnectionIds({ connectionId: " a " })).toEqual([
      "a",
    ]);
    expect(resolveBankAisSyncConnectionIds({})).toEqual([]);
  });
});

describe("chunkBankAisHolenSyncIds", () => {
  it("splits household Holen at the sync POST cap", () => {
    const ids = Array.from({ length: 21 }, (_, i) => `id-${i}`);
    const chunks = chunkBankAisHolenSyncIds(ids);
    expect(chunks).toHaveLength(2);
    expect(chunks[0]).toHaveLength(AIS_HOLEN_SYNC_BATCH_MAX);
    expect(chunks[1]).toEqual(["id-20"]);
  });
});

describe("mapWithConcurrency", () => {
  it("preserves order with a worker cap", async () => {
    const seen: number[] = [];
    const out = await mapWithConcurrency([1, 2, 3, 4], 2, async (n) => {
      seen.push(n);
      await Promise.resolve();
      return n * 10;
    });
    expect(out).toEqual([10, 20, 30, 40]);
    expect(seen.sort((a, b) => a - b)).toEqual([1, 2, 3, 4]);
  });
});

describe("aisHolenRemoteCountsTowardStaleBookings", () => {
  it("counts hosted cash remotes and skips depot, loan, and unassigned", () => {
    expect(
      aisHolenRemoteCountsTowardStaleBookings({
        accountId: "cash-1",
        remoteKind: "cash",
      }),
    ).toBe(true);
    expect(
      aisHolenRemoteCountsTowardStaleBookings({
        accountId: "cash-1",
        remoteKind: "card",
      }),
    ).toBe(true);
    expect(
      aisHolenRemoteCountsTowardStaleBookings({
        accountId: "cash-1",
        remoteKind: null,
      }),
    ).toBe(true);
    expect(
      aisHolenRemoteCountsTowardStaleBookings({
        accountId: "depot-1",
        remoteKind: "depot",
      }),
    ).toBe(false);
    expect(
      aisHolenRemoteCountsTowardStaleBookings({
        accountId: "loan-1",
        remoteKind: "loan",
      }),
    ).toBe(false);
    expect(
      aisHolenRemoteCountsTowardStaleBookings({
        accountId: null,
        remoteKind: "cash",
      }),
    ).toBe(false);
  });
});

describe("aisHolenLooksStale", () => {
  const now = new Date("2026-08-18T12:00:00.000Z");

  it("flags a Holen stamp days ahead of the newest booking", () => {
    expect(
      aisHolenBookingGapDays({
        lastSyncedAt: "2026-08-18T11:48:00.000Z",
        latestBookingDate: "2026-08-14",
      }),
    ).toBe(4);
    expect(
      aisHolenLooksStale({
        lastSyncedAt: "2026-08-18T11:48:00.000Z",
        latestBookingDate: "2026-08-14",
        now,
      }),
    ).toBe(true);
  });

  it("is fine when bookings match the Holen day", () => {
    expect(
      aisHolenLooksStale({
        lastSyncedAt: "2026-08-18T11:48:00.000Z",
        latestBookingDate: "2026-08-18",
        now,
      }),
    ).toBe(false);
  });

  it("ignores an old lastSyncedAt that is no longer a false green", () => {
    expect(
      aisHolenLooksStale({
        lastSyncedAt: "2026-08-10T11:00:00.000Z",
        latestBookingDate: "2026-08-08",
        now,
      }),
    ).toBe(false);
  });

  it("keeps the SQL scan cutoff on the same calendar-day edge", () => {
    expect(aisHolenStaleEligibleSince(now).toISOString()).toBe(
      "2026-08-15T00:00:00.000Z",
    );
    expect(
      aisHolenLooksStale({
        lastSyncedAt: "2026-08-15T00:00:00.000Z",
        latestBookingDate: null,
        now,
      }),
    ).toBe(true);
    expect(
      aisHolenLooksStale({
        lastSyncedAt: "2026-08-14T23:59:59.000Z",
        latestBookingDate: null,
        now,
      }),
    ).toBe(false);
  });
});

describe("tallyStaleAisHolenRemotes", () => {
  const now = new Date("2026-08-18T12:00:00.000Z");

  it("groups stale hosted remotes by user and skips depot", () => {
    const latest = new Map([
      ["cash-1", "2026-08-14"],
      ["cash-2", "2026-08-18"],
    ]);
    const { total, byUserId, lastSyncedAtByUserId } = tallyStaleAisHolenRemotes(
      [
        {
          userId: "u1",
          accountId: "cash-1",
          remoteKind: "cash",
          lastSyncedAt: "2026-08-18T11:00:00.000Z",
        },
        {
          userId: "u1",
          accountId: "cash-2",
          remoteKind: "savings",
          lastSyncedAt: "2026-08-18T11:00:00.000Z",
        },
        {
          userId: "u2",
          accountId: "depot-1",
          remoteKind: "depot",
          lastSyncedAt: "2026-08-18T11:00:00.000Z",
        },
      ],
      latest,
      now,
    );
    expect(total).toBe(1);
    expect(byUserId.get("u1")).toBe(1);
    expect(byUserId.has("u2")).toBe(false);
    expect(lastSyncedAtByUserId.get("u1")).toBe("2026-08-18T11:00:00.000Z");
  });

  it("keeps Friday tape + Monday Holen in policy", () => {
    const monday = new Date("2026-08-17T12:00:00.000Z");
    expect(
      aisHolenLooksStale({
        lastSyncedAt: "2026-08-17T06:00:00.000Z",
        latestBookingDate: "2026-08-14",
        now: monday,
      }),
    ).toBe(false);
    expect(
      aisHolenLooksStale({
        lastSyncedAt: "2026-08-17T06:00:00.000Z",
        latestBookingDate: "2026-08-13",
        now: monday,
      }),
    ).toBe(true);
  });
});

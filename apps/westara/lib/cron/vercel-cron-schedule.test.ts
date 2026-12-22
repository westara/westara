import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  PRICE_CACHE_HEALTH_STALE_MINUTES,
  PRICE_CACHE_HEALTH_STALE_NIGHT_MINUTES,
  priceCacheHealthStaleMinutes,
} from "@/lib/captain/pricing/price-refresh-schedule-shared";

/**
 * Neon scale-to-zero guard: the prod compute only sleeps after 5 idle minutes,
 * so crons that touch Postgres must leave real gaps. Pins the price-refresh and
 * bank-disconnect cadence in vercel.json (UTC).
 */

type Cron = { path: string; schedule: string };

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
const crons: Cron[] = JSON.parse(
  readFileSync(path.join(root, "vercel.json"), "utf8"),
).crons;

function expandField(field: string, min: number, max: number): Set<number> {
  const out = new Set<number>();
  for (const part of field.split(",")) {
    const [range, stepRaw] = part.split("/");
    const step = stepRaw ? Number(stepRaw) : 1;
    let lo = min;
    let hi = max;
    if (range !== "*") {
      const [a, b] = range.split("-");
      lo = Number(a);
      hi = b === undefined ? (stepRaw ? max : lo) : Number(b);
    }
    for (let v = lo; v <= hi; v += step) out.add(v);
  }
  return out;
}

/** Minute-of-day (UTC) on which a daily 5-field cron fires. */
function firesAt(schedule: string): number[] {
  const [m, h, dom, mon, dow] = schedule.split(" ");
  expect([dom, mon, dow]).toEqual(["*", "*", "*"]);
  const out: number[] = [];
  for (const hr of expandField(h, 0, 23))
    for (const mi of expandField(m, 0, 59)) out.push(hr * 60 + mi);
  return out;
}

function firesForPath(p: string): number[] {
  const entries = crons.filter((c) => c.path === p);
  expect(entries.length).toBeGreaterThan(0);
  return entries.flatMap((e) => firesAt(e.schedule)).sort((a, b) => a - b);
}

const at = (h: number, m: number) => h * 60 + m;
const PRICE_PATH = "/api/prices/refresh?shard=0&shards=1";

const SHARD0 = [
  at(1, 0),
  ...Array.from({ length: 34 }, (_, i) => at(4, 0) + i * 30),
  at(22, 0),
];

describe("vercel.json cron cadence (Neon scale-to-zero)", () => {
  it("price refresh: every 30 min 04:00–20:30 UTC, then 22:00 and 01:00 (every 3 h overnight)", () => {
    expect(firesForPath(PRICE_PATH)).toEqual(SHARD0);
  });

  it("price refresh is one merged cron (one shard, no :02/:32 follow-up wakes)", () => {
    const priceCrons = crons.filter((c) =>
      c.path.startsWith("/api/prices/refresh"),
    );
    expect(new Set(priceCrons.map((c) => c.path))).toEqual(
      new Set([PRICE_PATH]),
    );
    expect(priceCrons).toHaveLength(2);
  });

  it("covers the Berlin market window (07–22) in both CET and CEST", () => {
    const fires = new Set(firesForPath(PRICE_PATH));
    // CET = UTC+1 → 06:00–20:59 UTC; CEST = UTC+2 → 05:00–19:59 UTC.
    for (let t = at(5, 0); t < at(21, 0); t += 30)
      expect(fires.has(t)).toBe(true);
  });

  it("bank disconnect finalize runs hourly by day and only in the night price slots (shared with alerts)", () => {
    const hourly = Array.from({ length: 17 }, (_, i) => at(4 + i, 0));
    expect(firesForPath("/api/bank-ais/cron-disconnect")).toEqual(
      [at(1, 0), ...hourly, at(22, 0)].sort((a, b) => a - b),
    );
    expect(firesForPath("/api/bank-ais/cron-disconnect")).toEqual(
      firesForPath("/api/alerts/check"),
    );
  });

  it("alerts and BTC watch run hourly by day and only in the night price slots", () => {
    const hourly = (minute: number) =>
      Array.from({ length: 17 }, (_, i) => at(4 + i, minute));
    expect(firesForPath("/api/alerts/check")).toEqual(
      [at(1, 0), ...hourly(0), at(22, 0)].sort((a, b) => a - b),
    );
    expect(firesForPath("/api/btc-watch/sync-cron")).toEqual(
      [at(1, 0), ...hourly(30), at(22, 0)].sort((a, b) => a - b),
    );
  });

  it("at night every DB-touching sub-daily cron lands within 2 min of a price slot", () => {
    const nightSlots = [at(22, 0), at(1, 0)];
    const isNight = (t: number) => t < at(4, 0) || t >= at(21, 0);
    for (const p of [
      PRICE_PATH,
      "/api/alerts/check",
      "/api/btc-watch/sync-cron",
      "/api/bank-ais/cron-disconnect",
    ]) {
      for (const t of firesForPath(p).filter(isNight)) {
        expect(nightSlots.some((s) => t >= s && t - s <= 2)).toBe(true);
      }
    }
  });

  it("daily retention purges share the 04:45–04:55 UTC wake, once a day each", () => {
    expect(firesForPath("/api/feedback/purge-cron")).toEqual([at(4, 45)]);
    expect(firesForPath("/api/comms/notes-consent-purge-cron")).toEqual([
      at(4, 55),
    ]);
  });

  it("settles referral rewards at 08:20 UTC, five minutes after signup-trial expire", () => {
    expect(firesForPath("/api/billing/signup-trial/expire-cron")).toEqual([
      at(8, 15),
    ]);
    expect(firesForPath("/api/referral/settle-cron")).toEqual([at(8, 20)]);
  });

  it("sign-up source purge runs weekly on Monday at 04:50 UTC", () => {
    expect(
      crons.filter((c) => c.path === "/api/auth/signup-attribution-purge-cron"),
    ).toEqual([
      {
        path: "/api/auth/signup-attribution-purge-cron",
        schedule: "50 4 * * 1",
      },
    ]);
  });

  it("no cron fires more often than every 5 minutes", () => {
    for (const c of crons) {
      expect(c.schedule.split(" ")[0]).not.toMatch(/^\*(\/[1-4])?$/);
    }
  });

  it("health stale threshold follows the cron window", () => {
    const utc = (h: number) => new Date(Date.UTC(2026, 9, 9, h, 10));
    expect(priceCacheHealthStaleMinutes(utc(12))).toBe(
      PRICE_CACHE_HEALTH_STALE_MINUTES,
    );
    expect(priceCacheHealthStaleMinutes(utc(5))).toBe(
      PRICE_CACHE_HEALTH_STALE_MINUTES,
    );
    for (const h of [21, 23, 2, 4]) {
      expect(priceCacheHealthStaleMinutes(utc(h))).toBe(
        PRICE_CACHE_HEALTH_STALE_NIGHT_MINUTES,
      );
    }
    // Longest night gap (22:00 → 01:00 → 04:00) stays under the night line.
    expect(PRICE_CACHE_HEALTH_STALE_NIGHT_MINUTES).toBeGreaterThan(180);
  });
});

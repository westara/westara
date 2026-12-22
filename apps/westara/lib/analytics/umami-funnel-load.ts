/**
 * Read-only Umami pull for the ops funnel. Callers pass the token.
 * This module does not read the environment.
 */

import type { FunnelWeek } from "@/lib/analytics/funnel-shared";
import { FUNNEL_TIME_ZONE } from "@/lib/analytics/funnel-shared";
import {
  applyUmamiMeasurement,
  berlinMidnightUtcMs,
  blankUmamiEvents,
  readUmamiMeasurement,
  UMAMI_FUNNEL_DISCONNECTED_NOTE,
  UMAMI_FUNNEL_UNAVAILABLE_NOTE,
  type UmamiDayCount,
  type UmamiFunnelConfig,
  type UmamiFunnelEventRow,
  type UmamiNamedCount,
  umamiEventRows,
} from "@/lib/analytics/umami-funnel-shared";

export type UmamiFetchResponse = {
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
};

export type UmamiFetch = (
  url: string,
  init: { headers: Record<string, string>; signal: AbortSignal },
) => Promise<UmamiFetchResponse>;

export type UmamiFunnelLoad = {
  connected: boolean;
  weeks: FunnelWeek[];
  events: UmamiFunnelEventRow[];
  note: string | null;
};

const REQUEST_TIMEOUT_MS = 8_000;

export async function loadUmamiFunnelWeeks(input: {
  weeks: readonly FunnelWeek[];
  config: UmamiFunnelConfig | null;
  fetchImpl?: UmamiFetch;
  now?: Date;
}): Promise<UmamiFunnelLoad> {
  const weeks = input.weeks.map((week) => ({ ...week }));
  if (!input.config) {
    return {
      connected: false,
      weeks,
      events: blankUmamiEvents(),
      note: UMAMI_FUNNEL_DISCONNECTED_NOTE,
    };
  }
  if (weeks.length === 0) {
    return {
      connected: false,
      weeks,
      events: blankUmamiEvents(),
      note: UMAMI_FUNNEL_UNAVAILABLE_NOTE,
    };
  }

  const config = input.config;
  const oldest = [...weeks].sort((a, b) =>
    a.weekStart.localeCompare(b.weekStart),
  )[0];
  if (!oldest) {
    return {
      connected: false,
      weeks,
      events: blankUmamiEvents(),
      note: UMAMI_FUNNEL_UNAVAILABLE_NOTE,
    };
  }
  const startAt = berlinMidnightUtcMs(oldest.weekStart);
  const endAt = (input.now ?? new Date()).getTime();
  const fetchImpl = input.fetchImpl ?? defaultFetch;
  const signal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const visitDays: UmamiDayCount[] = [];
  const events: UmamiNamedCount[] = [];

  try {
    const batches = await Promise.all(
      config.websiteIds.map(async (websiteId) => {
        const [pageviewsBody, eventsBody] = await Promise.all([
          readJson(
            fetchImpl,
            endpoint(config.host, websiteId, "pageviews", startAt, endAt),
            config.token,
            signal,
          ),
          readJson(
            fetchImpl,
            endpoint(config.host, websiteId, "events/series", startAt, endAt),
            config.token,
            signal,
          ),
        ]);
        if (!pageviewsBody || !eventsBody) return null;
        return readUmamiMeasurement(pageviewsBody.body, eventsBody.body);
      }),
    );
    for (const batch of batches) {
      if (!batch) {
        return {
          connected: false,
          weeks,
          events: blankUmamiEvents(),
          note: UMAMI_FUNNEL_UNAVAILABLE_NOTE,
        };
      }
      visitDays.push(...batch.visitDays);
      events.push(...batch.events);
    }
  } catch {
    return {
      connected: false,
      weeks,
      events: blankUmamiEvents(),
      note: UMAMI_FUNNEL_UNAVAILABLE_NOTE,
    };
  }

  return {
    connected: true,
    weeks: applyUmamiMeasurement(weeks, { visitDays, events }),
    events: umamiEventRows(events, true),
    note: null,
  };
}

function endpoint(
  host: string,
  websiteId: string,
  path: string,
  startAt: number,
  endAt: number,
): string {
  const url = new URL(
    `/api/websites/${encodeURIComponent(websiteId)}/${path}`,
    host,
  );
  url.searchParams.set("startAt", String(startAt));
  url.searchParams.set("endAt", String(endAt));
  url.searchParams.set("unit", "day");
  url.searchParams.set("timezone", FUNNEL_TIME_ZONE);
  return url.toString();
}

async function readJson(
  fetchImpl: UmamiFetch,
  url: string,
  token: string,
  signal: AbortSignal,
): Promise<{ body: unknown } | null> {
  const response = await fetchImpl(url, {
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${token}`,
    },
    signal,
  });
  if (!response.ok) return null;
  try {
    return { body: await response.json() };
  } catch {
    return null;
  }
}

const defaultFetch: UmamiFetch = (url, init) =>
  fetch(url, { ...init, cache: "no-store" });

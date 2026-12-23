import "server-only";

import {
  berlinCalendarDate,
  isoWeekOfCivilDate,
} from "@/lib/analytics/funnel-shared";
import { berlinMidnightUtcMs } from "@/lib/analytics/umami-funnel-shared";
import { logger } from "@/lib/logger";
import {
  POSTIZ_WEEKLY_CAPS,
  type PostizConfig,
  type PostizOpsSnapshot,
  parsePostizConfig,
  summarizePostizPosts,
  unconfiguredPostizSnapshot,
} from "@/lib/ops/postiz-ops-shared";

export type PostizFetch = (
  url: string,
  init: { headers: Record<string, string>; signal: AbortSignal },
) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

const REQUEST_TIMEOUT_MS = 6_000;

const defaultFetch: PostizFetch = (url, init) =>
  fetch(url, { ...init, cache: "no-store" });

/**
 * Pure-DI loader for read-only Postiz weekly cadence & failed-job counts.
 * Never throws; returns `unconfigured` or `unavailable` on miss/error.
 */
export async function loadPostizOpsSnapshot(input?: {
  config?: PostizConfig | null;
  fetchImpl?: PostizFetch;
  now?: Date;
}): Promise<PostizOpsSnapshot> {
  const config =
    input && "config" in input
      ? (input.config ?? null)
      : parsePostizConfig(process.env);
  if (!config) return unconfiguredPostizSnapshot();

  const now = input?.now ?? new Date();
  const week = isoWeekOfCivilDate(berlinCalendarDate(now));
  const weekStartMs = berlinMidnightUtcMs(week.weekStart);
  const endMs = now.getTime() + 7 * 86_400_000;

  const url = new URL("/public/v1/posts", config.baseUrl);
  url.searchParams.set("startDate", new Date(weekStartMs).toISOString());
  url.searchParams.set("endDate", new Date(endMs).toISOString());

  const fetchImpl = input?.fetchImpl ?? defaultFetch;
  const signal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);

  try {
    const response = await fetchImpl(url.toString(), {
      headers: {
        Accept: "application/json",
        Authorization: config.apiKey,
      },
      signal,
    });
    if (!response.ok) {
      logger.warn("ops.marketing.postiz_http_error", {
        status: response.status,
      });
      return unavailablePostizSnapshot(config.baseUrl);
    }
    const body = await response.json();
    const summary = summarizePostizPosts({
      body,
      now,
      weekStartMs,
      dashboardUrl: config.baseUrl,
    });
    return summary ?? unavailablePostizSnapshot(config.baseUrl);
  } catch (error) {
    logger.warn("ops.marketing.postiz_unavailable", {
      name: error instanceof Error ? error.name : "error",
    });
    return unavailablePostizSnapshot(config.baseUrl);
  }
}

function unavailablePostizSnapshot(dashboardUrl: string): PostizOpsSnapshot {
  return {
    status: "unavailable",
    dashboardUrl,
    publishedThisWeekTotal: 0,
    scheduledNext7dTotal: 0,
    failedCount: 0,
    channels: POSTIZ_WEEKLY_CAPS.map((cap) => ({
      channel: cap.channel,
      label: cap.label,
      publishedThisWeek: 0,
      scheduledNext7d: 0,
      weeklyCap: cap.weeklyCap,
    })),
    note: "Postiz did not respond. Check POSTIZ_BASE_URL / POSTIZ_API_KEY or open Postiz directly.",
  };
}

/**
 * Read-only Postiz cadence & health snapshot types + pure mapper.
 * Westara never writes to Postiz and never stores social OAuth tokens —
 * this only monitors weekly published counts against `weekly-runbook.md` caps,
 * scheduled queue count, and failed publish jobs.
 */

export const POSTIZ_BASE_URL_ENV = "POSTIZ_BASE_URL";
export const POSTIZ_API_KEY_ENV = "POSTIZ_API_KEY";

export type PostizChannelKey =
  | "x"
  | "youtube"
  | "linkedin"
  | "instagram"
  | "facebook";

export const POSTIZ_WEEKLY_CAPS: readonly {
  channel: PostizChannelKey;
  label: string;
  weeklyCap: number;
}[] = [
  { channel: "x", label: "X", weeklyCap: 5 },
  { channel: "youtube", label: "YouTube", weeklyCap: 2 },
  { channel: "linkedin", label: "LinkedIn", weeklyCap: 2 },
  { channel: "instagram", label: "Instagram", weeklyCap: 3 },
  { channel: "facebook", label: "Facebook", weeklyCap: 1 },
] as const;

export type PostizChannelCadenceRow = {
  channel: PostizChannelKey;
  label: string;
  publishedThisWeek: number;
  scheduledNext7d: number;
  weeklyCap: number;
};

export type PostizOpsSnapshot = {
  status: "unconfigured" | "unavailable" | "ok" | "warn";
  dashboardUrl: string | null;
  publishedThisWeekTotal: number;
  scheduledNext7dTotal: number;
  failedCount: number;
  channels: PostizChannelCadenceRow[];
  note: string | null;
};

export type PostizConfig = {
  baseUrl: string;
  apiKey: string;
};

export function parsePostizConfig(
  env: Record<string, string | undefined>,
): PostizConfig | null {
  const apiKey = env[POSTIZ_API_KEY_ENV]?.trim();
  const rawBase = env[POSTIZ_BASE_URL_ENV]?.trim();
  if (!apiKey || !rawBase || apiKey.length > 500 || /\s/.test(apiKey)) {
    return null;
  }
  let parsed: URL;
  try {
    parsed = new URL(rawBase);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:") return null;
  if (parsed.username || parsed.password) return null;
  return {
    baseUrl: parsed.origin,
    apiKey,
  };
}

export function normalizePostizChannel(raw: unknown): PostizChannelKey | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim().toLowerCase();
  if (
    s === "x" ||
    s === "twitter" ||
    s.startsWith("x-") ||
    s.startsWith("twitter")
  ) {
    return "x";
  }
  if (s.startsWith("youtube") || s === "yt") return "youtube";
  if (s.startsWith("linkedin") || s === "li") return "linkedin";
  if (s.startsWith("instagram") || s === "ig") return "instagram";
  if (s.startsWith("facebook") || s === "fb") return "facebook";
  return null;
}

type RawPostizPost = {
  state?: unknown;
  status?: unknown;
  publishDate?: unknown;
  integration?: { providerIdentifier?: unknown; type?: unknown } | null;
  provider?: unknown;
};

function readRawPosts(body: unknown): RawPostizPost[] | null {
  if (Array.isArray(body)) return body as RawPostizPost[];
  if (body && typeof body === "object") {
    const rec = body as { posts?: unknown; data?: unknown };
    if (Array.isArray(rec.posts)) return rec.posts as RawPostizPost[];
    if (Array.isArray(rec.data)) return rec.data as RawPostizPost[];
  }
  return null;
}

/**
 * Summarize Postiz `/public/v1/posts` payload into aggregate cadence counts only.
 * Never returns post captions, bodies, media URLs, or channel handles.
 */
export function summarizePostizPosts(input: {
  body: unknown;
  now: Date;
  weekStartMs: number;
  dashboardUrl: string | null;
}): PostizOpsSnapshot | null {
  const rows = readRawPosts(input.body);
  if (!rows) return null;

  const nowMs = input.now.getTime();
  const next7dMs = nowMs + 7 * 86_400_000;

  const published = new Map<PostizChannelKey, number>();
  const scheduled = new Map<PostizChannelKey, number>();
  let publishedThisWeekTotal = 0;
  let scheduledNext7dTotal = 0;
  let failedCount = 0;

  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const stateRaw = String(row.state ?? row.status ?? "")
      .trim()
      .toUpperCase();
    const channel = normalizePostizChannel(
      row.integration?.providerIdentifier ??
        row.integration?.type ??
        row.provider,
    );
    const ts =
      typeof row.publishDate === "string" || typeof row.publishDate === "number"
        ? Date.parse(String(row.publishDate))
        : Number.NaN;

    if (stateRaw === "ERROR" || stateRaw === "FAILED") {
      if (!Number.isFinite(ts) || ts >= input.weekStartMs) {
        failedCount += 1;
      }
      continue;
    }

    if (stateRaw === "PUBLISHED" || stateRaw === "POSTED") {
      if (
        Number.isFinite(ts) &&
        ts >= input.weekStartMs &&
        ts <= nowMs + 60_000
      ) {
        publishedThisWeekTotal += 1;
        if (channel) {
          published.set(channel, (published.get(channel) ?? 0) + 1);
        }
      }
      continue;
    }

    if (stateRaw === "QUEUE" || stateRaw === "SCHEDULED") {
      if (Number.isFinite(ts) && ts >= nowMs - 60_000 && ts <= next7dMs) {
        scheduledNext7dTotal += 1;
        if (channel) {
          scheduled.set(channel, (scheduled.get(channel) ?? 0) + 1);
        }
      }
    }
  }

  const channels: PostizChannelCadenceRow[] = POSTIZ_WEEKLY_CAPS.map((cap) => ({
    channel: cap.channel,
    label: cap.label,
    publishedThisWeek: published.get(cap.channel) ?? 0,
    scheduledNext7d: scheduled.get(cap.channel) ?? 0,
    weeklyCap: cap.weeklyCap,
  }));

  const overCap = channels.some((c) => c.publishedThisWeek > c.weeklyCap);
  const status = failedCount > 0 || overCap ? "warn" : "ok";
  const note =
    failedCount > 0
      ? `${failedCount} failed publish job${failedCount === 1 ? "" : "s"} this week: check Postiz.`
      : overCap
        ? "One channel is above the weekly volume cap."
        : null;

  return {
    status,
    dashboardUrl: input.dashboardUrl,
    publishedThisWeekTotal,
    scheduledNext7dTotal,
    failedCount,
    channels,
    note,
  };
}

export function unconfiguredPostizSnapshot(): PostizOpsSnapshot {
  return {
    status: "unconfigured",
    dashboardUrl: null,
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
    note: "Optional: set POSTIZ_BASE_URL and POSTIZ_API_KEY to monitor weekly cadence and failed jobs.",
  };
}

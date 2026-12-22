/** Client-safe Grok chat context routing — pairs entry points with focused server payloads. */

import type {
  AiInsightScope,
  CaptainOpenInsightsDetail,
} from "@/lib/captain/ai/ai-insights-shared";
import type { ExplainMyNumbersContext } from "@/lib/captain/ai/explain-my-numbers-prompts-shared";
import { currentBudgetCalendarPeriod } from "@/lib/captain/budget/budget-period-shared";

export type AiChatContextMode =
  | "equities"
  | "budget"
  | "bridge"
  | "household"
  | "contracts";

export type AiChatContextRequest = {
  mode: AiChatContextMode;
  year?: number;
  month?: number;
};

export const AI_CHAT_DEFAULT_MODE: AiChatContextMode = "equities";

function parsePositiveInt(raw: string | null | undefined): number | undefined {
  if (!raw) return undefined;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) return undefined;
  return n;
}

/**
 * Chrome (header sparkle / ⌘K) should match the page, not a phantom
 * logbook position. Unknown product routes fall back to the family overview.
 * `search` is the query string (`?year=2026&month=8`) when the caller has it;
 * a query already on `pathname` is also read.
 */
export function aiChatContextFromPathname(
  pathname: string,
  search?: string | null,
): AiChatContextRequest {
  const qIndex = pathname.indexOf("?");
  const path =
    (qIndex >= 0 ? pathname.slice(0, qIndex) : pathname).replace(/\/+$/, "") ||
    "/";
  const searchFromPath = qIndex >= 0 ? pathname.slice(qIndex) : "";
  const params = new URLSearchParams(
    (search ?? searchFromPath).replace(/^\?/, ""),
  );
  if (path === "/bridge" || path.startsWith("/bridge/")) {
    return { mode: "bridge" };
  }
  if (path === "/budget/contracts" || path.startsWith("/budget/contracts/")) {
    return { mode: "contracts" };
  }
  if (path === "/budget" || path.startsWith("/budget/")) {
    const year = parsePositiveInt(params.get("year"));
    const monthRaw = params.get("month")?.trim().toLowerCase();
    const month =
      monthRaw && monthRaw !== "all" ? parsePositiveInt(monthRaw) : undefined;
    return {
      mode: "budget",
      ...(year != null ? { year } : {}),
      ...(month != null && month >= 1 && month <= 12 ? { month } : {}),
    };
  }
  if (
    path === "/accounts" ||
    path.startsWith("/accounts/") ||
    path.startsWith("/settings/household")
  ) {
    return { mode: "household" };
  }
  if (
    path === "/fleet" ||
    path.startsWith("/fleet/") ||
    path === "/log" ||
    path.startsWith("/log/") ||
    path === "/radar" ||
    path.startsWith("/radar/") ||
    path === "/reports" ||
    path.startsWith("/reports/")
  ) {
    return { mode: "equities" };
  }
  return { mode: "bridge" };
}

export function aiChatModeToInsightScope(
  mode: AiChatContextMode,
): AiInsightScope {
  if (mode === "budget" || mode === "contracts") return "budget";
  if (mode === "equities") return "fleet";
  return "bridge";
}

/** Default monthly insights bundle for the Ask “your month” view. */
export function resolveRecapInsightsRequest(
  context: AiChatContextRequest | null | undefined,
  now: Date = new Date(),
): CaptainOpenInsightsDetail {
  const period = currentBudgetCalendarPeriod(now, "Europe/Berlin");
  const scope = aiChatModeToInsightScope(context?.mode ?? "bridge");
  return {
    scope,
    year: context?.year ?? period.year,
    month: context?.month ?? period.month,
  };
}

export function aiInsightScopeToChatContext(
  scope: AiInsightScope,
  year?: number,
  month?: number,
): AiChatContextRequest {
  const period =
    year != null && month != null ? { year, month } : ({} as const);
  if (scope === "fleet") {
    return { mode: "equities", ...period };
  }
  return { mode: scope, ...period };
}

/** Map “Explain my numbers” topics to the smallest useful Grok context bundle. */
export function resolveAiChatContextFromExplain(
  context: ExplainMyNumbersContext,
): AiChatContextRequest {
  switch (context.topic) {
    case "ready-to-assign":
      return { mode: "household" };
    case "household-kpi":
    case "reconcile-status":
    case "forecast-drift":
    case "autopilot-apply":
      return { mode: "budget" };
    case "total-aum":
    case "day-change":
    case "month-wealth-change":
      return { mode: "bridge" };
    default:
      return { mode: AI_CHAT_DEFAULT_MODE };
  }
}

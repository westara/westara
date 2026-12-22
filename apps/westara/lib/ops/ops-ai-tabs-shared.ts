/** AI workspace tabs (`/ops/ai`). Default = now. */

export const OPS_AI_PAGE_TABS = ["now", "spend", "models"] as const;

export type OpsAiPageTab = (typeof OPS_AI_PAGE_TABS)[number];

export function parseOpsAiPageTab(
  raw: string | null | undefined,
): OpsAiPageTab {
  if (
    raw === "spend" ||
    raw === "usage" ||
    raw === "credits" ||
    raw === "billing"
  ) {
    return "spend";
  }
  if (raw === "models" || raw === "routing") {
    return "models";
  }
  return "now";
}

export function opsAiHref(tab: OpsAiPageTab = "now"): string {
  if (tab === "spend") return "/ops/ai?tab=spend";
  if (tab === "models") return "/ops/ai?tab=models";
  return "/ops/ai";
}

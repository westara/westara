/** Connect workspace tabs (`/ops/connect`). Default = banks. */

export const OPS_CONNECT_PAGE_TABS = ["banks", "brokers", "ai"] as const;

export type OpsConnectPageTab = (typeof OPS_CONNECT_PAGE_TABS)[number];

export function parseOpsConnectPageTab(
  raw: string | null | undefined,
): OpsConnectPageTab {
  if (raw === "brokers" || raw === "etoro" || raw === "broker") {
    return "brokers";
  }
  if (raw === "ai" || raw === "mcp" || raw === "connector") {
    return "ai";
  }
  return "banks";
}

export function opsConnectHref(tab: OpsConnectPageTab = "banks"): string {
  if (tab === "brokers") return "/ops/connect?tab=brokers";
  if (tab === "ai") return "/ops/connect?tab=ai";
  return "/ops/connect";
}

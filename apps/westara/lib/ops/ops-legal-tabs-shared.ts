/** Legal workspace tabs (`/ops/legal`). Default = posture. */

export const OPS_LEGAL_PAGE_TABS = ["posture", "operator"] as const;

export type OpsLegalPageTab = (typeof OPS_LEGAL_PAGE_TABS)[number];

export function parseOpsLegalPageTab(
  raw: string | null | undefined,
): OpsLegalPageTab {
  return raw === "operator" || raw === "identity" ? "operator" : "posture";
}
